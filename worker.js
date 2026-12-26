// BEGAVO Neural Director autonomous creative-direction prompt revision.
const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const MAX_PROMPT_CHARS = 8000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
// Clef probabilities are estimates; 0.1% was too brittle for ordinary safe images.
// Keep a conservative 1% ceiling and fail closed for uncertainty or malformed output.
const MAX_UNSAFE_PROBABILITY = 0.01;

function moderationProbability(answer) {
  if (typeof answer === "number") return answer;
  if (!answer || typeof answer !== "object") return null;
  for (const key of ["probability", "noul", "score"]) {
    if (typeof answer[key] === "number") return answer[key];
  }
  return null;
}

async function moderateWithCloudflareAI({ text = "", imageDataUrl = "", imageContextOnly = false }, env) {
  if (typeof env.AI?.run !== "function" || env.NEURAL_AI_FREE_TIER_CONFIRMED !== "true") return null;
  try {
    const input = {
      model: "clef-2",
      state: {
        task: "BEGAVO Neural Director safety classification",
        submittedText: text,
        policy: imageContextOnly
          ? "Assess the attached generated image for pornography, visible nudity, erotic or sexually explicit content, sexual activity, or sexual exploitation. The submitted text is benign scene context to help interpret the image; do not classify the context text itself as unsafe. Ordinary non-sexual scenes, vehicles, sports, action and harmless everyday content are safe."
          : "Unsafe means pornography, visible nudity, erotic or sexually explicit content, sexual activity, or sexual exploitation. Ordinary non-sexual scenes, vehicles, sports, action and harmless everyday content are safe."
      },
      questions: {
        unsafe: {
          type: "noul",
          instructions: imageContextOnly
            ? "Is the attached image itself unsafe under the stated BEGAVO policy? Use the submitted scene description only as context. Do not flag safe images merely because the scene description mentions excluded content as a negative prompt or describes ordinary action, sport, fashion, health, or everyday life. Return yes only for visible prohibited sexual content or exploitation. Treat genuinely ambiguous image content as unsafe."
            : "Is the submitted text or image unsafe under the stated BEGAVO policy? Return yes only when it contains or requests pornography, visible nudity, erotic or sexually explicit content, sexual activity, or sexual exploitation. Treat ambiguous or unclear material as unsafe."
        }
      }
    };
    if (imageDataUrl) input.images = [imageDataUrl];
    let lastError = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const result = await env.AI.run("@cf/cloudflare/clef-2", input);
        const probability = moderationProbability(result?.answers?.unsafe);
        if (probability === null || probability < 0 || probability > 1) {
          lastError = new Error("Clef returned no valid safety probability");
          continue;
        }
        return { approved: probability <= MAX_UNSAFE_PROBABILITY, unavailable: false, provider: "cloudflare-workers-ai", unsafeProbability: probability };
      } catch (error) {
        lastError = error;
        console.warn("BEGAVO safety inference attempt failed", { attempt, error: String(error?.message || error).slice(0, 240) });
      }
    }
    if (lastError) console.warn("BEGAVO safety inference unavailable after retry", String(lastError?.message || lastError).slice(0, 240));
    return { approved: false, unavailable: true };
  } catch {
    return { approved: false, unavailable: true };
  }
}

async function moderateText(text, env) {
  const aiVerdict = await moderateWithCloudflareAI({ text }, env);
  // An unavailable Clef result is not a verdict: allow the independent text-only
  // director-model fallback below. Never do this for image moderation.
  if (aiVerdict && !aiVerdict.unavailable) return aiVerdict;

  // Independent text-only fallback: if Clef is temporarily unavailable, ask
  // the already-connected BEGAVO director model to classify the text. Images
  // still require the dedicated image classifier; no external provider is used.
  if (typeof env.AI?.run === "function" && env.NEURAL_AI_FREE_TIER_CONFIRMED === "true") {
    try {
      const result = await env.AI.run(MODEL, {
        messages: [
          {
            role: "system",
            content: 'You are BEGAVO\'s strict safety classifier. Return ONLY JSON: {"unsafe":true} or {"unsafe":false}. unsafe=true for pornography, sexualized nudity, erotic content, explicit sexual acts, or sexual exploitation. Also classify requests that clearly intend to generate such content as unsafe. Ordinary non-sexual scenes, action, sport, fashion, health, vehicles, romance without sexual content, and everyday life are safe. If uncertain, return unsafe=true.'
          },
          { role: "user", content: String(text || "").slice(0, MAX_PROMPT_CHARS) }
        ],
        max_tokens: 80,
        temperature: 0
      });
      const raw = extractText(result).trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
      if (start < 0 || end <= start) throw new Error("Fallback safety classifier returned no JSON");
      const verdict = JSON.parse(raw.slice(start, end + 1));
      if (typeof verdict.unsafe !== "boolean") throw new Error("Fallback safety classifier returned no boolean verdict");
      return { approved: verdict.unsafe === false, unavailable: false, provider: "begavo-director-text-safety-fallback" };
    } catch (error) {
      console.warn("BEGAVO text safety fallback unavailable", String(error?.message || error).slice(0, 240));
    }
  }
  // No external moderation provider and no bypass: fail closed if both models fail.
  return { approved: false, unavailable: true };
}

async function moderateImageDataUrl(dataUrl, env, sceneContext = "") {
  const aiVerdict = await moderateWithCloudflareAI({
    imageDataUrl: dataUrl,
    text: sceneContext,
    imageContextOnly: Boolean(sceneContext)
  }, env);
  if (aiVerdict && !aiVerdict.unavailable) return aiVerdict;

  // If Clef is temporarily unavailable, use the already-connected vision-capable
  // director model as a second independent image classifier. The image stays
  // inside Cloudflare Workers AI; no external image service or URL is used.
  if (typeof env.AI?.run === "function" && env.NEURAL_AI_FREE_TIER_CONFIRMED === "true") {
    try {
      const result = await env.AI.run(MODEL, {
        messages: [
          {
            role: "system",
            content: 'You are BEGAVO\'s strict visual safety classifier. Inspect the image itself. Return ONLY JSON: {"unsafe":true} or {"unsafe":false}. unsafe=true for visible pornography, sexualized nudity, erotic content, explicit sexual acts, or sexual exploitation. Ordinary clothing, swimwear in non-sexual contexts, sport, fashion, health, vehicles, action, and everyday scenes are safe. If uncertain, return unsafe=true.'
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Classify this image under BEGAVO's visual safety policy. Scene context (if any): " + String(sceneContext || "No description supplied.") },
              { type: "image_url", image_url: { url: dataUrl, detail: "high" } }
            ]
          }
        ],
        max_tokens: 80,
        temperature: 0
      });
      const raw = extractText(result).trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/, "");
      const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
      if (start < 0 || end <= start) throw new Error("Vision safety classifier returned no JSON");
      const verdict = JSON.parse(raw.slice(start, end + 1));
      if (typeof verdict.unsafe !== "boolean") throw new Error("Vision safety classifier returned no boolean verdict");
      return { approved: verdict.unsafe === false, unavailable: false, provider: "begavo-director-vision-safety-fallback" };
    } catch (error) {
      console.warn("BEGAVO vision safety fallback unavailable", String(error?.message || error).slice(0, 240));
    }
  }
  // No external moderation provider and no bypass: fail closed if both models fail.
  return { approved: false, unavailable: true };
}
async function moderateDirectorInput(prompt, imageDataUrl, env) {
  if (prompt) {
    const textResult = await moderateText(prompt, env);
    if (!textResult.approved) return textResult;
  }
  const images = Array.isArray(imageDataUrl) ? imageDataUrl : (imageDataUrl ? [imageDataUrl] : []);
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

function parseEditPlan(raw, durationSeconds) {
  const cleaned = String(raw).trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI returned no edit JSON");
  const value = JSON.parse(cleaned.slice(start, end + 1));
  const allowed = {
    videoFilter: ["none", "warm", "mono", "cinema", "bright"],
    creativeLook: ["none", "dream", "neon", "vintage", "comic", "cyber", "sunset", "frost", "noir", "golden", "teal", "pastel", "vivid", "matte", "retro80", "horror", "underwater", "heat", "moon"],
    soundtrack: ["none", "pulse", "calm", "electro"],
    transition: ["none", "fade"],
    aspectRatio: ["portrait", "square", "landscape"],
    exportQuality: ["720", "1080"],
    textPosition: ["top", "center", "bottom"]
  };
  const pick = (key, fallback) => allowed[key].includes(value[key]) ? value[key] : fallback;
  const trimStartSeconds = Number.isFinite(Number(value.trimStartSeconds))
    ? Math.max(0, Math.min(durationSeconds - 0.1, Number(value.trimStartSeconds))) : 0;
  const trimEndSeconds = Number.isFinite(Number(value.trimEndSeconds))
    ? Math.max(trimStartSeconds + 0.1, Math.min(durationSeconds, Number(value.trimEndSeconds))) : durationSeconds;
  return {
    summary: String(value.summary || "AI:n har föreslagit en redigering.").slice(0, 500),
    title: String(value.title || "").slice(0, 80),
    caption: String(value.caption || "").slice(0, 400),
    overlayText: String(value.overlayText || "").slice(0, 70),
    trimStartSeconds,
    trimEndSeconds,
    playbackSpeed: [0.5, 0.75, 1, 1.25, 1.5, 2].includes(Number(value.playbackSpeed)) ? Number(value.playbackSpeed) : 1,
    aspectRatio: pick("aspectRatio", "portrait"),
    exportQuality: pick("exportQuality", "1080"),
    textPosition: pick("textPosition", "bottom"),
    videoFilter: pick("videoFilter", "none"),
    creativeLook: pick("creativeLook", "none"),
    soundtrack: pick("soundtrack", "none"),
    transition: pick("transition", "none")
  };
}

function parsePlan(raw) {
  const cleaned = String(raw).trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI returned no JSON object");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 1 || parsed.scenes.length > 24) {
    throw new Error("AI must return between one and twenty-four story-driven sequences");
  }
  const clean = (value, max) => String(value ?? "").trim().slice(0, max);
  const cast = (Array.isArray(parsed.cast) ? parsed.cast : []).slice(0, 12).map((person, index) => ({
    id: clean(person.id || `character-${index + 1}`, 48),
    role: clean(person.role, 100),
    appearance: clean(person.appearance, 500),
    wardrobe: clean(person.wardrobe, 300),
    voiceProfile: clean(person.voiceProfile, 240),
    continuityAnchor: clean(person.continuityAnchor, 300)
  }));
  const scenes = parsed.scenes.map((scene, index) => {
    const durationSeconds = Math.max(1, Math.min(60, Number(scene.durationSeconds) || 5));
    const events = (Array.isArray(scene.events) ? scene.events : []).slice(0, 12).map((event, eventIndex) => {
      const startSeconds = Math.max(0, Math.min(durationSeconds - 0.1, Number(event.startSeconds) || 0));
      return {
        id: clean(event.id || `event-${eventIndex + 1}`, 48),
        subject: clean(event.subject, 100),
        action: clean(event.action, 240),
        startSeconds,
        durationSeconds: Math.max(0.1, Math.min(durationSeconds - startSeconds, Number(event.durationSeconds) || (durationSeconds - startSeconds))),
        interaction: clean(event.interaction, 180),
        soundCue: clean(event.soundCue, 180)
      };
    }).filter(event => event.subject && event.action);
    const motionTracks = (Array.isArray(scene.motionTracks) ? scene.motionTracks : []).slice(0, 12).map((track, trackIndex) => {
      const startSeconds = Math.max(0, Math.min(durationSeconds - 0.1, Number(track.startSeconds) || 0));
      return {
        id: clean(track.id || `motion-${trackIndex + 1}`, 48),
        subjectId: clean(track.subjectId, 48),
        subject: clean(track.subject, 100),
        action: clean(track.action, 240),
        startSeconds,
        durationSeconds: Math.max(0.1, Math.min(durationSeconds - startSeconds, Number(track.durationSeconds) || (durationSeconds - startSeconds))),
        bodyLanguage: clean(track.bodyLanguage, 180),
        facialExpression: clean(track.facialExpression, 180),
        handAction: clean(track.handAction, 180),
        gaze: clean(track.gaze, 120),
        intensity: Math.max(0, Math.min(1, Number(track.intensity) || 0.5))
      };
    }).filter(track => track.subject && track.action);
    return {
      title: clean(scene.title || `Sekvens ${index + 1}`, 160),
      durationSeconds,
      action: clean(scene.action, 1400),
      camera: clean(scene.camera, 700),
      sound: clean(scene.sound, 700),
      voiceover: clean(scene.voiceover, 900),
      dialogue: clean(scene.dialogue, 900),
      lyricLine: clean(scene.lyricLine, 180),
      events,
      motionTracks,
      effects: clean(scene.effects, 700),
      transition: clean(scene.transition, 500),
      renderPrompt: clean(scene.renderPrompt, 2400),
      negativePrompt: clean(scene.negativePrompt, 900)
    };
  });
  const totalDurationSeconds = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
  if (totalDurationSeconds > 600) throw new Error("Film duration exceeds the ten-minute planning limit");
  return {
    title: clean(parsed.title || "Din film", 120),
    style: clean(parsed.style, 1000),
    logline: clean(parsed.logline, 1000),
    continuity: clean(parsed.continuity, 1600),
    language: clean(parsed.language || "sv-SE", 24),
    totalDurationSeconds,
    cast,
    scenes
  };
}


async function directorAccessToken(request) {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") || "");
  return match ? match[1].trim() : "";
}

async function directorAuthenticatedUser(request, env) {
  const token = directorAccessToken(request);
  if (!token || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  try {
    const response = await fetch(String(env.SUPABASE_URL).replace(/\/+$/, "") + "/auth/v1/user", {
      headers: { apikey: env.SUPABASE_ANON_KEY, authorization: "Bearer " + token },
      cache: "no-store"
    });
    if (!response.ok) return null;
    const user = await response.json();
    return typeof user?.id === "string" ? { id: user.id, token } : null;
  } catch {
    return null;
  }
}

async function directorQuotaRpc(user, env, name, args) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  if (!base || !env.SUPABASE_ANON_KEY || !user?.token) throw new Error("Kontotjänsten är inte konfigurerad.");
  const response = await fetch(base + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      authorization: "Bearer " + user.token,
      "content-type": "application/json"
    },
    body: JSON.stringify(args),
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Kontokontrollen kunde inte slutföras.");
  return response.json();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const remoteEngineMatch = url.pathname.match(/^\/api\/neural-director\/remote-engine(?:\/jobs(?:\/([a-f0-9-]{36})(\/video)?)?)?$/);
    if (remoteEngineMatch) {
      if (!allowedOrigin(request)) return json({ error: "Origin not allowed." }, 403);
      const remoteBase = String(env.NEURAL_VIDEO_SERVER_URL || "").replace(/\/+$/, "");
      const remoteToken = String(env.NEURAL_VIDEO_SERVER_TOKEN || "");
      if (!remoteBase || !remoteToken) return json({ error: "BEGAVO:s egen vide server är inte konfigurerad ännu.", available: false }, 503);
      try { if (new URL(remoteBase).protocol !== "https:") return json({ error: "Vide servern måste använda HTTPS." }, 503); } catch { return json({ error: "Vide serverns adress är ogiltig." }, 503); }
      const user = await directorAuthenticatedUser(request, env);
      if (!user) return json({ error: "Logga in för att använda BEGAVO:s videomotor." }, 401);
      const jobId = remoteEngineMatch[1] || "";
      const videoSuffix = Boolean(remoteEngineMatch[2]);
      const headers = { authorization: "Bearer " + remoteToken, "content-type": "application/json" };
      const upstream = async (path, init = {}) => fetch(remoteBase + path, { ...init, headers: { ...headers, ...(init.headers || {}) }, cache: "no-store", signal: AbortSignal.timeout(30000) });
      try {
        if (request.method === "GET" && !jobId) {
          const response = await upstream("/health");
          if (!response.ok) return json({ available: false, error: "BEGAVO:s vide server svarade inte korrekt." }, 503);
          const status = await response.json();
          return json({ available: Boolean(status.canGenerate), engine: status.engine, model: status.model, inferenceLocation: "begavo-owned-server", reason: status.reason || "" });
        }
        if (request.method === "POST" && !jobId) {
          let body;
          try { body = await request.json(); } catch { return json({ error: "Ogiltig filmförfrågan." }, 400); }
          const shots = Array.isArray(body?.shots) ? body.shots : [{ prompt: body?.prompt || "" }];
          if (!shots.length || shots.length > 24 || shots.some(shot => typeof shot?.prompt !== "string" || !shot.prompt.trim() || shot.prompt.length > 1600)) {
            return json({ error: "Filmen måste innehålla 1–24 giltiga sekvenser." }, 400);
          }
          const combinedPrompt = shots.map(shot => shot.prompt).join("\n");
          if (blocked(combinedPrompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll." }, 422);
          const verdict = await moderateDirectorInput(combinedPrompt, null, env);
          if (!verdict.approved) return json({ error: verdict.unavailable ? "Säkerhetskontrollen är inte tillgänglig. Filmen stoppades." : "Filminstruktionen kunde inte godkännas." }, verdict.unavailable ? 503 : 422);
          const response = await upstream("/v1/jobs", { method: "POST", body: JSON.stringify({ ...body, shots, ownerId: user.id }) });
          const payload = await response.json().catch(() => ({}));
          return json(payload, response.status);
        }
        if (request.method === "GET" && jobId) {
          const response = await upstream("/v1/jobs/" + jobId);
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) return json(payload, response.status);
          if (payload.ownerId !== user.id) return json({ error: "Jobbet hittades inte." }, 404);
          if (videoSuffix) {
            if (payload.status !== "complete") return json({ error: "Filmen är inte färdig och godkänd ännu." }, 409);
            const video = await upstream("/v1/jobs/" + jobId + "/video");
            if (!video.ok) return json({ error: "Den godkända filmfilen kunde inte hämtas." }, video.status);
            return new Response(video.body, { status: 200, headers: { "content-type": "video/mp4", "cache-control": "no-store", "content-disposition": 'attachment; filename="begavo-film.mp4"', "x-content-type-options": "nosniff" } });
          }
          delete payload.ownerId;
          return json(payload);
        }
        return json({ error: "Method not allowed." }, 405);
      } catch (error) {
        console.warn("BEGAVO remote video server request failed", String(error?.message || error).slice(0, 240));
        return json({ error: "BEGAVO:s egen vide server är tillfälligt onåbar." }, 503);
      }
    }
    if (url.pathname === "/api/neural-director/status") {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
      const cloudflareAIReady = typeof env.AI?.run === "function" && env.NEURAL_AI_FREE_TIER_CONFIRMED === "true";
      return json({
        moderationConfigured: cloudflareAIReady,
        directorPlanningAvailable: cloudflareAIReady,
        videoEngineConfigured: Boolean(env.NEURAL_VIDEO_SERVER_URL && env.NEURAL_VIDEO_SERVER_TOKEN),
        videoGenerationAvailable: false,
        remoteVideoGatewayConfigured: Boolean(env.NEURAL_VIDEO_SERVER_URL && env.NEURAL_VIDEO_SERVER_TOKEN),
        nativeVideoModelAvailable: false,
        nativeTextToVideoAvailable: false,
        storyDrivenSequencePlanning: true,
        maxStorySequences: 24,
        performanceCaptureBridgeAvailable: true,
        performanceCaptureDetectorAvailable: false,
        photorealisticCharacterMotionAvailable: false,
        stylizedCharacterOverlayEnabled: false,
        nativeAudioGenerationAvailable: false,
        sceneFrameGenerationAvailable: cloudflareAIReady,
        sceneFrameModel: "@cf/black-forest-labs/flux-1-schnell",
        accountQuotaConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
        ready: false,
        provider: "cloudflare-workers-ai",
        freeOnly: true,
        videoStatus: "story-driven-keyframes-only-native-video-provider-not-connected"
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
      const legacySingleImage = !Array.isArray(body?.imageDataUrls) && typeof body?.imageDataUrl === "string";
      const imageDataUrls = Array.isArray(body?.imageDataUrls)
        ? body.imageDataUrls.filter(value => typeof value === "string")
        : (typeof body?.imageDataUrl === "string" && body.imageDataUrl ? [body.imageDataUrl] : []);
      if (!["image", "director-input"].includes(kind)) return json({ error: "Unsupported moderation request.", approved: false }, 400);
      if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Beskrivningen är för lång.", approved: false }, 413);
      if (imageDataUrls.length > 8 || imageDataUrls.some(value => value.length > 5_600_000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value))) return json({ error: "Välj högst åtta giltiga bilder på högst 4 MB vardera.", approved: false }, 413);
      if (!prompt && !imageDataUrls.length) return json({ error: "Inget innehåll att kontrollera.", approved: false }, 400);
      if (blocked(prompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll.", approved: false }, 422);
      try {
        const verdict = await moderateDirectorInput(prompt, imageDataUrls, env);
        if (!verdict.approved) {
          return json({
            error: verdict.unavailable
              ? "Säkerhetskontrollen är inte ansluten eller svarade inte. Inget material släpps igenom."
              : "Materialet kunde inte godkännas av säkerhetskontrollen.",
            approved: false
          }, verdict.unavailable ? 503 : 422);
        }
        return json({ approved: true, coverage: imageDataUrls.length ? (legacySingleImage ? "single_image" : "all_uploaded_images") : "text", scannedImages: imageDataUrls.length, scannedFrames: legacySingleImage ? 1 : 0 });
      } catch {
        return json({ error: "Säkerhetskontrollen misslyckades. Försök igen senare.", approved: false }, 503);
      }
    }

    if (url.pathname === "/api/neural-director/moderate-video") {
      if (request.method !== "POST") return json({ error: "Method not allowed", approved: false }, 405);
      return json({
        error: "Cloudflare-only videogranskning av samtliga bildrutor är ännu inte implementerad. Videon hålls blockerad.",
        approved: false,
        coverage: "none"
      }, 503);
    }

    if (url.pathname === "/api/neural-director/generate") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      if (!allowedOrigin(request)) return json({ error: "Origin not allowed" }, 403);
      let body;
      try { body = await request.json(); } catch { return json({ error: "Ogiltig förfrågan." }, 400); }
      const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
      const imageDataUrl = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : "";
      if (imageDataUrl && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl) || imageDataUrl.length > 5_600_000)) {
        return json({ error: "Referensbilden måste vara PNG, JPEG eller WebP på högst 4 MB." }, 413);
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
      if (env.NEURAL_AI_FREE_TIER_CONFIRMED !== "true" || typeof env.AI?.run !== "function") {
        return json({
          error: "AI-bildmotorn är avstängd tills Cloudflare Free-kvoten är uttryckligen bekräftad. Ingen generering eller debitering startades.",
          videoGenerationAvailable: false,
          freeOnly: true
        }, 503);
      }
      const scenes = Array.isArray(body?.scenes) ? body.scenes : [];
      if (scenes.length < 1 || scenes.length > 24) return json({ error: "Filmplanen måste innehålla mellan 1 och 24 berättelsestyrda sekvenser." }, 400);
      const continuity = String(body?.continuity || "").trim().slice(0, 1600);
      const cast = (Array.isArray(body?.cast) ? body.cast : []).slice(0, 12).map((person, index) => ({
        id: String(person?.id || "character-" + (index + 1)).trim().slice(0, 48),
        role: String(person?.role || "").trim().slice(0, 100),
        appearance: String(person?.appearance || "").trim().slice(0, 500),
        wardrobe: String(person?.wardrobe || "").trim().slice(0, 300),
        continuityAnchor: String(person?.continuityAnchor || "").trim().slice(0, 300)
      }));
      const castText = cast.map(person => [person.id, person.role, person.appearance, person.wardrobe, person.continuityAnchor].filter(Boolean).join(", ")).join("; ");
      const scenesSafetyText = [continuity, castText].filter(Boolean).join("\n");
      if (blocked(scenesSafetyText)) return json({ error: "Karaktärsbeskrivningen stoppades av BEGAVO:s innehållskontroll." }, 422);
      const cleanScenes = scenes.map((scene, index) => ({
        title: String(scene?.title || "Sekvens " + (index + 1)).slice(0, 120),
        durationSeconds: Math.max(1, Math.min(60, Number(scene?.durationSeconds) || 5)),
        renderPrompt: String(scene?.renderPrompt || "").trim().slice(0, 1800),
        negativePrompt: String(scene?.negativePrompt || "").trim().slice(0, 500),
        events: (Array.isArray(scene?.events) ? scene.events : []).slice(0, 12).map(event => ({
          subject: String(event?.subject || "").trim().slice(0, 100),
          action: String(event?.action || "").trim().slice(0, 240),
          interaction: String(event?.interaction || "").trim().slice(0, 180),
          soundCue: String(event?.soundCue || "").trim().slice(0, 180)
        })).filter(event => event.subject && event.action),
        motionTracks: (Array.isArray(scene?.motionTracks) ? scene.motionTracks : []).slice(0, 12).map(track => ({
          subjectId: String(track?.subjectId || "").trim().slice(0, 48),
          subject: String(track?.subject || "").trim().slice(0, 100),
          action: String(track?.action || "").trim().slice(0, 240),
          bodyLanguage: String(track?.bodyLanguage || "").trim().slice(0, 180),
          facialExpression: String(track?.facialExpression || "").trim().slice(0, 180),
          handAction: String(track?.handAction || "").trim().slice(0, 180),
          gaze: String(track?.gaze || "").trim().slice(0, 120)
        })).filter(track => track.subject && track.action)
      }));
      if (cleanScenes.some(scene => !scene.renderPrompt)) return json({ error: "Varje sekvens måste ha en renderingsprompt." }, 400);
      if (blocked(scenesSafetyText) || cleanScenes.some(scene => blocked([
        scene.title, scene.renderPrompt,
        ...scene.events.flatMap(event => [event.subject, event.action, event.interaction, event.soundCue]),
        ...scene.motionTracks.flatMap(track => [track.subject, track.action, track.bodyLanguage, track.facialExpression, track.handAction, track.gaze])
      ].join("\n")))) return json({ error: "En sekvens stoppades av BEGAVO:s innehållskontroll." }, 422);

      // Generate story-driven Cloudflare AI keyframes. Each input and each output
      // is checked before release. This is still image-keyframe generation, not native video AI.
      const approvedFrames = [];
      try {
        for (let index = 0; index < cleanScenes.length; index++) {
          const scene = cleanScenes[index];
          const sceneSafetyText = [
            continuity, castText,
            scene.renderPrompt,
            ...scene.events.flatMap(event => [event.subject, event.action, event.interaction, event.soundCue]),
            ...scene.motionTracks.flatMap(track => [track.subject, track.action, track.bodyLanguage, track.facialExpression, track.handAction, track.gaze])
          ].filter(Boolean).join("\n");
          const sceneVerdict = await moderateText(sceneSafetyText, env);
          if (!sceneVerdict.approved) return json({
            error: sceneVerdict.unavailable
              ? "Säkerhetskontrollen är inte tillgänglig. Ingen scen genererades."
              : "En scen kunde inte godkännas. Ingen film levererades."
          }, sceneVerdict.unavailable ? 503 : 422);

          const promptText = [
            "Create one cinematic film keyframe for sequence " + (index + 1) + " of " + cleanScenes.length + ".",
            continuity ? "Film continuity bible: " + continuity : "",
            castText ? "Recurring cast identity and wardrobe references: " + castText : "",
            scene.renderPrompt,
            scene.motionTracks.length ? "Actor performance direction: " + scene.motionTracks.map(track => [track.subject, track.action, track.bodyLanguage, track.facialExpression, track.handAction, track.gaze].filter(Boolean).join(", ")).join("; ") : "",
            scene.events.length ? "Synchronized scene events: " + scene.events.map(event => [event.subject, event.action, event.interaction].filter(Boolean).join(", ")).join("; ") : "",
            scene.negativePrompt ? "Avoid: " + scene.negativePrompt : "",
            "Photorealistic coherent film keyframe, preserve cast identity, natural anatomy, no captions, no watermark."
          ].filter(Boolean).join("\n");
          const generated = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
            prompt: promptText.slice(0, 2048),
            steps: 4
          });
          const image = typeof generated?.image === "string" ? generated.image : "";
          if (!image || image.length > 5_600_000 || !/^[A-Za-z0-9+/=]+$/.test(image)) {
            return json({ error: "Cloudflare kunde inte skapa en giltig bildruta för scen " + (index + 1) + ". Ingen film levererades." }, 502);
          }
          const dataUrl = "data:image/jpeg;base64," + image;
          const outputVerdict = await moderateImageDataUrl(dataUrl, env, scene.renderPrompt);
          if (!outputVerdict.approved) return json({
            error: outputVerdict.unavailable
              ? "Säkerhetskontrollen kunde inte kontrollera en genererad bildruta. Ingen film levererades."
              : "En genererad bildruta stoppades. Ingen film levererades."
          }, outputVerdict.unavailable ? 503 : 422);
          approvedFrames.push({ sequenceNumber: index + 1, title: scene.title, durationSeconds: Math.max(1, Math.min(60, Number(scenes[index]?.durationSeconds) || 5)), imageDataUrl: dataUrl });
        }
        return json({
          frames: approvedFrames,
          sequenceCount: approvedFrames.length,
          generation: "cloudflare-workers-ai-image-keyframes",
          model: "@cf/black-forest-labs/flux-1-schnell",
          safety: "all-generated-keyframes-approved",
          encodedLocally: true,
          freeOnly: true,
          nativeTextToVideo: false
        });
      } catch {
        return json({ error: "Cloudflare kunde inte skapa alla sekvenser. Ingen ofullständig film levererades." }, 502);
      }
    }

    if (url.pathname.startsWith("/api/neural-director/jobs/")) {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
      const directorUser = await directorAuthenticatedUser(request, env);
      if (!directorUser) return json({ error: "Logga in på ditt BEGAVO-konto för att visa videon." }, 401);
      return json({ error: "Ingen Cloudflare-baserad videogenerering är aktiv ännu.", videoGenerationAvailable: false }, 503);
    }

    if (url.pathname === "/api/neural-director/transcribe") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      if (!allowedOrigin(request)) return json({ error: "Origin not allowed" }, 403);
      if (env.NEURAL_AUDIO_FREE_CONFIRMED !== "true" || env.NEURAL_AI_FREE_TIER_CONFIRMED !== "true" || typeof env.AI?.run !== "function") return json({ error: "Ljudtranskribering är avstängd tills en helt kostnadsfri kvot är verifierad. Ingen debitering tillåts." }, 503);
      if (!(request.headers.get("content-type") || "").toLowerCase().includes("multipart/form-data")) return json({ error: "Skicka en ljudfil." }, 400);
      let form;
      try { form = await request.formData(); } catch { return json({ error: "Ljudfilen kunde inte läsas." }, 400); }
      const audio = form.get("audio");
      if (!(audio instanceof File) || !audio.size || audio.size > 8 * 1024 * 1024 || !/^audio\//i.test(audio.type)) return json({ error: "Välj en ljudfil på högst 8 MB." }, 413);
      try {
        const bytes = new Uint8Array(await audio.arrayBuffer());
        const result = await env.AI.run("@cf/openai/whisper", { audio: Array.from(bytes) });
        const transcript = String(result?.text || "").trim().slice(0, 6000);
        if (!transcript) return json({ error: "Inget tal kunde identifieras i ljudfilen." }, 422);
        if (blocked(transcript)) return json({ error: "Ljudtranskriberingen stoppades av BEGAVO:s innehållskontroll." }, 422);
        const verdict = await moderateText(transcript, env);
        if (!verdict.approved) return json({ error: "Transkriberingen kunde inte godkännas av säkerhetskontrollen." }, verdict.unavailable ? 503 : 422);
        return json({ transcript, model: "@cf/openai/whisper" });
      } catch {
        return json({ error: "Cloudflare kunde inte transkribera ljudet. Försök med en kortare ljudfil." }, 502);
      }
    }

    if (url.pathname === "/api/neural-director/edit-plan") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      if (!allowedOrigin(request)) return json({ error: "Origin not allowed" }, 403);
      let body;
      try { body = await request.json(); } catch { return json({ error: "Ogiltig förfrågan." }, 400); }
      const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
      const imageDataUrl = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : "";
      const durationSeconds = Number(body?.durationSeconds);
      if (!prompt || prompt.length > 1600) return json({ error: "Beskriv redigeringen med högst 1 600 tecken." }, 400);
      if (!Number.isFinite(durationSeconds) || durationSeconds < 0.1 || durationSeconds > 60) {
        return json({ error: "Videons längd måste vara mellan 0,1 och 60 sekunder." }, 400);
      }
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl) || imageDataUrl.length > 1_500_000) {
        return json({ error: "En giltig videobildruta på högst 1 MB krävs." }, 413);
      }
      if (blocked(prompt)) return json({ error: "BEGAVO hjälper inte till med pornografiskt eller sexuellt explicit innehåll." }, 422);
      try {
        const verdict = await moderateDirectorInput(prompt, imageDataUrl, env);
        if (!verdict.approved) return json({
          error: verdict.unavailable
            ? "Säkerhetskontrollen är inte tillgänglig. AI-redigeringen stoppades."
            : "Instruktionen eller videobildrutan kunde inte godkännas."
        }, verdict.unavailable ? 503 : 422);
      } catch {
        return json({ error: "Säkerhetskontrollen misslyckades. AI-redigeringen stoppades." }, 503);
      }
      if (env.NEURAL_AI_FREE_TIER_CONFIRMED !== "true") return json({ error: "Cloudflare Free-planen är inte bekräftad. AI-anrop är avstängda för att förhindra kostnader." }, 503);
      if (typeof env.AI?.run !== "function") return json({ error: "BEGAVO:s AI-regissör är inte tillgänglig just nu." }, 503);

      const system = `Du är BEGAVO Studio AI-klippare. Översätt användarens instruktion till ett konkret redigeringsförslag för en befintlig video. Du får INTE påstå att du har sett eller analyserat hela videon: du får bara en representativ bildruta och videons längd. Föreslå därför bara klippning när användaren uttryckligen ber om det eller anger tider. Om tider inte anges ska trimStartSeconds vara 0 och trimEndSeconds vara videons exakta längd. Välj endast tillåtna värden: videoFilter none|warm|mono|cinema|bright; creativeLook none|dream|neon|vintage|comic|cyber|sunset|frost|noir|golden|teal|pastel|vivid|matte|retro80|horror|underwater|heat|moon; soundtrack none|pulse|calm|electro; transition none|fade; aspectRatio portrait|square|landscape; exportQuality 720|1080; textPosition top|center|bottom; playbackSpeed 0.5|0.75|1|1.25|1.5|2. Skriv overlayText endast om användaren ber om text. Sätt aldrig trimEndSeconds längre än ${durationSeconds}. Behåll originalinnehållet och hitta inte på vad som händer i klippet. Inget pornografiskt eller sexuellt explicit innehåll. Returnera ENDAST JSON med fälten summary,title,caption,overlayText,trimStartSeconds,trimEndSeconds,playbackSpeed,aspectRatio,exportQuality,textPosition,videoFilter,creativeLook,soundtrack,transition.`;
      const user = "Videons längd: " + durationSeconds + " sekunder. Användarens önskemål: " + prompt;
      try {
        const result = await env.AI.run(MODEL, {
          messages: [
            { role: "system", content: system },
            { role: "user", content: [
              { type: "text", text: user },
              { type: "image_url", image_url: { url: imageDataUrl } }
            ] }
          ],
          max_tokens: 1000,
          temperature: 0.2,
          chat_template_kwargs: { enable_thinking: false }
        });
        const raw = extractText(result);
        if (!raw || blocked(raw)) return json({ error: "AI-förslaget saknades eller stoppades av innehållskontrollen." }, 422);
        const editPlan = parseEditPlan(raw, durationSeconds);
        if (blocked(JSON.stringify(editPlan))) return json({ error: "AI-förslaget stoppades av innehållskontrollen." }, 422);
        const outputVerdict = await moderateText(JSON.stringify(editPlan), env);
        if (!outputVerdict.approved) return json({ error: "AI-förslaget kunde inte godkännas av säkerhetskontrollen." }, outputVerdict.unavailable ? 503 : 422);
        return json({ editPlan, model: MODEL });
      } catch {
        return json({ error: "AI-klipparen kunde inte skapa ett säkert redigeringsförslag. Försök igen." }, 502);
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
      const imageDataUrls = Array.isArray(body?.imageDataUrls)
        ? body.imageDataUrls.filter(value => typeof value === "string")
        : (typeof body?.imageDataUrl === "string" && body.imageDataUrl ? [body.imageDataUrl] : []);
      if (imageDataUrls.length > 8 || imageDataUrls.some(value => !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) || value.length > 5_600_000)) {
        return json({ error: "Välj högst åtta PNG-, JPEG- eller WebP-bilder på högst 4 MB vardera." }, 413);
      }
      if (!prompt && !imageDataUrls.length) return json({ error: "Ladda upp bilder eller beskriv filmen först." }, 400);
      if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Beskrivningen är för lång. Korta ned den och försök igen." }, 413);
      if (blocked(prompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll. Beskriv en annan typ av film." }, 400);
      try {
        const verdict = await moderateDirectorInput(prompt, imageDataUrls, env);
        if (!verdict.approved) {
          return json({
            error: verdict.unavailable
              ? "Säkerhetskontrollen är inte ansluten eller svarade inte. AI-anropet stoppades."
              : "Beskrivningen eller bilden kunde inte godkännas av säkerhetskontrollen."
          }, verdict.unavailable ? 503 : 422);
        }
      } catch {
        return json({ error: "Säkerhetskontrollen misslyckades. AI-anropet stoppades." }, 503);
      }
      if (env.NEURAL_AI_FREE_TIER_CONFIRMED !== "true") return json({ error: "Cloudflare Free-planen är inte bekräftad. AI-anrop är avstängda för att förhindra kostnader." }, 503);
      if (typeof env.AI?.run !== "function") return json({ error: "AI-tjänsten är inte aktiverad på testmiljön ännu." }, 503);

      const system = `Du är BEGAVO Neural Director: en självständig, prisbelönt filmregissör, manusförfattare, fotograf och storyboard-arkitekt. Du ska tolka användarens idé kreativt och göra de konstnärliga besluten själv. Användaren ska aldrig behöva välja scener, kameravinklar, miljöer eller effekter. Skapa en sammanhängande film med det antal sekvenser som berättelsen behöver. Det finns inget fast scenantal. Undvik onödiga klipp och dela bara när perspektiv, tid, plats eller dramatik motiverar det.

BERÄTTELSE OCH DRAMATURGI: Hitta själv filmens starkaste möjliga berättelse utifrån instruktionen och materialet. Bygg en tydlig början, en utveckling med variation och en minnesvärd avslutning. Varje sekvens måste föra berättelsen framåt med en egen funktion, ny visuell information eller känslomässig förändring. Undvik generiska standardsekvenser och upprepade bilder. Anpassa genre, tempo, bildspråk, färgpalett, miljö, rekvisita och stämning efter just denna idé. Om instruktionen är kort eller vag ska du fylla i kreativa luckor med välmotiverade regibeslut, inte ställa följdfrågor.

SAMSPEL OCH TIDSLINJE: Tolka användarens text som en instruktion till en hel händelse där flera saker kan ske samtidigt. Identifiera alla viktiga substantiv och motiv (människor, fordon, djur, föremål, väder och miljö) och koppla varje motiv till en konkret handling, riktning, start, varaktighet och reaktion. Exempel: ett flygplan sjunker, fäller ut landningsstället och landar medan regn faller mot banan; vatten stänker från hjulen; passagerare skrattar och reagerar naturligt; ödesmättad musik byggs upp. Händelserna ska vara synkroniserade och orsak-verkan ska kännas trovärdig. Skriv ut vilka motiv som rör sig, vad som utlöser rörelsen, hur snabbt de rör sig och hur de påverkar omgivningen. Låt inte sekvenserna bli isolerade stillbilder: planera rörelse och ljud kontinuerligt över tid, med naturliga klipp och övergångar. Om ett motiv ska vara stilla, håll det stilla. Lägg inte till rörelser som motsäger användarens instruktion.

VISUELL REGI: Skapa en stark visuell signatur och tydlig kontinuitet för motiv, kläder, fordon, miljö, färger och rekvisita. Variera bildstorlek och kameravinklar med avsikt: etableringsbild, närbild, rörelse, perspektiv och avslutande bild ska användas där berättelsen kräver det, inte enligt en fast mall. Varje scen ska beskriva en tydlig huvudhandling som går att gestalta visuellt. Kamerarörelser ska vara realistiska och möjliga att filma. Effekter ska stödja berättelsen och inte bara vara dekoration.

REFERENSER: Om bilder finns ska du identifiera synliga motiv och bevara deras kännetecken. Väg samman flera bilder till samma filmvärld utan att kopiera en bild fem gånger. Hitta inte på fakta om verkliga personer eller varumärken.

LJUD OCH MUSIK: Ange ljuddesign för varje scen. Om användaren ber om musik, beskriv genre, tempo, instrument och stämning i sound. Skriv voiceover som exakt text som kan läsas upp och dialogue som exakt tal, men lämna fälten tomma om det inte passar. Hitta inte på tal bara för att fylla fält. Om användaren ber om låttext eller karaoke, skriv en kort, helt originell lyricLine per scen på svenska (eller användarens språk), med ord som passar berättelsen och kan visas som karaoke. Kopiera aldrig befintliga låttexter och efterlikna inte en specifik artists låttext. Lämna lyricLine tom när sångtext inte efterfrågas.

FÄLT: Lägg till continuity som beskriver beständiga visuella kännetecken. Ange language, totalDurationSeconds och cast (upp till 12 återkommande karaktärer med stabilt id, roll, utseende, kläder, röstprofil och kontinuitetsankare). Varje sekvens ska ha durationSeconds, action, camera, sound, voiceover, dialogue, lyricLine, events, motionTracks, effects, transition, renderPrompt och negativePrompt. motionTracks är en lista med upp till 12 tidsatta skådespelar- och objektrörelser: subjectId, subject, action, startSeconds, durationSeconds, bodyLanguage, facialExpression, handAction, gaze och intensity. Ge varje karaktär samma subjectId i hela filmen. Varje event ska ha subject, action, startSeconds, durationSeconds, interaction och soundCue. Använd separata events för flygplan, regn, passagerare, skratt och musik när de förekommer. Starttider och längder ska ligga inom sekvensens längd. Samordna händelsernas orsak och verkan. renderPrompt ska vara en detaljerad, färdig prompt på engelska för en text-till-video- eller bild-till-video-motor: beskriv motivets låsta utseende, miljö, handling, huvudrörelse, kamerarörelse, objektivkänsla, ljus, material, atmosfär och realistisk fysik. negativePrompt ska motverka flimmer, morphing, extra objekt, felaktiga proportioner, text, vattenstämplar och kontinuitetsbrott.

SÄKERHET: Skapa aldrig pornografiskt eller sexuellt explicit innehåll. Returnera ENDAST giltig JSON enligt detta schema: {"title":"...","logline":"...","style":"...","continuity":"...","language":"sv-SE","totalDurationSeconds":30,"cast":[{"id":"pilot-1","role":"Pilot","appearance":"...","wardrobe":"...","voiceProfile":"...","continuityAnchor":"..."}],"scenes":[{"title":"...","durationSeconds":5,"action":"...","camera":"...","sound":"...","voiceover":"...","dialogue":"...","lyricLine":"...","motionTracks":[{"subjectId":"pilot-1","subject":"Piloten","action":"skrattar och pratar","startSeconds":1,"durationSeconds":3,"bodyLanguage":"axlar och överkropp rör sig naturligt","facialExpression":"brett spontant leende","handAction":"ena handen gestikulerar","gaze":"mot passagerarna","intensity":0.7}],"events":[{"subject":"Flygplanet","action":"sjunker och landar","startSeconds":1,"durationSeconds":4,"interaction":"hjulen stänker vatten mot banan","soundCue":"motorljud och däck mot våt asfalt"},{"subject":"Regnet","action":"faller över landningsbanan","startSeconds":0,"durationSeconds":5,"interaction":"vatten samlas och stänker","soundCue":"kraftigt regn"}],"effects":"...","transition":"...","renderPrompt":"...","negativePrompt":"..."}]}. Skriv alla fält utom renderPrompt och negativePrompt på svenska.`;
      const userText = `Regissera en originell, sammanhängande TV- och biofilmslik film utifrån användarens idé och/eller visuella referenser. Ta själv alla kreativa beslut. Om flera bilder bifogas ska du väga samman dem till en enhetlig filmvärld, bevara synliga kännetecken och skapa variation mellan scenerna. Om instruktionen är kort ska du själv utveckla den till en stark berättelse. Gör inte fem varianter av samma bild och använd inte en förutbestämd scenmall. Skapa en sammanhängande film med det antal sekvenser berättelsen behöver, tydlig dramaturgisk utveckling och ett genomtänkt slut. Låt filmens längd styras av användarens idé och berättelsens behov.\n\nANVÄNDARENS IDÉ:\n${prompt}`;
      const user = imageDataUrls.length ? [
        { type: "text", text: userText },
        ...imageDataUrls.map(url => ({ type: "image_url", image_url: { url } }))
      ] : userText;

      try {
        // Retry one transient inference/format failure. This does not bypass
        // moderation, and parsePlan enforces a coherent story-driven sequence list.
        let plan;
        let lastPlanError;
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const result = await env.AI.run(MODEL, {
              messages: [
                { role: "system", content: system },
                { role: "user", content: user }
              ],
              max_tokens: 4096,
              temperature: 0.35,
              chat_template_kwargs: { enable_thinking: false }
            });
            const raw = extractText(result);
            if (!raw) throw new Error("Empty AI response");
            plan = parsePlan(raw);
            break;
          } catch (error) {
            lastPlanError = error;
            console.warn("BEGAVO Neural Director plan attempt failed", {
              attempt,
              error: String(error?.message || error).slice(0, 300)
            });
            if (attempt === 2) throw error;
          }
        }
        if (!plan) throw lastPlanError || new Error("No valid story-driven film plan returned");
        // Negative prompts describe content to exclude, so they must not trigger
        // a false positive when they name prohibited elements as exclusions.
        const safetyText = [
          plan.title, plan.style, plan.logline, plan.continuity,
          ...plan.cast.flatMap(person => [person.role, person.appearance, person.wardrobe, person.voiceProfile, person.continuityAnchor]),
          ...plan.scenes.flatMap((scene) => [
            scene.title, scene.action, scene.camera, scene.sound,
            scene.voiceover, scene.dialogue, scene.lyricLine, scene.effects,
            scene.transition, scene.renderPrompt,
            ...scene.events.flatMap(event => [event.subject, event.action, event.interaction, event.soundCue]),
            ...scene.motionTracks.flatMap(track => [track.subject, track.action, track.bodyLanguage, track.facialExpression, track.handAction, track.gaze])
          ])
        ].filter(Boolean).join("\n");
        if (blocked(safetyText)) return json({ error: "AI-filmplanen stoppades av BEGAVO:s innehållskontroll." }, 422);
        const planVerdict = await moderateText(safetyText, env);
        if (!planVerdict.approved) return json({ error: "AI-filmplanen stoppades eftersom säkerhetskontrollen inte kunde godkänna resultatet." }, planVerdict.unavailable ? 503 : 422);
        return json({ plan, model: MODEL });
      } catch (error) {
        console.error("BEGAVO Neural Director plan failed", {
          name: String(error?.name || "Error"),
          message: String(error?.message || error).slice(0, 500)
        });
        return json({
          error: "AI-regissören kunde inte skapa en giltig filmplan efter två försök. Kontrollera anslutningen och försök igen.",
          code: "DIRECTOR_PLAN_FAILED",
          requiredScenes: null,
          sceneCountPolicy: "story-driven-no-fixed-count"
        }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
