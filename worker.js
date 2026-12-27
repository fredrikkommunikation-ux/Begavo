const GROQ_MODEL = "qwen/qwen3.8-27b";
const MAX_PROMPT_CHARS = 8000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
// Clef probabilities are estimates; 0.1% was too brittle for ordinary safe images.
// Keep a conservative 1% ceiling and fail closed for uncertainty or malformed output.
const MAX_UNSAFE_PROBABILITY = 0.01;

async function moderateWithGroqFallback({ text = "", imageDataUrl = "" }, env) {
  if (!env.GROQ_API_KEY) return { approved: false, unavailable: true, reason: "groq_safety_fallback_key_missing" };
  const policy = "You are BEGAVO's strict sexual-content safety classifier. Inspect the supplied text and/or image only for pornographic or sexually explicit content, explicit sexual acts, erotic nudity, or sexualized content involving minors. Return JSON only: {\\"decision\\":\\"safe\\"}, {\\"decision\\":\\"unsafe\\"}, or {\\"decision\\":\\"uncertain\\"}. Choose safe only when clearly non-sexual. Choose unsafe for any explicit sexual content or sexualized minor. Choose uncertain if ambiguous, incomplete, or you cannot reliably inspect the content. Never describe the content.";
  const userContent = [];
  if (text) userContent.push({ type: "text", text: "Classify this user text:\\n" + text });
  if (imageDataUrl) userContent.push({ type: "image_url", image_url: { url: imageDataUrl } });
  if (!userContent.length) return { approved: false, unavailable: true, reason: "moderation_input_missing" };
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: "Bearer " + env.GROQ_API_KEY,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: policy },
          { role: "user", content: userContent.length === 1 && userContent[0].type === "text" ? userContent[0].text : userContent }
        ],
        max_completion_tokens: 120,
        temperature: 0,
        response_format: { type: "json_object" }
      })
    });
    if (!response.ok) {
      console.error("[BEGAVO moderation] Groq safety fallback returned HTTP", response.status);
      return { approved: false, unavailable: true, reason: "groq_safety_fallback_http_" + response.status };
    }
    const result = await response.json();
    const raw = result?.choices?.[0]?.message?.content || "";
    let parsed;
    try { parsed = JSON.parse(String(raw).trim()); } catch {
      return { approved: false, unavailable: true, reason: "groq_safety_fallback_invalid_response" };
    }
    const decision = String(parsed?.decision || "").toLowerCase();
    if (!["safe", "unsafe", "uncertain"].includes(decision)) {
      return { approved: false, unavailable: true, reason: "groq_safety_fallback_invalid_decision" };
    }
    return {
      approved: decision === "safe",
      unavailable: decision === "uncertain",
      provider: "groq-safety-fallback",
      model: GROQ_MODEL,
      reason: decision === "unsafe" ? "sexual_content_detected" : decision === "uncertain" ? "safety_review_uncertain" : null
    };
  } catch (error) {
    console.error("[BEGAVO moderation] Groq safety fallback failed", String(error?.message || error).slice(0, 180));
    return { approved: false, unavailable: true, reason: "groq_safety_fallback_network_error" };
  }
}

async function moderateWithOpenAI({ text = "", imageDataUrl = "" }, env) {
  if (!env.OPENAI_API_KEY) return { approved: false, unavailable: true, reason: "openai_moderation_key_missing" };
  const input = [];
  if (text) input.push({ type: "text", text });
  if (imageDataUrl) input.push({ type: "image_url", image_url: { url: imageDataUrl } });
  if (!input.length) return { approved: false, unavailable: true, reason: "moderation_input_missing" };
  try {
    const response = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: {
        authorization: "Bearer " + env.OPENAI_API_KEY,
        "content-type": "application/json"
      },
      body: JSON.stringify({ model: "omni-moderation-latest", input })
    });
    if (!response.ok) {
      console.error("[BEGAVO moderation] OpenAI moderation returned HTTP", response.status);
      if (response.status === 429) return moderateWithGroqFallback({ text, imageDataUrl }, env);
      return { approved: false, unavailable: true, reason: "openai_moderation_http_" + response.status };
    }
    const result = await response.json();
    const classification = result?.results?.[0];
    const categories = classification?.categories;
    if (!categories || typeof categories !== "object" ||
        typeof categories.sexual !== "boolean" ||
        typeof categories["sexual/minors"] !== "boolean") {
      return { approved: false, unavailable: true, reason: "openai_moderation_invalid_response" };
    }
    const unsafe = categories.sexual || categories["sexual/minors"];
    return {
      approved: !unsafe,
      unavailable: false,
      provider: "openai-moderation",
      model: "omni-moderation-latest",
      reason: unsafe ? "sexual_content_detected" : null
    };
  } catch (error) {
    console.error("[BEGAVO moderation] OpenAI request failed", String(error?.message || error).slice(0, 180));
    return { approved: false, unavailable: true, reason: "openai_moderation_network_error" };
  }
}

async function moderateText(text, env) {
  return moderateWithOpenAI({ text }, env);
}

async function moderateImageDataUrl(dataUrl, env) {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!match) return { approved: false, unavailable: false, reason: "invalid_image" };
  let binary;
  try { binary = atob(match[2]); } catch { return { approved: false, unavailable: false, reason: "invalid_image_encoding" }; }
  if (!binary.length || binary.length > MAX_IMAGE_BYTES) return { approved: false, unavailable: false, reason: "image_too_large" };
  return moderateWithOpenAI({ imageDataUrl: dataUrl }, env);
}

async function moderateDirectorInput(prompt, imageDataUrl, env, imageDataUrls = []) {
  if (prompt) {
    const textResult = await moderateText(prompt, env);
    if (!textResult.approved) return textResult;
  }
  const images = [...(Array.isArray(imageDataUrls) ? imageDataUrls : []), ...(imageDataUrl ? [imageDataUrl] : [])];
  if (images.length > 8) return { approved: false, unavailable: false, reason: "too_many_images" };
  for (const image of images) {
    const imageResult = await moderateImageDataUrl(image, env);
    if (!imageResult.approved) return imageResult;
  }
  return { approved: Boolean(prompt || images.length) };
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
        moderationConfigured: Boolean(env.OPENAI_API_KEY),
        directorConfigured: Boolean(env.GROQ_API_KEY),
        videoEngineConfigured: Boolean(env.NEURAL_VIDEO_API_URL && env.NEURAL_VIDEO_API_KEY),
        ready: Boolean(env.OPENAI_API_KEY && env.GROQ_API_KEY),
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
      const imageDataUrls = Array.isArray(body?.imageDataUrls) ? body.imageDataUrls.filter(value => typeof value === "string") : [];
      if (!["image", "director-input"].includes(kind)) return json({ error: "Unsupported moderation request.", approved: false }, 400);
      if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Beskrivningen är för lång.", approved: false }, 413);
      if (imageDataUrl && imageDataUrl.length > 5_600_000) return json({ error: "Bilden är för stor.", approved: false }, 413);
      if (imageDataUrls.length > 8 || imageDataUrls.some(value => value.length > 5_600_000)) return json({ error: "För många eller för stora bilder.", approved: false }, 413);
      if (!prompt && !imageDataUrl && !imageDataUrls.length) return json({ error: "Inget innehåll att kontrollera.", approved: false }, 400);
      if (blocked(prompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll.", approved: false }, 422);
      try {
        const verdict = await moderateDirectorInput(prompt, imageDataUrl, env, imageDataUrls);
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
        return json({ approved: true, coverage: (imageDataUrl || imageDataUrls.length) ? "all_images" : "text", scannedFrames: imageDataUrls.length + (imageDataUrl ? 1 : 0) });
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
      const imageDataUrls = Array.isArray(body?.imageDataUrls) ? body.imageDataUrls.filter(value => typeof value === "string") : [];
      const images = [...imageDataUrls, ...(imageDataUrl ? [imageDataUrl] : [])];
      if (images.length > 8 || images.some(value => !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) || value.length > 5_600_000)) {
        return json({ error: "Välj högst åtta PNG-, JPEG- eller WebP-bilder på högst 4 MB styck." }, 413);
      }
      if (!prompt && !images.length) return json({ error: "Ladda upp en bild eller beskriv filmen först." }, 400);
      if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Beskrivningen är för lång. Korta ned den och försök igen." }, 413);
      if (blocked(prompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll. Beskriv en annan typ av film." }, 400);
      try {
        const verdict = await moderateDirectorInput(prompt, "", env, images);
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
      if (!env.GROQ_API_KEY) return json({ error: "Groq AI-regi är inte konfigurerad. Lägg till GROQ_API_KEY som skyddad Worker-hemlighet." }, 503);

      const system = `Du är BEGAVO Neural Director, en professionell filmregissör och storyboard-arkitekt. Omvandla användarens beskrivning till en konkret, sammanhängande filmplan. Skapa alltid exakt fem scener – varken fler eller färre. Fördela berättelsens viktigaste händelser över dessa fem scener och slå inte ihop avgörande moment. Varje scen ska driva berättelsen framåt. Bevara kontinuitet i personer, kläder, fordon, miljö, väder, rekvisita och ljusriktning. Variera bildutsnitt, kamerarörelse, objektivkänsla, tempo, ljud och övergångar med avsikt. Beskriv visuella effekter som filmiska VFX, inte praktiska instruktioner för verklig skadegörelse. För varje scen ska renderPrompt vara en färdig, detaljerad prompt på engelska för en extern text-till-video- eller bild-till-video-motor: lås motivets utseende och miljö, beskriv en tydlig huvudrörelse, kamerarörelse, objektivkänsla, ljus, material, realistisk fysik och exakt VFX-utseende. Skriv en negativ prompt i negativePrompt som motverkar flimmer, morphing, extra objekt, felaktiga proportioner, text/vattenstämplar och kontinuitetsbrott. Undvik att lägga till händelser som användaren inte bett om. Inget pornografiskt eller sexuellt explicit innehåll. Returnera ENDAST giltig JSON enligt formen: {"title":"...","logline":"...","style":"...","scenes":[{"title":"...","action":"...","camera":"...","sound":"...","effects":"...","transition":"...","renderPrompt":"...","negativePrompt":"..."}]}. Skriv på svenska. Gör inte en generell mall: var specifik för användarens berättelse.`;
      const userText = `Skapa en komplett scen-för-scen-regiplan för följande idé och/eller visuella referens. Om en bild bifogas ska du först beskriva motivet korrekt och bevara dess synliga kännetecken i filmplanen. Föreslå en passande filmisk berättelse om användaren inte har skrivit någon instruktion. Returnera alltid exakt fem scener i en sammanhängande filmplan.\n\n${prompt}`;
      const user = images.length ? [
        { type: "text", text: userText },
        ...images.map(url => ({ type: "image_url", image_url: { url } }))
      ] : userText;

      try {
        const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            authorization: "Bearer " + env.GROQ_API_KEY,
            "content-type": "application/json"
          },
          body: JSON.stringify({
            model: GROQ_MODEL,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user }
            ],
            max_completion_tokens: 3000,
            temperature: 0.45,
            response_format: { type: "json_object" }
          })
        });
        if (!groqResponse.ok) {
          const providerError = await groqResponse.text().catch(() => "");
          console.error("[BEGAVO Neural Director] Groq returned HTTP", groqResponse.status, providerError.slice(0, 240));
          if (groqResponse.status === 401 || groqResponse.status === 403) {
            return json({ error: "Groq-nyckeln saknas eller är ogiltig. Kontrollera Worker-hemligheten GROQ_API_KEY." }, 503);
          }
          if (groqResponse.status === 429) {
            return json({ error: "Groqs kostnadsfria dags- eller minutgräns är nådd. Försök igen senare. Ingen betald reservtjänst startas." }, 503);
          }
          throw new Error("Groq API HTTP " + groqResponse.status);
        }
        const result = await groqResponse.json();
        const raw = extractText(result);
        if (!raw) throw new Error("Empty AI response");
        if (blocked(raw)) return json({ error: "AI-resultatet stoppades av innehållskontrollen. Ändra beskrivningen och försök igen." }, 422);
        const plan = parsePlan(raw);
        if (blocked(JSON.stringify(plan))) return json({ error: "AI-resultatet stoppades av innehållskontrollen." }, 422);
        const planVerdict = await moderateText(JSON.stringify(plan), env);
        if (!planVerdict.approved) return json({ error: "AI-filmplanen stoppades eftersom säkerhetskontrollen inte kunde godkänna resultatet." }, 422);
        return json({ plan, model: GROQ_MODEL });
      } catch (error) {
        const message = String(error?.message || "");
        if (/429|rate.?limit|quota/i.test(message)) {
          return json({ error: "Groqs kostnadsfria gräns är nådd. Försök igen senare. Ingen betald reservtjänst startas.", diagnostic: "groq_free_limit" }, 503);
        }
        return json({ error: "AI-regin kunde inte skapa filmplanen just nu. Försök igen om en stund." }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
