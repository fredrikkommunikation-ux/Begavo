/* BEGAVO Neural Director — isolated local analysis prototype.
 * No network calls, uploads, external APIs, or model downloads.
 * This is deterministic media analysis, NOT an AI model. It creates a reviewable
 * edit-decision list (EDL); it never modifies or exports the source video.
 *
 * Deliberately dormant unless a developer explicitly enables:
 *   window.__BEGAVO_NEURAL_DIRECTOR_DEV__ = true
 */
(() => {
  "use strict";
  if (typeof window === "undefined" || window.__BEGAVO_NEURAL_DIRECTOR_DEV__ !== true) return;
  if (window.BEGAVO_NeuralDirector) return;

  const DEFAULTS = Object.freeze({
    sampleRate: 1.5,
    maxSamples: 900,
    targetSeconds: 30,
    minShotSeconds: 1.5,
    maxShotSeconds: 6,
    sceneCutThreshold: 0.22,
    maxDimension: 160,
  });

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const waitFor = (target, event, timeoutMs = 12000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Videon svarade inte vid analys."));
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      target.removeEventListener(event, onReady);
      target.removeEventListener("error", onError);
    };
    const onReady = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error("Videon kunde inte läsas i webbläsaren.")); };
    target.addEventListener(event, onReady, { once: true });
    target.addEventListener("error", onError, { once: true });
  });

  function frameMetrics(ctx, width, height) {
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let luminance = 0, luminanceSquared = 0, edgeEnergy = 0, samples = 0;
    const gray = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = (y * width + x) * 4;
        const value = 0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2];
        gray[y * width + x] = value;
        luminance += value;
        luminanceSquared += value * value;
        samples++;
      }
    }
    for (let y = 1; y < height - 1; y += 2) {
      for (let x = 1; x < width - 1; x += 2) {
        const i = y * width + x;
        const laplacian = gray[i - width] + gray[i - 1] - 4 * gray[i] + gray[i + 1] + gray[i + width];
        edgeEnergy += Math.abs(laplacian);
      }
    }
    const mean = luminance / Math.max(1, samples);
    const variance = Math.max(0, luminanceSquared / Math.max(1, samples) - mean * mean);
    return {
      brightness: mean / 255,
      contrast: Math.sqrt(variance) / 128,
      detail: clamp(edgeEnergy / Math.max(1, (width * height) / 4) / 48, 0, 1),
      signature: [0, 1, 2].map(channel => {
        let total = 0, count = 0;
        for (let i = channel; i < pixels.length; i += 4) { total += pixels[i]; count++; }
        return total / Math.max(1, count) / 255;
      }),
    };
  }

  function difference(a, b) {
    if (!a || !b) return 0;
    return a.signature.reduce((sum, value, index) => sum + Math.abs(value - b.signature[index]), 0) / 3;
  }

  async function analyze(file, options = {}) {
    if (!(file instanceof Blob) || !String(file.type).startsWith("video/")) {
      throw new TypeError("Välj en videofil först.");
    }
    const config = { ...DEFAULTS, ...options };
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;
    let canvas, context;
    try {
      await waitFor(video, "loadedmetadata");
      if (video.readyState < 2) await waitFor(video, "loadeddata");
      if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error("Videons längd kunde inte läsas.");
      const scale = Math.min(1, config.maxDimension / Math.max(video.videoWidth, video.videoHeight));
      canvas = document.createElement("canvas");
      canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
      context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Bildanalys stöds inte i den här webbläsaren.");

      const interval = 1 / clamp(config.sampleRate, 0.25, 4);
      const totalSamples = Math.min(config.maxSamples, Math.ceil(video.duration / interval));
      const frames = [];
      for (let index = 0; index < totalSamples; index++) {
        const time = Math.min(Math.max(0, video.duration - 0.05), index * interval);
        if (Math.abs(video.currentTime - time) > 0.01) {
          const seekReady = waitFor(video, "seeked");
          video.currentTime = time;
          await seekReady;
        }
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const metrics = frameMetrics(context, canvas.width, canvas.height);
        const exposure = 1 - clamp(Math.abs(metrics.brightness - 0.48) / 0.48, 0, 1);
        const quality = clamp(exposure * 0.45 + metrics.contrast * 0.2 + metrics.detail * 0.35, 0, 1);
        frames.push({ time, quality, brightness: metrics.brightness, detail: metrics.detail, cut: difference(frames.at(-1), metrics) >= config.sceneCutThreshold });
        frames[frames.length - 1].signature = metrics.signature;
      }

      const candidates = frames.map((frame, index) => {
        const start = Math.max(0, frame.time - config.minShotSeconds / 2);
        const end = Math.min(video.duration, start + config.maxShotSeconds);
        const neighborhood = frames.filter(item => item.time >= start && item.time <= end);
        const average = neighborhood.reduce((sum, item) => sum + item.quality, 0) / Math.max(1, neighborhood.length);
        return { start, end, score: average, anchor: frame.time, sceneChange: frame.cut };
      }).filter(item => item.end - item.start >= config.minShotSeconds);

      candidates.sort((a, b) => b.score - a.score);
      const chosen = [];
      let duration = 0;
      for (const candidate of candidates) {
        if (duration >= config.targetSeconds) break;
        const overlaps = chosen.some(item => candidate.start < item.end && candidate.end > item.start);
        if (overlaps) continue;
        chosen.push(candidate);
        duration += candidate.end - candidate.start;
      }
      chosen.sort((a, b) => a.start - b.start);
      const clips = chosen.map((item, index) => ({
        id: "shot-" + (index + 1),
        sourceStart: Number(item.start.toFixed(3)),
        sourceEnd: Number(item.end.toFixed(3)),
        duration: Number((item.end - item.start).toFixed(3)),
        score: Number(item.score.toFixed(3)),
        reason: item.sceneChange ? "Visuellt scenbyte nära klippet" : "Relativt tydlig och balanserad bild",
      }));
      return {
        version: 1,
        engine: "BEGAVO local heuristic prototype",
        isAiModel: false,
        source: { name: file.name || "video", duration: Number(video.duration.toFixed(3)), width: video.videoWidth, height: video.videoHeight },
        analysis: { sampledFrames: frames.length, sampleRate: config.sampleRate, uploaded: false, networkUsed: false },
        clips,
        totalSuggestedSeconds: Number(clips.reduce((sum, clip) => sum + clip.duration, 0).toFixed(3)),
        note: "Förslag baserat på bildkvalitet och visuella skillnader. Inget tal, musik eller berättelse har tolkats. Granska klippen innan export.",
      };
    } finally {
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      if (canvas) { canvas.width = 1; canvas.height = 1; }
    }
  }

  window.BEGAVO_NeuralDirector = Object.freeze({ analyze, defaults: DEFAULTS });
})();
