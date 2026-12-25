import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set(["https://begavo.se", "https://www.begavo.se"]);
const json = (body: unknown, status = 200, origin = "") =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://begavo.se",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });

const recentRequests = new Map<string, { started: number; count: number }>();
const MAX_REQUEST_BYTES = 32_000;
const MAX_PROMPT_CHARS = 2_000;

function makeLocalPlan(prompt: string, mode: "create" | "edit", duration: number) {
  const p = prompt.toLowerCase();
  const vertical = /tiktok|reel|shorts|mobil|instagram|porträtt|stående/.test(p);
  const cinematic = /filmisk|cinematic|reklamfilm|lyx|premium|dramatis|cinema/.test(p);
  const energetic = /snabb|energi|sport|action|rolig|fest|tempo/.test(p);
  const product = /bil|fordon|båt|produkt|sälja|annons|motorcykel|moped/.test(p);
  const seconds = Math.max(10, Math.min(60, Math.round(duration || (vertical ? 20 : 30))));
  const count = seconds <= 15 ? 4 : seconds <= 30 ? 5 : 6;
  const visuals = product
    ? ["Visa hela objektet tydligt", "Gå nära viktiga detaljer", "Visa objektet från en ny vinkel", "Lyft fram användning och känsla", "Avsluta med en ren helbild", "Lämna plats för rubrik och kontakt"]
    : ["Börja med den starkaste bilden", "Visa miljön och sammanhanget", "Gå närmare huvudmotivet", "Bygg vidare med en ny vinkel", "Visa den viktigaste detaljen", "Avsluta med en tydlig slutbild"];
  const cameras = energetic
    ? ["Snabb men stabil rörelse in mot motivet", "Kort detaljbild med tydligt fokus", "Mjuk panorering", "Klipp på rörelse", "Kort hero-bild", "Stabil avslutande bild"]
    : ["Lugn etablerande bild", "Långsam inåkning", "Mjuk sidoförflyttning", "Detaljbild med stadig kamera", "Långsam utåkning", "Still och tydlig slutbild"];
  const shots = Array.from({ length: count }, (_, i) => ({
    seconds: Math.max(2, Math.round(seconds / count)),
    visual: visuals[i],
    camera: cameras[i],
    on_screen_text: i === 0 ? (product ? "Upptäck objektet" : "En idé blir till") : i === count - 1 ? "Se mer på BEGAVO" : "",
  }));
  const style = cinematic ? "Filmisk kontrast med varm, kontrollerad färg" : energetic ? "Klar färg och tydlig rörelse" : "Naturliga färger och mjukt ljus";
  const mood = energetic ? "Upbeat, rytmisk och energisk" : cinematic ? "Storslagen, filmisk och återhållsam" : "Lugn, positiv och modern";
  const editSteps = [
    "Välj den starkaste bilden som öppning.",
    energetic ? "Håll klippen korta och synkronisera dem med rytmen." : "Låt varje bild få tillräckligt med tid.",
    "Använd samma färgkänsla genom hela filmen.",
    "Håll texten kort, stor och lättläst.",
    "Avsluta med en tydlig slutbild och kontrollera ljudnivån.",
  ];
  return {
    title: mode === "edit" ? "Förslag på förbättring av din video" : "Din BEGAVO-filmplan",
    concept: prompt,
    summary: "Ett första redigeringsförslag skapat direkt av BEGAVO:s kostnadsfria regelbaserade regissör. Justera gärna varje steg innan export.",
    duration_seconds: seconds,
    aspect_ratio: vertical ? "9:16" : "16:9",
    visual_style: cinematic ? "Filmisk och premium" : energetic ? "Dynamisk och färgstark" : "Ren och naturlig",
    color_grade: style,
    editing_rhythm: energetic ? "Snabb rytm med korta klipp" : "Jämn rytm med mjuka klipp",
    transition_style: cinematic ? "Diskreta toningar och rena klipp" : "Enkla klipp med sparsamma övergångar",
    music_mood: mood,
    sound_design: "Behåll tydligt originalljud där det behövs. Lägg till diskreta övergångsljud och håll musiknivån under tal.",
    hook: product ? "Se detaljerna som gör skillnaden." : "Börja med det som fångar blicken.",
    call_to_action: "Upptäck mer på BEGAVO.",
    voiceover: "",
    shots,
    edit_steps: editSteps,
    generation_prompt: prompt,
    questions: [],
  };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://begavo.se",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      },
    });
  }
  if (req.method !== "POST") return json({ error: "POST required" }, 405, origin);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return json({ error: "Du måste vara inloggad för att använda regissören." }, 401, origin);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    if (!supabaseUrl || !anonKey) return json({ error: "Inloggningstjänsten är inte konfigurerad." }, 503, origin);

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    const user = authData?.user;
    if (authError || !user) return json({ error: "Din inloggning har gått ut. Logga in igen." }, 401, origin);

    const now = Date.now();
    const previous = recentRequests.get(user.id);
    if (previous && now - previous.started < 60_000 && previous.count >= 10) {
      return json({ error: "Du har gjort många förfrågningar på kort tid. Vänta en minut." }, 429, origin);
    }
    if (!previous || now - previous.started >= 60_000) recentRequests.set(user.id, { started: now, count: 1 });
    else recentRequests.set(user.id, { started: previous.started, count: previous.count + 1 });

    const contentLength = Number(req.headers.get("content-length") || 0);
    if (contentLength > MAX_REQUEST_BYTES) return json({ error: "Beskrivningen är för stor." }, 413, origin);
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BYTES) return json({ error: "Beskrivningen är för stor." }, 413, origin);

    let body: any;
    try { body = JSON.parse(rawBody); }
    catch { return json({ error: "Förfrågan kunde inte läsas." }, 400, origin); }

    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 4) return json({ error: "Skriv eller prata in lite mer om videon." }, 400, origin);
    if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Korta ned beskrivningen till högst 2 000 tecken." }, 400, origin);

    const mode = body?.mode === "edit" ? "edit" : "create";
    const rawDuration = Number(body?.video?.duration_seconds);
    const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(60, rawDuration) : 0;
    const plan = makeLocalPlan(prompt, mode, duration);

    return json({
      success: true,
      plan,
      engine: "begavo-local-rules-v1",
      external_ai_calls: false,
      video_generation_available: false,
      message: "Ett lokalt redigeringsförslag är klart. Ingen extern AI-tjänst eller videogenerator har anropats.",
    }, 200, origin);
  } catch (error) {
    console.error("begavo local video director:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Något gick fel när videoplanen skapades." }, 500, origin);
  }
});
