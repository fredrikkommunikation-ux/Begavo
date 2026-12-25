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

function makeLocalPlan(prompt: string, mode: "create" | "edit", duration: number, visualAnalysis: { average_brightness: number; average_saturation: number; brightness_variation: number; samples: number } | null = null) {
  const p = prompt.toLowerCase();
  const vertical = /tiktok|reel|shorts|mobil|instagram|porträtt|stående/.test(p);
  const cinematic = /filmisk|cinematic|reklamfilm|lyx|premium|dramatis|cinema/.test(p);
  const energetic = /snabb|energi|sport|action|rolig|fest|tempo/.test(p);
  const themes = [
    { key: "vehicle", test: /bil|fordon|båt|motorcykel|moped|husbil|motor/, label: "Fordon och objekt", hook: "Se detaljerna som gör skillnaden." },
    { key: "property", test: /hus|hem|bostad|lägenhet|villa|fastighet|stuga|hotell/, label: "Boende och miljö", hook: "Kliv in och upptäck platsen." },
    { key: "food", test: /mat|matlagning|recept|bak|restaurang|kök/, label: "Mat och recept", hook: "Det börjar med något riktigt gott." },
    { key: "travel", test: /resa|semester|strand|natur|berg|stad|äventyr/, label: "Resa och upplevelse", hook: "Följ med och upptäck mer." },
    { key: "tutorial", test: /guide|instruktion|lär|tutorial|så här|steg för steg/, label: "Guide och instruktion", hook: "Så här gör du – steg för steg." },
    { key: "portrait", test: /person|intervju|berättelse|porträtt|presentation/, label: "Person och berättelse", hook: "Möt människan bakom berättelsen." },
    { key: "product", test: /produkt|sälja|annons|butik|erbjudande/, label: "Produkt och presentation", hook: "Upptäck det som gör produkten unik." },
  ];
  const theme = themes.find((item) => item.test.test(p)) || {
    key: "general", label: "Berättelse och inspiration", hook: "Börja med det som fångar blicken.",
  };
  const seconds = Math.max(10, Math.min(60, Math.round(duration || (vertical ? 20 : 30))));
  const count = seconds <= 15 ? 4 : seconds <= 30 ? 5 : 6;
  const visualSets: Record<string, string[]> = {
    vehicle: ["Visa hela fordonet från en ren vinkel", "Fånga front, sida eller siluett", "Visa interiör eller förarmiljö", "Gå nära skick och viktiga detaljer", "Visa fordonet i sin miljö", "Avsluta med en tydlig helbild"],
    property: ["Visa en inbjudande översikt", "Låt tittaren komma in i miljön", "Visa rummens eller platsens flöde", "Lyft fram en särskild detalj", "Visa omgivningen och läget", "Avsluta med den starkaste vyn"],
    food: ["Visa den färdiga rätten direkt", "Fånga råvaror och förberedelse", "Visa ett viktigt moment nära", "Fånga textur och detaljer", "Visa uppläggning eller servering", "Avsluta med en aptitlig närbild"],
    travel: ["Öppna med resans starkaste vy", "Etablera platsen", "Följ en rörelse genom miljön", "Visa en unik detalj", "Fånga människor eller stämning", "Avsluta med en minnesvärd vy"],
    tutorial: ["Visa slutresultatet först", "Visa vad som behövs", "Demonstrera första steget", "Visa nästa viktiga moment", "Visa resultatet tydligt", "Avsluta med ett enkelt tips"],
    portrait: ["Börja med personen eller berättelsens kärna", "Etablera miljön", "Fånga ansikte eller uttryck", "Visa en handling eller detalj", "Låt berättelsen landa", "Avsluta med en varm slutbild"],
    product: ["Visa produkten tydligt", "Lyft fram viktigaste egenskapen", "Visa material och detaljer", "Visa produkten i användning", "Visa storlek eller helhet", "Avsluta med tydlig produktbild"],
    general: ["Börja med den starkaste bilden", "Visa miljön och sammanhanget", "Gå närmare huvudmotivet", "Bygg vidare med en ny vinkel", "Visa den viktigaste detaljen", "Avsluta med en tydlig slutbild"],
  };
  const visuals = visualSets[theme.key];
  const cameras = energetic
    ? ["Kort rörelse in mot motivet", "Stabil detaljbild", "Mjuk panorering", "Klipp på rörelse", "Kort hero-bild", "Stabil avslutande bild"]
    : ["Lugn etablerande bild", "Långsam inåkning", "Mjuk sidoförflyttning", "Detaljbild med stadig kamera", "Långsam utåkning", "Still och tydlig slutbild"];
  const baseSeconds = Math.floor(seconds / count);
  const remainder = seconds % count;
  const shots = Array.from({ length: count }, (_, i) => ({
    scene: i + 1,
    seconds: baseSeconds + (i < remainder ? 1 : 0),
    visual: visuals[i],
    camera: cameras[i],
    framing: i === 0 || i === count - 1 ? "Översikt / helbild" : i % 2 ? "Halvbild" : "Närbild",
    lighting: cinematic ? "Mjukt riktat ljus med kontrollerade högdagrar" : "Jämnt naturligt ljus och tydligt motiv",
    audio: i === 0 ? "Tydlig öppning; undvik abrupt ljudstart" : "Rent originalljud eller låg bakgrundsmusik",
    purpose: i === 0 ? "Fånga uppmärksamheten" : i === count - 1 ? "Ge en tydlig avslutning" : "Bygg berättelsen vidare",
    on_screen_text: i === 0 ? (theme.key === "vehicle" ? "Upptäck fordonet" : "Upptäck berättelsen") : i === count - 1 ? "Se mer på BEGAVO" : "",
  }));
  const style = cinematic ? "Filmisk kontrast med varm, kontrollerad färg" : energetic ? "Klar färg och tydlig rörelse" : "Naturliga färger och mjukt ljus";
  const mood = energetic ? "Upbeat, rytmisk och energisk" : cinematic ? "Storslagen, filmisk och återhållsam" : "Lugn, positiv och modern";
  const exposureAdvice = visualAnalysis
    ? visualAnalysis.average_brightness < 0.28 ? "Källklippen verkar mörka. Kontrollera exponering och skuggor innan du höjer kontrasten."
      : visualAnalysis.average_brightness > 0.78 ? "Källklippen verkar ljusa. Kontrollera högdagrar så viktiga detaljer inte försvinner."
      : "Ljusstyrkan ser balanserad ut i stickproven. Kontrollera ändå varje klipp före export."
    : "Ingen lokal bildanalys gjordes. Kontrollera exponering och skärpa manuellt.";
  const colorAdvice = visualAnalysis && visualAnalysis.average_saturation < 0.16
    ? "Färgerna verkar återhållsamma. Öka mättnaden försiktigt endast om det passar motivet."
    : visualAnalysis && visualAnalysis.average_saturation > 0.62
      ? "Färgerna verkar starka. Undvik att överdriva mättnaden."
      : "Behåll en jämn och naturlig färgbalans.";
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
    hook: theme.hook,
    call_to_action: "Upptäck mer på BEGAVO.",
    voiceover: "",
    story_structure: ["Öppning", "Sammanhang", "Huvuddel", "Detalj", "Avslutning"].slice(0, count),
    shots,
    edit_steps: editSteps,
    accessibility: { captions_recommended: true, text_contrast: "Hög kontrast", safe_margins: "Håll text borta från skärmkanter", avoid_flashing: true },
    local_visual_analysis: visualAnalysis ? { samples: visualAnalysis.samples, average_brightness: visualAnalysis.average_brightness, average_saturation: visualAnalysis.average_saturation, brightness_variation: visualAnalysis.brightness_variation, note: "Enkel lokal pixelanalys av utvalda bildrutor. Ingen bild skickades till extern AI." } : null,
    visual_analysis_advice: visualAnalysis ? { exposure: exposureAdvice, color: colorAdvice, motion: visualAnalysis.brightness_variation > 0.35 ? "Stor variation mellan bildrutorna. Kontrollera stabilisering och klipptempo." : "Jämn ljusnivå mellan stickproven." } : null,
    export_guidance: { vertical: "1080 × 1920", horizontal: "1920 × 1080", frame_rate: "Matcha källklippet", audio_peak: "Undvik klippning och distorsion" },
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
    const rawAnalysis = body?.visual_analysis;
    const visualAnalysis = rawAnalysis && typeof rawAnalysis === "object"
      ? {
          average_brightness: Math.max(0, Math.min(1, Number(rawAnalysis.average_brightness) || 0)),
          average_saturation: Math.max(0, Math.min(1, Number(rawAnalysis.average_saturation) || 0)),
          brightness_variation: Math.max(0, Math.min(1, Number(rawAnalysis.brightness_variation) || 0)),
          samples: Math.max(0, Math.min(6, Math.floor(Number(rawAnalysis.samples) || 0))),
        }
      : null;
    const plan = makeLocalPlan(prompt, mode, duration, visualAnalysis);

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
