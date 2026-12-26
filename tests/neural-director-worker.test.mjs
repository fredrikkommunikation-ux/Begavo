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
  assert.equal(body.nativeVideoModelAvailable, false);
  assert.equal(body.storyDrivenSequencePlanning, true);
  assert.equal(body.performanceCaptureBridgeAvailable, true);
  assert.equal(body.performanceCaptureDetectorAvailable, false);
  assert.equal(body.photorealisticCharacterMotionAvailable, false);
  assert.equal(body.stylizedCharacterOverlayEnabled, false);
  assert.equal(body.nativeAudioGenerationAvailable, false);
  assert.equal(body.ready, false);
  assert.equal(body.freeOnly, true);
});

test("video moderation fails closed when provider is not configured", async () => {
  const response = await worker.fetch(makeVideoRequest(), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).approved, false);
});

test("video moderation remains blocked until Cloudflare can scan every frame", async () => {
  let externalCalled = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { externalCalled = true; throw new Error("External moderation is forbidden"); };
  try {
    const response = await worker.fetch(makeVideoRequest(), {
      MODERATION_API_URL: "https://moderator.example",
      MODERATION_API_KEY: "test-secret"
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.approved, false);
    assert.equal(body.coverage, "none");
    assert.equal(externalCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("video moderation never trusts an external provider or incomplete frame coverage", async () => {
  let externalCalled = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { externalCalled = true; throw new Error("External moderation is forbidden"); };
  try {
    const response = await worker.fetch(makeVideoRequest(), {
      MODERATION_API_URL: "https://moderator.example",
      MODERATION_API_KEY: "test-secret"
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).approved, false);
    assert.equal(externalCalled, false);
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


test("AI edit-plan endpoint moderates inputs and returns only supported editor settings", async () => {
  const calls = [];
  const edit = {
    summary: "Filmisk reklamlook med lugnare tempo.",
    title: "Min film",
    caption: "En kort presentation.",
    overlayText: "Redo för nästa ägare",
    trimStartSeconds: 2,
    trimEndSeconds: 22,
    playbackSpeed: 1.25,
    aspectRatio: "landscape",
    exportQuality: "1080",
    textPosition: "bottom",
    videoFilter: "cinema",
    creativeLook: "teal",
    soundtrack: "calm",
    transition: "fade"
  };
  const env = {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: {
      async run(model, input) {
        calls.push({ model, input });
        if (model === "@cf/cloudflare/clef-2") return { answers: { unsafe: 0.0001 } };
        return { choices: [{ message: { content: JSON.stringify(edit) } }] };
      }
    }
  };
  const imageDataUrl = "data:image/jpeg;base64," + "A".repeat(128);
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/edit-plan", {
    method: "POST",
    headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({
      prompt: "Gör videon mer filmisk och lägg till en kort rubrik.",
      imageDataUrl,
      durationSeconds: 24
    })
  }), env);
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.editPlan.videoFilter, "cinema");
  assert.equal(body.editPlan.trimStartSeconds, 2);
  assert.equal(body.editPlan.trimEndSeconds, 22);
  assert.equal(body.editPlan.aspectRatio, "landscape");
  assert.equal(body.editPlan.soundtrack, "calm");
  assert.equal(calls.filter(call => call.model === "@cf/cloudflare/clef-2").length, 3);
  assert.equal(calls.filter(call => call.model === "@cf/google/gemma-4-26b-a4b-it").length, 1);
});

test("AI edit-plan endpoint blocks sexual prompts before calling AI", async () => {
  let called = false;
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/edit-plan", {
    method: "POST",
    headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({
      prompt: "Skapa pornografi",
      imageDataUrl: "data:image/jpeg;base64," + "A".repeat(128),
      durationSeconds: 12
    })
  }), {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: { async run() { called = true; return { answers: { unsafe: 0 } }; } }
  });
  assert.equal(response.status, 422);
  assert.equal(called, false);
});

test("AI edit-plan endpoint rejects invalid duration, image and origin", async () => {
  const env = {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: { async run() { return { answers: { unsafe: 0 } }; } }
  };
  const invalidDuration = await worker.fetch(new Request("https://begavo.se/api/neural-director/edit-plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Gör filmen filmisk", imageDataUrl: "data:image/jpeg;base64,AAAA", durationSeconds: 90 })
  }), env);
  assert.equal(invalidDuration.status, 400);

  const invalidImage = await worker.fetch(new Request("https://begavo.se/api/neural-director/edit-plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Gör filmen filmisk", imageDataUrl: "https://bad.example/image.jpg", durationSeconds: 10 })
  }), env);
  assert.equal(invalidImage.status, 413);

  const invalidOrigin = await worker.fetch(new Request("https://begavo.se/api/neural-director/edit-plan", {
    method: "POST",
    headers: { Origin: "https://evil.example", "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Gör filmen filmisk", imageDataUrl: "data:image/jpeg;base64,AAAA", durationSeconds: 10 })
  }), env);
  assert.equal(invalidOrigin.status, 403);
});


test("AI edit-plan endpoint fails closed when the generated edit plan is not approved", async () => {
  let moderationCalls = 0;
  const edit = {
    summary: "Ett säkert redigeringsförslag.",
    trimStartSeconds: 0,
    trimEndSeconds: 10,
    playbackSpeed: 1,
    aspectRatio: "portrait",
    exportQuality: "720",
    textPosition: "bottom",
    videoFilter: "none",
    creativeLook: "none",
    soundtrack: "none",
    transition: "none"
  };
  const env = {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: {
      async run(model) {
        if (model === "@cf/google/gemma-4-26b-a4b-it") {
          return { choices: [{ message: { content: JSON.stringify(edit) } }] };
        }
        moderationCalls++;
        return { answers: { unsafe: moderationCalls === 3 ? 0.2 : 0.0001 } };
      }
    }
  };
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/edit-plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      prompt: "Gör videon mer professionell.",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      durationSeconds: 10
    })
  }), env);
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /säkerhetskontrollen/i);
  assert.equal(moderationCalls, 3);
});


test("image-to-storyboard plan moderates the image, prompt and generated scenes", async () => {
  const calls = [];
  const plan = {
    title: "Fiskmåsens flygtur",
    logline: "En fiskmås berättar och lyfter mot havet.",
    style: "Varm, lekfull och filmisk.",
    continuity: "Samma fiskmås med grå vingar och gul näbb genom alla fem scener.",
    language: "sv-SE",
    totalDurationSeconds: 12,
    scenes: [
      { title: "Börjar tala", durationSeconds: 5, action: "Fiskmåsen rör näbben och talar.", camera: "Långsam närbild.", sound: "Lugn havsbris.", voiceover: "Hej! Följ med mig på en flygtur.", dialogue: "Hej!", effects: "Naturlig näbbrörelse.", transition: "Mjuk klippning.", renderPrompt: "A seagull speaks to camera, natural beak motion.", negativePrompt: "No flicker, no extra beaks." },
      { title: "Förbereder starten", durationSeconds: 2, action: "Fiskmåsen tittar mot havet och spänner vingarna.", camera: "Halvbild från sidan.", sound: "Vingar prasslar i vinden.", voiceover: "", dialogue: "", effects: "Subtil fjäderrörelse.", transition: "Mjuk panorering.", renderPrompt: "The same seagull prepares to take off beside the ocean.", negativePrompt: "No morphing, no duplicate bird." },
      { title: "Lyfter", durationSeconds: 2, action: "Fiskmåsen breder ut vingarna och lyfter.", camera: "Kameran följer uppåt.", sound: "Vingslag och havsbris.", voiceover: "", dialogue: "", effects: "Realistisk vingrörelse.", transition: "Följande klipp.", renderPrompt: "The same seagull takes off with realistic wing motion.", negativePrompt: "No extra wings or birds." },
      { title: "Flyger över vattnet", durationSeconds: 2, action: "Fiskmåsen flyger lågt över vågorna.", camera: "Låg följande kamera.", sound: "Vind och vågor.", voiceover: "Vi svävar över havet.", dialogue: "", effects: "Naturliga vågor och fjädrar.", transition: "Mjuk övergång.", renderPrompt: "The same seagull glides low over the ocean waves.", negativePrompt: "No flicker, no changing appearance." },
      { title: "Mot horisonten", durationSeconds: 1, action: "Fiskmåsen flyger mot den ljusa horisonten.", camera: "Vid avslutande panoramabild.", sound: "Lugn havsbris.", voiceover: "", dialogue: "", effects: "Varmt kvällsljus.", transition: "Uttoning.", renderPrompt: "The same seagull flies toward the bright ocean horizon.", negativePrompt: "No morphing, no duplicate bird." }
    ]
  };
  const env = {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: { async run(model, input) {
      calls.push({ model, input });
      if (model === "@cf/cloudflare/clef-2") return { answers: { unsafe: 0.0001 } };
      return { choices: [{ message: { content: JSON.stringify(plan) } }] };
    } }
  };
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/plan", {
    method: "POST",
    headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Fiskmåsen börjar tala med svensk berättarröst och flyger sedan iväg.", imageDataUrl: "data:image/jpeg;base64,AAAA" })
  }), env);
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.plan.scenes.length, 5);
  assert.equal(body.plan.language, "sv-SE");
  assert.equal(body.plan.totalDurationSeconds, 12);
  assert.match(body.plan.continuity, /Samma fiskmås/);
  assert.equal(body.plan.scenes[0].durationSeconds, 5);
  assert.match(body.plan.scenes[0].voiceover, /flygtur/);
  assert.equal(body.plan.scenes[0].dialogue, "Hej!");
  assert.equal(calls.filter(call => call.model === "@cf/cloudflare/clef-2").length, 3);
  assert.equal(calls.filter(call => call.model === "@cf/google/gemma-4-26b-a4b-it").length, 1);
});

test("image-to-storyboard retries a transient model failure and returns a story-sized sequence list", async () => {
  let directorCalls = 0;
  const scenes = Array.from({ length: 3 }, (_, index) => ({
    title: "Scen " + (index + 1),
    durationSeconds: 4,
    action: "En sammanhängande säker filmhändelse utvecklas.",
    camera: "Kameran följer motivet.",
    sound: "Naturligt filmljud.",
    voiceover: "",
    dialogue: "",
    lyricLine: "",
    events: [],
    effects: "",
    transition: "Mjuk klippning.",
    renderPrompt: "A coherent cinematic scene with consistent subjects.",
    negativePrompt: "No flicker or morphing."
  }));
  const plan = {
    title: "Tre sekvenser",
    logline: "En sammanhängande kortfilm.",
    style: "Filmisk realism.",
    continuity: "Samma motiv genom hela filmen.",
    language: "sv-SE",
    totalDurationSeconds: 20,
    scenes
  };
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/plan", {
    method: "POST",
    headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Skapa en kort film om ett flygplan som landar i regn." })
  }), {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: { async run(model) {
      if (model === "@cf/cloudflare/clef-2") return { answers: { unsafe: 0.0001 } };
      directorCalls++;
      if (directorCalls === 1) throw new Error("temporary model overload");
      return { choices: [{ message: { content: JSON.stringify(plan) } }] };
    } }
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.plan.scenes.length, 3);
  assert.equal(directorCalls, 2);
});

test("image-to-storyboard rejects only empty or excessive sequence lists", async () => {
  for (const sceneCount of [0, 25]) {
    const invalidPlan = {
      title: "Testfilm",
      logline: "En kort testfilm.",
      style: "Filmisk",
      continuity: "Samma motiv genom hela filmen.",
      language: "sv-SE",
      totalDurationSeconds: 20,
      scenes: Array.from({ length: sceneCount }, (_, index) => ({
        title: "Scen " + (index + 1),
        durationSeconds: 4,
        action: "Motivet rör sig.",
        camera: "Långsam följning.",
        sound: "Naturligt ljud.",
        voiceover: "",
        dialogue: "",
        effects: "",
        transition: "Mjuk klippning.",
        renderPrompt: "A cinematic scene with consistent subject.",
        negativePrompt: "No flicker or morphing."
      }))
    };
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/plan", {
      method: "POST",
      headers: { Origin: "https://begavo.se", "content-type": "application/json" },
      body: JSON.stringify({ prompt: "Skapa en kort, säker film." })
    }), {
      NEURAL_AI_FREE_TIER_CONFIRMED: "true",
      AI: { async run(model) {
        if (model === "@cf/cloudflare/clef-2") return { answers: { unsafe: 0.0001 } };
        return { choices: [{ message: { content: JSON.stringify(invalidPlan) } }] };
      } }
    });
    assert.equal(response.status, 502, "AI response with " + sceneCount + " sequences must be rejected");
    assert.match((await response.json()).error, /filmplan/i);
  }
});



test("AI director accepts a story-driven film with three sequences and no five-scene lock", async () => {
  const sequences = Array.from({ length: 3 }, (_, index) => ({
    title: "Sekvens " + (index + 1),
    durationSeconds: index === 1 ? 8 : 4,
    action: "Handlingen fortsätter naturligt.",
    camera: "Filmisk följande kamera.",
    sound: "Synkroniserad originell ljuddesign.",
    voiceover: "",
    dialogue: "",
    lyricLine: "",
    events: [{ subject: "Huvudpersonen", action: "går framåt", startSeconds: 0, durationSeconds: 3 }],
    motionTracks: [{ subjectId: "hero-1", subject: "Huvudpersonen", action: "går och ler", startSeconds: 1, durationSeconds: 2, bodyLanguage: "avslappnade axlar", facialExpression: "litet leende", handAction: "vinkar", gaze: "mot kameran", intensity: 0.6 }],
    effects: "",
    transition: "Naturlig klippning.",
    renderPrompt: "A photorealistic continuous film sequence with consistent character and environment.",
    negativePrompt: "No flicker, no morphing."
  }));
  const plan = {
    title: "En sammanhängande kortfilm",
    logline: "En historia med tre naturliga sekvenser.",
    style: "TV-filmisk realism.",
    continuity: "Samma huvudperson genom hela filmen.",
    language: "sv-SE",
    totalDurationSeconds: 16,
    cast: [{ id: "hero-1", role: "Huvudperson", appearance: "Kort mörkt hår", wardrobe: "Mörk jacka", voiceProfile: "Lugn svensk röst", continuityAnchor: "Samma ansikte och kläder i alla sekvenser" }],
    scenes: sequences
  };
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/plan", {
    method: "POST",
    headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Skapa en kort TV-film om en person som går hem i regnet." })
  }), {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: { async run(model) {
      if (model === "@cf/cloudflare/clef-2") return { answers: { unsafe: 0.0001 } };
      return { choices: [{ message: { content: JSON.stringify(plan) } }] };
    } }
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.plan.scenes.length, 3);
  assert.equal(body.plan.totalDurationSeconds, 16);
  assert.equal(body.plan.scenes[1].durationSeconds, 8);
  assert.equal(body.plan.scenes[0].events[0].subject, "Huvudpersonen");
  assert.equal(body.plan.cast[0].id, "hero-1");
  assert.equal(body.plan.scenes[0].motionTracks[0].subjectId, "hero-1");
  assert.equal(body.plan.scenes[0].motionTracks[0].handAction, "vinkar");
});

test("image-to-storyboard blocks sexual prompts before calling AI", async () => {
  let called = false;
  const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/plan", {
    method: "POST",
    headers: { Origin: "https://begavo.se", "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Skapa pornografi", imageDataUrl: "data:image/jpeg;base64,AAAA" })
  }), {
    NEURAL_AI_FREE_TIER_CONFIRMED: "true",
    AI: { async run() { called = true; return { answers: { unsafe: 0 } }; } }
  });
  assert.equal(response.status, 400);
  assert.equal(called, false);
});


test("video generation blocks sexual prompts before contacting GPU", async () => {
  const originalFetch = globalThis.fetch;
  let gpuCalled = false;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "11111111-1111-4111-8111-111111111111" }), { status: 200 });
    gpuCalled = true;
    throw new Error("GPU must not be contacted");
  };
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/generate", {
      method: "POST",
      headers: { Origin: "https://begavo.se", authorization: "Bearer valid-test-token", "content-type": "application/json" },
      body: JSON.stringify({
        prompt: "Skapa pornografi",
        imageDataUrl: "data:image/jpeg;base64," + "A".repeat(128)
      })
    }), {
      NEURAL_AI_FREE_TIER_CONFIRMED: "true",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_ANON_KEY: "public-test-key",
      AI: { async run() { return { answers: { unsafe: 0 } }; } }
    });
    assert.equal(response.status, 422);
    assert.equal(gpuCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("video generation creates five Cloudflare AI frames and moderates every output", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "11111111-1111-4111-8111-111111111111" }), { status: 200 });
    throw new Error("Unexpected external request");
  };
  const scenes = Array.from({ length: 5 }, (_, index) => ({
    title: "Scen " + (index + 1),
    renderPrompt: "A safe cinematic red car scene, shot " + (index + 1),
    negativePrompt: "No flicker, no watermark."
  }));
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/generate", {
      method: "POST",
      headers: { Origin: "https://begavo.se", authorization: "Bearer valid-test-token", "content-type": "application/json" },
      body: JSON.stringify({
        prompt: "En familjevänlig film om en röd bil.",
        imageDataUrl: "data:image/jpeg;base64," + "A".repeat(128),
        scenes
      })
    }), {
      NEURAL_AI_FREE_TIER_CONFIRMED: "true",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_ANON_KEY: "public-test-key",
      AI: { async run(model, input) {
        calls.push({ model, input });
        if (model === "@cf/cloudflare/clef-2") return { answers: { unsafe: 0.0001 } };
        if (model === "@cf/black-forest-labs/flux-1-schnell") return { image: "QUJDRA==" };
        throw new Error("Unexpected model " + model);
      } }
    });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    assert.equal(body.sequenceCount, 5);
    assert.equal(body.frames.length, 5);
    assert.equal(body.nativeTextToVideo, false);
    assert.equal(body.freeOnly, true);
    assert.ok(body.frames.every(frame => frame.imageDataUrl.startsWith("data:image/jpeg;base64,")));
    assert.equal(calls.filter(call => call.model === "@cf/black-forest-labs/flux-1-schnell").length, 5);
    assert.equal(calls.filter(call => call.model === "@cf/cloudflare/clef-2").length, 12);
  } finally { globalThis.fetch = originalFetch; }
});


test("video generation accepts a variable story-driven sequence count", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "11111111-1111-4111-8111-111111111111" }), { status: 200 });
    throw new Error("Unexpected external request");
  };
  const sequences = Array.from({ length: 3 }, (_, index) => ({
    title: "Sekvens " + (index + 1),
    durationSeconds: 4 + index,
    renderPrompt: "A safe cinematic continuous film sequence, shot " + (index + 1),
    negativePrompt: "No flicker, no morphing.",
    events: [{ subject: "Rain", action: "falls on the runway", interaction: "splashes against the ground" }],
    motionTracks: [{ subjectId: "pilot-1", subject: "Pilot", action: "laughs", bodyLanguage: "shoulders shake", facialExpression: "wide smile", handAction: "waves", gaze: "toward passengers" }]
  }));
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/generate", {
      method: "POST",
      headers: { Origin: "https://begavo.se", authorization: "Bearer valid-test-token", "content-type": "application/json" },
      body: JSON.stringify({ prompt: "En kort sammanhängande film.", continuity: "Samma pilot med blå uniform i alla sekvenser.", cast: [{ id: "pilot-1", role: "Pilot", appearance: "Kort mörkt hår", wardrobe: "Blå uniform", continuityAnchor: "Samma ansikte" }], scenes: sequences })
    }), {
      NEURAL_AI_FREE_TIER_CONFIRMED: "true",
      AI: { async run(model, input) {
        calls.push({ model, input });
        if (model === "@cf/cloudflare/clef-2") return { answers: { unsafe: 0.0001 } };
        if (model === "@cf/black-forest-labs/flux-1-schnell") return { image: "QUJDRA==" };
        throw new Error("Unexpected model " + model);
      } }
    });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    assert.equal(body.sequenceCount, 3);
    assert.equal(body.frames.length, 3);
    assert.equal(body.frames[1].durationSeconds, 5);
    assert.equal(calls.filter(call => call.model === "@cf/black-forest-labs/flux-1-schnell").length, 3);
    const generatedPrompt = calls.find(call => call.model === "@cf/black-forest-labs/flux-1-schnell").input.prompt;
    assert.match(generatedPrompt, /Pilot/);
    assert.match(generatedPrompt, /shoulders shake/);
    assert.match(generatedPrompt, /Rain/);
    assert.match(generatedPrompt, /Kort mörkt hår/);
    assert.match(generatedPrompt, /Samma pilot med blå uniform/);
  } finally { globalThis.fetch = originalFetch; }
});

test("video generation refuses when Cloudflare Free is not confirmed", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => String(url).endsWith("/auth/v1/user")
    ? new Response(JSON.stringify({ id: "11111111-1111-4111-8111-111111111111" }), { status: 200 })
    : new Response("{}", { status: 500 });
  let called = false;
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/generate", {
      method: "POST",
      headers: { Origin: "https://begavo.se", authorization: "Bearer valid-test-token", "content-type": "application/json" },
      body: JSON.stringify({
        prompt: "A safe film.",
        imageDataUrl: "data:image/jpeg;base64,AAAA",
        scenes: Array.from({ length: 5 }, () => ({ renderPrompt: "A safe cinematic scene." }))
      })
    }), {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_ANON_KEY: "public-test-key",
      AI: { async run() { called = true; return { answers: { unsafe: 0.0001 } }; } }
    });
    assert.equal(response.status, 503);
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test("guest generation stays blocked until moderation and free AI are configured", async () => {
  let contactedGpu = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { contactedGpu = true; throw new Error("unexpected external network"); };
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/generate", {
      method: "POST",
      headers: { Origin: "https://begavo.se", "content-type": "application/json" },
      body: JSON.stringify({ prompt: "A calm red car driving", imageDataUrl: "data:image/jpeg;base64,AAAA" })
    }), { NEURAL_VIDEO_API_URL: "https://gpu.example", NEURAL_VIDEO_API_KEY: "secret" });
    assert.equal(response.status, 503);
    assert.equal(contactedGpu, false);
  } finally { globalThis.fetch = originalFetch; }
});

test("job status refuses unauthenticated callers before contacting GPU", async () => {
  let contactedGpu = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ message: "Invalid token" }), { status: 401 });
    contactedGpu = true;
    throw new Error("unexpected GPU network");
  };
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/jobs/abc123"), {
      NEURAL_VIDEO_API_URL: "https://gpu.example", NEURAL_VIDEO_API_KEY: "secret",
      SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public"
    });
    assert.equal(response.status, 401);
    assert.equal(contactedGpu, false);
  } finally { globalThis.fetch = originalFetch; }
});


test("storyboard and AI edit-plan routes stay blocked when Cloudflare Free is not confirmed", async () => {
  let called = false;
  const env = {
    AI: { async run() { called = true; return { choices: [{ message: { content: "{}" } }] }; } }
  };
  for (const [path, body] of [
    ["/api/neural-director/plan", { prompt: "A harmless cinematic scene." }],
    ["/api/neural-director/edit-plan", { prompt: "Improve this harmless clip.", imageDataUrl: "data:image/jpeg;base64,AAAA", durationSeconds: 10 }]
  ]) {
    const response = await worker.fetch(new Request("https://begavo.se" + path, {
      method: "POST", headers: { Origin: "https://begavo.se", "content-type": "application/json" }, body: JSON.stringify(body)
    }), env);
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /Säkerhetskontrollen/);
  }
  assert.equal(called, false);
});


test("authenticated legacy video job route never contacts an external GPU endpoint", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "test-user" }), { status: 200 });
    }
    throw new Error("external inference must never be called");
  };
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/jobs/legacy-job", {
      headers: { authorization: "Bearer test-token" }
    }), {
      NEURAL_VIDEO_API_URL: "https://gpu.example",
      NEURAL_VIDEO_API_KEY: "must-remain-inert",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_ANON_KEY: "public-test-key"
    });
    assert.equal(response.status, 503);
    assert.deepEqual(calls, ["https://example.supabase.co/auth/v1/user"]);
    assert.equal((await response.json()).videoGenerationAvailable, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("remote BEGAVO video gateway authenticates the user, moderates prompts and keeps server token private", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "user-123" }), { status: 200 });
    }
    if (url === "https://private-video.example/v1/jobs") {
      assert.equal(init.headers.authorization, "Bearer server-secret");
      const payload = JSON.parse(init.body);
      assert.equal(payload.ownerId, "user-123");
      return new Response(JSON.stringify({ jobId: "123e4567-e89b-12d3-a456-426614174000", status: "queued" }), { status: 202 });
    }
    throw new Error("Unexpected network request: " + url);
  };
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/remote-engine/jobs", {
      method: "POST",
      headers: { Origin: "https://begavo.se", authorization: "Bearer user-session-token", "content-type": "application/json" },
      body: JSON.stringify({ shots: [{ label: "Landing", prompt: "A passenger plane lands safely in heavy rain." }] })
    }), {
      NEURAL_VIDEO_SERVER_URL: "https://private-video.example",
      NEURAL_VIDEO_SERVER_TOKEN: "server-secret",
      SUPABASE_URL: "https://supabase.example",
      SUPABASE_ANON_KEY: "anon",
      NEURAL_AI_FREE_TIER_CONFIRMED: "true",
      AI: { async run() { return { answers: { unsafe: 0.0001 } }; } }
    });
    assert.equal(response.status, 202, JSON.stringify({ response: await response.clone().text(), calls: calls.map(call => call.url) }));
    const authCall = calls.find(call => call.url.endsWith("/auth/v1/user"));
    assert.ok(authCall, "Supabase auth lookup must occur");
    assert.equal(new Headers(authCall.init.headers).get("authorization"), "Bearer user-session-token");
    const payload = await response.json();
    assert.equal(payload.status, "queued");
    assert.equal(JSON.stringify(payload).includes("server-secret"), false);
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("remote BEGAVO video gateway rejects jobs owned by another account", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "user-456" }), { status: 200 });
    if (url.endsWith("/v1/jobs/123e4567-e89b-12d3-a456-426614174000")) {
      return new Response(JSON.stringify({ jobId: "123e4567-e89b-12d3-a456-426614174000", ownerId: "user-123", status: "complete" }), { status: 200 });
    }
    throw new Error("Unexpected network request: " + url);
  };
  try {
    const response = await worker.fetch(new Request("https://begavo.se/api/neural-director/remote-engine/jobs/123e4567-e89b-12d3-a456-426614174000", {
      headers: { authorization: "Bearer another-user-token" }
    }), {
      NEURAL_VIDEO_SERVER_URL: "https://private-video.example",
      NEURAL_VIDEO_SERVER_TOKEN: "server-secret",
      SUPABASE_URL: "https://supabase.example",
      SUPABASE_ANON_KEY: "anon"
    });
    assert.equal(response.status, 404);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
