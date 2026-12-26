/**
 * BEGAVO Video API — fail-closed, cost-safe development stub.
 *
 * No model provider, AI binding, GPU worker, storage, queue, or paid API is
 * called by this file. Generation is intentionally unavailable.
 * Do not add a provider call without a separate cost/security review.
 */
const ALLOWED_ORIGINS = new Set([
  "https://begavo.se",
  "https://www.begavo.se",
]);

function json(data, status, origin) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex, nofollow",
    "referrer-policy": "no-referrer",
    "vary": "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["access-control-allow-origin"] = origin;
  }
  return new Response(JSON.stringify(data), { status, headers });
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return json({ error: "origin_not_allowed" }, 403, "");
    }

    if (request.method === "OPTIONS") {
      if (!origin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "600",
          "vary": "Origin",
        },
      });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/v1/video/generate" || request.method !== "POST") {
      return json({ error: "not_found" }, 404, origin);
    }

    // Permanent fail-closed stub until a separately approved free setup exists.
    // No request body is parsed and no external service is contacted.
    return json({
      error: "video_generation_disabled",
      message: "BEGAVO video generation is not enabled yet.",
    }, 503, origin);
  },
};
