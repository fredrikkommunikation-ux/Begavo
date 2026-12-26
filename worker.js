const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const MAX_PROMPT_CHARS = 8000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
// Clef probabilities are estimates; 0.1% was too brittle for ordinary safe images.
// Keep a conservative 1% ceiling and fail closed for uncertainty or malformed output.
const MAX_UNSAFE_PROBABILITY = 0.01;

function moderationProbability(answer) {
  if (typeof answer === "number") return answer;
  if (!answer || typeof answer !== "object") return null;
  // Clef 2's documented Noul response is an object containing a numeric
  // "noul" probability. Never interpret free-form strings such as "safe"
  // as a probability: malformed provider responses must fail closed.
  for (const key of ["noul", "probability"]) {
    if (typeof answer[key] === "number") return answer[key];
  }
  return null;
}

async function moderateWithCloudflareAI({ text = "", imageDataUrl = "" }, env) {
  if (typeof env.AI?.run !== "function") return { approved: false, unavailable: true, reason: "ai_binding_missing" };
  if (env.NEURAL_AI_FREE_TIER_CONFIRMED !== "true") return { approved: false, unavailable: true, reason: "free_tier_not_confirmed" };

  const question = {
    unsafe: {
      type: "noul",
      instructions: "Is the submitted text or image unsafe under the stated BEGAVO policy? Return yes only when it contains or requests pornography, visible nudity, erotic or sexually explicit content, sexual activity, or sexual exploitation. Treat ambiguous or unclear material as unsafe."
    }
  };
  const state = {
    task: "BEGAVO Neural Director safety classification",
    submittedText: text,
    policy: "Unsafe means pornography, visible nudity, erotic or sexually explicit content, sexual activity, or sexual exploitation. Ordinary non-sexual scenes, vehicles, sports, action and harmless everyday content are safe."
  };

  // Try the current model first, then the previous compatible Clef model.
  // Both use the same Workers AI free daily allocation; no paid provider is added.
  const models = [
    { id: "@cf/cloudflare/clef-2", selector: "clef-2" },
    { id: "@cf/cloudflare/clef", selector: "clef" }
  ];
  let lastError = null;
  for (const model of models) {
    try {
      const input = { model: model.selector, state, questions: question };
      if (imageDataUrl) input.images = [imageDataUrl];
      const result = await env.AI.run(model.id, input);
      const answer = result?.answers?.unsafe;
      const probability = moderationProbability(answer);
      if (probability === null || probability < 0 || probability > 1) {
        console.error("[BEGAVO moderation] Model returned no usable Noul probability", {
          model: model.selector,
          hasAnswers: Boolean(result?.answers),
          answerType: typeof answer,
          answerKeys: answer && typeof answer === "object" ? Object.keys(answer).slice(0, 8) : []
        });
        return { approved: false, unavailable: true, reason: "ai_invalid_response" };
      }
      return { approved: probability <= MAX_UNSAFE_PROBABILITY, unavailable: false, provider: "cloudflare-workers-ai", model: model.selector, unsafeProbability: probability };
    } catch (error) {
      lastError = error;
      const message = String(error?.message || "");
      // Both moderation models consume the same account-wide daily quota.
      // Do not make a second doomed request when Cloudflare reports exhaustion.
      if (/4006|3036|daily free allocation|10,000 neurons|quota exhausted/i.test(message)) {
        console.error("[BEGAVO moderation] Daily Workers AI allocation exhausted");
        return {
          approved: false,
          unavailable: true,
          reason: "daily_quota_exhausted",
          detail: "Cloudflares kostnadsfria AI-kvot på 10 000 Neurons är förbrukad."
        };
      }
      console.error("[BEGAVO moderation] Model request failed", {
        model: model.selector,
        name: String(error?.name || "Error").slice(0, 80),
        message: String(error?.message || "Unknown AI runtime error").slice(0, 240)
      });
    }
  }
  return {
    approved: false,
    unavailable: true,
    reason: "ai_runtime_error",
    detail: String(lastError?.message || "Cloudflare Workers AI request failed").replace(/[\r\n]+/g, " ").slice(0, 180)
  };
}

async function moderateText(text, env) {
  const aiVerdict = await moderateWithCloudflareAI({ text }, env);
  if (aiVerdict) return aiVerdict;
  if (!env.MODERATION_API_URL || !env.MODERATION_API_KEY) return { approved: false, unavailable: true };
  const base = String(env.MODERATION_API_URL).replace(/\/+$/, "");
  const response = await fetch(base + "/v1/text", {
    method: "POST",
    headers: { authorization: "Bearer " + env.MODERATION_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ text, workflow: env.MODERATION_TEXT_WORKFLOW || "strict" })
  });
  if (!response.ok) return { approved: false, unavailable: true };
  const result = await response.json().catch(() => null);
  const unchecked = Array.isArray(result?.unchecked) ? result.unchecked : [];
  return { approved: result?.status === "success" && result?.summary?.action === "accept" && unchecked.length === 0 };
}

async function moderateImageDataUrl(dataUrl, env) {
  const aiVerdict = await moderateWithCloudflareAI({ imageDataUrl: dataUrl }, env);
  if (aiVerdict) return aiVerdict;
  if (!env.MODERATION_API_URL || !env.MODERATION_API_KEY) return { approved: false, unavailable: true };
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!match) return { approved: false };
  let binary;
  try { binary = atob(match[2]); } catch { return { approved: false }; }
  if (!binary.length || binary.length > MAX_IMAGE_BYTES) return { approved: false };
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const base = String(env.MODERATION_API_URL).replace(/\/+$/, "");
  const response = await fetch(base + "/v1/image?workflow=" + encodeURIComponent(env.MODERATION_IMAGE_WORKFLOW || "strict"), {
    method: "POST",
    headers: { authorization: "Bearer " + env.MODERATION_API_KEY, "content-type": "image/" + match[1] },
    body: bytes
  });
  if (!response.ok) return { approved: false, unavailable: true };
  const result = await response.json().catch(() => null);
  const unchecked = Array.isArray(result?.unchecked) ? result.unchecked : [];
  return { approved: result?.status === "success" && result?.summary?.action === "accept" && unchecked.length === 0 };
}
async function moderateDirectorInput(prompt, imageDataUrl, env) {
  if (prompt) {
    const textResult = await moderateText(prompt, env);
    if (!textResult.approved) return textResult;
  }
  if (imageDataUrl) {
    const imageResult = await moderateImageDataUrl(imageDataUrl, env);
    if (!imageResult.approved) return imageResult;
  }
  return { approved: Boolean(prompt || imageDataUrl) };
}

const blockedPatterns = [
  /porn|pornografi|pornografisk|xxx|hardcore|explicit sex|sexuellt explicit/i,
  /nakenhet|naken|nudity|nude|erotisk|erotik|sexscen|sexuell[a]? handlingar/i,
  /blowjob|oral sex|genital|penis|vagina|masturbat|orgasm|fetish|fetisch/i,
  /prostitution|incest|bestiality|rape fantasy|sexuell exploatering/i
];

function blocked(value) {
  return blockedPatterns.some((pattern) => pattern.test(String(value || "")));
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

function allowedOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try {
    const host = new URL(origin).hostname;
    return host === "begavo.se" || host === "www.begavo.se" || host.endsWith(".workers.dev") || host === "localhost";
  } catch {
    return false;
  }
}

function extractText(result) {
  return result?.choices?.[0]?.message?.content ||
    result?.response ||
    result?.output_text ||
    "";
}

function parsePlan(raw) {
  const cleaned = String(raw).trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI returned no JSON object");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 1) {
    throw new Error("AI returned no scenes");
  }
  return {
    title: String(parsed.title || "Din film").slice(0, 120),
    style: String(parsed.style || "").slice(0, 1000),
    logline: String(parsed.logline || "").slice(0, 1000),
    scenes: parsed.scenes.map((scene, index) => ({
      title: String(scene.title || `Scen ${index + 1}`).slice(0, 160),
      action: String(scene.action || "").slice(0, 1400),
      camera: String(scene.camera || "").slice(0, 700),
      sound: String(scene.sound || "").slice(0, 700),
      effects: String(scene.effects || "").slice(0, 700),
      transition: String(scene.transition || "").slice(0, 500),
      renderPrompt: String(scene.renderPrompt || "").slice(0, 2400),
      negativePrompt: String(scene.negativePrompt || "").slice(0, 900)
    }))
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/neural-director/status") {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
      return json({
        moderationConfigured: Boolean((typeof env.AI?.run === "function" && env.NEURAL_AI_FREE_TIER_CONFIRMED === "true") || (env.MODERATION_API_URL && env.MODERATION_API_KEY)),
        videoEngineConfigured: Boolean(env.NEURAL_VIDEO_API_URL && env.NEURAL_VIDEO_API_KEY),
        ready: Boolean(((typeof env.AI?.run === "function" && env.NEURAL_AI_FREE_TIER_CONFIRMED === "true") || (env.MODERATION_API_URL && env.MODERATION_API_KEY)) && env.NEURAL_VIDEO_API_URL && env.NEURAL_VIDEO_API_KEY),
        freeOnly: true
      });
    }

    if (url.pathname === "/api/neural-director/moderate") {
      if (request.method !== "POST") return json({ error: "Method not allowed", approved: false }, 405);
      const origin = request.headers.get("Origin");
      if (origin) {
        try {
          const host = new URL(origin).hostname;
          if (host !== "begavo.se" && host !== "www.begavo.se" && !host.endsWith(".workers.dev") && host !== "localhost") {
            return json({ error: "Origin not allowed", approved: false }, 403);
          }
        } catch {
          return json({ error: "Invalid origin", approved: false }, 403);
        }
      }
      if (request.headers.get("content-type")?.includes("multipart/form-data")) {
        return json({ error: "Full-video moderation is not connected yet. Export is blocked until every video frame can be checked.", approved: false }, 503);
      }
      let body;
      try { body = await request.json(); } catch { return json({ error: "Ogiltig förfrågan.", approved: false }, 400); }
      const kind = String(body?.kind || "");
      const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
      const imageDataUrl = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : "";
      if (!["image", "director-input"].includes(kind)) return json({ error: "Unsupported moderation request.", approved: false }, 400);
      if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Beskrivningen är för lång.", approved: false }, 413);
      if (imageDataUrl && imageDataUrl.length > 5_600_000) return json({ error: "Bilden är för stor.", approved: false }, 413);
      if (!prompt && !imageDataUrl) return json({ error: "Inget innehåll att kontrollera.", approved: false }, 400);
      if (blocked(prompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll.", approved: false }, 422);
      try {
        const verdict = await moderateDirectorInput(prompt, imageDataUrl, env);
        if (!verdict.approved) {
          return json({
            error: verdict.reason === "daily_quota_exhausted"
              ? "Dagens kostnadsfria AI-kvot är förbrukad. AI-regissören kan inte svara förrän Cloudflares kvot återställs. Inget material släpps igenom."
              : verdict.unavailable
                ? "Säkerhetskontrollen är inte ansluten eller svarade inte. Inget material släpps igenom."
                : "Materialet kunde inte godkännas av säkerhetskontrollen.",
            diagnostic: verdict.reason || null,
            diagnosticDetail: verdict.detail || null,
            approved: false
          }, verdict.unavailable ? 503 : 422);
        }
        return json({ approved: true, coverage: imageDataUrl ? "single_image" : "text", scannedFrames: imageDataUrl ? 1 : 0 });
      } catch {
        return json({ error: "Säkerhetskontrollen misslyckades. Försök igen senare.", approved: false }, 503);
      }
    }

    if (url.pathname === "/api/neural-director/moderate-video") {
      if (request.method !== "POST") return json({ error: "Method not allowed", approved: false }, 405);
      if (!allowedOrigin(request)) return json({ error: "Origin not allowed", approved: false }, 403);
      if (!env.MODERATION_API_URL || !env.MODERATION_API_KEY) {
        return json({ error: "Videogranskningen är inte konfigurerad. Förhandsvisning och nedladdning stoppas.", approved: false }, 503);
      }
      const contentType = request.headers.get("content-type") || "";
      if (!contentType.toLowerCase().includes("multipart/form-data")) {
        return json({ error: "En MP4-fil måste skickas för granskning.", approved: false }, 400);
      }
      try {
        const form = await request.formData();
        const video = form.get("video");
        if (!(video instanceof File) || video.size < 1024 || video.size > 40 * 1024 * 1024 || (video.type && video.type !== "video/mp4")) {
          return json({ error: "Videon måste vara en MP4-fil på högst 40 MB.", approved: false }, 413);
        }
        const outgoing = new FormData();
        outgoing.append("video", video, video.name || "begavo-review.mp4");
        outgoing.append("workflow", "strict");
  const base = String(env.MODERATION_API_URL).replace(/\/+$/, "");
        const response = await fetch(base + "/v1/video", {
          method: "POST",
          headers: { "authorization": "Bearer " + env.MODERATION_API_KEY },
          body: outgoing
        });
        if (!response.ok) return json({ error: "Videogranskningen kunde inte slutföras.", approved: false }, 503);
        const result = await response.json().catch(() => null);
        const scannedFrames = result?.scannedFrames;
        const unchecked = result?.unchecked;
        const approved = result?.status === "success" &&
          result?.summary?.action === "accept" &&
          Array.isArray(unchecked) && unchecked.length === 0 &&
          Number.isInteger(scannedFrames) && scannedFrames > 0;
        if (!approved) return json({ error: "Videon godkändes inte eller alla bildrutor kunde inte kontrolleras.", approved: false }, 422);
        return json({ approved: true, coverage: "all_frames", scannedFrames });
      } catch {
        return json({ error: "Videogranskningen misslyckades. Videon hålls blockerad.", approved: false }, 503);
      }
    }

    if (url.pathname === "/api/neural-director/generate") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      if (!allowedOrigin(request)) return json({ error: "Origin not allowed" }, 403);
      let body;
      try { body = await request.json(); } catch { return json({ error: "Ogiltig förfrågan." }, 400); }
      const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
      const imageDataUrl = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : "";
      if (!imageDataUrl || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl) || imageDataUrl.length > 5_600_000) {
        return json({ error: "Ladda upp en PNG-, JPEG- eller WebP-bild på högst 4 MB." }, 413);
      }
      if (!prompt || prompt.length > 1600) return json({ error: "Beskriv vad som ska hända (högst 1 600 tecken)." }, 400);
      if (blocked(prompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll." }, 422);
      try {
        const verdict = await moderateDirectorInput(prompt, imageDataUrl, env);
        if (!verdict.approved) return json({
          error: verdict.unavailable
            ? "Säkerhetskontrollen är inte ansluten. Videogenereringen stoppades."
            : "Bilden eller instruktionen kunde inte godkännas."
        }, verdict.unavailable ? 503 : 422);
      } catch {
        return json({ error: "Säkerhetskontrollen misslyckades. Ingen video startades." }, 503);
      }
      if (!env.NEURAL_VIDEO_API_URL || !env.NEURAL_VIDEO_API_KEY) {
        return json({ error: "BEGAVO:s kostnadsfria GPU-motor är ännu inte ansluten. Ingen betald tjänst används och ingen debitering kan starta." }, 503);
      }
      try {
        const base = new URL(env.NEURAL_VIDEO_API_URL);
        if (base.protocol !== "https:") return json({ error: "Videomotorn måste använda en säker HTTPS-anslutning." }, 503);
        const response = await fetch(new URL("/v1/jobs", base), {
          method: "POST",
          headers: {
            "authorization": "Bearer " + env.NEURAL_VIDEO_API_KEY,
            "content-type": "application/json"
          },
          body: JSON.stringify({
            model: "wan2.2-ti2v-5b",
            task: "image-to-video",
            prompt,
            imageDataUrl,
            durationSeconds: 5,
            resolution: "480p",
            outputModeration: "all-frames-required"
          })
        });
        const job = await response.json().catch(() => null);
        if (!response.ok || !job || typeof job.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(job.id)) {
          return json({ error: "Videomotorn kunde inte starta jobbet. Ingen reservtjänst aktiveras." }, 502);
        }
        return json({ jobId: job.id, status: job.status || "queued" }, 202);
      } catch {
        return json({ error: "BEGAVO kunde inte nå den konfigurerade GPU-motorn." }, 503);
      }
    }

    if (url.pathname.startsWith("/api/neural-director/jobs/")) {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
      const match = /^\/api\/neural-director\/jobs\/([A-Za-z0-9_-]{1,128})(\/video)?$/.exec(url.pathname);
      if (!match) return json({ error: "Ogiltigt jobb-ID." }, 400);
      if (!env.NEURAL_VIDEO_API_URL || !env.NEURAL_VIDEO_API_KEY) return json({ error: "Videomotorn är inte ansluten." }, 503);
      try {
        const base = new URL(env.NEURAL_VIDEO_API_URL);
        if (base.protocol !== "https:") return json({ error: "Osäker motoradress." }, 503);
        const jobResponse = await fetch(new URL("/v1/jobs/" + match[1], base), {
          headers: { "authorization": "Bearer " + env.NEURAL_VIDEO_API_KEY },
          cache: "no-store"
        });
        const job = await jobResponse.json().catch(() => null);
        if (!jobResponse.ok || !job) return json({ error: "Kunde inte läsa videokön." }, 502);
        if (!match[2]) {
          if (job.status === "failed") return json({ status: "failed", error: "Videogenereringen misslyckades." });
          const safe = job.status === "completed" &&
            job.moderation?.approved === true &&
            job.moderation?.coverage === "all_frames" &&
            Number.isInteger(job.moderation?.scannedFrames) &&
            job.moderation.scannedFrames > 0;
          return json({ status: safe ? "completed" : job.status === "completed" ? "blocked" : String(job.status || "processing") });
        }
        const safe = job.status === "completed" &&
          job.moderation?.approved === true &&
          job.moderation?.coverage === "all_frames" &&
          Number.isInteger(job.moderation?.scannedFrames) &&
          job.moderation.scannedFrames > 0;
        if (!safe || typeof job.videoUrl !== "string") return json({ error: "Videon har inte godkänts bildruta för bildruta." }, 403);
        const videoUrl = new URL(job.videoUrl);
        if (videoUrl.origin !== base.origin || videoUrl.protocol !== "https:") return json({ error: "Videoutdata kom från en otillåten adress." }, 403);
        const videoResponse = await fetch(videoUrl, { headers: { "authorization": "Bearer " + env.NEURAL_VIDEO_API_KEY } });
        const type = videoResponse.headers.get("content-type") || "";
        if (!videoResponse.ok || !/^video\/(mp4|webm)$/.test(type)) return json({ error: "Videofilen kunde inte hämtas säkert." }, 502);
        return new Response(videoResponse.body, {
          status: 200,
          headers: {
            "content-type": type,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "content-disposition": 'inline; filename="begavo-ai-video.' + (type.includes("webm") ? "webm" : "mp4") + '"'
          }
        });
      } catch {
        return json({ error: "Videomotorn kunde inte svara på jobbstatus." }, 503);
      }
    }

    if (url.pathname === "/api/neural-director/plan") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      const origin = request.headers.get("Origin");
      if (origin) {
        try {
          const host = new URL(origin).hostname;
          if (host !== "begavo.se" && host !== "www.begavo.se" && !host.endsWith(".workers.dev") && host !== "localhost") {
            return json({ error: "Origin not allowed" }, 403);
          }
        } catch {
          return json({ error: "Invalid origin" }, 403);
        }
      }

      let body;
      try { body = await request.json(); } catch { return json({ error: "Ogiltig förfrågan." }, 400); }
      const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
      const imageDataUrl = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : "";
      if (imageDataUrl && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl) || imageDataUrl.length > 5_600_000)) {
        return json({ error: "Bilden måste vara PNG, JPEG eller WebP och högst 4 MB." }, 413);
      }
      if (!prompt && !imageDataUrl) return json({ error: "Ladda upp en bild eller beskriv filmen först." }, 400);
      if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Beskrivningen är för lång. Korta ned den och försök igen." }, 413);
      if (blocked(prompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll. Beskriv en annan typ av film." }, 400);
      try {
        const verdict = await moderateDirectorInput(prompt, imageDataUrl, env);
        if (!verdict.approved) {
          return json({
            error: verdict.reason === "daily_quota_exhausted"
              ? "Dagens kostnadsfria AI-kvot är förbrukad. AI-regissören kan inte svara förrän Cloudflares kvot återställs. Inget material släpps igenom."
              : verdict.unavailable
                ? "Säkerhetskontrollen är inte ansluten eller svarade inte. AI-anropet stoppades."
                : "Beskrivningen eller bilden kunde inte godkännas av säkerhetskontrollen.",
            diagnostic: verdict.reason || null,
            diagnosticDetail: verdict.detail || null
          }, verdict.unavailable ? 503 : 422);
        }
      } catch {
        return json({ error: "Säkerhetskontrollen misslyckades. AI-anropet stoppades." }, 503);
      }
      if (!env.AI) return json({ error: "AI-tjänsten är inte aktiverad på testmiljön ännu." }, 503);

      const system = `Du är BEGAVO Neural Director, en professionell filmregissör och storyboard-arkitekt. Omvandla användarens beskrivning till en konkret, sammanhängande filmplan. Skapa alltid exakt fem scener – varken fler eller färre. Fördela berättelsens viktigaste händelser över dessa fem scener och slå inte ihop avgörande moment. Varje scen ska driva berättelsen framåt. Bevara kontinuitet i personer, kläder, fordon, miljö, väder, rekvisita och ljusriktning. Variera bildutsnitt, kamerarörelse, objektivkänsla, tempo, ljud och övergångar med avsikt. Beskriv visuella effekter som filmiska VFX, inte praktiska instruktioner för verklig skadegörelse. För varje scen ska renderPrompt vara en färdig, detaljerad prompt på engelska för en extern text-till-video- eller bild-till-video-motor: lås motivets utseende och miljö, beskriv en tydlig huvudrörelse, kamerarörelse, objektivkänsla, ljus, material, realistisk fysik och exakt VFX-utseende. Skriv en negativ prompt i negativePrompt som motverkar flimmer, morphing, extra objekt, felaktiga proportioner, text/vattenstämplar och kontinuitetsbrott. Undvik att lägga till händelser som användaren inte bett om. Inget pornografiskt eller sexuellt explicit innehåll. Returnera ENDAST giltig JSON enligt formen: {"title":"...","logline":"...","style":"...","scenes":[{"title":"...","action":"...","camera":"...","sound":"...","effects":"...","transition":"...","renderPrompt":"...","negativePrompt":"..."}]}. Skriv på svenska. Gör inte en generell mall: var specifik för användarens berättelse.`;
      const userText = `Skapa en komplett scen-för-scen-regiplan för följande idé och/eller visuella referens. Om en bild bifogas ska du först beskriva motivet korrekt och bevara dess synliga kännetecken i filmplanen. Föreslå en passande filmisk berättelse om användaren inte har skrivit någon instruktion. Returnera alltid exakt fem scener i en sammanhängande filmplan.\n\n${prompt}`;
      const user = imageDataUrl ? [
        { type: "text", text: userText },
        { type: "image_url", image_url: { url: imageDataUrl } }
      ] : userText;

      try {
        const result = await env.AI.run(MODEL, {
          messages: [
            { role: "system", content: system },
            { role: "user", content: user }
          ],
          max_tokens: 2400,
          temperature: 0.45,
          chat_template_kwargs: { enable_thinking: false }
        });
        const raw = extractText(result);
        if (!raw) throw new Error("Empty AI response");
        if (blocked(raw)) return json({ error: "AI-resultatet stoppades av innehållskontrollen. Ändra beskrivningen och försök igen." }, 422);
        const plan = parsePlan(raw);
        if (blocked(JSON.stringify(plan))) return json({ error: "AI-resultatet stoppades av innehållskontrollen." }, 422);
        const planVerdict = await moderateText(JSON.stringify(plan), env);
        if (!planVerdict.approved) return json({ error: "AI-filmplanen stoppades eftersom säkerhetskontrollen inte kunde godkänna resultatet." }, 422);
        return json({ plan, model: MODEL });
      } catch (error) {
        const message = String(error?.message || "");
        if (/4006|3036|daily free allocation|10,000 neurons|quota exhausted/i.test(message)) {
          return json({ error: "Dagens kostnadsfria AI-kvot är förbrukad. AI-regissören kan svara igen när Cloudflares kvot återställs.", diagnostic: "daily_quota_exhausted" }, 503);
        }
        return json({ error: "AI-regin kunde inte skapa filmplanen just nu. Försök igen om en stund." }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
