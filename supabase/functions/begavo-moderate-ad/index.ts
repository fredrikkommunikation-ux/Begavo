import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const cleanText = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

// Retry only the external moderation request, never the database write.
async function requestModeration(
  key: string,
  input: Array<Record<string, unknown>>,
  retryBudget: { remaining: number },
): Promise<Response> {
  while (true) {
    const response = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "omni-moderation-latest", input }),
      signal: AbortSignal.timeout(10000),
    });
    if (![429, 502, 503, 504].includes(response.status) || retryBudget.remaining <= 0) return response;
    const retryAfter = response.headers.get("Retry-After");
    const requestedDelay = retryAfter === null ? 0
      : (/^\d+(\.\d+)?$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now());
    if (Number.isFinite(requestedDelay) && requestedDelay > 5000) return response;
    if (response.status === 429) {
      const errorBody = await response.clone().json().catch(() => null);
      if (errorBody?.error?.code === "insufficient_quota") return response;
    }
    const delay = Math.max(1000 * (3 - retryBudget.remaining), Number.isFinite(requestedDelay) ? requestedDelay : 0);
    retryBudget.remaining--;
    console.warn("BEGAVO moderation transient HTTP status", response.status, "retry in ms", delay);
    await response.body?.cancel().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return json({ error: "Du måste vara inloggad." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const openAiKey = Deno.env.get("OPENAI_API_KEY");
    if (!supabaseUrl || !serviceKey) return json({ error: "Serverns databaskonfiguration saknas." }, 500);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error: authError } = await admin.auth.getUser(token);
    const user = authData?.user;
    if (authError || !user) return json({ error: "Din inloggning har gått ut. Logga in igen." }, 401);

    const body = await req.json();
    const ad = body?.ad;
    const adId = typeof body?.ad_id === "string" ? body.ad_id : null;
    if (!ad || typeof ad !== "object") return json({ error: "Annonsuppgifter saknas." }, 400);

    const rubrik = cleanText(ad.rubrik, 100);
    const beskrivning = cleanText(ad.beskrivning, 5000);
    const kategori = cleanText(ad.kategori || ad.fordonstyp, 60);
    const fordonstyp = cleanText(ad.fordonstyp || ad.kategori, 60);
    const ort = cleanText(ad.ort, 80);
    const lan = cleanText(ad.lan, 80);
    const countryCode = cleanText(ad.country_code || "SE", 2).toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      return json({ error: "Välj ett giltigt land innan annonsen sparas." }, 400);
    }
    const specifikationer = ad.specifikationer && typeof ad.specifikationer === "object" && !Array.isArray(ad.specifikationer)
      ? Object.fromEntries(Object.entries(ad.specifikationer).slice(0, 30).map(([key, value]) => [cleanText(key, 40), cleanText(String(value ?? ""), 100)]).filter(([key, value]) => key && value))
      : {};
    const prisRaw = ad.pris;
    const pris = prisRaw === null || prisRaw === undefined || String(prisRaw).trim() === "" ? null : Number(prisRaw);
    if (!rubrik || !kategori || (pris !== null && (!Number.isFinite(pris) || pris < 0))) {
      return json({ error: "Rubrik och kategori måste fyllas i. Pris, ort, region och beskrivning är frivilliga." }, 400);
    }

    const bilder = Array.isArray(ad.bilder) ? ad.bilder.filter((v: unknown) => typeof v === "string" && v.trim()).slice(0, 6) : [];
    
    const imageBase = `${supabaseUrl}/storage/v1/object/public/begavo-ad-images/${user.id}/`;
    for (const url of bilder) {
      if (!url.startsWith(imageBase)) return json({ error: "En annonsbild har en ogiltig adress. Ladda upp bilden igen." }, 400);
    }
    const bildUrl = bilder[0] || null;
    const bildPath = cleanText(ad.bild_path, 300);
    if (bildPath && !bildPath.startsWith(user.id + "/")) {
      return json({ error: "Ogiltig bildsökväg." }, 400);
    }

    if (adId) {
      const { data: existing, error: existingError } = await admin
        .from("annonser").select("id,user_id").eq("id", adId).maybeSingle();
      if (existingError) throw existingError;
      if (!existing || existing.user_id !== user.id) return json({ error: "Annonsen hittades inte eller tillhör inte ditt konto." }, 403);
    }

    const textToCheck = [
      "BEGAVO-annons",
      "Rubrik: " + rubrik,
      "Kategori: " + kategori,
      "Pris: " + (pris === null ? "Ej angivet" : pris) + " (lokal valuta för " + countryCode + ")",
      "Län: " + lan,
      "Land: " + countryCode,
      "Ort: " + ort,
      "Specifikationer: " + JSON.stringify(specifikationer),
      "Beskrivning: " + beskrivning,
    ].join("\n");

    // Tydliga riskvaror stoppas automatiskt; inget skickas till manuell kö.
    const riskPattern = /\b(vapen|pistol|gev[aä]r|ammunition|patroner|knogj[aä]rn|spr[aä]ngmedel|fyrverkeri|narkotika|cannabis|marijuana|kokain|heroin|fentanyl|metamfetamin|receptbelagd|l[aä]kemedel|alkohol|cigaretter|snus|vape|e[- ]cigarett|sexleksak|f[oö]rfalsk|kopior|stulen|st[oö]ldgods|bedr[aä]geri|bluff|pass|id[- ]kort|psykedel\w*|psilocybin|psilocin|lsd|dmt|dimethyltryptamine|mescaline|peyote|ayahuasca|magic mushrooms?|hallucinogen\w*|psychedelic\w*|mdma|ecstasy|ketamine|pcp|dating|dejting|dejt(ing)?|kontaktannons(er)?|personals|matchmaking|matchning|hook[- ]?ups?|sugar dating|escort|prostitution|sexm[oö]te(n)?|sextr[aä]ff(ar)?|meet singles|dating site|dating app|online meeting new people|meet new people|looking to make new friends|looking for genuine international friends|genuine international friends|single woman looking to meet|looking for a (serious and mature )?man|new connections|friendship platform|social meeting service|available for fun & good vibes|firearms?|handguns?|pistols?|rifles?|ammunition|explosives?|grenades?|cocaine|heroin|fentanyl|methamphetamine|prescription drugs?|controlled medication|counterfeit|fake goods|stolen goods|fraud|scam|identity theft|forged documents|fake passports?)\b/i
    const blockedReasons: string[] = [];
    // Legitimate healthcare recruitment may mention medicines or prescription treatment.
    // Keep those terms from triggering the goods-risk rule on job ads; explicit narcotics,
    // fraud, weapons and other prohibited content remain blocked.
    const riskTextToCheck = kategori.toLocaleLowerCase("sv-SE") === "jobb"
      ? textToCheck.replace(/\\b(receptbelagd|l[aä]kemedel|prescription drugs?|controlled medication)\\b/gi, "")
      : textToCheck;
    if (riskPattern.test(riskTextToCheck)) blockedReasons.push("Tydlig riskvara eller regelöverträdelse");
    if (!openAiKey) return json({ error: "Automatisk säkerhetskontroll är tillfälligt otillgänglig. Annonsen har inte publicerats eller lagts i manuell kö." }, 503);

    let moderationFlagged = false;
    let flaggedCategories: string[] = [];
    let moderationId: string | null = null;

    if (openAiKey) {
      // Moderation API tillåter högst en bild per input. Granska texten ihop med varje bild separat.
      const moderationInputs: Array<Array<Record<string, unknown>>> = bilder.length
        ? bilder.map((url: string) => [
            { type: "text", text: textToCheck },
            { type: "image_url", image_url: { url } },
          ])
        : [[{ type: "text", text: textToCheck }]];

      try {
        const allFlaggedCategories = new Set<string>();
        const retryBudget = { remaining: 2 };
        for (let index = 0; index < moderationInputs.length; index++) {
          const response = await requestModeration(openAiKey, moderationInputs[index], retryBudget);
          if (!response.ok) {
            console.error("BEGAVO moderation upstream status:", response.status);
            await response.body?.cancel().catch(() => {});
            return json({
              error: response.status === 429
                ? "Säkerhetskontrollen är tillfälligt överbelastad. Dina annonsuppgifter är kvar i formuläret. Försök igen om en stund."
                : "Säkerhetskontrollen är tillfälligt otillgänglig. Försök igen om en stund.",
              code: "moderation_unavailable",
            }, 503);
          }
          const result = await response.json();
          const moderation = result?.results?.[0];
          if (!moderation) throw new Error("AI-granskningen gav inget resultat.");
          if (index === 0) moderationId = result.id || null;
          if (moderation.flagged === true) moderationFlagged = true;
          for (const [name, flagged] of Object.entries(moderation.categories || {})) {
            if (flagged === true) allFlaggedCategories.add(name);
          }
        }
        flaggedCategories = [...allFlaggedCategories];
        console.log("BEGAVO moderation result:", JSON.stringify({ checkedInputs: moderationInputs.length, flagged: moderationFlagged, flaggedCategories }));
        // Mildare policyflaggor loggas men stoppar inte vanliga lagliga annonser.
        const highRiskCategories = new Set([
          "sexual", "sexual/minors",
          "hate", "hate/threatening",
          "illicit", "illicit/violent",
          "self-harm", "self-harm/intent", "self-harm/instructions",
          "violence", "violence/graphic",
          "harassment/threatening"
        ]);
        const hasHighRisk = flaggedCategories.some((category) => highRiskCategories.has(category));
        if (hasHighRisk) blockedReasons.push("Automatisk kontroll identifierade innehåll med hög risk");
      } catch (moderationError) {
        console.error("BEGAVO moderation API error:", moderationError instanceof Error ? moderationError.message : "unknown");
        return json({ error: "Den automatiska säkerhetskontrollen misslyckades. Annonsen har inte publicerats eller lagts i manuell kö." }, 503);
      }
    }

    // Save first in the permitted pending-review state. Only the server then attempts approval.
    const payload = {
      rubrik,
      beskrivning,
      pris,
      kategori,
      fordonstyp,
      ort,
      lan,
      country_code: countryCode,
      specifikationer,
      kontakt: cleanText(ad.kontakt, 30) || null,
      user_id: user.id,
      bilder,
      bild_url: bildUrl,
      bild_path: bildPath || null,
      status: blockedReasons.length ? "rejected" : "granskning",
      updated_at: new Date().toISOString(),
    };

    // The request is authenticated above and ownership is checked before updates.
    // Use the server-only service client for this controlled moderation workflow:
    // first save as granskning, then approve only after moderation succeeds.
    let saved;
    if (adId) {
      const { data, error } = await admin.from("annonser")
        .update(payload).eq("id", adId).eq("user_id", user.id)
        .select("id,status").single();
      if (error) throw new Error("Spara annons misslyckades: " + error.message);
      saved = data;
    } else {
      const { data, error } = await admin.from("annonser")
        .insert(payload).select("id,status").single();
      if (error) throw new Error("Spara annons misslyckades: " + error.message);
      saved = data;
    }

    let finalStatus = blockedReasons.length ? "rejected" : "granskning";
    if (blockedReasons.length === 0) {
      const { data: approved, error: approvalError } = await admin.from("annonser")
        .update({ status: "approved", updated_at: new Date().toISOString() })
        .eq("id", saved.id).eq("user_id", user.id)
        .select("id,status").single();
      if (!approvalError && approved) {
        finalStatus = approved.status;
      } else {
        console.error("BEGAVO approval update failed:", approvalError?.message || "No approved row returned");
        await admin.from("annonser").update({ status: "rejected", updated_at: new Date().toISOString() }).eq("id", saved.id).eq("user_id", user.id);
        finalStatus = "rejected";
      }
    }

    console.log("BEGAVO moderation decision:", JSON.stringify({ adId: saved.id, finalStatus, blockedReasons, flaggedCategories }));
    if (finalStatus === "rejected") {
      const { error: notificationInsertError } = await admin.from("begavo_notifications_v2").insert({
        user_id: user.id,
        notification_type: "ad_rejected",
        content: 'Din annons "' + rubrik + '" publicerades inte eftersom den automatiska säkerhetskontrollen identifierade innehåll som inte tillåts.',
        is_read: false,
      });
      if (notificationInsertError) console.error("BEGAVO notification insert failed:", notificationInsertError.message);
    }
    return json({
      success: true,
      id: saved.id,
      status: finalStatus,
      moderation: finalStatus === "rejected" ? "blocked" : moderationFlagged ? "flagged_but_allowed" : "passed",
      reasons: blockedReasons,
      flagged_categories: flaggedCategories,
      moderation_id: moderationId,
      message: finalStatus === "approved"
        ? "Annonsen har automatiskt kontrollerats och publicerats."
        : "Annonsen stoppades automatiskt av säkerhetskontrollen.",
    });
  } catch (error) {
    console.error("begavo-moderate-ad:", error);
    return json({ error: "Annonsen kunde inte granskas och sparas. Försök igen." }, 500);
  }
});