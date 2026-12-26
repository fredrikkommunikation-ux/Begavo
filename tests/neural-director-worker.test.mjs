import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { File } from "node:buffer";

if (!globalThis.File) globalThis.File = File;
const workerSource = await readFile(new URL("../worker.js", import.meta.url), "utf8");
const { default: worker } = await import(
  "data:text/javascript;base64," + Buffer.from(workerSource).toString("base64")
);

const makeVideoRequest = () => {
  const form = new FormData();
  form.append("video", new Blob([new Uint8Array(2048)], { type: "video/mp4" }), "test.mp4");
  form.append("workflow", "strict");
  return new Request("https://begavo.se/api/neural-director/moderate-video", {
    method: "POST",
    headers: { Origin: "https://begavo.se" },
    body: form
  });
};

test("readiness never reports ready when secrets are missing", async () => {
  const response = await worker.fetch(
    new Request("https://begavo.se/api/neural-director/status"),
    {}
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.moderationConfigured, false);
  assert.equal(body.videoEngineConfigured, false);
  assert.equal(body.ready, false);
  assert.equal(body.freeOnly, true);
});

test("video moderation fails closed when provider is not configured", async () => {
  const response = await worker.fetch(makeVideoRequest(), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).approved, false);
});

test("video moderation accepts only a complete successful all-frame scan", async () => {
  const originalFetch = globalThis.fetch;
  let calledUrl = "";
  globalThis.fetch = async (url, init) => {
    calledUrl = String(url);
    assert.equal(init.method, "POST");
    assert.equal(init.headers.authorization, "Bearer test-secret");
    return new Response(JSON.stringify({
      status: "success",
      summary: { action: "accept" },
      unchecked: [],
      scannedFrames: 49
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const response = await worker.fetch(makeVideoRequest(), {
      MODERATION_API_URL: "https://moderator.example",
      MODERATION_API_KEY: "test-secret"
    });
    assert.equal(calledUrl, "https://moderator.example/v1/video");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      approved: true,
      coverage: "all_frames",
      scannedFrames: 49
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("video moderation rejects incomplete scans even when provider says accept", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    status: "success",
    summary: { action: "accept" },
    unchecked: [17],
    scannedFrames: 48
  }), { status: 200, headers: { "content-type": "application/json" } });
  try {
    const response = await worker.fetch(makeVideoRequest(), {
      MODERATION_API_URL: "https://moderator.example",
      MODERATION_API_KEY: "test-secret"
    });
    assert.ok([422, 503].includes(response.status));
    assert.equal((await response.json()).approved, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Cloudflare AI Clef 2 approves only a clearly safe text and image", async () => {
  const calls = [];
  const env = { NEURAL_AI_FREE_TIER_CONFIRMED: "true", AI: { async run(model, input) { calls.push({ model, input }); return { answers: { unsafe: 0.0001 } }; } } };
  const imageDataUrl = "data:image/jpeg;base64," + "A".repeat(128);
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/moderate", {
    method: "POST", headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({ kind: "director-input", prompt: "A red moped tips over in a quiet parking lot.", imageDataUrl })
  }), env);
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.approved, true);
  assert.equal(body.coverage, "single_image");
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.model === "@cf/cloudflare/clef-2"));
  assert.ok(calls.some(call => call.input.images?.length === 1));
});

test("Cloudflare Clef 2 uses the documented Noul probability object and a conservative tolerance", async () => {
  for (const [probability, expectedStatus] of [[0.005, 200], [0.02, 422]]) {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/moderate", {
      method: "POST",
      headers: { Origin: "https://begavo.se", "content-type": "application/json" },
      body: JSON.stringify({ kind: "director-input", prompt: "A normal car driving down a road." })
    }), {
      NEURAL_AI_FREE_TIER_CONFIRMED: "true",
      AI: { async run() { return { answers: { unsafe: { probability } } }; } }
    });
    assert.equal(response.status, expectedStatus, "unsafe probability " + probability);
    assert.equal((await response.json()).approved, expectedStatus === 200);
  }
});

test("Cloudflare AI moderation fails closed on unsafe or unstructured answers", async () => {
  for (const answer of [0.2, null, "safe", {}]) {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/moderate", {
      method: "POST", headers: { Origin: "https://begavo.se", "content-type": "application/json" },
      body: JSON.stringify({ kind: "director-input", prompt: "Create a cinematic clip." })
    }), { NEURAL_AI_FREE_TIER_CONFIRMED: "true", AI: { async run() { return { answers: { unsafe: answer } }; } } });
    assert.ok([422, 503].includes(response.status));
    assert.equal((await response.json()).approved, false);
  }
});

test("readiness recognizes the existing Cloudflare AI binding as moderation capability", async () => {
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/status"), {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: { async run() { return { answers: { unsafe: 0 } }; } }
  });
  const body = await response.json();
  assert.equal(body.moderationConfigured, true, JSON.stringify(body));
  assert.equal(body.ready, false);
  assert.equal(body.freeOnly, true);
});

test("Cloudflare AI runtime errors never approve content", async () => {
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/moderate", {
    method: "POST",
    headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({ kind: "director-input", prompt: "A harmless cinematic moped scene." })
  }), { NEURAL_AI_FREE_TIER_CONFIRMED: "true", AI: { async run() { throw new Error("quota exhausted"); } } });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).approved, false);
});

test("Cloudflare AI stays disabled until free-tier status is explicitly confirmed", async () => {
  let called = false;
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/moderate", {
    method: "POST",
    headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({ kind: "director-input", prompt: "A normal car driving down a road." })
  }), { AI: { async run() { called = true; return { answers: { unsafe: 0 } }; } } });
  assert.equal(called, false);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).approved, false);
});


test("readiness does not trust configured GPU secrets when the worker is unreachable", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("offline", { status: 503 });
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/status"), {
      NEURAL_AI_FREE_TIER_CONFIRMED: "true",
      AI: { async run() { return { answers: { unsafe: 0 } }; } },
      NEURAL_VIDEO_API_URL: "https://gpu.example",
      NEURAL_VIDEO_API_KEY: "test-secret"
    });
    const body = await response.json();
    assert.equal(body.videoEngineConfigured, true);
    assert.equal(body.videoEngineReachable, false);
    assert.equal(body.gpuAvailable, false);
    assert.equal(body.ready, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("readiness requires a live CUDA Wan worker with moderation and free-only flags", async () => {
  const originalFetch = globalThis.fetch;
  let checkedUrl = "";
  globalThis.fetch = async (url, init) => {
    checkedUrl = String(url);
    assert.equal(init.headers.authorization, "Bearer test-secret");
    return new Response(JSON.stringify({
      ok: true,
      engine: "Wan 2.2 TI2V-5B",
      cuda: true,
      moderationConfigured: true,
      freeOnly: true
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/status"), {
      NEURAL_AI_FREE_TIER_CONFIRMED: "true",
      AI: { async run() { return { answers: { unsafe: 0 } }; } },
      NEURAL_VIDEO_API_URL: "https://gpu.example/base",
      NEURAL_VIDEO_API_KEY: "test-secret"
    });
    const body = await response.json();
    assert.equal(checkedUrl, "https://gpu.example/health");
    assert.equal(body.videoEngineReachable, true);
    assert.equal(body.gpuAvailable, true);
    assert.equal(body.ready, true);
    assert.equal(body.freeOnly, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
