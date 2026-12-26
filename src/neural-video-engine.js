/**
 * BEGAVO Native Neural Video Engine
 *
 * BEGAVO-owned orchestration/runtime contract. This module does not pretend
 * to synthesize pixels: a compatible local model runner must be supplied.
 * No third-party video API, paid fallback, or browser-side fake render is used.
 */
const MAX_SCENES = 12;
const MAX_PROMPT = 2400;
const MAX_FRAMES = 240;

export class EngineUnavailableError extends Error {
  constructor(message = "Ingen lokal videogenereringsmodell är installerad.") {
    super(message);
    this.name = "EngineUnavailableError";
    this.code = "ENGINE_MODEL_UNAVAILABLE";
  }
}

function clean(value, max = MAX_PROMPT) {
  return String(value ?? "").trim().slice(0, max);
}

function stableSeed(seed, index) {
  let x = (Number(seed) >>> 0) ^ Math.imul(index + 1, 0x9e3779b1);
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function prepareNativeVideoJob(plan, options = {}) {
  if (!plan || !Array.isArray(plan.scenes) || !plan.scenes.length || plan.scenes.length > MAX_SCENES) {
    throw new TypeError("Filmplanen måste innehålla 1–12 scener.");
  }
  const fps = Math.max(8, Math.min(24, Number(options.fps) || 12));
  const width = Math.max(256, Math.min(1280, Number(options.width) || 640));
  const height = Math.max(256, Math.min(1280, Number(options.height) || 360));
  const seed = Number.isFinite(Number(options.seed)) ? Number(options.seed) >>> 0 : 20261226;
  const scenes = plan.scenes.map((scene, index) => {
    const durationSeconds = Math.max(1, Math.min(10, Number(scene.durationSeconds) || 4));
    const frameCount = Math.ceil(durationSeconds * fps);
    if (frameCount > MAX_FRAMES) throw new RangeError("Scenen överskrider bildrutegränsen.");
    return {
      index,
      title: clean(scene.title, 120),
      prompt: clean(scene.renderPrompt || scene.action),
      negativePrompt: clean(scene.negativePrompt, 900),
      camera: clean(scene.camera, 700),
      continuity: clean(plan.continuity, 1600),
      durationSeconds,
      fps,
      width,
      height,
      frameCount,
      seed: stableSeed(seed, index),
      referenceAssetIds: Array.isArray(options.referenceAssetIds)
        ? options.referenceAssetIds.slice(0, 8).map(String)
        : []
    };
  });
  return Object.freeze({
    engine: "begavo-native-video-v1",
    status: "prepared",
    createdAt: new Date().toISOString(),
    output: { width, height, fps, format: "mp4" },
    scenes
  });
}

/**
 * The model runner is BEGAVO's own pluggable inference boundary.
 * Required methods:
 *   generateScene(scene, { previousFrame, onProgress }) -> { frames, audio? }
 *   inspectFrame(frame) -> { approved: true }
 *   encodeMp4(sceneResults, output) -> { bytes, mimeType: "video/mp4" }
 *
 * Every frame must be approved before encoding. Any missing frame, scanner
 * error, model error, or unsupported runner blocks the entire export.
 */
export async function renderNativeVideoJob(job, runner, { onProgress = () => {} } = {}) {
  if (!runner || typeof runner.generateScene !== "function" ||
      typeof runner.inspectFrame !== "function" ||
      typeof runner.encodeMp4 !== "function") {
    throw new EngineUnavailableError();
  }
  const results = [];
  let previousFrame = null;
  let completedFrames = 0;
  const expectedFrames = job.scenes.reduce((sum, scene) => sum + scene.frameCount, 0);

  for (const scene of job.scenes) {
    const generated = await runner.generateScene(scene, {
      previousFrame,
      onProgress: detail => onProgress({ phase: "generation", scene: scene.index, detail })
    });
    if (!generated || !Array.isArray(generated.frames) ||
        generated.frames.length !== scene.frameCount) {
      throw new Error("Modellen levererade inte samtliga bildrutor. Export stoppad.");
    }
    for (const frame of generated.frames) {
      if (!frame) throw new Error("En bildruta saknas. Export stoppad.");
      const verdict = await runner.inspectFrame(frame);
      if (!verdict || verdict.approved !== true) {
        throw new Error("En bildruta kunde inte godkännas. Hela exporten stoppas.");
      }
      completedFrames += 1;
      onProgress({ phase: "safety", completedFrames, expectedFrames });
    }
    previousFrame = generated.frames[generated.frames.length - 1];
    results.push({ scene, frames: generated.frames, audio: generated.audio || null });
  }

  if (completedFrames !== expectedFrames) {
    throw new Error("Säkerhetskontrollen omfattade inte alla bildrutor.");
  }
  const encoded = await runner.encodeMp4(results, job.output);
  if (!encoded || encoded.mimeType !== "video/mp4" || !(encoded.bytes instanceof Uint8Array) || !encoded.bytes.length) {
    throw new Error("MP4-kodaren returnerade ingen giltig videofil.");
  }
  return { status: "completed", mimeType: encoded.mimeType, bytes: encoded.bytes, scannedFrames: completedFrames };
}
