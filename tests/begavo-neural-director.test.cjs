const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require("node:path").join(__dirname, "../site/begavo-neural-director.js"), "utf8");
const windowStub = { __BEGAVO_NEURAL_DIRECTOR_ENABLED__: true };
vm.runInNewContext(source, { window: windowStub, Blob, DOMException, AbortController, Object, Number, Math, String, Float32Array, setTimeout, clearTimeout });
const director = windowStub.BEGAVO_NeuralDirector;
const testPage = fs.readFileSync(require("node:path").join(__dirname, "../neural-director-test.html"), "utf8");
const studioSource = fs.readFileSync(require("node:path").join(__dirname, "../site/begavo-video.js"), "utf8");

test("uses bounded local model evidence to refine clip ranking", () => {
  const clips = [
    { start: 0, end: 4, score: .5 },
    { start: 5, end: 9, score: .5 }
  ];
  const observations = [
    { task: "object", label: "person", timestamp: 1, confidence: .9 },
    { task: "action", label: "running", timestamp: 2, confidence: .8 },
    { task: "object", label: "car", timestamp: 6, confidence: .4 },
    { task: "unknown", label: "ignored", timestamp: 7, confidence: 1 }
  ];
  const ranked = director.attachModelEvidence(clips, observations);
  assert.ok(ranked[0].score > clips[0].score);
  assert.ok(ranked[0].score <= .58);
  assert.equal(ranked[0].modelEvidence.includes("person"), true);
  assert.equal(ranked[0].modelObservationCount, 2);
  assert.equal(ranked[1].modelObservationCount, 1);
  assert.equal(director.attachModelEvidence(clips, [])[0].score, .5);
});

test("accepts only versioned local model manifests and known capabilities", () => {
  const valid = director.normalizeModelManifest({
    id: "begavo-vision-small", version: "0.1.0", runtime: "local",
    capabilities: ["scene", "object", "unknown"], license: "Apache-2.0", weightsVerified: true
  });
  assert.equal(valid.apiVersion, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(valid.capabilities)), ["scene", "object"]);
  assert.equal(director.normalizeModelManifest({ id: "remote", version: "1", runtime: "remote", capabilities: ["scene"] }), null);
  assert.equal(director.normalizeModelManifest({ id: "bad", version: "1", runtime: "local", capabilities: ["emotion-inference"] }), null);
});

test("validates and bounds local model observations", async () => {
  const result = await director.runLocalModel({
    manifest: { id: "local-detector", version: "1.0", runtime: "local", capabilities: ["object"], weightsVerified: true },
    infer: async (_input, options) => {
      assert.equal(options.apiVersion, 1);
      return { observations: [
        { task: "object", label: "bicycle", timestamp: 2.12345, confidence: .94, trackId: "track-1" },
        { task: "object", label: "invalid-time", timestamp: 99, confidence: .8 },
        { task: "unknown", label: "invalid-task", timestamp: 1, confidence: .9 },
        { task: "scene", label: "invalid-confidence", timestamp: 1, confidence: 1.4 }
      ] };
    }
  }, { frame: "test" }, 10);
  assert.equal(result.status, "unverified");
  assert.equal(result.observations.length, 0);
  assert.equal(result.weightsVerified, false);
});

test("does not execute inference for an unqualified model adapter", async () => {
  let inferenceStarted = false;
  const result = await director.runLocalModel({
    manifest: { id: "blocked-before-inference", version: "1.0", runtime: "local", capabilities: ["object"], weightsVerified: true },
    infer: async () => { inferenceStarted = true; return [{ task: "object", label: "person", timestamp: 1, confidence: 1 }]; }
  }, {}, 5);
  assert.equal(result.status, "unverified");
  assert.equal(inferenceStarted, false);
  assert.deepEqual(JSON.parse(JSON.stringify(result.observations)), []);
});

test("does not trust an adapter's self-declared verified-weight flag", async () => {
  const result = await director.runLocalModel({
    manifest: { id: "self-certified", version: "9.9", runtime: "local", capabilities: ["object"], weightsVerified: true, weightsSha256: "deadbeef", license: "Apache-2.0" },
    infer: async () => [{ task: "object", label: "person", timestamp: 1, confidence: 0.99 }]
  }, {}, 5);
  assert.equal(result.status, "unverified");
  assert.equal(result.weightsVerified, false);
  assert.deepEqual(JSON.parse(JSON.stringify(result.observations)), []);
});

test("does not activate unverified model weights for ranking", async () => {
  const result = await director.runLocalModel({
    manifest: { id: "unverified-detector", version: "0.1", runtime: "local", capabilities: ["object"], weightsVerified: false },
    infer: async () => [{ task: "object", label: "person", timestamp: 1, confidence: 0.99 }]
  }, {}, 5);
  assert.equal(result.status, "unverified");
  assert.equal(result.weightsVerified, false);
  assert.deepEqual(JSON.parse(JSON.stringify(result.observations)), []);
});

test("passes measured contrast into the model adapter frame input", () => {
  assert.match(source, /contrast: metrics\.contrast/);
  assert.match(source, /contrast: frame\.contrast/);
});

test("rejects malformed local model adapters and honors cancellation", async () => {
  assert.equal((await director.runLocalModel(null, {}, 5)).status, "unavailable");
  assert.equal((await director.runLocalModel({ manifest: { runtime: "remote" }, infer() {} }, {}, 5)).status, "rejected");
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => director.runLocalModel({
    manifest: { id: "local-test", version: "1", runtime: "local", capabilities: ["scene"] },
    infer: async () => []
  }, {}, 5, controller.signal), { name: "AbortError" });
});

test("creates a sorted render plan with exact output duration", () => {
  const plan = director.createRenderPlan({
    source: { duration: 20 },
    clips: [
      { id: "b", sourceStart: 8, sourceEnd: 12 },
      { id: "a", sourceStart: 1, sourceEnd: 4 }
    ]
  });
  assert.equal(plan.clips[0].id, "a");
  assert.equal(plan.clips[1].id, "b");
  assert.equal(plan.outputDuration, 7);
  assert.equal(plan.renderer, "canvas-mediarecorder");
});

test("accepts its own render plan as renderer input", () => {
  const edit = director.createRenderPlan({
    source: { duration: 12 },
    clips: [{ id: "opening", sourceStart: 2, sourceEnd: 5 }]
  });
  const validated = director.createRenderPlan(edit);
  assert.equal(validated.sourceDuration, 12);
  assert.equal(validated.outputDuration, 3);
  assert.equal(validated.clips[0].id, "opening");
});

test("rejects clips outside the source duration", () => {
  assert.throws(() => director.createRenderPlan({
    source: { duration: 10 },
    clips: [{ sourceStart: 8, sourceEnd: 11 }]
  }), /tidsgränser/);
});

test("rejects overlapping source clips", () => {
  assert.throws(() => director.createRenderPlan({
    source: { duration: 10 },
    clips: [
      { sourceStart: 1, sourceEnd: 5 },
      { sourceStart: 4.5, sourceEnd: 7 }
    ]
  }), /överlappar/);
});

test("accepts an empty plan without inventing clips", () => {
  const plan = director.createRenderPlan({ source: { duration: 5 }, clips: [] });
  assert.equal(plan.clips.length, 0);
  assert.equal(plan.outputDuration, 0);
});

test("rejects a zero-length source", () => {
  assert.throws(() => director.createRenderPlan({
    source: { duration: 0 },
    clips: []
  }), /ogiltigt/);
});

test("rejects duplicate clip identifiers", () => {
  assert.throws(() => director.createRenderPlan({
    source: { duration: 10 },
    clips: [
      { id: "same", sourceStart: 1, sourceEnd: 3 },
      { id: "same", sourceStart: 5, sourceEnd: 7 }
    ]
  }), /unika/);
});

test("exposes the isolated multi-clip renderer", () => {
  assert.equal(typeof director.renderPlanToBlob, "function");
});

test("requests mobile audio playback permission before asynchronous metadata waits", () => {
  const resumeAt = source.indexOf("const audioResumePromise = resumeAudioContext(audioContext, signal)");
  const metadataWaitAt = source.indexOf('await waitFor(video, "loadedmetadata"');
  assert.ok(resumeAt >= 0);
  assert.ok(metadataWaitAt > resumeAt, "audio resume must be requested before metadata wait");
  assert.match(source, /await audioResumePromise/);
  assert.match(source, /audioResumePromise\.catch\(\(\) => \{\}\)/);
});

test("waits for mobile audio context activation", async () => {
  const listeners = new Set();
  const context = {
    state: "suspended",
    addEventListener: (name, fn) => { if (name === "statechange") listeners.add(fn); },
    removeEventListener: (name, fn) => { if (name === "statechange") listeners.delete(fn); },
    resume: async () => {
      context.state = "running";
      for (const listener of [...listeners]) listener();
    }
  };
  await director.resumeAudioContext(context, undefined, 100);
  assert.equal(context.state, "running");
  assert.equal(listeners.size, 0);
});

test("cancels a pending mobile audio unlock promptly", async () => {
  const listeners = new Set();
  const context = {
    state: "suspended",
    addEventListener: (name, fn) => { if (name === "statechange") listeners.add(fn); },
    removeEventListener: (name, fn) => { if (name === "statechange") listeners.delete(fn); },
    resume: () => new Promise(() => {})
  };
  const controller = new AbortController();
  const pending = director.resumeAudioContext(context, controller.signal, 1000);
  controller.abort();
  await assert.rejects(pending, error => error.name === "AbortError");
  assert.equal(listeners.size, 0);
});

test("falls back to the next supported recorder format when construction fails", () => {
  const attempts = [];
  class Recorder {
    static isTypeSupported(type) { return type.startsWith("video/webm"); }
    constructor(stream, options) {
      attempts.push(options.mimeType);
      if (options.mimeType.includes("vp9")) throw new Error("VP9 unavailable at runtime");
      this.stream = stream;
    }
  }
  const result = director.createCompatibleRecorder({}, { MediaRecorder: Recorder });
  assert.equal(result.mimeType, "video/webm;codecs=vp8,opus");
  assert.deepEqual(attempts, ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus"]);
});

test("reports a clear error when no recorder format can be constructed", () => {
  class Recorder {
    static isTypeSupported() { return true; }
    constructor() { throw new Error("encoder unavailable"); }
  }
  assert.throws(
    () => director.createCompatibleRecorder({}, { MediaRecorder: Recorder }),
    /kompatibelt inspelningsformat.*encoder unavailable/
  );
});

test("skips recorder formats that the browser reports as unsupported", () => {
  const attempts = [];
  class Recorder {
    static isTypeSupported(type) { return type === "video/webm"; }
    constructor(stream, options) { attempts.push(options.mimeType); }
  }
  const result = director.createCompatibleRecorder({}, { MediaRecorder: Recorder });
  assert.equal(result.mimeType, "video/webm");
  assert.deepEqual(attempts, ["video/webm"]);
});

test("falls back to the browser default recorder when MIME options are rejected", () => {
  let optionAttempts = 0;
  let defaultAttempts = 0;
  class Recorder {
    static isTypeSupported() { return false; }
    constructor(stream, options) {
      if (options) {
        optionAttempts++;
        throw new Error("MIME options rejected");
      }
      defaultAttempts++;
      this.mimeType = "video/webm";
    }
  }
  const result = director.createCompatibleRecorder({}, { MediaRecorder: Recorder });
  assert.equal(result.mimeType, "video/webm");
  assert.equal(optionAttempts, 0);
  assert.equal(defaultAttempts, 1);
});

test("checks browser media recording capabilities before rendering", () => {
  const supported = {
    MediaRecorder: Object.assign(function MediaRecorder() {}, { isTypeSupported: () => true }),
    HTMLCanvasElement: { prototype: { captureStream() {} } },
    MediaStream: function MediaStream() {}
  };
  assert.equal(director.supportsMediaRendering(supported), true);
  assert.equal(director.supportsMediaRendering({ ...supported, MediaStream: undefined }), false);
  assert.equal(director.supportsMediaRendering({
    ...supported,
    MediaRecorder: function MediaRecorder() {}
  }), false);
  assert.equal(director.supportsMediaRendering({
    ...supported,
    HTMLCanvasElement: { prototype: {} }
  }), false);
});

test("aborts rendering immediately when MediaRecorder reports an error", () => {
  assert.match(source, /recorder\.onerror = \(\) => \{\s*recorderFailure = new Error\("Videofilen kunde inte skapas\."\);\s*controller\.abort\(\);\s*reject\(recorderFailure\);\s*\};/);
  assert.match(source, /if \(recorderFailure\) throw recorderFailure;/);
});

test("revalidates capture tracks after ended listeners are attached and before recording", () => {
  const listenerAt = source.indexOf('track.addEventListener("ended", onTrackEnded');
  const revalidateAt = source.indexOf("captureTracks = validateCaptureTracks(stream)", listenerAt);
  const abortCheckAt = source.indexOf("checkAbort(signal)", revalidateAt);
  const startAt = source.indexOf("recorder.start(250)", abortCheckAt);
  assert.ok(listenerAt >= 0);
  assert.ok(revalidateAt > listenerAt, "tracks must be checked again after listeners are attached");
  assert.ok(abortCheckAt > revalidateAt, "an abort must be checked before recording");
  assert.ok(startAt > abortCheckAt, "recording must not start before the final checks");
});

test("requires both live video and audio tracks for export", () => {
  const track = () => ({ readyState: "live" });
  const stream = {
    getVideoTracks: () => [track()],
    getAudioTracks: () => [track()]
  };
  const result = director.validateCaptureTracks(stream);
  assert.equal(result.videoTracks.length, 1);
  assert.equal(result.audioTracks.length, 1);
  assert.throws(() => director.validateCaptureTracks({
    getVideoTracks: () => [track()],
    getAudioTracks: () => []
  }), /ljudspår/);
  assert.throws(() => director.validateCaptureTracks({
    getVideoTracks: () => [{ readyState: "ended" }],
    getAudioTracks: () => [track()]
  }), /inte aktivt/);
  assert.throws(() => director.validateCaptureTracks({
    getVideoTracks: () => [{ readyState: "unknown" }],
    getAudioTracks: () => [track()]
  }), /inte aktivt/);
  assert.throws(() => director.validateCaptureTracks({}), /ogiltig/);
});

test("renderer refuses an empty edit plan before accessing browser media APIs", async () => {
  const file = new Blob(["video"], { type: "video/webm" });
  await assert.rejects(
    director.renderPlanToBlob(file, { source: { duration: 5 }, clips: [] }),
    /inga klipp/
  );
});

test("selects multiple non-overlapping moments from a 10-second source", () => {
  const frames = [
    { time: 0, score: 0.2, sceneChange: false },
    { time: 1.5, score: 0.9, sceneChange: false },
    { time: 3, score: 0.3, sceneChange: false },
    { time: 4.5, score: 0.2, sceneChange: true },
    { time: 6, score: 0.8, sceneChange: false },
    { time: 7.5, score: 0.2, sceneChange: false },
    { time: 9, score: 0.1, sceneChange: false }
  ];
  const clips = director.selectCandidates(frames, 10, {
    minShotSeconds: 1.5, maxShotSeconds: 6, targetSeconds: 30
  });
  assert.ok(clips.length >= 2);
  assert.ok(clips.every(clip => clip.end - clip.start >= 1.5));
  assert.ok(clips.every((clip, index) => index === 0 || clip.start >= clips[index - 1].end));
  const total = clips.reduce((sum, clip) => sum + clip.end - clip.start, 0);
  assert.ok(total <= 7.001);
});

test("uses motion hints to rank moments and keeps scene changes separate", () => {
  const frames = [
    { time: 0, score: 0.5, motion: 0, sceneChange: false },
    { time: 1.5, score: 0.5, motion: 0, sceneChange: false },
    { time: 3, score: 0.5, motion: 0, sceneChange: false },
    { time: 4.5, score: 0.5, motion: 0, sceneChange: false },
    { time: 6, score: 0.5, motion: 0, sceneChange: false },
    { time: 7.5, score: 0.5, motion: 0.9, sceneChange: false },
    { time: 9, score: 0.5, motion: 0, sceneChange: true },
    { time: 10.5, score: 0.5, motion: 0, sceneChange: false }
  ];
  const clips = director.selectCandidates(frames, 12, {
    minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 30
  });
  assert.ok(clips.some(clip => clip.motion > 0.2), "a moving moment should retain its motion score");
  assert.ok(clips.some(clip => clip.sceneChange), "scene changes should be tracked independently");
});

test("prefers visually distinct montage moments when coarse signatures are available", () => {
  const same = Array(16).fill(0.35);
  const different = Array(16).fill(0.8);
  const frames = [
    { time: 0, score: 0.9, motion: 0.1, signature: same },
    { time: 1.5, score: 0.95, motion: 0.1, signature: same },
    { time: 3, score: 0.9, motion: 0.1, signature: same },
    { time: 4.5, score: 0.85, motion: 0.1, signature: same },
    { time: 6, score: 0.8, motion: 0.1, signature: different },
    { time: 7.5, score: 0.85, motion: 0.1, signature: different },
    { time: 9, score: 0.9, motion: 0.1, signature: different },
    { time: 10.5, score: 0.8, motion: 0.1, signature: different }
  ];
  const clips = director.selectCandidates(frames, 12, {
    minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 8
  });
  assert.ok(clips.length >= 2);
  assert.ok(clips.some(clip => clip.signature?.[0] > 0.7), "a visually different moment should be retained");
});

test("ranks strong scene cuts above weak cuts while keeping scene strength bounded", () => {
  const frames = Array.from({ length: 24 }, (_, index) => ({
    time: index * 0.5, score: 0.65, motion: 0.15,
    sceneChange: index === 4 || index === 16,
    sceneChangeStrength: index === 4 ? 0.95 : 0.08,
    audioEnergy: 0.1, audioTransient: 0,
    signature: Array(16).fill(index < 12 ? 0.2 : 0.8)
  }));
  const clips = director.selectCandidates(frames, 12, {
    maxShotSeconds: 3, minShotSeconds: 1.5, targetSeconds: 7,
    minShotSeconds: 1.5, minShotSeconds: 1.5
  });
  assert.ok(clips.length > 0);
  assert.ok(clips.every(clip => clip.sceneChangeStrength >= 0 && clip.sceneChangeStrength <= 1));
  assert.ok(clips.some(clip => clip.sceneChangeStrength > 0.1));
});

test("plans adaptive montage transitions from scene changes, movement, rhythm and calm moments", () => {
  const planned = director.planTransitions([
    { id: "cut", sceneChange: true, motion: 0.1, audioTransient: 0, rhythmAlignment: 0 },
    { id: "beat", sceneChange: false, motion: 0.3, audioTransient: 0.1, rhythmAlignment: 0.9 },
    { id: "calm", sceneChange: false, motion: 0.1, audioTransient: 0.05, rhythmAlignment: 0 },
    { id: "last", sceneChange: false, motion: 0.9, audioTransient: 0.8, rhythmAlignment: 0.9 }
  ]);
  assert.deepEqual(planned.map(clip => clip.transitionSeconds), [0.08, 0.12, 0.28, 0]);
  assert.equal(planned[0].id, "cut");
});

test("estimates a steady local audio beat grid", () => {
  const energies = Array(140).fill(0.08);
  for (let i = 5; i < energies.length; i += 5) energies[i] = 0.95;
  const rhythm = director.estimateAudioRhythm(energies, 10);
  assert.equal(rhythm.bpm, 120);
  assert.ok(rhythm.confidence >= 0.35);
  assert.ok(rhythm.beatTimes.length > 3);
});

test("snaps montage clip boundaries to a confident beat grid without changing duration", () => {
  const clips = [
    { id: "a", start: 1.08, end: 2.58 },
    { id: "b", start: 4.12, end: 5.62 }
  ];
  const snapped = director.snapClipsToBeats(clips, [1, 2, 3, 4, 5], 0.8, 8);
  assert.equal(snapped[0].start, 1);
  assert.equal(snapped[1].start, 4);
  assert.equal(snapped[0].end - snapped[0].start, 1.5);
  assert.equal(snapped[1].end - snapped[1].start, 1.5);
  assert.ok(snapped.every(clip => clip.rhythmSnapped));
  assert.ok(snapped[0].end <= snapped[1].start);
});

test("keeps original clip timing when rhythm confidence is low or snapping would overlap", () => {
  const clips = [
    { id: "a", start: 1.08, end: 2.58 },
    { id: "b", start: 2.65, end: 4.15 }
  ];
  const lowConfidence = director.snapClipsToBeats(clips, [1, 2, 3], 0.2, 6);
  assert.equal(lowConfidence[0].start, 1.08);
  assert.equal(lowConfidence[0].rhythmSnapped, false);
  const overlapRisk = director.snapClipsToBeats(clips, [1.2, 2.5, 3], 0.9, 6, 0.2);
  assert.equal(overlapRisk[0].start, 1.08);
  assert.equal(overlapRisk[0].rhythmSnapped, false);
});

test("does not invent a tempo when audio peaks are too sparse", () => {
  const rhythm = director.estimateAudioRhythm([0, 0, 0, 0, 0, 0, 0, 0], 10);
  assert.equal(rhythm.bpm, null);
  assert.equal(rhythm.confidence, 0);
});

test("measures local audio-window energy without browser audio playback", () => {
  const samples = new Float32Array(48000);
  for (let i = 0; i < samples.length; i++) samples[i] = i % 2 ? 0.25 : -0.25;
  const buffer = {
    sampleRate: 48000,
    length: samples.length,
    numberOfChannels: 1,
    getChannelData: () => samples
  };
  const energy = director.audioWindowEnergy(buffer, 0.5, 0.2);
  assert.ok(energy > 0.9 && energy <= 1);
  assert.equal(director.audioWindowEnergy(null, 0.5), 0);
});

test("adds audio energy and transient signals to candidate ranking", () => {
  const frames = [
    { time: 0, score: 0.6, motion: 0.2, audioEnergy: 0.05, audioTransient: 0, sceneChange: false },
    { time: 1.5, score: 0.6, motion: 0.2, audioEnergy: 0.1, audioTransient: 0.05, sceneChange: false },
    { time: 3, score: 0.6, motion: 0.2, audioEnergy: 0.95, audioTransient: 0.85, sceneChange: false },
    { time: 4.5, score: 0.6, motion: 0.2, audioEnergy: 0.9, audioTransient: 0, sceneChange: false },
    { time: 6, score: 0.6, motion: 0.2, audioEnergy: 0.1, audioTransient: 0, sceneChange: false },
    { time: 7.5, score: 0.6, motion: 0.2, audioEnergy: 0.1, audioTransient: 0, sceneChange: false }
  ];
  const clips = director.selectCandidates(frames, 9, {
    minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 30
  });
  assert.ok(clips.some(clip => clip.audioEnergy > 0.5));
  assert.ok(clips.every(clip => clip.audioTransient >= 0 && clip.audioTransient <= 1));
});

test("keeps local audio analysis optional and bounded for mobile memory", () => {
  assert.match(source, /file\.size > 12 \* 1024 \* 1024 \|\| duration > 60/);
  assert.match(source, /context\.decodeAudioData\(encoded\)/);
  assert.match(source, /audioAnalyzed: Boolean\(audioEnergies\)/);
  assert.match(source, /videoUploaded: false, remoteInferenceUsed: false/);
});

test("scores temporal consistency instead of relying on isolated high-quality frames", () => {
  const frames = [
    { time: 0, score: 0.95, motion: 0.1, sceneChange: false },
    { time: 1.5, score: 0.05, motion: 0.9, sceneChange: false },
    { time: 3, score: 0.95, motion: 0.1, sceneChange: false },
    { time: 4.5, score: 0.72, motion: 0.35, sceneChange: false },
    { time: 6, score: 0.74, motion: 0.38, sceneChange: false },
    { time: 7.5, score: 0.73, motion: 0.36, sceneChange: false },
    { time: 9, score: 0.72, motion: 0.35, sceneChange: false },
    { time: 10.5, score: 0.73, motion: 0.37, sceneChange: false }
  ];
  const clips = director.selectCandidates(frames, 12, {
    minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 30
  });
  assert.ok(clips.length > 0);
  assert.ok(clips.every(clip => clip.visualConsistency >= 0 && clip.visualConsistency <= 1));
  assert.ok(clips.every(clip => clip.motionConsistency >= 0 && clip.motionConsistency <= 1));
  assert.ok(clips.some(clip => clip.visualConsistency < 0.9), "an unstable shot should be identified");
});

test("keeps a short source as a single short edit rather than inventing extra shots", () => {
  const frames = [
    { time: 0, score: 0.7, sceneChange: false },
    { time: 1, score: 0.9, sceneChange: false },
    { time: 2, score: 0.8, sceneChange: false }
  ];
  const clips = director.selectCandidates(frames, 2.57, {
    minShotSeconds: 1.5, maxShotSeconds: 6, targetSeconds: 30
  });
  assert.equal(clips.length, 1);
  assert.ok(clips[0].end <= 2.57);
});

test("respects a shorter requested montage target", () => {
  const frames = [
    { time: 0, score: 0.2, sceneChange: false },
    { time: 1.5, score: 0.9, sceneChange: false },
    { time: 3, score: 0.3, sceneChange: false },
    { time: 4.5, score: 0.2, sceneChange: true },
    { time: 6, score: 0.8, sceneChange: false },
    { time: 7.5, score: 0.2, sceneChange: false },
    { time: 9, score: 0.1, sceneChange: false }
  ];
  const clips = director.selectCandidates(frames, 10, {
    minShotSeconds: 1, maxShotSeconds: 3, targetSeconds: 3
  });
  const total = clips.reduce((sum, clip) => sum + clip.end - clip.start, 0);
  assert.ok(total <= 3.001);
});

test("plans subtle fades only at internal montage boundaries", () => {
  const opacity = director.transitionOpacity;
  assert.equal(opacity(0, 2, 0, 3, 0.2), 0);
  assert.equal(opacity(0.1, 2, 1, 3, 0.2), 0.5);
  assert.equal(opacity(2, 0.1, 1, 3, 0.2), 0.5);
  assert.equal(opacity(0, 2, 2, 3, 0.2), 1);
  assert.equal(opacity(2, 0, 2, 3, 0.2), 0);
  assert.equal(opacity(0, 0, 1, 2, 0), 0);
});


test("releases local preview and rendered object URLs when replacing files or leaving the page", () => {
  assert.match(testPage, /if\s*\(sourceUrl\)\s*\{\s*URL\.revokeObjectURL\(sourceUrl\)/);
  assert.match(testPage, /source\.pause\(\);source\.removeAttribute\("src"\);source\.load\(\)/);
  assert.match(testPage, /window\.addEventListener\("pagehide"/);
  assert.match(testPage, /URL\.revokeObjectURL\(sourceUrl\)/);
  assert.match(testPage, /URL\.revokeObjectURL\(outputUrl\)/);
});


test("connects local Neural Director analysis to the BEGAVO Studio editor", () => {
  assert.match(studioSource, /window\.__BEGAVO_NEURAL_DIRECTOR_ENABLED__\s*=\s*true/);
  assert.match(studioSource, /new URL\("begavo-neural-director\.js",\s*studioScriptUrl\)/);
  assert.match(studioSource, /director\.analyze\(sourceAtStart/);
  assert.match(studioSource, /startControl\.value=String\(clip\.sourceStart\)/);
  assert.match(studioSource, /endControl\.value=String\(clip\.sourceEnd\)/);
  assert.match(studioSource, /dispatchEvent\(new Event\("change"/);
});

test("clears Neural Director suggestions when a new source video is selected", () => {
  assert.match(studioSource, /neuralAnalysisController\?\.abort\(\)/);
  assert.match(studioSource, /neuralRenderController\?\.abort\(\)/);
  assert.match(studioSource, /neuralAnalysis=null/);
  assert.match(studioSource, /neuralResults\.replaceChildren\(\)/);

});


test("offers selectable Neural Director clips and renders a multi-clip montage inside Studio", () => {
  assert.match(studioSource, /selectedNeuralClips=new Set\(result\.clips\.map\(clip=>clip\.id\)\)/);
  assert.match(studioSource, /Ta med i montaget/);
  assert.match(studioSource, /director\.createRenderPlan\(\{source:neuralAnalysis\.source,clips:selected\}\)/);
  assert.match(studioSource, /director\.renderPlanToBlob\(sourceFile,plan/);
  assert.match(studioSource, /progress\.phase==="rendering"/);
  assert.match(studioSource, /saveFinalDraft\(\)/);
});

test("supports cancelling montage rendering and cleans up its output URL", () => {
  assert.match(studioSource, /neuralRenderController=new AbortController\(\)/);
  assert.match(studioSource, /neuralCancelButton\.onclick=\(\)=>neuralRenderController\?\.abort\(\)/);
  assert.match(studioSource, /window\.addEventListener\("pagehide"/);
  assert.match(studioSource, /URL\.revokeObjectURL\(neuralOutputUrl\)/);
});

test("restores the previous preview when saving a rendered montage fails", () => {
  assert.match(studioSource, /if\(!saved\)\{\s*selectedFile=previousSelectedFile;\s*selectedDuration=previousDuration;\s*studioRendered=previousStudioRendered;\s*preview\.src=previousPreviewSrc;\s*preview\.load\(\);/);

});


test("carries Studio visual effects, captions and BEGAVO branding into montage rendering", () => {
  assert.match(source, /const filterMap = \{/);
  assert.match(source, /const effectMap = \{/);
  assert.match(source, /paint\.filter = visualFilter/);
  assert.match(source, /const overlayText = String\(options\.overlayText/);
  assert.match(source, /paint\.fillText\("BEGA"/);
  assert.match(studioSource, /filter:section\.querySelector\("#begavoVideoFilter"\)\.value/);
  assert.match(studioSource, /effect:section\.querySelector\("#begavoAIEffect"\)\.value/);
  assert.match(studioSource, /overlayText:section\.querySelector\("#begavoOverlayText"\)\.value/);
  assert.match(studioSource, /textPosition:section\.querySelector\("#begavoTextPosition"\)\.value/);
});


test("mixes optional Studio soundtrack with the original montage audio", () => {
  assert.match(source, /const musicPatterns = \{/);
  assert.match(source, /musicGain\.connect\(audioDestination\)/);
  assert.match(source, /sourceNode\.connect\(originalGainNode\)/);
  assert.match(source, /originalGainNode\.connect\(audioDestination\)/);
  assert.match(source, /musicNodes\.forEach\(node =>/);
  assert.match(studioSource, /soundtrack:section\.querySelector\("#begavoSoundtrack"\)\.value/);
  assert.match(studioSource, /musicVolume:Math\.max\(0,Math\.min\(1/);
});



test("starts montage soundtrack at the first clip instead of during source seeking", () => {
  assert.match(source, /await playWithAbort\(video, signal\);\s*if \(index === 0\) scheduleMusic\(\)/);
  assert.match(source, /const musicStartAt = audioContext\.currentTime \+ \.05/);
});


test("retains the original source for montage revisions and restores the previous final on save failure", () => {
  assert.match(studioSource, /let neuralSourceFile=null/);
  assert.match(studioSource, /const sourceFile=neuralSourceFile\|\|selectedFile/);
  assert.match(studioSource, /if\(previousSelectedFile===sourceFile\)await saveDraft\(\)/);
  assert.match(studioSource, /fileInput\.disabled=true/);
  assert.match(studioSource, /selectedFile=previousSelectedFile;\s*selectedDuration=previousDuration;\s*studioRendered=previousStudioRendered/);
});


test("respects the selected original-audio volume while mixing the soundtrack", () => {
  assert.match(source, /const originalVolume = clamp\(finite\(options\.originalVolume, 1\), 0, 1\)/);
  assert.match(source, /originalGainNode\.gain\.value = originalVolume/);
  assert.match(source, /sourceNode\.connect\(originalGainNode\)/);
  assert.match(studioSource, /originalVolume:Math\.max\(0,Math\.min\(1,Number\(section\.querySelector\("#begavoOriginalVolume"\)\.value\)\/100\)\)/);
});


test("respects Studio playback speed and validates final montage duration", () => {
  assert.match(source, /const playbackSpeed = clamp\(finite\(options\.playbackSpeed, 1\), \.5, 2\)/);
  assert.match(source, /const renderedDuration = validated\.outputDuration \/ playbackSpeed/);
  assert.match(source, /video\.playbackRate = playbackSpeed/);
  assert.match(studioSource, /const renderedDuration=plan\.outputDuration\/playbackSpeed/);
  assert.match(studioSource, /playbackSpeed,/);
});


test("reports video privacy without claiming the script itself made no network request", () => {
  assert.match(source, /videoUploaded: false, remoteInferenceUsed: false/);
  assert.match(source, /The source video is never uploaded/);
  assert.doesNotMatch(source, /networkUsed: false/);
});


test("standalone test page enables the same runtime gate used by Studio", () => {
  assert.match(testPage, /window\.__BEGAVO_NEURAL_DIRECTOR_ENABLED__\s*=\s*true/);
});


test("uses bounded resolution-aware bitrate for montage export", () => {
  assert.match(source, /new Recorder\(stream, \{ \.\.\.recordingOptions, mimeType \}\)/);
  assert.match(source, /videoBitsPerSecond: width >= 1000 \? 2400000 : 1400000/);
  assert.match(source, /audioBitsPerSecond: 128000/);
});


test("assigns transparent evidence levels and explanations to clip candidates", () => {
  const assess = director.assessClipEvidence;
  const strong = assess({ score: 0.82, visualConsistency: 0.9, motionConsistency: 0.9, motion: 0.5, sceneChangeStrength: 0.5, audioTransient: 0.4, rhythmAlignment: 0.8 });
  assert.equal(strong.evidenceLevel, "strong");
  assert.equal(strong.evidenceLabel, "Starkt underlag");
  assert.ok(strong.evidence.includes("Högt samlat bildbetyg"));
  assert.ok(strong.evidence.includes("Synlig rörelse"));
  const moderate = assess({ score: 0.58, visualConsistency: 0.7, motionConsistency: 0.8 });
  assert.equal(moderate.evidenceLevel, "moderate");
  assert.equal(moderate.evidenceLabel, "Visst underlag");
  const weak = assess({ score: 0.2, visualConsistency: 0.4, motionConsistency: 0.3 });
  assert.equal(weak.evidenceLevel, "weak");
  assert.ok(weak.evidence.includes("Ojämn bildkvalitet"));
  assert.ok(weak.evidence.includes("Ojämn rörelse"));
});

test("clamps evidence metrics and never describes heuristic evidence as AI certainty", () => {
  const result = director.assessClipEvidence({ score: 4, visualConsistency: 3, motionConsistency: 3, motion: 2 });
  assert.equal(result.evidenceLevel, "strong");
  assert.ok(Array.isArray(result.evidence));
  assert.doesNotMatch(JSON.stringify(result), /AI|säker|garanterad/i);
});


test("shows evidence level and supporting signals beside each suggested Studio clip", () => {
  assert.match(studioSource, /clip\.evidenceLabel\|\|"Underlag ej bedömt"/);
  assert.match(studioSource, /clip\.evidence\.join\(" · "\)/);
  assert.match(studioSource, /details\.append\(heading,reason,evidence\)/);
});


test("measures color variation locally and distinguishes colorful frames from grayscale", () => {
  const colorfulPixels = new Uint8ClampedArray([
    255, 0, 0, 255, 0, 255, 0, 255,
    0, 0, 255, 255, 255, 255, 0, 255
  ]);
  const grayPixels = new Uint8ClampedArray([
    80, 80, 80, 255, 120, 120, 120, 255,
    160, 160, 160, 255, 200, 200, 200, 255
  ]);
  const contextFor = pixels => ({ getImageData: () => ({ data: pixels }) });
  const colorful = director.frameMetrics(contextFor(colorfulPixels), 2, 2);
  const grayscale = director.frameMetrics(contextFor(grayPixels), 2, 2);
  assert.ok(colorful.colorfulness > 0.5);
  assert.equal(grayscale.colorfulness, 0);
});

test("uses color variation as a bounded supporting signal in clip selection", () => {
  const clips = director.selectCandidates([
    { time: 0, score: 0.6, motion: 0.2, colorfulness: 0.9 },
    { time: 1.5, score: 0.6, motion: 0.2, colorfulness: 0.9 },
    { time: 3, score: 0.6, motion: 0.2, colorfulness: 0.1 },
    { time: 4.5, score: 0.6, motion: 0.2, colorfulness: 0.1 },
    { time: 6, score: 0.6, motion: 0.2, colorfulness: 0.1 },
    { time: 7.5, score: 0.6, motion: 0.2, colorfulness: 0.1 }
  ], 9, { minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 30 });
  assert.ok(clips.every(clip => clip.colorfulness >= 0 && clip.colorfulness <= 1));
  assert.ok(clips.some(clip => clip.colorfulness > 0.5));
});

test("explains color variation without implying object recognition", () => {
  const result = director.assessClipEvidence({ score: 0.7, visualConsistency: 0.8, colorfulness: 0.8 });
  assert.ok(result.evidence.includes("Tydlig färgvariation"));
  assert.doesNotMatch(JSON.stringify(result), /person|objekt|igenkänning/i);
});


test("measures clipped shadows and highlights in local frame pixels", () => {
  const darkPixels = new Uint8ClampedArray([0, 0, 0, 255, 8, 8, 8, 255, 40, 40, 40, 255, 90, 90, 90, 255]);
  const brightPixels = new Uint8ClampedArray([255, 255, 255, 255, 250, 250, 250, 255, 210, 210, 210, 255, 150, 150, 150, 255]);
  const contextFor = pixels => ({ getImageData: () => ({ data: pixels }) });
  const dark = director.frameMetrics(contextFor(darkPixels), 2, 2);
  const bright = director.frameMetrics(contextFor(brightPixels), 2, 2);
  assert.ok(dark.shadowClipping > 0.4);
  assert.equal(dark.highlightClipping, 0);
  assert.ok(bright.highlightClipping > 0.4);
  assert.equal(bright.shadowClipping, 0);
});

test("propagates color and exposure signals into selected clip proposals", () => {
  const frames = Array.from({ length: 8 }, (_, index) => ({
    time: index * 1.5, score: 0.8, motion: 0.2, colorfulness: 0.7,
    shadowClipping: index < 4 ? 0.4 : 0.02,
    highlightClipping: index < 4 ? 0.2 : 0.01,
    sceneChange: false
  }));
  const clips = director.selectCandidates(frames, 12, {
    minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 8
  });
  assert.ok(clips.length > 0);
  assert.ok(clips.every(clip => clip.colorfulness >= 0 && clip.colorfulness <= 1));
  assert.ok(clips.every(clip => clip.exposureClipping >= 0 && clip.exposureClipping <= 1));
  assert.ok(clips.some(clip => clip.shadowClipping > 0));
});

test("explains exposure clipping without treating it as semantic scene understanding", () => {
  const result = director.assessClipEvidence({
    score: 0.6, visualConsistency: 0.7, shadowClipping: 0.45, highlightClipping: 0.2
  });
  assert.ok(result.evidence.includes("Många mycket mörka bildpartier"));
  assert.ok(result.evidence.includes("Risk för utfrätta ljusa partier"));
  assert.doesNotMatch(JSON.stringify(result), /person|objekt|ansikte|igenkänning/i);
});


test("carries measured image detail into clip proposals and explains it cautiously", () => {
  const frames = Array.from({ length: 8 }, (_, index) => ({
    time: index * 1.5, score: 0.7, motion: 0.2,
    detail: index < 4 ? 0.6 : 0.04, colorfulness: 0.2,
    sceneChange: false
  }));
  const clips = director.selectCandidates(frames, 12, {
    minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 8
  });
  assert.ok(clips.length > 0);
  assert.ok(clips.every(clip => clip.detail >= 0 && clip.detail <= 1));
  const clear = director.assessClipEvidence({ score: 0.7, detail: 0.6 });
  const sparse = director.assessClipEvidence({ score: 0.5, detail: 0.08 });
  assert.ok(clear.evidence.includes("Synliga bilddetaljer"));
  assert.ok(sparse.evidence.includes("Få synliga bilddetaljer"));
  assert.doesNotMatch(JSON.stringify([clear, sparse]), /autofokus|skärpa garanterad|ansikte|objekt/i);
});


test("measures coarse spatial coherence without claiming camera tracking", () => {
  const previous = { signature: Array(16).fill(0.2) };
  const broad = { signature: Array(16).fill(0.35) };
  const localized = { signature: Array.from({ length: 16 }, (_, index) => index === 5 ? 0.8 : 0.2) };
  const broadChange = director.frameChangeMetrics(previous, broad);
  const localChange = director.frameChangeMetrics(previous, localized);
  assert.ok(broadChange.difference > 0);
  assert.ok(broadChange.coherence > localChange.coherence);
  assert.equal(director.frameChangeMetrics(previous, previous).coherence, 0);
});

test("passes spatial change coherence into clip evidence and selected proposals", () => {
  const frames = Array.from({ length: 8 }, (_, index) => ({
    time: index * 1.5, score: 0.7, motion: 0.4,
    visualChangeCoherence: index < 4 ? 0.8 : 0.1,
    detail: 0.3, sceneChange: false
  }));
  const clips = director.selectCandidates(frames, 12, {
    minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 8
  });
  assert.ok(clips.length > 0);
  assert.ok(clips.every(clip => clip.visualChangeCoherence >= 0 && clip.visualChangeCoherence <= 1));
  const evidence = director.assessClipEvidence({ score: 0.7, visualChangeCoherence: 0.8 });
  assert.ok(evidence.evidence.includes("Bred visuell förändring över bildytan"));
  assert.doesNotMatch(JSON.stringify(evidence), /kameraspårning|objektigenkänning|personigenkänning/i);
});


test("measures exposure stability across sampled frames and carries it into clip proposals", () => {
  const frames = Array.from({ length: 8 }, (_, index) => ({
    time: index * 1.5, score: 0.7, motion: 0.2,
    brightness: index < 4 ? (index % 2 ? 0.9 : 0.1) : 0.5,
    sceneChange: false
  }));
  const clips = director.selectCandidates(frames, 12, {
    minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 8
  });
  assert.ok(clips.length > 0);
  assert.ok(clips.every(clip => clip.brightnessStability >= 0 && clip.brightnessStability <= 1));
  assert.ok(clips.some(clip => clip.brightnessStability < 0.9));
  assert.ok(clips.some(clip => clip.brightnessStability > 0.99));
});

test("explains unstable brightness without claiming automatic exposure correction", () => {
  const result = director.assessClipEvidence({ score: 0.6, brightnessStability: 0.3 });
  assert.ok(result.evidence.includes("Ljusstyrkan varierar mellan bildrutorna"));
  assert.doesNotMatch(JSON.stringify(result), /exponeringskorrigering|automatisk korrigering/i);
});


test("measures frame color balance and distinguishes neutral from tinted images", () => {
  const neutralPixels = new Uint8ClampedArray([120,120,120,255,180,180,180,255,90,90,90,255,150,150,150,255]);
  const warmPixels = new Uint8ClampedArray([180,90,40,255,220,130,60,255,140,70,30,255,200,110,50,255]);
  const contextFor = pixels => ({ getImageData: () => ({ data: pixels }) });
  const neutral = director.frameMetrics(contextFor(neutralPixels), 2, 2);
  const warm = director.frameMetrics(contextFor(warmPixels), 2, 2);
  assert.ok(Array.isArray(neutral.colorBalance));
  assert.equal(neutral.colorBalance.length, 3);
  assert.ok(warm.colorBalance[0] > warm.colorBalance[2]);
});

test("penalizes unstable color balance and keeps stability bounded", () => {
  const frames = Array.from({ length: 8 }, (_, index) => ({
    time: index * 1.5, score: 0.7, motion: 0.2,
    colorBalance: index % 2 === 0 ? [1.5,0.8,0.5] : [0.7,1.0,1.4],
    sceneChange: false
  }));
  const clips = director.selectCandidates(frames, 12, { minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 8 });
  assert.ok(clips.length > 0);
  assert.ok(clips.every(clip => clip.colorBalanceStability >= 0 && clip.colorBalanceStability <= 1));
  assert.ok(clips.some(clip => clip.colorBalanceStability < 0.99));
});

test("explains color cast changes without claiming automatic correction", () => {
  const result = director.assessClipEvidence({ score: 0.6, colorBalanceStability: 0.3 });
  assert.ok(result.evidence.includes("Färgtonen skiftar mellan bildrutorna"));
  assert.doesNotMatch(JSON.stringify(result), /vitbalans korrigerad|automatisk färgkorrigering/i);
});


test("preserves average RGB balance as a color composition hint for clip selection", () => {
  const frames = Array.from({ length: 8 }, (_, index) => ({
    time: index * 1.5, score: 0.7, motion: 0.2,
    colorBalance: index < 4 ? [1.4,0.8,0.6] : [0.6,0.9,1.4],
    sceneChange: false
  }));
  const clips = director.selectCandidates(frames, 12, { minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 8 });
  assert.ok(clips.length > 0);
  assert.ok(clips.every(clip => Array.isArray(clip.meanColorBalance) && clip.meanColorBalance.length === 3));
  assert.ok(clips.every(clip => clip.meanColorBalance.every(value => value >= 0 && value <= 2)));
});

test("avoids selecting repeated clips with nearly identical average color composition", () => {
  const frames = [];
  for (let i = 0; i < 12; i++) {
    const colorBalance = i < 4 ? [1.5,0.7,0.5] : i < 8 ? [1.49,0.71,0.51] : [0.5,0.8,1.5];
    frames.push({ time: i * 1.5, score: 0.8, motion: 0.2, colorBalance, sceneChange: false });
  }
  const clips = director.selectCandidates(frames, 18, { minShotSeconds: 1.5, maxShotSeconds: 3, targetSeconds: 12 });
  assert.ok(clips.length > 0);
  for (let i = 0; i < clips.length; i++) {
    for (let j = i + 1; j < clips.length; j++) {
      const a = clips[i].meanColorBalance, b = clips[j].meanColorBalance;
      const distance = a.reduce((sum, value, channel) => sum + Math.abs(value - b[channel]), 0) / 3;
      assert.ok(distance >= 0.035, "selected clips should not repeat near-identical color composition");
    }
  }
});


test("keeps expanded creative color looks available in preview and montage export", () => {
  const indexHtml = fs.readFileSync(require("node:path").join(__dirname, "../site/index.html"), "utf8");
  const looks = ["bleach","arctic","amber","cyanotype","faded","tungsten","technicolor","xpro","emerald","rose"];
  for (const look of looks) {
    assert.match(indexHtml, new RegExp('option value="' + look + '"'));
    assert.match(studioSource, new RegExp(look + ':"'));
    assert.match(source, new RegExp(look + ':"'));
  }
});


test("whitelists supported baked-in visual effect layers and safely defaults unknown values", () => {
  for (const preset of ["none","vignette","grain","lightLeak","glow","scanlines"]) {
    assert.equal(director.normalizeVisualFx(preset), preset);
  }
  for (const unsafe of ["<script>","blur(100px)","unknown",null,{}]) {
    assert.equal(director.normalizeVisualFx(unsafe), "none");
  }
  for (const preset of ["vignette","grain","lightLeak","glow","scanlines"]) {
    assert.match(testPage + studioSource + source, new RegExp(preset));
  }
});


test("validates and renders deterministic time-based motion effects", () => {
  for (const preset of ["none","dust","sparkle","lightSweep"]) assert.equal(director.normalizeMotionFx(preset), preset);
  for (const invalid of ["script","url(x)",null,{}]) assert.equal(director.normalizeMotionFx(invalid), "none");
  const calls = [];
  const gradient = { addColorStop() {} };
  const ctx = {
    save(){}, restore(){}, createLinearGradient(){return gradient;}, fillRect(){calls.push("fillRect");},
    beginPath(){}, arc(){calls.push("arc");}, fill(){calls.push("fill");}, moveTo(){}, lineTo(){}, stroke(){},
    set globalAlpha(v){}, set fillStyle(v){}, set strokeStyle(v){}, set lineWidth(v){}
  };
  director.drawMotionFx(ctx, 720, 1280, "dust", 1.25, 0.8, 0.7);
  assert.ok(calls.includes("arc"));
  calls.length=0;
  director.drawMotionFx(ctx, 720, 1280, "lightSweep", 2.5);
  assert.ok(calls.includes("fillRect"));
  calls.length=0;
  director.drawMotionFx(ctx, 720, 1280, "none", 2.5);
  assert.equal(calls.length, 0);
});


test("normalizes native face detections and safely ignores invalid boxes", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(director.normalizeFaceBoxes([
    { boundingBox: { x: 10, y: 20, width: 40, height: 50 } },
    { boundingBox: { x: -5, y: 0, width: 20, height: 20 } },
    { boundingBox: { x: 0, y: 0, width: 0, height: 0 } },
    {}
  ], 100, 100))), [
    { x: 0.1, y: 0.2, width: 0.4, height: 0.5 },
    { x: 0, y: 0, width: 0.2, height: 0.2 }
  ]);
  assert.equal(director.normalizeFaceFilter("dog"), "dog");
  assert.equal(director.normalizeFaceFilter("unknown"), "none");
});

test("estimates bounded screen-space face movement without claiming facial expression recognition", () => {
  const before = [{ x: .2, y: .2, width: .3, height: .4 }];
  const after = [{ x: .25, y: .24, width: .32, height: .4 }];
  const motion = director.estimateFaceMotion(before, after);
  assert.equal(motion.available, true);
  assert.ok(motion.horizontal > 0);
  assert.ok(motion.vertical > 0);
  assert.ok(motion.intensity >= 0 && motion.intensity <= 1);
  assert.equal(director.estimateFaceMotion(before, []).available, false);
  assert.equal(director.estimateFaceMotion([], after).intensity, 0);
  assert.doesNotMatch(JSON.stringify(motion), /smile|happy|sad|expression/i);
});

test("draws face decorations only for supported filter names and detected boxes", () => {
  const calls = [];
  const ctx = {
    save(){}, restore(){}, beginPath(){calls.push("path");}, moveTo(){}, lineTo(){}, closePath(){},
    fill(){calls.push("fill");}, stroke(){}, ellipse(){}, arc(){}, roundRect(){}, strokeRect(){},
    set fillStyle(v){}, set strokeStyle(v){}, set lineWidth(v){}, set lineCap(v){}, set lineJoin(v){}
  };
  director.drawFaceDecoration(ctx, 720, 1280, "crown", [{x:.3,y:.3,width:.4,height:.3}]);
  assert.ok(calls.includes("fill"));
  calls.length=0;
  director.drawFaceDecoration(ctx, 720, 1280, "none", [{x:.3,y:.3,width:.4,height:.3}]);
  assert.equal(calls.length, 0);
});


test("matches face boxes consistently when native detector order changes", () => {
  const prior = [
    { x: .1, y: .2, width: .2, height: .3 },
    { x: .7, y: .2, width: .2, height: .3 }
  ];
  const reversed = [
    { x: .68, y: .21, width: .2, height: .3 },
    { x: .12, y: .2, width: .2, height: .3 }
  ];
  const matched = JSON.parse(JSON.stringify(director.matchFaceBoxes(prior, reversed)));
  assert.equal(matched[0].x, .12);
  assert.equal(matched[1].x, .68);
  assert.equal(matched[0].trackingMatch, true);
  assert.equal(matched[1].trackingMatch, true);
  const disappeared = director.matchFaceBoxes(prior, []);
  assert.deepEqual(JSON.parse(JSON.stringify(disappeared)), []);
});

test("smooths matching face boxes without carrying stale unmatched faces", () => {
  const prior = [{ x: .1, y: .2, width: .3, height: .4 }, { x: .7, y: .2, width: .2, height: .3 }];
  const next = [{ x: .2, y: .3, width: .4, height: .5 }];
  const smoothed = JSON.parse(JSON.stringify(director.smoothFaceBoxes(prior, next, .5)));
  assert.deepEqual(smoothed, [{ x: .15000000000000002, y: .25, width: .35, height: .45 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(director.smoothFaceBoxes(prior, [], .5))), []);
});

test("supports glasses decoration on canvas contexts without roundRect", () => {
  const calls = [];
  const ctx = {
    save(){}, restore(){}, beginPath(){}, rect(){calls.push("rect");}, moveTo(){}, lineTo(){},
    fill(){}, stroke(){}, set fillStyle(v){}, set strokeStyle(v){}, set lineWidth(v){},
    set lineCap(v){}, set lineJoin(v){}
  };
  director.drawFaceDecoration(ctx, 720, 1280, "glasses", [{x:.3,y:.3,width:.4,height:.3}]);
  assert.equal(calls.length, 2);
});


test("benchmark manifest is empty, versioned and split-ready without shipping user media", () => {
  const manifestPath = require("node:path").join(__dirname, "fixtures/neural-director-benchmark-manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.status, "empty-by-design");
  assert.deepEqual(JSON.parse(JSON.stringify(manifest.splits)), ["train", "validation", "held-out-test"]);
  assert.deepEqual(JSON.parse(JSON.stringify(manifest.cases)), []);
  assert.ok(manifest.requiredCaseFields.includes("mediaSha256"));
  assert.ok(manifest.requiredCaseFields.includes("rightsReference"));
  assert.ok(manifest.requiredCaseFields.includes("annotationVersion"));
});

test("EDL names image detail accurately instead of implying detail consistency", () => {
  assert.match(source, /"image-detail"/);
  assert.doesNotMatch(source, /"detail-consistency"/);
});


test("director test page provides a typed creative brief and optional Swedish speech input", () => {
  assert.match(testPage, /id="directorBrief"/);
  assert.match(testPage, /id="mic"/);
  assert.match(testPage, /window\\.SpeechRecognition\\s*\\|\\|\\s*window\\.webkitSpeechRecognition/);
  assert.match(testPage, /recognition\.lang="sv-SE"/);
  assert.match(testPage, /Skriv instruktionen i rutan/);
  assert.match(testPage, /taligenkänning kan däremot behandlas av webbläsarens eller enhetens tal-tjänst/);
});

test("director brief changes bounded edit pacing instead of claiming semantic AI understanding", () => {
  assert.match(testPage, /function directorSettings\(text, duration\)/);
  assert.match(testPage, /settings\.minShotSeconds=\.7/);
  assert.match(testPage, /settings\.maxShotSeconds=6/);
  assert.match(testPage, /\.\.\.brief\.settings/);
  assert.match(testPage, /påverkar klipplängd och urvalstempo, inte motiv eller berättelse/);
});
