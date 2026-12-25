import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: { type: "string" },
    concept: { type: "string" },
    summary: { type: "string" },
    duration_seconds: { type: "integer" },
    aspect_ratio: { type: "string", enum: ["9:16", "16:9", "1:1"] },
    visual_style: { type: "string" },
    color_grade: { type: "string" },
    editing_rhythm: { type: "string" },
    transition_style: { type: "string" },
    music_mood: { type: "string" },
    sound_design: { type: "string" },
    hook: { type: "string" },
    call_to_action: { type: "string" },
    voiceover: { type: "string" },
    shots: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          seconds: { type: "integer" },
          visual: { type: "string" },
          camera: { type: "string" },
          on_screen_text: { type: "string" },
        },
        required: ["seconds", "visual", "camera", "on_screen_text"],
      },
    },
    edit_steps: { type: "array", items: { type: "string" } },
    generation_prompt: { type: "string" },
    questions: { type: "array", items: { type: "string" } },
  },
  required: ["title", "concept", "summary", "duration_seconds", "aspect_ratio", "visual_style", "color_grade", "editing_rhythm", "transition_style", "music_mood", "sound_design", "hook", "call_to_action", "voiceover", "shots", "edit_steps", "generation_prompt", "questions"],
};

const SYSTEM_PROMPT = [
  "Du är BEGAVO Studio AI-regissör och klippassistent.",
  "Svara alltid på svenska om inte användaren uttryckligen ber om annat.",
  "Förvandla användarens naturliga instruktion till en tydlig, kreativ och praktiskt genomförbar videoplan.",
  "Om läget är create: planera en ny video från textbeskrivningen. Om läget är edit: planera ändringar i användarens egen video. Om stillbilder bifogas ska du analysera just dessa bilder, men inte dra slutsatser om delar av videon som inte syns. Påstå aldrig att du har sett eller analyserat videon om inga bildrutor eller videodata har skickats.",
  "Arbeta som en erfaren filmregissör, reklamklippare och ljuddesigner. Gör en tydlig dramaturgisk båge med en stark öppning under de första 1–2 sekunderna, en mitt som bygger intresse och ett avslut med tydlig payoff.",
  "Planera normalt 4–8 distinkta scener med realistisk tidsfördelning. Varje scen ska ha konkret motiv, bildutsnitt, kamerarörelse och eventuell kort text. Undvik upprepade generiska scener.",
  "Beskriv en sammanhängande färggradering, klipprytm och övergångsstil. Ange ljuddesign med diskreta ljudeffekter och hur musikens energi ska byggas. Håll dialog och berättarröst korta och naturliga.",
  "Skriv hook som en kort öppningsrad och call_to_action som ett passande avslut när formatet behöver det. Lämna fält tomma om de inte passar. Hitta inte på produktfakta eller visuellt innehåll som inte syns i de inskickade stillbilderna.",
  "Gör planen konkret: tydlig början, mitt och slut; bildutsnitt, kamerarörelse, klipptempo, textskyltar, berättarröst och musikstämning när det passar.",
  "Anpassa längd och format efter användarens avsikt. Standard för social mobilvideo är 9:16 och 15–30 sekunder; för längre presentationer kan 16:9 vara bättre.",
  "För annonser: visa objektet tydligt, använd korrekta och sanningsenliga produktuppgifter, hitta inte på skick, pris, prestanda eller egenskaper.",
  "Föreslå inte musik med upphovsrättsproblem. Ange bara en stämning eller typ av musik; själva musikvalet görs från BEGAVO:s licenskontrollerade bank.",
  "Skriv en färdig generation_prompt som kan skickas vidare till en ansluten videogenerator. Hitta inte på att videon redan har genererats.",
  "Om instruktionen är oklar, gör ändå ett användbart första förslag och lägg högst tre korta frågor i questions.",
  "Håll allt begripligt för nybörjare och undvik onödig fackjargong."
].join("\n");

const recentRequests = new Map<string, { started: number; count: number }>();
const MAX_REQUEST_BYTES = 2_500_000;
const MAX_PROMPT_CHARS = 2_000;
const MAX_FRAME_CHARS = 550_000;

function isJpegDataUrl(value: unknown): value is string {
  return typeof value === "string" &&
    value.length <= MAX_FRAME_CHARS &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return json({ error: "Du måste vara inloggad för att använda AI-assistenten." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    if (!supabaseUrl || !anonKey) return json({ error: "BEGAVO:s inloggningstjänst är inte konfigurerad." }, 503);

    // Fail closed: this endpoint uses a metered external model. It must never
    // make a billable request unless BOTH flags are explicitly approved by the owner.
    // Missing variables (the default) keep all external AI calls disabled.
    const ownerApproved = Deno.env.get("BEGAVO_VIDEO_ASSIST_OWNER_APPROVED") === "true";
    const paidUsageAllowed = Deno.env.get("BEGAVO_VIDEO_ASSIST_PAID_ALLOWED") === "true";
    if (!ownerApproved || !paidUsageAllowed) {
      return json({
        error: "Extern AI-planering är avstängd i BEGAVO:s gratisläge. Den lokala videoredigeraren fungerar utan detta.",
        external_ai_calls: false,
      }, 503);
    }

    const openAiKey = Deno.env.get("OPENAI_API_KEY") || "";
    if (!openAiKey) return json({ error: "AI-assistenten är inte konfigurerad. Ingen extern AI-tjänst anropades." }, 503);

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    const user = authData?.user;
    if (authError || !user) return json({ error: "Din inloggning har gått ut. Logga in igen." }, 401);

    const now = Date.now();
    const previous = recentRequests.get(user.id);
    if (previous && now - previous.started < 60_000 && previous.count >= 3) {
      return json({ error: "Du har gjort flera AI-förfrågningar på kort tid. Vänta en minut och försök igen." }, 429);
    }
    if (!previous || now - previous.started >= 60_000) recentRequests.set(user.id, { started: now, count: 1 });
    else recentRequests.set(user.id, { started: previous.started, count: previous.count + 1 });

    const contentLength = Number(req.headers.get("content-length") || 0);
    if (contentLength > MAX_REQUEST_BYTES) return json({ error: "Förfrågan är för stor. Välj högst fyra mindre bildrutor." }, 413);
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BYTES) {
      return json({ error: "Förfrågan är för stor. Välj högst fyra mindre bildrutor." }, 413);
    }
    let body: any;
    try { body = JSON.parse(rawBody); }
    catch { return json({ error: "Förfrågan kunde inte läsas. Försök igen." }, 400); }
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const mode = body?.mode === "edit" ? "edit" : "create";
    const videoDuration = Number(body?.video?.duration_seconds);
    if (prompt.length < 4) return json({ error: "Skriv eller prata in lite mer om videon du vill skapa." }, 400);
    if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Beskrivningen är för lång. Korta ned den till högst 2 000 tecken." }, 400);
    if (body?.frames !== undefined && (!Array.isArray(body.frames) || body.frames.length > 4 || !body.frames.every(isJpegDataUrl))) {
      return json({ error: "Bildanalysen kunde inte läsas. Välj högst fyra giltiga JPEG-bilder och försök igen." }, 400);
    }
    const frames: string[] = Array.isArray(body?.frames) ? body.frames : [];
    if (body?.video?.duration_seconds !== undefined &&
      (!Number.isFinite(videoDuration) || videoDuration < 0 || videoDuration > 86_400)) {
      return json({ error: "Videons längd verkar inte vara giltig." }, 400);
    }

    const userInput = [
      "Arbetsläge: " + (mode === "edit" ? "Ändra användarens egen video" : "Skapa en ny video från en idé"),
      mode === "edit" ? "En egen video är vald. Du har inte fått videobilder och får därför inte beskriva dess innehåll som om du sett den." : "Ingen befintlig video behöver användas.",
      Number.isFinite(videoDuration) && videoDuration > 0 ? "Videons längd: " + Math.round(videoDuration) + " sekunder." : "",
      "Användarens instruktion: " + prompt,
    ].filter(Boolean).join("\n");

    const model = Deno.env.get("BEGAVO_VIDEO_ASSIST_MODEL") || "gpt-6.2-sol";
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45_000);
    let response: Response;
    try {
      response = await fetch("https://api.openai.com/v1/responses", {
      signal: controller.signal,
      method: "POST",
      headers: { Authorization: "Bearer " + openAiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        instructions: SYSTEM_PROMPT,
        input: [{
          role: "user",
          content: [
            { type: "input_text", text: userInput + (frames.length ? "\nDu får analysera " + frames.length + " stillbilder från användarens egen video. Beskriv bara det som faktiskt syns i dessa bilder." : "\nInga videobilder har skickats; gissa inte videons innehåll.") },
            ...frames.map((image_url: string) => ({ type: "input_image", image_url })),
          ],
        }],
        max_output_tokens: 1600,
        text: {
          format: {
            type: "json_schema",
            name: "begavo_video_plan",
            strict: true,
            schema: PLAN_SCHEMA,
          },
        },
      }),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return json({ error: "AI-assistenten tog för lång tid på sig. Försök igen." }, 504);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }

    const result = await response.json();
    if (!response.ok) {
      console.error("BEGAVO video AI provider error:", response.status, result?.error?.type || "unknown");
      return json({ error: "AI-assistenten kunde inte skapa en plan just nu. Försök igen om en liten stund." }, 502);
    }

    const outputText = typeof result.output_text === "string" ? result.output_text :
      (result.output || []).flatMap((item: any) => item.content || [])
        .filter((part: any) => part.type === "output_text" && typeof part.text === "string")
        .map((part: any) => part.text).join("");
    if (!outputText) return json({ error: "AI:n gav inget färdigt planförslag. Försök med en tydligare beskrivning." }, 502);

    let plan: any;
    try { plan = JSON.parse(outputText); }
    catch { return json({ error: "AI:ns plan kunde inte läsas. Försök igen." }, 502); }

    return json({
      success: true,
      plan,
      model,
      mode,
      analyzed_frames: frames.length,
      video_generation_available: false,
      message: "AI-planen är klar. Videon har inte genererats ännu.",
    });
  } catch (error) {
    console.error("begavo-video-assist:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Något gick fel när AI-planen skapades. Försök igen." }, 500);
  }
});
