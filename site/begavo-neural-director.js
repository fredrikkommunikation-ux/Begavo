/* BEGAVO Neural Director — local analysis prototype.
 * Analysis and rendering run in the browser after this script is loaded.
 * The source video is never uploaded; no remote model or inference API is used.
 * Heuristic image scoring, NOT an AI model. Produces a reviewable EDL only.
 * Dormant unless window.__BEGAVO_NEURAL_DIRECTOR_ENABLED__ === true.
 */
(() => {
  "use strict";
  if (typeof window === "undefined" || window.__BEGAVO_NEURAL_DIRECTOR_ENABLED__ !== true) return;
  if (window.BEGAVO_NeuralDirector) return;

  const MODEL_API_VERSION = 1;
  const MODEL_TASKS = new Set(["scene", "object", "action", "speech", "audio-event", "embedding", "tracking"]);
  // Deliberately empty until exact weight files pass license, provenance and
  // device qualification. Adapter-supplied flags are never trusted as proof.
  const QUALIFIED_MODEL_WEIGHTS = new Map();

  function normalizeModelManifest(manifest) {
    if (!manifest || typeof manifest !== "object") return null;
    const id = String(manifest.id || "").trim();
    const version = String(manifest.version || "").trim();
    const runtime = String(manifest.runtime || "");
    if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(id) || !version || runtime !== "local") return null;
    const capabilities = Array.isArray(manifest.capabilities)
      ? [...new Set(manifest.capabilities.filter(value => MODEL_TASKS.has(value)))] : [];
    if (!capabilities.length) return null;
    return Object.freeze({
      apiVersion: MODEL_API_VERSION, id, version, runtime: "local",
      capabilities: Object.freeze(capabilities),
      license: String(manifest.license || "unspecified").slice(0, 120),
      weightsVerified: false
    });
  }

  function normalizeModelObservations(result, duration) {
    const limit = Math.max(0, finite(duration, 0));
    const items = Array.isArray(result) ? result : result && Array.isArray(result.observations) ? result.observations : [];
    return items.slice(0, 2000).flatMap(item => {
      if (!item || typeof item !== "object") return [];
      const timestamp = finite(item.timestamp, -1);
      const confidence = finite(item.confidence, -1);
      const task = String(item.task || "");
      const label = String(item.label || "").trim().slice(0, 160);
      if (!MODEL_TASKS.has(task) || !label || timestamp < 0 || timestamp > limit || confidence < 0 || confidence > 1) return [];
      const observation = { task, label, timestamp: Number(timestamp.toFixed(3)), confidence: Number(confidence.toFixed(4)) };
      if (item.trackId !== undefined && item.trackId !== null) observation.trackId = String(item.trackId).slice(0, 80);
      return [observation];
    });
  }

  function attachModelEvidence(candidates, observations) {
    if (!Array.isArray(candidates)) return [];
    const maxCandidateEnd = candidates.reduce((max, candidate) => Math.max(max, finite(candidate?.end, 0)), 0);
    const valid = normalizeModelObservations(observations, maxCandidateEnd);
    return candidates.map(candidate => {
      const matched = valid.filter(item => item.timestamp >= candidate.start && item.timestamp <= candidate.end);
      const taskBest = new Map();
      for (const item of matched) taskBest.set(item.task, Math.max(taskBest.get(item.task) || 0, item.confidence));
      const confidence = taskBest.size
        ? [...taskBest.values()].reduce((sum, value) => sum + value, 0) / taskBest.size : 0;
      const labels = [...new Set(matched.filter(item => item.confidence >= 0.35).map(item => item.label))].slice(0, 8);
      // Semantic evidence can influence ordering, but is deliberately capped
      // until the model has passed BEGAVO's own held-out evaluation.
      const modelBoost = confidence * Math.min(0.08, taskBest.size * 0.02);
      return {
        ...candidate,
        score: clamp(finite(candidate.score, 0) + modelBoost, 0, 1),
        modelConfidence: Number(confidence.toFixed(4)),
        modelEvidence: labels,
        modelObservationCount: matched.length
      };
    });
  }

  async function runLocalModel(adapter, input, duration, signal) {
    checkAbort(signal);
    if (!adapter || typeof adapter.infer !== "function") return { status: "unavailable", observations: [], manifest: null };
    const manifest = normalizeModelManifest(adapter.manifest);
    if (!manifest) return { status: "rejected", observations: [], manifest: null };
    const raw = await adapter.infer(input, { signal, apiVersion: MODEL_API_VERSION });
    checkAbort(signal);
    const observations = normalizeModelObservations(raw, duration);
    // Only an exact, reviewed model id/version/hash can be activated. The
    // adapter cannot self-certify its own weights via a manifest boolean.
    const qualificationKey = QUALIFIED_MODEL_WEIGHTS.get(manifest.id);
    const suppliedHash = String(adapter.manifest.weightsSha256 || "").toLowerCase();
    const verified = Boolean(qualificationKey && qualificationKey.version === manifest.version &&
      qualificationKey.sha256 === suppliedHash && qualificationKey.license === manifest.license);
    if (!verified) return { status: "unverified", manifest, observations: [], weightsVerified: false };
    return { status: "complete", manifest, observations, weightsVerified: true };
  }

  const DEFAULTS = Object.freeze({
    sampleRate: 1.5, maxSamples: 600, targetSeconds: 30,
    minShotSeconds: 1.5, maxShotSeconds: 6,
    sceneCutThreshold: 0.22, maxDimension: 160, seekTimeoutMs: 12000
  });
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const finite = (n, fallback) => Number.isFinite(Number(n)) ? Number(n) : fallback;
  const abortError = () => new DOMException("Analysen avbröts.", "AbortError");
  function checkAbort(signal) { if (signal?.aborted) throw abortError(); }

  function resumeAudioContext(context, signal, timeoutMs = 10000) {
    checkAbort(signal);
    if (context.state === "running") return Promise.resolve();
    return new Promise((resolve, reject) => {
      let timer;
      const cleanup = () => {
        clearTimeout(timer);
        context.removeEventListener("statechange", onStateChange);
        signal?.removeEventListener("abort", onAbort);
      };
      const fail = error => { cleanup(); reject(error); };
      const succeed = () => { cleanup(); resolve(); };
      const onStateChange = () => {
        if (context.state === "running") succeed();
        else if (context.state === "closed") fail(new Error("Ljudmotorn stängdes innan exporten startade."));
      };
      const onAbort = () => fail(abortError());
      context.addEventListener("statechange", onStateChange);
      signal?.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(() => fail(new Error("Ljudmotorn svarade inte. Tryck på Rendera igen och kontrollera webbläsarens ljudbehörighet.")), timeoutMs);
      let resume;
      try { resume = context.resume(); }
      catch (error) { fail(error); return; }
      Promise.resolve(resume).then(onStateChange, fail);
      if (signal?.aborted) onAbort();
      else onStateChange();
    });
  }

  function playWithAbort(video, signal) {
    checkAbort(signal);
    return new Promise((resolve, reject) => {
      const cleanup = () => signal?.removeEventListener("abort", onAbort);
      const onAbort = () => { try { video.pause(); } catch (_) {} cleanup(); reject(abortError()); };
      signal?.addEventListener("abort", onAbort, { once: true });
      let playback;
      try { playback = video.play(); } catch (error) { cleanup(); reject(error); return; }
      Promise.resolve(playback).then(() => {
        cleanup();
        if (signal?.aborted) reject(abortError()); else resolve();
      }, error => { cleanup(); reject(error); });
      if (signal?.aborted) onAbort();
    });
  }

  function waitFor(target, eventName, ready, timeoutMs, signal) {
    if (ready()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let timer;
      const cleanup = () => {
        clearTimeout(timer);
        target.removeEventListener(eventName, onReady);
        target.removeEventListener("error", onError);
        signal?.removeEventListener("abort", onAbort);
      };
      const onReady = () => { if (!ready()) return; cleanup(); resolve(); };
      const onError = () => { cleanup(); reject(new Error("Videon kunde inte läsas i webbläsaren.")); };
      const onAbort = () => { cleanup(); reject(abortError()); };
      target.addEventListener(eventName, onReady);
      target.addEventListener("error", onError, { once: true });
      signal?.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(() => { cleanup(); reject(new Error("Videon svarade inte vid analys.")); }, timeoutMs);
      if (signal?.aborted) onAbort();
      else if (ready()) onReady();
    });
  }

  function frameMetrics(ctx, width, height) {
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const gray = new Float32Array(width * height);
    let sum = 0, sum2 = 0, edge = 0, chromaSum = 0, redSum = 0, greenSum = 0, blueSum = 0, shadowPixels = 0, highlightPixels = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const red = pixels[p], green = pixels[p + 1], blue = pixels[p + 2];
      const value = .2126 * red + .7152 * green + .0722 * blue;
      gray[y * width + x] = value; sum += value; sum2 += value * value;
      redSum += red; greenSum += green; blueSum += blue;
      if (value <= 12) shadowPixels++;
      if (value >= 243) highlightPixels++;
      chromaSum += (Math.max(red, green, blue) - Math.min(red, green, blue)) / 255;
    }
    for (let y = 1; y < height - 1; y += 2) for (let x = 1; x < width - 1; x += 2) {
      const i = y * width + x;
      edge += Math.abs(gray[i - width] + gray[i - 1] - 4 * gray[i] + gray[i + 1] + gray[i + width]);
    }
    const count = width * height, mean = sum / count;
    const variance = Math.max(0, sum2 / count - mean * mean);
    const colorBalance = [redSum, greenSum, blueSum].map(value => clamp((value / count) / Math.max(1, mean), 0, 2));
    // A 4x4 luminance map preserves rough screen position. This is a
    // lightweight visual-change signal, not optical-flow motion tracking.
    const signature = [];
    for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
      const x0 = Math.floor(gx * width / 4), x1 = Math.max(x0 + 1, Math.floor((gx + 1) * width / 4));
      const y0 = Math.floor(gy * height / 4), y1 = Math.max(y0 + 1, Math.floor((gy + 1) * height / 4));
      let total = 0, n = 0;
      for (let y = y0; y < Math.min(height, y1); y++) for (let x = x0; x < Math.min(width, x1); x++) {
        total += gray[y * width + x]; n++;
      }
      signature.push(total / Math.max(1, n) / 255);
    }
    return {
      brightness: mean / 255,
      colorBalance,
      colorfulness: clamp(chromaSum / count, 0, 1),
      shadowClipping: clamp(shadowPixels / count, 0, 1),
      highlightClipping: clamp(highlightPixels / count, 0, 1),
      contrast: Math.sqrt(variance) / 128,
      detail: clamp(edge / Math.max(1, count / 4) / 48, 0, 1),
      signature
    };
  }
  function frameChangeMetrics(a, b) {
    if (!a || !b || !Array.isArray(a.signature) || !Array.isArray(b.signature)) {
      return { difference: 0, coherence: 0 };
    }
    const length = Math.min(a.signature.length, b.signature.length);
    if (!length) return { difference: 0, coherence: 0 };
    const differences = [];
    for (let i = 0; i < length; i++) differences.push(Math.abs(a.signature[i] - b.signature[i]));
    const difference = differences.reduce((sum, value) => sum + value, 0) / length;
    const variance = differences.reduce((sum, value) => sum + (value - difference) ** 2, 0) / length;
    const spread = Math.sqrt(variance);
    // Coherence describes how evenly luminance changed across the coarse grid.
    // It is not camera tracking or object-motion recognition.
    const coherence = difference < 0.015 ? 0 : clamp(1 - spread / (difference + 0.02), 0, 1);
    return { difference, coherence };
  }
  function frameDifference(a, b) {
    return frameChangeMetrics(a, b).difference;
  }
  function audioWindowEnergy(audioBuffer, time, windowSeconds = 0.2) {
    if (!audioBuffer || typeof audioBuffer.getChannelData !== "function") return 0;
    const sampleRate = finite(audioBuffer.sampleRate, 0);
    const length = finite(audioBuffer.length, 0);
    if (sampleRate <= 0 || length <= 0) return 0;
    const center = Math.round(clamp(finite(time, 0), 0, length / sampleRate) * sampleRate);
    const radius = Math.max(1, Math.round(clamp(finite(windowSeconds, 0.2), 0.05, 0.5) * sampleRate / 2));
    const start = Math.max(0, center - radius);
    const end = Math.min(length, center + radius);
    if (end <= start) return 0;
    let squareSum = 0, count = 0;
    const channels = Math.max(1, Math.round(finite(audioBuffer.numberOfChannels, 1)));
    for (let channel = 0; channel < channels; channel++) {
      const data = audioBuffer.getChannelData(channel);
      for (let i = start; i < end; i += Math.max(1, Math.floor((end - start) / 4000))) {
        const value = finite(data[i], 0);
        squareSum += value * value;
        count++;
      }
    }
    return clamp(Math.sqrt(squareSum / Math.max(1, count)) * 4, 0, 1);
  }

  function estimateAudioRhythm(energies, sampleRate) {
    if (!Array.isArray(energies) || energies.length < 8 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
      return { bpm: null, confidence: 0, beatTimes: [] };
    }
    const values = energies.map(value => clamp(finite(value, 0), 0, 1));
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const peaks = [];
    for (let i = 1; i < values.length - 1; i++) {
      if (values[i] >= values[i - 1] && values[i] > values[i + 1] && values[i] > average * 1.25) peaks.push(i / sampleRate);
    }
    if (peaks.length < 3) return { bpm: null, confidence: 0, beatTimes: [] };
    const intervals = [];
    for (let i = 1; i < peaks.length; i++) {
      const interval = peaks[i] - peaks[i - 1];
      if (interval >= 0.333 && interval <= 1.0) intervals.push(interval);
    }
    if (intervals.length < 2) return { bpm: null, confidence: 0, beatTimes: [] };
    intervals.sort((a, b) => a - b);
    const median = intervals[Math.floor(intervals.length / 2)];
    const bpm = Math.round(60 / median);
    if (bpm < 60 || bpm > 180) return { bpm: null, confidence: 0, beatTimes: [] };
    const tolerance = median * 0.22;
    const consistent = intervals.filter(value => Math.abs(value - median) <= tolerance).length;
    const confidence = clamp((consistent / intervals.length) * Math.min(1, intervals.length / 6), 0, 1);
    const beatTimes = [];
    for (let time = peaks[0]; time <= values.length / sampleRate; time += median) beatTimes.push(Number(time.toFixed(3)));
    return { bpm, confidence: Number(confidence.toFixed(3)), beatTimes };
  }

  async function analyzeAudioLocally(file, duration, times, signal) {
    // Decode only modest local files; skip audio on large/long sources to
    // avoid excessive PCM memory use on phones. Visual analysis always works.
    if (!file || file.size > 12 * 1024 * 1024 || duration > 60) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    let context;
    try {
      checkAbort(signal);
      context = new AudioCtx();
      const encoded = await file.arrayBuffer();
      checkAbort(signal);
      if (typeof context.decodeAudioData !== "function") return null;
      const decoded = await context.decodeAudioData(encoded);
      checkAbort(signal);
      if (decoded.length * Math.max(1, decoded.numberOfChannels || 1) > 6000000) return null;
      return times.map(time => audioWindowEnergy(decoded, time));
    } catch (_) {
      // Audio is an optional signal; codec/device failures must not block
      // the video-only analysis path.
      return null;
    } finally {
      if (context && context.state !== "closed") {
        try { await context.close(); } catch (_) {}
      }
    }
  }
  function snapClipsToBeats(clips, beatTimes, confidence, duration, toleranceSeconds = 0.18) {
    if (!Array.isArray(clips) || !Array.isArray(beatTimes) || confidence < 0.35 || !beatTimes.length) {
      return (clips || []).map(clip => ({ ...clip, rhythmSnapped: false }));
    }
    const beats = beatTimes.filter(time => Number.isFinite(time) && time >= 0 && time <= duration).sort((a, b) => a - b);
    if (!beats.length) return clips.map(clip => ({ ...clip, rhythmSnapped: false }));
    const tolerance = clamp(finite(toleranceSeconds, 0.18), 0, 0.35);
    const ordered = clips.map(clip => ({ ...clip })).sort((a, b) => a.start - b.start);
    const result = [];
    for (let index = 0; index < ordered.length; index++) {
      const clip = ordered[index], length = clip.end - clip.start;
      let nearest = null, distance = Infinity;
      for (const beat of beats) {
        const delta = Math.abs(beat - clip.start);
        if (delta < distance) { nearest = beat; distance = delta; }
      }
      if (nearest === null || distance > tolerance) {
        result.push({ ...clip, rhythmSnapped: false });
        continue;
      }
      const start = nearest, end = start + length;
      const previousEnd = result.length ? result[result.length - 1].end : 0;
      const nextStart = index < ordered.length - 1 ? ordered[index + 1].start : duration;
      if (start < previousEnd - 0.001 || end > duration + 0.001 || end > nextStart + 0.001) {
        result.push({ ...clip, rhythmSnapped: false });
        continue;
      }
      result.push({ ...clip, start: Number(start.toFixed(3)), end: Number(end.toFixed(3)), rhythmSnapped: Math.abs(start - clip.start) > 0.001 });
    }
    return result;
  }

  function planTransitions(clips) {
    if (!Array.isArray(clips)) return [];
    return clips.map((clip, index) => {
      const hasNext = index < clips.length - 1;
      if (!hasNext) return { ...clip, transitionSeconds: 0 };
      const motion = clamp(finite(clip.motion, 0), 0, 1);
      const transient = clamp(finite(clip.audioTransient, 0), 0, 1);
      const rhythm = clamp(finite(clip.rhythmAlignment, 0), 0, 1);
      // Faster boundaries preserve impact around cuts and energetic moments;
      // calmer moments receive a slightly longer, still subtle dip to black.
      const transitionSeconds = clip.sceneChange || motion >= 0.65 || transient >= 0.55
        ? 0.08
        : rhythm >= 0.7
          ? 0.12
          : motion <= 0.2 && transient <= 0.15
            ? 0.28
            : 0.18;
      return { ...clip, transitionSeconds };
    });
  }

  function normalizeOptions(options) {
    const c = { ...DEFAULTS, ...options };
    c.sampleRate = clamp(finite(c.sampleRate, DEFAULTS.sampleRate), .25, 4);
    c.maxSamples = Math.round(clamp(finite(c.maxSamples, DEFAULTS.maxSamples), 1, 600));
    c.targetSeconds = clamp(finite(c.targetSeconds, DEFAULTS.targetSeconds), 1, 600);
    c.minShotSeconds = clamp(finite(c.minShotSeconds, DEFAULTS.minShotSeconds), .25, 30);
    c.maxShotSeconds = clamp(finite(c.maxShotSeconds, DEFAULTS.maxShotSeconds), c.minShotSeconds, 60);
    c.sceneCutThreshold = clamp(finite(c.sceneCutThreshold, DEFAULTS.sceneCutThreshold), .01, 1);
    c.maxDimension = Math.round(clamp(finite(c.maxDimension, DEFAULTS.maxDimension), 64, 320));
    c.seekTimeoutMs = Math.round(clamp(finite(c.seekTimeoutMs, DEFAULTS.seekTimeoutMs), 1000, 30000));
    return c;
  }
  async function seekTo(video, time, config, signal) {
    checkAbort(signal);
    if (Math.abs(video.currentTime - time) <= .01) return;
    const pending = waitFor(video, "seeked", () => !video.seeking && Math.abs(video.currentTime - time) <= .05, config.seekTimeoutMs, signal);
    video.currentTime = time;
    await pending;
    checkAbort(signal);
  }

  function transitionOpacity(elapsed, remaining, clipIndex, clipCount, transitionSeconds) {
    const fade = clamp(finite(transitionSeconds, 0), 0, 1);
    if (!fade) return 0;
    const fadeIn = clipIndex > 0 ? clamp(1 - elapsed / fade, 0, 1) : 0;
    const fadeOut = clipIndex < clipCount - 1 ? clamp(1 - remaining / fade, 0, 1) : 0;
    return Math.max(fadeIn, fadeOut);
  }

  function createRenderPlan(edl) {
    const sourceDuration = Number(edl?.source?.duration ?? edl?.sourceDuration);
    if (!edl || !Number.isFinite(sourceDuration) || sourceDuration <= 0 || !Array.isArray(edl.clips)) {
      throw new TypeError("Redigeringsunderlaget är ogiltigt.");
    }
    const clips = edl.clips.map((clip, index) => {
      const start = Number(clip.sourceStart), end = Number(clip.sourceEnd);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > sourceDuration + .001) {
        throw new RangeError("Ett klipp ligger utanför videons tidsgränser.");
      }
      return { id: String(clip.id || "shot-" + (index + 1)), sourceStart: start, sourceEnd: end, duration: Number((end - start).toFixed(3)), transitionSeconds: clamp(finite(clip.transitionSeconds, 0.18), 0, 1) };
    }).sort((a, b) => a.sourceStart - b.sourceStart);
    const ids = new Set();
    for (const clip of clips) {
      if (ids.has(clip.id)) throw new TypeError("Klippens ID måste vara unika.");
      ids.add(clip.id);
    }
    for (let i = 1; i < clips.length; i++) {
      if (clips[i].sourceStart < clips[i - 1].sourceEnd - .001) throw new RangeError("Klippförslagen överlappar.");
    }
    return Object.freeze({
      version: 1, sourceDuration,
      outputDuration: Number(clips.reduce((sum, clip) => sum + clip.duration, 0).toFixed(3)),
      clips: Object.freeze(clips.map(Object.freeze)),
      renderer: "canvas-mediarecorder"
    });
  }

  function supportsMediaRendering(environment = window) {
    const canvasPrototype = environment.HTMLCanvasElement?.prototype;
    return Boolean(
      environment.MediaRecorder &&
      typeof environment.MediaRecorder.isTypeSupported === "function" &&
      typeof canvasPrototype?.captureStream === "function" &&
      typeof environment.MediaStream === "function"
    );
  }

  function createCompatibleRecorder(stream, environment = window, recordingOptions = {}) {
    const Recorder = environment.MediaRecorder;
    if (typeof Recorder !== "function" || typeof Recorder.isTypeSupported !== "function") {
      throw new Error("Webbläsaren saknar stöd för videoinspelning.");
    }
    const candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ];
    const failures = [];
    for (const mimeType of candidates) {
      let supported = false;
      try { supported = Recorder.isTypeSupported(mimeType); }
      catch (error) { failures.push(error); }
      if (!supported) continue;
      try {
        return { recorder: new Recorder(stream, { ...recordingOptions, mimeType }), mimeType };
      } catch (error) {
        failures.push(error);
      }
    }
    // Some mobile browsers accept MediaRecorder(stream) but reject an
    // explicit MIME options object. Let the browser choose its default as a
    // final compatibility fallback, then preserve the recorder's reported type.
    try {
      const recorder = new Recorder(stream);
      const mimeType = String(recorder.mimeType || "video/webm");
      return { recorder, mimeType };
    } catch (error) {
      failures.push(error);
    }
    const detail = failures.length ? " (" + String(failures[failures.length - 1]?.message || "okänt formatfel") + ")" : "";
    throw new Error("Webbläsaren saknar ett kompatibelt inspelningsformat." + detail);
  }

  function validateCaptureTracks(stream) {
    if (!stream || typeof stream.getVideoTracks !== "function" || typeof stream.getAudioTracks !== "function") {
      throw new TypeError("Renderingsströmmen är ogiltig.");
    }
    const videoTracks = stream.getVideoTracks();
    const audioTracks = stream.getAudioTracks();
    if (!videoTracks.length) throw new Error("Renderingen saknar bildspår.");
    if (!audioTracks.length) throw new Error("Renderingen saknar ljudspår.");
    if ([...videoTracks, ...audioTracks].some(track => track.readyState !== "live")) {
      throw new Error("Ett bild- eller ljudspår är inte aktivt inför inspelningen.");
    }
    return { videoTracks, audioTracks };
  }




  function normalizeFaceFilter(value) {
    return ["none","dog","cat","alien","crown","glasses","robot","devil","flower"].includes(String(value)) ? String(value) : "none";
  }

  function createNativeFaceDetector() {
    if (typeof window.FaceDetector !== "function") return null;
    try { return new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 }); }
    catch (_) { return null; }
  }

  function normalizeFaceBoxes(faces, sourceWidth, sourceHeight) {
    return (Array.isArray(faces) ? faces : []).slice(0, 3).map(face => {
      const box = face && face.boundingBox;
      if (!box) return null;
      const x = clamp(finite(box.x, 0) / Math.max(1, sourceWidth), 0, 1);
      const y = clamp(finite(box.y, 0) / Math.max(1, sourceHeight), 0, 1);
      const width = clamp(finite(box.width, 0) / Math.max(1, sourceWidth), 0, 1);
      const height = clamp(finite(box.height, 0) / Math.max(1, sourceHeight), 0, 1);
      return width > .015 && height > .015 ? { x, y, width, height } : null;
    }).filter(Boolean);
  }


  function matchFaceBoxes(previous, next, maxDistance = 0.22) {
    const prior = Array.isArray(previous) ? previous.slice(0, 3) : [];
    const incoming = Array.isArray(next) ? next.slice(0, 3) : [];
    const limit = clamp(finite(maxDistance, 0.22), 0.01, 1);
    const used = new Set();
    const matches = [];
    prior.forEach(old => {
      let best = -1, bestDistance = Infinity;
      const ox = old.x + old.width / 2, oy = old.y + old.height / 2;
      incoming.forEach((box, index) => {
        if (used.has(index)) return;
        const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
        const distance = Math.hypot(cx - ox, cy - oy);
        if (distance < bestDistance) { bestDistance = distance; best = index; }
      });
      if (best >= 0 && bestDistance <= limit) {
        used.add(best);
        matches.push({ ...incoming[best], trackingMatch: true });
      }
    });
    incoming.forEach((box, index) => {
      if (!used.has(index)) matches.push({ ...box, trackingMatch: false });
    });
    return matches.slice(0, 3);
  }

  function smoothFaceBoxes(previous, next, amount = 0.38) {
    const incoming = Array.isArray(next) ? next.slice(0, 3) : [];
    const prior = Array.isArray(previous) ? previous.slice(0, 3) : [];
    const blend = clamp(finite(amount, 0.38), 0.05, 1);
    const used = new Set();
    return incoming.map(box => {
      let best = -1, bestDistance = Infinity;
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      prior.forEach((old, index) => {
        if (used.has(index)) return;
        const ox = old.x + old.width / 2, oy = old.y + old.height / 2;
        const distance = Math.hypot(cx - ox, cy - oy);
        if (distance < bestDistance) { bestDistance = distance; best = index; }
      });
      if (best < 0 || bestDistance > 0.22) return { x: box.x, y: box.y, width: box.width, height: box.height };
      used.add(best);
      const old = prior[best];
      return {
        x: old.x + (box.x - old.x) * blend,
        y: old.y + (box.y - old.y) * blend,
        width: old.width + (box.width - old.width) * blend,
        height: old.height + (box.height - old.height) * blend
      };
    });
  }

  function estimateFaceMotion(previous, next) {
    const before = Array.isArray(previous) ? previous[0] : null;
    const after = Array.isArray(next) ? next[0] : null;
    if (!before || !after) return { available: false, horizontal: 0, vertical: 0, sizeChange: 0, intensity: 0 };
    const previousX = before.x + before.width / 2;
    const previousY = before.y + before.height / 2;
    const nextX = after.x + after.width / 2;
    const nextY = after.y + after.height / 2;
    const horizontal = clamp(nextX - previousX, -1, 1);
    const vertical = clamp(nextY - previousY, -1, 1);
    const sizeChange = clamp((after.width * after.height - before.width * before.height) * 4, -1, 1);
    const intensity = clamp(Math.hypot(horizontal, vertical) * 3 + Math.abs(sizeChange) * 0.35, 0, 1);
    return { available: true, horizontal, vertical, sizeChange, intensity };
  }

  function roundedRectPath(context, x, y, width, height, radius) {
    if (typeof context.roundRect === "function") context.roundRect(x, y, width, height, radius);
    else context.rect(x, y, width, height);
  }

  function drawFaceDecoration(context, width, height, preset, boxes, elapsedSeconds = 0, motionLevel = 0) {
    const mode = normalizeFaceFilter(preset);
    if (mode === "none" || !Array.isArray(boxes)) return;
    boxes.slice(0, 3).forEach(box => {
      const x = box.x * width, y = box.y * height, w = box.width * width, h = box.height * height;
      const cx = x + w / 2, top = y + h * .08, eyeY = y + h * .42;
      const reactive = clamp(finite(motionLevel, 0), 0, 1);
      const bob = Math.sin(Math.max(0, finite(elapsedSeconds, 0)) * 5.2) * Math.min(h * (.012 + reactive * .018), 4);
      context.save();
      if (typeof context.translate === "function") context.translate(0, bob);
      context.lineCap = "round"; context.lineJoin = "round";
      if (mode === "glasses") {
        context.strokeStyle = "#151923"; context.lineWidth = Math.max(2, w * .035);
        context.fillStyle = "rgba(80,190,230,.24)";
        [-1,1].forEach(side => { context.beginPath(); roundedRectPath(context, cx + side*w*.22-w*.17, eyeY-h*.045, w*.34, h*.13, h*.04); context.fill(); context.stroke(); });
        context.beginPath(); context.moveTo(cx-w*.05,eyeY); context.lineTo(cx+w*.05,eyeY); context.stroke();
      } else if (mode === "crown" || mode === "devil") {
        context.fillStyle = mode === "crown" ? "#f2c65d" : "#c82d42";
        context.strokeStyle = mode === "crown" ? "#8b5a16" : "#721629";
        context.lineWidth = Math.max(2, w*.018);
        context.beginPath();
        context.moveTo(cx-w*.34,top+h*.02); context.lineTo(cx-w*.28,top-h*.22);
        context.lineTo(cx-w*.08,top-h*.05); context.lineTo(cx,top-h*.28);
        context.lineTo(cx+w*.10,top-h*.05); context.lineTo(cx+w*.29,top-h*.22);
        context.lineTo(cx+w*.34,top+h*.02); context.closePath(); context.fill(); context.stroke();
        if (mode === "crown") { context.fillStyle="#fff0a8"; [-.28,0,.29].forEach(p=>{context.beginPath();context.arc(cx+w*p,top-h*.18,Math.max(2,w*.025),0,Math.PI*2);context.fill();}); }
      } else if (mode === "dog" || mode === "cat" || mode === "alien" || mode === "flower") {
        context.fillStyle = mode === "dog" ? "#9a6844" : mode === "cat" ? "#e5a0ad" : mode === "alien" ? "#70d5a1" : "#f4a8c8";
        const earTop=top-h*.06, earY=top+h*.16;
        [-1,1].forEach(side=>{
          context.beginPath();
          if(mode==="dog"){context.ellipse(cx+side*w*.36,earY,w*.12,h*.18,side*.35,0,Math.PI*2);}
          else if(mode==="flower"){context.ellipse(cx+side*w*.32,earTop,w*.10,h*.10,side*.7,0,Math.PI*2);}
          else {context.moveTo(cx+side*w*.18,earY);context.lineTo(cx+side*w*.35,earTop-h*.22);context.lineTo(cx+side*w*.48,earY);context.closePath();}
          context.fill();
        });
        if(mode==="alien"){context.strokeStyle="#70d5a1";context.lineWidth=Math.max(2,w*.025);[-1,1].forEach(side=>{context.beginPath();context.moveTo(cx+side*w*.2,top);context.lineTo(cx+side*w*.28,top-h*.2);context.arc(cx+side*w*.28,top-h*.2,w*.035,0,Math.PI*2);context.stroke();});}
        if(mode==="flower"){for(let n=0;n<5;n++){const a=n*Math.PI*2/5;context.beginPath();context.ellipse(cx+Math.cos(a)*w*.36,top-h*.03+Math.sin(a)*w*.36,w*.07,w*.11,a,0,Math.PI*2);context.fill();}}
      } else if (mode === "robot") {
        context.strokeStyle="#5ee3ef";context.lineWidth=Math.max(2,w*.025);context.strokeRect(cx-w*.38,top-h*.02,w*.76,h*.56);
        context.fillStyle="#5ee3ef";[-1,1].forEach(side=>{context.beginPath();context.arc(cx+side*w*.18,eyeY,Math.max(2,w*.045),0,Math.PI*2);context.fill();});
      }
      context.restore();
    });
  }

  function normalizeMotionFx(value) {
    return ["none","dust","sparkle","lightSweep"].includes(String(value)) ? String(value) : "none";
  }

  function drawMotionFx(context, width, height, preset, elapsedSeconds, motionLevel = 0, audioTransient = 0) {
    const mode = normalizeMotionFx(preset);
    if (mode === "none") return;
    const time = Math.max(0, Number(elapsedSeconds) || 0);
    const motion = clamp(finite(motionLevel, 0), 0, 1);
    const audio = clamp(finite(audioTransient, 0), 0, 1);
    const energy = Math.max(motion, audio);
    context.save();
    if (mode === "lightSweep") {
      const travel = (time * (.22 + motion * .18)) % 1.6 - .3;
      const x = travel * width;
      const beam = context.createLinearGradient(x - width * .22, height * .8, x + width * .22, height * .2);
      beam.addColorStop(0, "rgba(255,220,160,0)");
      beam.addColorStop(.5, "rgba(255,238,190,.20)");
      beam.addColorStop(1, "rgba(255,220,160,0)");
      context.fillStyle = beam;
      context.fillRect(0, 0, width, height);
    } else {
      const count = mode === "dust" ? 22 : 14;
      for (let i = 0; i < count; i++) {
        const seed = i * 2.399963229728653;
        const x = ((i * .61803398875 + time * (mode === "dust" ? .018 : .009) * (1 + motion * .8)) % 1) * width;
        const y = ((i * .38196601125 - time * (mode === "dust" ? .026 : .012) * (1 + motion * .8) + 2) % 1) * height;
        const twinkle = .35 + .65 * Math.abs(Math.sin(time * (mode === "dust" ? 1.7 : 3.2) * (1 + audio * .9) + seed));
        const radius = mode === "dust" ? 1.2 + (i % 3) * .55 : 1.5 + (i % 2);
        context.globalAlpha = (mode === "dust" ? .28 : .68) * twinkle * (1 + audio * .25);
        context.fillStyle = mode === "dust" ? "#ffe8bd" : "#fff4d2";
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
        if (mode === "sparkle" && i % 3 === 0) {
          context.strokeStyle = "rgba(255,244,210," + (.45 * twinkle) + ")";
          context.lineWidth = 1;
          context.beginPath();
          context.moveTo(x - radius * 2.8, y); context.lineTo(x + radius * 2.8, y);
          context.moveTo(x, y - radius * 2.8); context.lineTo(x, y + radius * 2.8);
          context.stroke();
        }
      }
    }
    context.restore();
  }

  function normalizeVisualFx(value) {
    return ["none","vignette","grain","lightLeak","glow","scanlines"].includes(String(value)) ? String(value) : "none";
  }

  function createVisualFxOverlay(width, height, preset) {
    if (preset === "none") return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    if (preset === "vignette") {
      const radius = Math.max(width, height) * .72;
      const gradient = ctx.createRadialGradient(width * .5, height * .48, Math.min(width, height) * .12, width * .5, height * .48, radius);
      gradient.addColorStop(0, "rgba(0,0,0,0)");
      gradient.addColorStop(.58, "rgba(0,0,0,.04)");
      gradient.addColorStop(1, "rgba(0,0,0,.62)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    } else if (preset === "grain") {
      const tile = document.createElement("canvas");
      tile.width = 192; tile.height = 192;
      const noise = tile.getContext("2d");
      if (!noise) return null;
      const pixels = noise.createImageData(tile.width, tile.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const value = Math.floor(Math.random() * 256);
        pixels.data[i] = value; pixels.data[i + 1] = value; pixels.data[i + 2] = value; pixels.data[i + 3] = 255;
      }
      noise.putImageData(pixels, 0, 0);
      ctx.globalAlpha = .14;
      ctx.fillStyle = ctx.createPattern(tile, "repeat");
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    } else if (preset === "lightLeak" || preset === "glow") {
      const warm = ctx.createRadialGradient(width * .08, height * .12, 0, width * .08, height * .12, Math.max(width, height) * .78);
      warm.addColorStop(0, preset === "lightLeak" ? "rgba(255,154,70,.38)" : "rgba(255,224,166,.26)");
      warm.addColorStop(.42, preset === "lightLeak" ? "rgba(255,100,35,.12)" : "rgba(255,220,160,.07)");
      warm.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = warm; ctx.fillRect(0, 0, width, height);
      if (preset === "glow") {
        const cool = ctx.createRadialGradient(width * .88, height * .78, 0, width * .88, height * .78, Math.max(width, height) * .62);
        cool.addColorStop(0, "rgba(110,170,255,.16)"); cool.addColorStop(1, "rgba(110,170,255,0)");
        ctx.fillStyle = cool; ctx.fillRect(0, 0, width, height);
      }
    } else if (preset === "scanlines") {
      const tile = document.createElement("canvas");
      tile.width = 2; tile.height = 4;
      const lines = tile.getContext("2d");
      if (!lines) return null;
      lines.fillStyle = "rgba(0,0,0,.34)"; lines.fillRect(0, 0, 2, 1);
      ctx.fillStyle = ctx.createPattern(tile, "repeat");
      ctx.fillRect(0, 0, width, height);
    }
    return canvas;
  }

  async function renderPlanToBlob(file, plan, options = {}) {
    if (!(file instanceof Blob) || !String(file.type).startsWith("video/")) {
      throw new TypeError("Välj en videofil först.");
    }
    const externalSignal = options.signal;
    const controller = new AbortController();
    const signal = controller.signal;
    const forwardAbort = () => controller.abort();
    if (externalSignal?.aborted) controller.abort();
    else externalSignal?.addEventListener("abort", forwardAbort, { once: true });
    const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
    const width = Math.round(clamp(finite(options.width, 720), 240, 1920));
    const height = Math.round(clamp(finite(options.height, 1280), 240, 1920));
    const fps = Math.round(clamp(finite(options.fps, 30), 12, 60));
    const transitionSeconds = clamp(finite(options.transitionSeconds, 0.18), 0, 1);
    const filterMap = { none:"none", warm:"sepia(.28) saturate(1.2) contrast(1.04)", mono:"grayscale(1) contrast(1.12)", cinema:"contrast(1.18) saturate(1.15) brightness(.94)", bright:"brightness(1.12) saturate(1.18)" };
    const effectMap = { none:"", portraitGlow:"brightness(1.12) saturate(1.35) contrast(1.08)", dream:"saturate(1.28) brightness(1.12)", neon:"saturate(1.9) contrast(1.35) hue-rotate(12deg)", vintage:"sepia(.48) contrast(1.12) saturate(.82)", comic:"contrast(1.55) saturate(1.65)", cyber:"hue-rotate(165deg) saturate(1.65) contrast(1.18)", sunset:"sepia(.22) saturate(1.65) hue-rotate(-12deg)", frost:"hue-rotate(175deg) saturate(.72) brightness(1.12)", noir:"grayscale(1) contrast(1.55) brightness(.88)", golden:"sepia(.32) saturate(1.55) brightness(1.12)", teal:"hue-rotate(155deg) saturate(1.3) contrast(1.12)", pastel:"saturate(.72) brightness(1.12) contrast(.9)", vivid:"saturate(2.1) contrast(1.15)", matte:"contrast(.88) saturate(.82) brightness(1.06)", retro80:"sepia(.18) hue-rotate(-18deg) saturate(1.8) contrast(1.15)", horror:"grayscale(.45) contrast(1.6) brightness(.78) sepia(.18)", underwater:"hue-rotate(175deg) saturate(1.25) brightness(.94)", heat:"sepia(.42) saturate(2) hue-rotate(-24deg)", moon:"grayscale(.5) hue-rotate(190deg) brightness(1.18) contrast(1.12)", soft:"brightness(1.08) saturate(.88) blur(.08px)",bleach:"grayscale(.25) contrast(1.42) saturate(.72)",arctic:"hue-rotate(185deg) saturate(.82) contrast(1.12) brightness(1.06)",amber:"sepia(.38) saturate(1.48) hue-rotate(-8deg) contrast(1.08)",cyanotype:"grayscale(.7) sepia(.35) hue-rotate(165deg) saturate(1.5) contrast(1.2)",faded:"contrast(.82) saturate(.72) brightness(1.12)",tungsten:"sepia(.24) hue-rotate(-18deg) saturate(1.25) contrast(1.08)",technicolor:"saturate(1.85) contrast(1.22) hue-rotate(-5deg)",xpro:"contrast(1.28) saturate(1.55) hue-rotate(8deg)",emerald:"hue-rotate(75deg) saturate(1.28) contrast(1.12)",rose:"sepia(.18) hue-rotate(315deg) saturate(1.2) brightness(1.06)" };
    const visualFilter = [filterMap[String(options.filter || "none")] || "none", effectMap[String(options.effect || "none")] || ""].filter(Boolean).join(" ");
    const visualFx = normalizeVisualFx(options.visualFx);
    const motionFx = normalizeMotionFx(options.motionFx);
    const faceFilter = normalizeFaceFilter(options.faceFilter);
    let faceDetector = faceFilter === "none" ? null : createNativeFaceDetector();
    let detectedFaceBoxes = [], faceDetectionPending = false, lastFaceDetectionAt = -Infinity, faceMotionLevel = 0;
    const overlayText = String(options.overlayText || "").trim().slice(0, 120);
    const textPosition = ["top","center","bottom"].includes(options.textPosition) ? options.textPosition : "bottom";
    const soundtrack = String(options.soundtrack || "none");
    const musicVolume = clamp(finite(options.musicVolume, 0.35), 0, 1);
    const originalVolume = clamp(finite(options.originalVolume, 1), 0, 1);
    const playbackSpeed = clamp(finite(options.playbackSpeed, 1), .5, 2);
    const timeoutMs = Math.round(clamp(finite(options.timeoutMs, 120000), 5000, 900000));
    const validated = createRenderPlan(plan);
    const renderedDuration = validated.outputDuration / playbackSpeed;
    if (!validated.clips.length) throw new RangeError("Redigeringsplanen innehåller inga klipp.");
    if (!supportsMediaRendering(window)) {
      throw new Error("Webbläsaren saknar stöd för MediaRecorder, Canvas-inspelning eller MediaStream.");
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error("Ljudmixning stöds inte i den här webbläsaren.");
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.playsInline = true;
    video.muted = false;
    video.src = url;
    let canvas, canvasStream, audioContext, audioDestination, recorder, rafId, timeoutId;
    let sourceNode, originalGainNode, chunks = [], finishedPromise = null, captureTracks = null, recorderFailure = null, musicNodes = [], musicScheduled = false;
    const onTrackEnded = () => controller.abort();
    const cleanup = () => {
      if (captureTracks) captureTracks.videoTracks.concat(captureTracks.audioTracks).forEach(track => {
        track.removeEventListener("ended", onTrackEnded);
      });
      if (rafId) cancelAnimationFrame(rafId);
      if (timeoutId) clearTimeout(timeoutId);
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch (_) {}
      }
      canvasStream?.getTracks().forEach(track => track.stop());
      audioDestination?.stream.getTracks().forEach(track => track.stop());
      musicNodes.forEach(node => {
        try { node.stop(); } catch (_) {}
        try { node.disconnect(); } catch (_) {}
      });
      musicNodes = [];
      try { sourceNode?.disconnect(); } catch (_) {}
      try { originalGainNode?.disconnect(); } catch (_) {}
      try { video.pause(); video.removeAttribute("src"); video.load(); } catch (_) {}
      if (canvas) { canvas.width = 1; canvas.height = 1; }
      URL.revokeObjectURL(url);
      if (audioContext && audioContext.state !== "closed") audioContext.close().catch(() => {});
    };
    try {
      // Request audio playback permission synchronously from the user's export tap,
      // before waiting for media metadata and potentially losing mobile user activation.
      audioContext = new AudioCtx();
      const audioResumePromise = resumeAudioContext(audioContext, signal);
      // The audio unlock can fail while metadata is loading; attach a handler now
      // and await the same promise below so failures are still reported to the user.
      audioResumePromise.catch(() => {});
      await waitFor(video, "loadedmetadata", () => video.readyState >= 1, 15000, signal);
      if (video.readyState < 2) await waitFor(video, "loadeddata", () => video.readyState >= 2, 15000, signal);
      if (!Number.isFinite(video.duration) || Math.abs(video.duration - validated.sourceDuration) > 0.25) {
        throw new Error("Redigeringsplanen hör inte till den valda videons längd.");
      }
      const ctx = document.createElement("canvas");
      canvas = ctx;
      canvas.width = width; canvas.height = height;
      const paint = canvas.getContext("2d");
      if (!paint) throw new Error("Canvas-rendering stöds inte.");
      await audioResumePromise;
      audioDestination = audioContext.createMediaStreamDestination();
      sourceNode = audioContext.createMediaElementSource(video);
      originalGainNode = audioContext.createGain();
      // Keep original camera audio on its own gain stage so Studio can mix
      // its selected soundtrack without overriding the user's source-volume choice.
      originalGainNode.gain.value = originalVolume;
      sourceNode.connect(originalGainNode);
      originalGainNode.connect(audioDestination);
      const scheduleMusic = () => {
        if (musicScheduled) return;
        musicScheduled = true;
        const musicPatterns = {
          pulse: [110,0,165,0,110,0,196,0],
          calm: [220,0,261.63,0,196,0,261.63,0],
          electro: [55,0,82.4,0,110,0,82.4,0]
        };
        const notes = musicPatterns[soundtrack];
        if (!notes || musicVolume <= 0) return;
        const musicGain = audioContext.createGain();
        musicGain.gain.value = musicVolume;
        musicGain.connect(audioDestination);
        musicNodes.push(musicGain);
        const musicStartAt = audioContext.currentTime + .05;
        for (let beat = 0; beat * .3 < renderedDuration; beat++) {
          const frequency = notes[beat % notes.length];
          if (!frequency) continue;
          const oscillator = audioContext.createOscillator();
          const envelope = audioContext.createGain();
          const startAt = musicStartAt + beat * .3;
          oscillator.type = soundtrack === "calm" ? "sine" : "triangle";
          oscillator.frequency.setValueAtTime(frequency, startAt);
          envelope.gain.setValueAtTime(.0001, startAt);
          envelope.gain.exponentialRampToValueAtTime(.65, startAt + .025);
          envelope.gain.exponentialRampToValueAtTime(.0001, startAt + .23);
          oscillator.connect(envelope);
          envelope.connect(musicGain);
          oscillator.start(startAt);
          oscillator.stop(startAt + .25);
          musicNodes.push(oscillator, envelope);
        }
      };
      canvasStream = canvas.captureStream(fps);
      const stream = new window.MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioDestination.stream.getAudioTracks()
      ]);
      captureTracks = validateCaptureTracks(stream);
      const recording = createCompatibleRecorder(stream, window, {
        videoBitsPerSecond: width >= 1000 ? 2400000 : 1400000,
        audioBitsPerSecond: 128000
      });
      recorder = recording.recorder;
      const mimeType = recording.mimeType;
      captureTracks.videoTracks.concat(captureTracks.audioTracks).forEach(track => {
        track.addEventListener("ended", onTrackEnded, { once: true });
      });
      // Recheck after listeners are attached: a track may end between the
      // initial validation and listener registration on slower mobile devices.
      captureTracks = validateCaptureTracks(stream);
      checkAbort(signal);
      finishedPromise = new Promise((resolve, reject) => {
        recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
        recorder.onerror = () => {
          recorderFailure = new Error("Videofilen kunde inte skapas.");
          controller.abort();
          reject(recorderFailure);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: mimeType.split(";")[0] });
          if (blob.size) resolve(blob);
          else reject(new Error("Renderingen skapade en tom videofil."));
        };
      });
      // A cancellation can stop the recorder before the normal await below.
      // Attach a rejection handler immediately to prevent an unhandled promise rejection.
      finishedPromise.catch(() => {});
      timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      recorder.start(250);
      const fxOverlay = createVisualFxOverlay(width, height, visualFx);
      const drawFrame = (clipIndex, elapsed, remaining) => {
        paint.fillStyle = "#05080d";
        paint.fillRect(0, 0, width, height);
        const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
        const w = video.videoWidth * scale, h = video.videoHeight * scale;
        paint.save();
        paint.filter = visualFilter;
        paint.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
        paint.restore();
        if (fxOverlay) paint.drawImage(fxOverlay, 0, 0, width, height);
        drawMotionFx(paint, width, height, motionFx, elapsed, validated.clips[clipIndex]?.motion, validated.clips[clipIndex]?.audioTransient);
        if (faceDetector && faceFilter !== "none") {
          const now = performance.now();
          if (!faceDetectionPending && now - lastFaceDetectionAt >= 120) {
            faceDetectionPending = true; lastFaceDetectionAt = now;
            Promise.resolve(faceDetector.detect(video)).then(faces => {
              const nextFaceBoxes = normalizeFaceBoxes(faces, video.videoWidth, video.videoHeight);
              faceMotionLevel = estimateFaceMotion(detectedFaceBoxes, nextFaceBoxes).intensity;
              detectedFaceBoxes = smoothFaceBoxes(detectedFaceBoxes, nextFaceBoxes);
            }).catch(() => { faceDetector = null; detectedFaceBoxes = []; }).finally(() => { faceDetectionPending = false; });
          }
          drawFaceDecoration(paint, width, height, faceFilter, detectedFaceBoxes.map(box => ({
            x: (width - w) / 2 / width + box.x * w / width,
            y: (height - h) / 2 / height + box.y * h / height,
            width: box.width * w / width,
            height: box.height * h / height
          })), elapsed, faceMotionLevel);
        }
        if (overlayText) {
          const bandY = textPosition === "top" ? Math.round(height * .07) : textPosition === "center" ? Math.round(height * .42) : Math.round(height * .82);
          paint.fillStyle = "rgba(0,0,0,.52)";
          paint.fillRect(width * .035, bandY, width * .93, height * .13);
          paint.fillStyle = "#f1ce86";
          paint.font = "bold " + Math.round(height * .033) + "px Arial";
          paint.textAlign = "center";
          const words = overlayText.split(/\s+/);
          let line = "", lines = [];
          for (const word of words) {
            const candidate = line ? line + " " + word : word;
            if (paint.measureText(candidate).width > width * .86 && line) { lines.push(line); line = word; }
            else line = candidate;
          }
          if (line) lines.push(line);
          lines.slice(0, 2).forEach((value, index) => paint.fillText(value, width / 2, bandY + height * .055 + index * height * .045));
        }
        paint.save();
        paint.globalAlpha = .88;
        paint.font = "900 " + Math.round(Math.max(18, width * .025)) + "px Arial,Helvetica,sans-serif";
        paint.textAlign = "left";
        paint.textBaseline = "middle";
        const brandWidth = paint.measureText("BEGAVO").width;
        const brandX = width - brandWidth - Math.round(width * .04), brandY = height - Math.round(height * .055);
        paint.fillStyle = "rgba(4,7,11,.58)";
        paint.fillRect(brandX - 10, brandY - 18, brandWidth + 20, 36);
        paint.fillStyle = "#d2ad68";
        paint.fillText("BEGA", brandX, brandY);
        paint.fillStyle = "#d2d7dc";
        paint.fillText("VO", brandX + paint.measureText("BEGA").width, brandY);
        paint.restore();
        const opacity = transitionOpacity(elapsed, remaining, clipIndex, validated.clips.length, clip.transitionSeconds ?? transitionSeconds);
        if (opacity > 0) {
          paint.fillStyle = "rgba(0, 0, 0, " + opacity.toFixed(3) + ")";
          paint.fillRect(0, 0, width, height);
        }
      };
      let completedSeconds = 0;
      for (let index = 0; index < validated.clips.length; index++) {
        checkAbort(signal);
        const clip = validated.clips[index];
        video.playbackRate = playbackSpeed;
        await seekTo(video, clip.sourceStart, { seekTimeoutMs: 12000 }, signal);
        await playWithAbort(video, signal);
        if (index === 0) scheduleMusic();
        await new Promise((resolve, reject) => {
          let lastTime = video.currentTime;
          let stalledAt = performance.now();
          const tick = () => {
            if (signal?.aborted) { reject(abortError()); return; }
            if (video.currentTime >= clip.sourceEnd - 0.015 || video.ended) {
              video.pause(); drawFrame(index, (video.currentTime - clip.sourceStart) / playbackSpeed, (clip.sourceEnd - video.currentTime) / playbackSpeed); resolve(); return;
            }
            if (video.currentTime > lastTime + 0.001) {
              lastTime = video.currentTime; stalledAt = performance.now();
            } else if (performance.now() - stalledAt > 10000) {
              reject(new Error("Videon stannade under renderingen.")); return;
            }
            drawFrame(index, (video.currentTime - clip.sourceStart) / playbackSpeed, (clip.sourceEnd - video.currentTime) / playbackSpeed);
            if (onProgress) {
              try { onProgress({ phase: "rendering", clip: index + 1, clips: validated.clips.length, ratio: (completedSeconds + (video.currentTime - clip.sourceStart) / playbackSpeed) / Math.max(.001, renderedDuration) }); } catch (_) {}
            }
            rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
        });
        video.pause();
        completedSeconds += clip.duration / playbackSpeed;
      }
      checkAbort(signal);
      recorder.stop();
      const blob = await finishedPromise;
      if (onProgress) { try { onProgress({ phase: "complete", ratio: 1, blobBytes: blob.size }); } catch (_) {} }
      return blob;
    } catch (error) {
      if (recorder && recorder.state !== "inactive") recorder.stop();
      if (recorderFailure) throw recorderFailure;
      if (signal.aborted) throw abortError();
      throw error;
    } finally {
      externalSignal?.removeEventListener("abort", forwardAbort);
      cleanup();
    }
  }

  function assessClipEvidence(clip) {
    const score = clamp(finite(clip.score, 0), 0, 1);
    const motion = clamp(finite(clip.motion, 0), 0, 1);
    const visualConsistency = clamp(finite(clip.visualConsistency, 0), 0, 1);
    const motionConsistency = clamp(finite(clip.motionConsistency, 0), 0, 1);
    const sceneChangeStrength = clamp(finite(clip.sceneChangeStrength, 0), 0, 1);
    const colorfulness = clamp(finite(clip.colorfulness, 0), 0, 1);
    const detail = clamp(finite(clip.detail, 0), 0, 1);
    const brightnessStability = clamp(finite(clip.brightnessStability, 1), 0, 1);
    const colorBalanceStability = clamp(finite(clip.colorBalanceStability, 1), 0, 1);
    const visualChangeCoherence = clamp(finite(clip.visualChangeCoherence, 0), 0, 1);
    const shadowClipping = clamp(finite(clip.shadowClipping, 0), 0, 1);
    const highlightClipping = clamp(finite(clip.highlightClipping, 0), 0, 1);
    const audioEnergy = clamp(finite(clip.audioEnergy, 0), 0, 1);
    const audioTransient = clamp(finite(clip.audioTransient, 0), 0, 1);
    const rhythmAlignment = clamp(finite(clip.rhythmAlignment, 0), 0, 1);
    const evidence = [];
    if (score >= 0.65) evidence.push("Högt samlat bildbetyg");
    if (colorfulness >= 0.35) evidence.push("Tydlig färgvariation");
    if (detail >= 0.35) evidence.push("Synliga bilddetaljer");
    if (detail > 0 && detail < 0.12) evidence.push("Få synliga bilddetaljer");
    if (brightnessStability < 0.65) evidence.push("Ljusstyrkan varierar mellan bildrutorna");
    if (colorBalanceStability < 0.65) evidence.push("Färgtonen skiftar mellan bildrutorna");
    if (visualChangeCoherence >= 0.6) evidence.push("Bred visuell förändring över bildytan");
    if (shadowClipping >= 0.3) evidence.push("Många mycket mörka bildpartier");
    if (highlightClipping >= 0.15) evidence.push("Risk för utfrätta ljusa partier");
    if (visualConsistency >= 0.8) evidence.push("Jämn bildkvalitet");
    if (motion >= 0.35) evidence.push("Synlig rörelse");
    if (sceneChangeStrength >= 0.35) evidence.push("Tydlig visuell övergång");
    if (audioTransient >= 0.3) evidence.push("Ljudtopp nära klippet");
    if (rhythmAlignment >= 0.7) evidence.push("Nära uppskattad ljudpuls");
    if (visualConsistency < 0.55) evidence.push("Ojämn bildkvalitet");
    if (motionConsistency < 0.45) evidence.push("Ojämn rörelse");
    const level = score >= 0.68 && visualConsistency >= 0.72 ? "strong"
      : score >= 0.48 ? "moderate" : "weak";
    const labels = { strong: "Starkt underlag", moderate: "Visst underlag", weak: "Svagt underlag" };
    return { evidenceLevel: level, evidenceLabel: labels[level], evidence };
  }

  function selectCandidates(frames, duration, config) {
    // Shorter source videos receive shorter shots, so a 10-second test can
    // produce multiple independent moments instead of one 6-second block.
    const shotWindow = Math.min(config.maxShotSeconds, Math.max(config.minShotSeconds, duration / 3));
    const targetBudget = Math.min(config.targetSeconds, duration * 0.7);
    const candidates = frames.map(frame => {
      const start = clamp(frame.time - shotWindow / 2, 0, Math.max(0, duration - shotWindow));
      const end = Math.min(duration, start + shotWindow);
      let qualitySum = 0, qualitySquareSum = 0, brightnessSum = 0, brightnessSquareSum = 0, colorfulnessSum = 0, detailSum = 0, changeCoherenceSum = 0, shadowClippingSum = 0, highlightClippingSum = 0, motionSum = 0, motionSquareSum = 0, sceneChanges = 0, sceneChangeStrengthSum = 0, sceneChangeStrengthMax = 0, count = 0, colorBalanceCount = 0, signatureSum = null, colorBalanceSum = [0, 0, 0], colorBalanceSquareSum = [0, 0, 0];
      for (const sample of frames) {
        if (sample.time >= start && sample.time <= end) {
          const qualityValue = clamp(finite(sample.score, 0), 0, 1);
          const motionValue = clamp(finite(sample.motion, 0), 0, 1);
          qualitySum += qualityValue;
          const brightnessValue = clamp(finite(sample.brightness, 0), 0, 1);
          brightnessSum += brightnessValue;
          brightnessSquareSum += brightnessValue * brightnessValue;
          colorfulnessSum += clamp(finite(sample.colorfulness, 0), 0, 1);
          if (Array.isArray(sample.colorBalance) && sample.colorBalance.length >= 3) {
            colorBalanceCount++;
            for (let channel = 0; channel < 3; channel++) {
              const balance = clamp(finite(sample.colorBalance[channel], 1), 0, 2);
              colorBalanceSum[channel] += balance;
              colorBalanceSquareSum[channel] += balance * balance;
            }
          }
          detailSum += clamp(finite(sample.detail, 0), 0, 1);
          changeCoherenceSum += clamp(finite(sample.visualChangeCoherence, 0), 0, 1);
          shadowClippingSum += clamp(finite(sample.shadowClipping, 0), 0, 1);
          highlightClippingSum += clamp(finite(sample.highlightClipping, 0), 0, 1);
          qualitySquareSum += qualityValue * qualityValue;
          motionSum += motionValue;
          motionSquareSum += motionValue * motionValue;
          if (sample.sceneChange) sceneChanges++;
          const cutStrength = clamp(finite(sample.sceneChangeStrength, sample.sceneChange ? 0.5 : 0), 0, 1);
          sceneChangeStrengthSum += cutStrength;
          sceneChangeStrengthMax = Math.max(sceneChangeStrengthMax, cutStrength);
          if (Array.isArray(sample.signature) && sample.signature.length) {
            if (!signatureSum) signatureSum = Array(sample.signature.length).fill(0);
            sample.signature.forEach((value, index) => { if (index < signatureSum.length) signatureSum[index] += clamp(finite(value, 0), 0, 1); });
          }
          count++;
        }
      }
      const divisor = Math.max(1, count);
      const quality = qualitySum / divisor;
      const meanBrightness = brightnessSum / divisor;
      const brightnessVariance = Math.max(0, brightnessSquareSum / divisor - meanBrightness * meanBrightness);
      const brightnessStability = clamp(1 - Math.sqrt(brightnessVariance) * 2.5, 0, 1);
      const meanColorBalance = colorBalanceCount ? colorBalanceSum.map(sum => sum / colorBalanceCount) : null;
      const colorBalanceVariance = colorBalanceCount ? colorBalanceSum.reduce((total, sum, channel) => {
        const meanBalance = sum / colorBalanceCount;
        return total + Math.max(0, colorBalanceSquareSum[channel] / colorBalanceCount - meanBalance * meanBalance);
      }, 0) / 3 : 0;
      const colorBalanceStability = colorBalanceCount ? clamp(1 - Math.sqrt(colorBalanceVariance) * 2.5, 0, 1) : 1;
      const motion = motionSum / divisor;
      const colorfulness = colorfulnessSum / divisor;
      const detail = detailSum / divisor;
      const visualChangeCoherence = changeCoherenceSum / divisor;
      const shadowClipping = shadowClippingSum / divisor;
      const highlightClipping = highlightClippingSum / divisor;
      const exposureClipping = clamp(shadowClipping + highlightClipping, 0, 1);
      const qualityVariance = Math.max(0, qualitySquareSum / divisor - quality * quality);
      const motionVariance = Math.max(0, motionSquareSum / divisor - motion * motion);
      // Prefer shots whose visual quality and movement remain coherent,
      // rather than ranking a single lucky frame as an entire good moment.
      const visualConsistency = clamp(1 - Math.sqrt(qualityVariance) * 2, 0, 1);
      const motionConsistency = clamp(1 - Math.sqrt(motionVariance), 0, 1);
      const hasSceneChange = sceneChanges > 0;
      const sceneChangeStrength = clamp(sceneChangeStrengthSum / divisor * 0.65 + sceneChangeStrengthMax * 0.35, 0, 1);
      const audioEnergy = frames.filter(sample => sample.time >= start && sample.time <= end)
        .reduce((sum, sample) => sum + clamp(finite(sample.audioEnergy, 0), 0, 1), 0) / divisor;
      const audioTransient = frames.filter(sample => sample.time >= start && sample.time <= end)
        .reduce((sum, sample) => sum + clamp(finite(sample.audioTransient, 0), 0, 1), 0) / divisor;
      const score = clamp(
        quality * 0.58 + colorfulness * 0.04 + motion * 0.13 + visualConsistency * 0.10 +
        motionConsistency * 0.01 + audioEnergy * 0.05 + audioTransient * 0.05 +
        sceneChangeStrength * 0.05 + (hasSceneChange ? 0.05 : 0) - exposureClipping * 0.08 - (1 - brightnessStability) * 0.04 - (1 - colorBalanceStability) * 0.03, 0, 1
      );
      const signature = signatureSum ? signatureSum.map(value => value / divisor) : null;
      return { start, end, score, motion, colorfulness, detail, brightnessStability, colorBalanceStability, meanColorBalance, visualChangeCoherence, shadowClipping, highlightClipping, exposureClipping, visualConsistency, motionConsistency, audioEnergy, audioTransient, sceneChangeStrength, signature, sceneChange: hasSceneChange, sampleCount: count };
    }).filter(item => item.end - item.start >= config.minShotSeconds);
    candidates.sort((a, b) => b.score - a.score || a.start - b.start);

    const chosen = [];
    let durationUsed = 0;
    for (const candidate of candidates) {
      const remaining = targetBudget - durationUsed;
      if (remaining < config.minShotSeconds - 0.001) break;
      if (chosen.some(item => candidate.start < item.end && candidate.end > item.start)) continue;
      // Avoid repeatedly selecting near-identical 4x4 luminance compositions.
      // This is a coarse visual diversity hint, not semantic scene recognition.
      if (candidate.meanColorBalance && chosen.some(item => item.meanColorBalance &&
        candidate.meanColorBalance.reduce((sum, value, index) => sum + Math.abs(value - item.meanColorBalance[index]), 0) / 3 < 0.035)) continue;
      if (candidate.signature && chosen.some(item => item.signature &&
        candidate.signature.reduce((sum, value, index) => sum + Math.abs(value - item.signature[index]), 0) /
          Math.max(1, Math.min(candidate.signature.length, item.signature.length)) < 0.018)) continue;
      const available = candidate.end - candidate.start;
      const length = Math.min(available, remaining);
      if (length < config.minShotSeconds - 0.001) continue;
      chosen.push({
        ...candidate,
        end: Number((candidate.start + length).toFixed(3))
      });
      durationUsed += length;
    }
    return chosen.sort((a, b) => a.start - b.start);
  }

  async function analyze(file, options = {}) {
    if (!(file instanceof Blob) || !String(file.type).startsWith("video/")) throw new TypeError("Välj en videofil först.");
    const config = normalizeOptions(options);
    const signal = options.signal;
    const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto"; video.muted = true; video.playsInline = true; video.src = objectUrl;
    let canvas;
    try {
      await waitFor(video, "loadedmetadata", () => video.readyState >= 1, config.seekTimeoutMs, signal);
      if (video.readyState < 2) await waitFor(video, "loadeddata", () => video.readyState >= 2, config.seekTimeoutMs, signal);
      if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight) throw new Error("Videons format eller längd kunde inte läsas.");
      const scale = Math.min(1, config.maxDimension / Math.max(video.videoWidth, video.videoHeight));
      canvas = document.createElement("canvas");
      canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Bildanalys stöds inte i den här webbläsaren.");
      const interval = 1 / config.sampleRate;
      const total = Math.min(config.maxSamples, Math.max(1, Math.ceil(video.duration / interval)));
      const frames = [];
      const sampleTimes = Array.from({ length: total }, (_, i) => Math.min(Math.max(0, video.duration - .05), i * interval));
      const audioEnergies = await analyzeAudioLocally(file, video.duration, sampleTimes, signal);
      const audioRhythm = audioEnergies ? estimateAudioRhythm(audioEnergies, config.sampleRate) : { bpm: null, confidence: 0, beatTimes: [] };
      let previousAudioEnergy = 0;
      for (let i = 0; i < total; i++) {
        checkAbort(signal);
        const time = sampleTimes[i];
        await seekTo(video, time, config, signal);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const metrics = frameMetrics(ctx, canvas.width, canvas.height);
        const exposure = 1 - clamp(Math.abs(metrics.brightness - .48) / .48, 0, 1);
        const score = clamp(exposure * .45 + metrics.contrast * .2 + metrics.detail * .35, 0, 1);
        const changeMetrics = frameChangeMetrics(frames.at(-1), metrics);
        const visualChange = changeMetrics.difference;
        const sceneChange = visualChange >= config.sceneCutThreshold;
        // Preserve cut magnitude as a separate signal so a barely-detected
        // change does not carry the same weight as a strong visual cut.
        const sceneChangeStrength = sceneChange
          ? clamp((visualChange - config.sceneCutThreshold) / (config.sceneCutThreshold * 2), 0, 1)
          : 0;
        // Treat large discontinuities as cuts, not as ordinary movement.
        const motion = sceneChange ? 0 : clamp(visualChange / config.sceneCutThreshold, 0, 1);
        const audioEnergy = audioEnergies ? clamp(finite(audioEnergies[i], 0), 0, 1) : 0;
        const audioTransient = audioEnergies ? clamp(audioEnergy - previousAudioEnergy, 0, 1) : 0;
        previousAudioEnergy = audioEnergy;
        frames.push({ time, score, brightness: metrics.brightness, contrast: metrics.contrast, colorBalance: metrics.colorBalance, motion, visualChangeCoherence: changeMetrics.coherence, colorfulness: metrics.colorfulness, detail: metrics.detail, shadowClipping: metrics.shadowClipping, highlightClipping: metrics.highlightClipping, audioEnergy, audioTransient, signature: metrics.signature, sceneChange, sceneChangeStrength });
        if (onProgress) { try { onProgress({ phase: "analyzing", completed: i + 1, total, ratio: (i + 1) / total }); } catch (_) {} }
      }
      let modelResult = { status: "unavailable", observations: [], manifest: null, weightsVerified: false };
      if (options.modelAdapter) {
        try {
          modelResult = await runLocalModel(options.modelAdapter, {
            file,
            duration: video.duration,
            width: video.videoWidth,
            height: video.videoHeight,
            sampleRate: config.sampleRate,
            frames: frames.map(frame => ({ time: frame.time, brightness: frame.brightness, contrast: frame.contrast, detail: frame.detail, motion: frame.motion }))
          }, video.duration, signal);
        } catch (error) {
          if (error?.name === "AbortError") throw error;
          modelResult = { status: "unavailable", observations: [], manifest: null, weightsVerified: false };
        }
      }
      const heuristicCandidates = selectCandidates(frames, video.duration, config);
      const ranked = modelResult.status === "complete"
        ? attachModelEvidence(heuristicCandidates, modelResult.observations)
        : heuristicCandidates;
      const chosen = planTransitions(snapClipsToBeats(ranked, audioRhythm.beatTimes, audioRhythm.confidence, video.duration));
      if (audioRhythm.confidence >= 0.35 && audioRhythm.beatTimes.length) {
        for (const clip of chosen) {
          const nearest = audioRhythm.beatTimes.reduce((best, beat) => Math.min(best, Math.abs(beat - clip.start)), Infinity);
          clip.rhythmAlignment = clamp(1 - nearest / 0.25, 0, 1);
        }
      } else {
        for (const clip of chosen) clip.rhythmAlignment = 0;
      }
      const clips = chosen.map((item, index) => ({
        id: "shot-" + (index + 1), sourceStart: Number(item.start.toFixed(3)),
        sourceEnd: Number(item.end.toFixed(3)), duration: Number((item.end - item.start).toFixed(3)),
        score: Number(item.score.toFixed(3)),
        motion: Number(item.motion.toFixed(3)),
        colorfulness: Number(finite(item.colorfulness, 0).toFixed(3)),
        detail: Number(finite(item.detail, 0).toFixed(3)),
        brightnessStability: Number(finite(item.brightnessStability, 1).toFixed(3)),
        colorBalanceStability: Number(finite(item.colorBalanceStability, 1).toFixed(3)),
        visualChangeCoherence: Number(finite(item.visualChangeCoherence, 0).toFixed(3)),
        shadowClipping: Number(finite(item.shadowClipping, 0).toFixed(3)),
        highlightClipping: Number(finite(item.highlightClipping, 0).toFixed(3)),
        exposureClipping: Number(finite(item.exposureClipping, 0).toFixed(3)),
        visualConsistency: Number(item.visualConsistency.toFixed(3)),
        motionConsistency: Number(item.motionConsistency.toFixed(3)),
        audioEnergy: Number(item.audioEnergy.toFixed(3)),
        audioTransient: Number(item.audioTransient.toFixed(3)),
        sceneChangeStrength: Number(finite(item.sceneChangeStrength, 0).toFixed(3)),
        rhythmAlignment: Number(item.rhythmAlignment.toFixed(3)), rhythmSnapped: Boolean(item.rhythmSnapped),
        sampleCount: Number(item.sampleCount || 0),
        modelConfidence: Number(finite(item.modelConfidence, 0).toFixed(4)),
        modelEvidence: Array.isArray(item.modelEvidence) ? item.modelEvidence.slice(0, 8) : [],
        modelObservationCount: Number(item.modelObservationCount || 0),
        ...assessClipEvidence(item),
        reason: item.audioTransient >= 0.3 ? "Tydlig ljudhändelse nära klippet" : item.sceneChange ? "Visuellt scenbyte nära klippet" : item.motion >= 0.35 ? "Synlig rörelse mellan bildrutorna" : "Relativt tydlig och balanserad bild"
      }));
      const edl = {
        version: 1, engine: modelResult.status === "complete" ? "BEGAVO hybrid local model + heuristic prototype" : "BEGAVO local heuristic prototype",
        isAiModel: modelResult.status === "complete" && modelResult.weightsVerified === true, model: modelResult.manifest ? {
          id: modelResult.manifest.id, version: modelResult.manifest.version,
          runtime: modelResult.manifest.runtime, license: modelResult.manifest.license,
          weightsVerified: modelResult.weightsVerified, status: modelResult.status
        } : { status: modelResult.status },
        source: { name: file.name || "video", duration: Number(video.duration.toFixed(3)), width: video.videoWidth, height: video.videoHeight },
        analysis: { sampledFrames: frames.length, sampleRate: config.sampleRate, signals: audioEnergies ? ["exposure", "contrast", "detail", "colorfulness", "detail-consistency", "spatial-change-coherence", "brightness-stability", "color-balance-stability", "exposure-clipping", "visual-change", "temporal-consistency", "audio-energy", "audio-transient", "rhythm-estimate"] : ["exposure", "contrast", "detail", "colorfulness", "brightness-stability", "color-balance-stability", "exposure-clipping", "visual-change", "temporal-consistency"], audioAnalyzed: Boolean(audioEnergies), estimatedBpm: audioRhythm.bpm, rhythmConfidence: audioRhythm.confidence, videoUploaded: false, remoteInferenceUsed: false },
        clips, totalSuggestedSeconds: Number(clips.reduce((sum, clip) => sum + clip.duration, 0).toFixed(3)),
        note: audioEnergies ? "Förslag baserat på bildkvalitet, visuella förändringar, tidsmässig konsekvens och lokal ljudintensitet. Ljudtoppar och en försiktig rytmuppskattning är inte taligenkänning eller fullständig musikförståelse. Granska klippen före export." : "Förslag baserat på bildkvalitet, grova visuella förändringar och tidsmässig konsekvens. Ljudanalys kunde inte användas på den här enheten eller filen. Rörelsevärdet är en enkel proxy, inte optiskt flöde. Granska klippen före export."
      };
      edl.renderPlan = createRenderPlan(edl);
      if (onProgress) { try { onProgress({ phase: "complete", completed: total, total, ratio: 1 }); } catch (_) {} }
      return edl;
    } finally {
      video.pause(); video.removeAttribute("src"); video.load(); URL.revokeObjectURL(objectUrl);
      if (canvas) { canvas.width = 1; canvas.height = 1; }
    }
  }

  window.BEGAVO_NeuralDirector = Object.freeze({ MODEL_API_VERSION, normalizeModelManifest, normalizeModelObservations, attachModelEvidence, runLocalModel, normalizeFaceFilter, createNativeFaceDetector, normalizeFaceBoxes, matchFaceBoxes, smoothFaceBoxes, estimateFaceMotion, roundedRectPath, drawFaceDecoration, normalizeMotionFx, drawMotionFx, normalizeVisualFx, assessClipEvidence, frameMetrics, frameChangeMetrics, analyze, analyzeAudioLocally, audioWindowEnergy, estimateAudioRhythm, snapClipsToBeats, planTransitions, createRenderPlan, renderPlanToBlob, selectCandidates, transitionOpacity, validateCaptureTracks, supportsMediaRendering, resumeAudioContext, createCompatibleRecorder, defaults: DEFAULTS });
})();
