/**
 * BEGAVO Video API — private development foundation.
 *
 * This endpoint is deliberately disabled by default. Do not deploy or enable
 * billable video providers until BEGAVO has an explicitly approved free/paid
 * operating model and provider credentials.
 *
 * Required bindings/secrets when activated:
 *   AI                  Cloudflare Workers AI binding
 *   BEGAVO_VIDEO_TOKEN  long random secret shared only by the trusted backend
 *   BEGAVO_VIDEO_ENABLED = "true"
 *   BEGAVO_VIDEO_MODEL  explicit allow-listed model id
 *
 * Routes:
 *   POST /v1/video/generate
 */
const ALLOWED_MODELS = new Set([
  "xai/grok-imagine-video",
  "vidu/q3-turbo",
]);
const ALLOWED_ORIGINS = new Set([
  "https://begavo.se",
  "https://www.begavo.se",
]);

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": origin || "https://begavo.se",
      "vary": "Origin",
      "x-content-type-options": "nosniff",
    },
  });
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return json({ error: "origin_not_allowed" }, 403, "https://begavo.se");
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": origin || "https://begavo.se",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "authorization, content-type",
          "access-control-max-age": "600",
          "vary": "Origin",
        },
      });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/v1/video/generate" || request.method !== "POST") {
      return json({ error: "not_found" }, 404, origin);
    }

    // Hard off-switch: no model calls and no provider charges by default.
    if (env.BEGAVO_VIDEO_ENABLED !== "true") {
      return json({ error: "video_generation_not_enabled" }, 503, origin);
    }

    const expectedToken = env.BEGAVO_VIDEO_TOKEN;
    const suppliedToken = (request.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "");
    if (!expectedToken || !constantTimeEqual(suppliedToken, expectedToken)) {
      return json({ error: "unauthorized" }, 401, origin);
    }

    if (!env.AI || !ALLOWED_MODELS.has(env.BEGAVO_VIDEO_MODEL)) {
      return json({ error: "video_provider_not_configured" }, 503, origin);
    }

    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return json({ error: "content_type_must_be_json" }, 415, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400, origin);
    }

    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const duration = Number(body?.duration ?? 5);
    const aspectRatio = body?.aspect_ratio ?? "9:16";
    const resolution = body?.resolution ?? "480p";

    if (prompt.length < 8 || prompt.length > 3000) {
      return json({ error: "prompt_length_must_be_8_to_3000_characters" }, 400, origin);
    }
    if (!Number.isInteger(duration) || duration < 1 || duration > 15) {
      return json({ error: "duration_must_be_1_to_15_seconds" }, 400, origin);
    }
    if (!["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3"].includes(aspectRatio)) {
      return json({ error: "unsupported_aspect_ratio" }, 400, origin);
    }
    if (!["480p", "720p"].includes(resolution)) {
      return json({ error: "unsupported_resolution" }, 400, origin);
    }

    try {
      const result = await env.AI.run(env.BEGAVO_VIDEO_MODEL, {
        prompt,
        duration,
        aspect_ratio: aspectRatio,
        resolution,
      });
      const videoUrl = result?.result?.video || result?.video;
      if (!videoUrl || typeof videoUrl !== "string" || !/^https:\/\//i.test(videoUrl)) {
        return json({ error: "provider_returned_no_video" }, 502, origin);
      }
      return json({
        state: result?.state || "Completed",
        video: videoUrl,
        duration,
        aspect_ratio: aspectRatio,
        resolution,
      }, 200, origin);
    } catch {
      // Do not return provider internals, credentials, or submitted prompts in errors.
      return json({ error: "video_generation_failed" }, 502, origin);
    }
  },
};
