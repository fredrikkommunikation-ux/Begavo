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

async function moderateWithCloudflareAI({ text = "", imageDataUrl = "" }, env) {
  if (typeof env.AI?.run !== "function" || env.NEURAL_AI_FREE_TIER_CONFIRMED !== "true") return null;
  try {
    const input = {
      model: "clef-2",
      state: {
        task: "BEGAVO Neural Director safety classification",
        submittedText: text,
        policy: "Unsafe means pornography, visible nudity, erotic or sexually explicit content, sexual activity, or sexual exploitation. Ordinary non-sexual scenes, vehicles, sports, action and harmless everyday content are safe."
      },
      questions: {
        unsafe: {
          type: "noul",
          instructions: "Is the submitted text or image unsafe under the stated BEGAVO policy? Return yes only when it contains or requests pornography, visible nudity, erotic or sexually explicit content, sexual activity, or sexual exploitation. Treat ambiguous or unclear material as unsafe."
        }
      }
    };
    if (imageDataUrl) input.images = [imageDataUrl];
    const result = await env.AI.run("@cf/cloudflare/clef-2", input);
    const probability = moderationProbability(result?.answers?.unsafe);
    if (probability === null || probability < 0 || probability > 1) return { approved: false, unavailable: true };
    return { approved: probability <= MAX_UNSAFE_PROBABILITY, unavailable: false, provider: "cloudflare-workers-ai", unsafeProbability: probability };
  } catch {
    return { approved: false, unavailable: true };
  }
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
  if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 1) {
    throw new Error("AI returned no scenes");
  }
  if (parsed.scenes.length > 12) throw new Error("AI returned too many scenes");
  const clean = (value, max) => String(value ?? "").trim().slice(0, max);
  return {
    title: clean(parsed.title || "Din film", 120),
    style: clean(parsed.style, 1000),
    logline: clean(parsed.logline, 1000),
    continuity: clean(parsed.continuity, 1600),
    language: clean(parsed.language || "sv-SE", 24),
    totalDurationSeconds: Math.max(3, Math.min(120, Number(parsed.totalDurationSeconds) || 30)),
    scenes: parsed.scenes.map((scene, index) => ({
      title: clean(scene.title || `Scen ${index + 1}`, 160),
      durationSeconds: Math.max(1, Math.min(20, Number(scene.durationSeconds) || 5)),
      action: clean(scene.action, 1400),
      camera: clean(scene.camera, 700),
      sound: clean(scene.sound, 700),
      voiceover: clean(scene.voiceover, 900),
      dialogue: clean(scene.dialogue, 900),
      effects: clean(scene.effects, 700),
      transition: clean(scene.transition, 500),
      renderPrompt: clean(scene.renderPrompt, 2400),
      negativePrompt: clean(scene.negativePrompt, 900)
    }))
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
    if (url.pathname === "/api/neural-director/status") {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
      return json({
        moderationConfigured: Boolean((typeof env.AI?.run === "function" && env.NEURAL_AI_FREE_TIER_CONFIRMED === "true") || (env.MODERATION_API_URL && env.MODERATION_API_KEY)),
        videoEngineConfigured: Boolean(env.NEURAL_VIDEO_API_URL && env.NEURAL_VIDEO_API_KEY),
        accountQuotaConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
        ready: Boolean(((typeof env.AI?.run === "function" && env.NEURAL_AI_FREE_TIER_CONFIRMED === "true") || (env.MODERATION_API_URL && env.MODERATION_API_KEY)) && env.NEURAL_VIDEO_API_URL && env.NEURAL_VIDEO_API_KEY && env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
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
            error: verdict.unavailable
              ? "Säkerhetskontrollen är inte ansluten eller svarade inte. Inget material släpps igenom."
              : "Materialet kunde inte godkännas av säkerhetskontrollen.",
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
      const directorUser = await directorAuthenticatedUser(request, env);
      if (!directorUser) return json({ error: "Logga in på ditt BEGAVO-konto för att skapa video." }, 401);
      if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: "Kontoskyddet är inte konfigurerat. Videogenerering är låst." }, 503);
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
      const publicJobId = crypto.randomUUID();
      try {
        const reservation = await directorQuotaRpc(directorUser, env, "neural_director_reserve_job", { p_job_id: publicJobId });
        if (reservation?.allowed !== true) return json({ error: "Du har använt dagens två gratisvideor. Försök igen i morgon.", remaining: 0 }, 429);
      } catch {
        return json({ error: "Ditt videokonto kunde inte kontrolleras. Ingen video startades." }, 503);
      }
      try {
        const base = new URL(env.NEURAL_VIDEO_API_URL);
        if (base.protocol !== "https:") { await directorQuotaRpc(directorUser, env, "neural_director_release_job", { p_job_id: publicJobId }).catch(() => null); return json({ error: "Videomotorn måste använda en säker HTTPS-anslutning." }, 503); }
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
          await directorQuotaRpc(directorUser, env, "neural_director_release_job", { p_job_id: publicJobId }).catch(() => null);
          return json({ error: "Videomotorn kunde inte starta jobbet. Ingen reservtjänst aktiveras." }, 502);
        }
        const stored = await directorQuotaRpc(directorUser, env, "neural_director_set_provider_job", { p_job_id: publicJobId, p_provider_job_id: job.id });
        if (stored !== true) { await directorQuotaRpc(directorUser, env, "neural_director_release_job", { p_job_id: publicJobId }).catch(() => null); return json({ error: "Videokontot kunde inte spara jobbet säkert." }, 503); }
        return json({ jobId: publicJobId, status: job.status || "queued" }, 202);
      } catch {
        await directorQuotaRpc(directorUser, env, "neural_director_release_job", { p_job_id: publicJobId }).catch(() => null);
        return json({ error: "BEGAVO kunde inte nå den konfigurerade GPU-motorn." }, 503);
      }
    }

    if (url.pathname.startsWith("/api/neural-director/jobs/")) {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
      const match = /^\/api\/neural-director\/jobs\/([A-Za-z0-9_-]{1,128})(\/video)?$/.exec(url.pathname);
      if (!match) return json({ error: "Ogiltigt jobb-ID." }, 400);
      const directorUser = await directorAuthenticatedUser(request, env);
      if (!directorUser) return json({ error: "Logga in för att öppna dina videor." }, 401);
      if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: "Kontoskyddet är inte konfigurerat." }, 503);
      if (!env.NEURAL_VIDEO_API_URL || !env.NEURAL_VIDEO_API_KEY) return json({ error: "Videomotorn är inte ansluten." }, 503);
      let providerJobId;
      try { providerJobId = await directorQuotaRpc(directorUser, env, "neural_director_get_provider_job", { p_job_id: match[1] }); }
      catch { return json({ error: "Videokontrollen misslyckades." }, 503); }
      if (typeof providerJobId !== "string" || !providerJobId) return json({ error: "Videon hittades inte på ditt konto." }, 404);
      try {
        const base = new URL(env.NEURAL_VIDEO_API_URL);
        if (base.protocol !== "https:") return json({ error: "Osäker motoradress." }, 503);
        const jobResponse = await fetch(new URL("/v1/jobs/" + providerJobId, base), { headers: { authorization: "Bearer " + env.NEURAL_VIDEO_API_KEY }, cache: "no-store" });
        const job = await jobResponse.json().catch(() => null);
        if (!jobResponse.ok || !job) return json({ error: "Kunde inte läsa videokön." }, 502);
        if (!match[2]) {
          if (job.status === "failed") return json({ status: "failed", error: "Videogenereringen misslyckades." });
          const safe = job.status === "completed" && job.moderation?.approved === true && job.moderation?.coverage === "all_frames" && Number.isInteger(job.moderation?.scannedFrames) && job.moderation.scannedFrames > 0;
          return json({ status: safe ? "completed" : job.status === "completed" ? "blocked" : String(job.status || "processing") });
        }
        const safe = job.status === "completed" && job.moderation?.approved === true && job.moderation?.coverage === "all_frames" && Number.isInteger(job.moderation?.scannedFrames) && job.moderation.scannedFrames > 0;
        if (!safe || typeof job.videoUrl !== "string") return json({ error: "Videon har inte godkänts bildruta för bildruta." }, 403);
        const videoUrl = new URL(job.videoUrl);
        if (videoUrl.origin !== base.origin || videoUrl.protocol !== "https:") return json({ error: "Videoutdata kom från en otillåten adress." }, 403);
        const videoResponse = await fetch(videoUrl, { headers: { authorization: "Bearer " + env.NEURAL_VIDEO_API_KEY } });
        const type = videoResponse.headers.get("content-type") || "";
        if (!videoResponse.ok || !/^video\/(mp4|webm)$/.test(type)) return json({ error: "Videofilen kunde inte hämtas säkert." }, 502);
        return new Response(videoResponse.body, { status: 200, headers: { "content-type": type, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-disposition": 'inline; filename="begavo-ai-video.' + (type.includes("webm") ? "webm" : "mp4") + '"' } });
      } catch { return json({ error: "Videomotorn kunde inte svara på jobbstatus." }, 503); }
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

      const system = `Du är BEGAVO Neural Director, en professionell filmregissör och storyboard-arkitekt. Skapa en sammanhängande filmplan för valfri tillåten berättelse, produkt, plats, person, djur eller objekt. Om en referensbild finns ska synliga kännetecken bevaras. Bestäm antal scener efter berättelsen (1–12), aldrig ett fast standardantal. Lägg till continuity som beskriver motivets beständiga utseende, färger, miljö och rekvisita. Ange language och totalDurationSeconds. Varje scen ska ha durationSeconds, action, camera, sound, voiceover (exakt berättarrösttext som ska läsas upp, tom sträng om ingen berättarröst önskas), dialogue (tal från motiv/karaktär, tom sträng om inget), effects, transition. För varje scen ska renderPrompt vara en färdig, detaljerad prompt på engelska för en extern text-till-video- eller bild-till-video-motor: lås motivets utseende och miljö, beskriv en tydlig huvudrörelse, kamerarörelse, objektivkänsla, ljus, material och realistisk fysik. Skriv negativePrompt mot flimmer, morphing, extra objekt, felaktiga proportioner, text/vattenstämplar och kontinuitetsbrott. Skapa inte tal/berättarröst om det inte passar användarens önskemål. Hitta inte på fakta om verkliga personer eller varumärken. Inget pornografiskt eller sexuellt explicit innehåll. Returnera ENDAST giltig JSON: {"title":"...","logline":"...","style":"...","continuity":"...","language":"sv-SE","totalDurationSeconds":30,"scenes":[{"title":"...","durationSeconds":5,"action":"...","camera":"...","sound":"...","voiceover":"...","dialogue":"...","effects":"...","transition":"...","renderPrompt":"...","negativePrompt":"..."}]}. Skriv övriga fält på svenska. Gör planen specifik för användarens instruktion och referens.`;
      const userText = `Skapa en komplett scen-för-scen-regiplan för följande idé och/eller visuella referens. Om en bild bifogas ska du först beskriva motivet korrekt och bevara dess synliga kännetecken i filmplanen. Föreslå en passande filmisk berättelse om användaren inte har skrivit någon instruktion. Välj antal scener efter berättelsens verkliga händelser och dramaturgi.\n\n${prompt}`;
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
        return json({ error: "AI-regin kunde inte skapa filmplanen just nu. Försök igen om en stund." }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
