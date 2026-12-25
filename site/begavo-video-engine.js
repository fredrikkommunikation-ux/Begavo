/* BEGAVO Video Engine — browser-first media foundation.
 * No vendor lock-in: all editing and export primitives run on the user's device.
 */
(() => {
  "use strict";
  const VERSION = "0.1.0";
  const MIME_PREFERENCES = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4"
  ];

  function capabilities() {
    const mediaRecorder = typeof window.MediaRecorder !== "undefined";
    const canvasCapture = typeof HTMLCanvasElement !== "undefined" &&
      typeof HTMLCanvasElement.prototype.captureStream === "function";
    const audio = typeof (window.AudioContext || window.webkitAudioContext) !== "undefined";
    return Object.freeze({
      version: VERSION,
      localEditing: typeof document !== "undefined",
      mediaRecorder,
      canvasCapture,
      localVideoExport: mediaRecorder && canvasCapture,
      audioMixing: audio,
      webCodecs: typeof window.VideoEncoder !== "undefined" && typeof window.VideoFrame !== "undefined",
      offscreenCanvas: typeof window.OffscreenCanvas !== "undefined",
      webAudio: audio,
      indexedDb: typeof window.indexedDB !== "undefined",
      filePicker: typeof window.showOpenFilePicker === "function",
      fileShare: typeof navigator !== "undefined" && typeof navigator.share === "function" &&
        typeof navigator.canShare === "function",
      speechRecognition: typeof window.SpeechRecognition !== "undefined" ||
        typeof window.webkitSpeechRecognition !== "undefined",
      gpu: typeof navigator !== "undefined" && !!navigator.gpu
    });
  }

  function chooseMimeType(preferences = MIME_PREFERENCES) {
    if (!window.MediaRecorder || typeof window.MediaRecorder.isTypeSupported !== "function") return "";
    return preferences.find(type => {
      try { return window.MediaRecorder.isTypeSupported(type); }
      catch (_) { return false; }
    }) || "";
  }

  // Non-destructive timeline model. Media files remain local; the project stores edit decisions.
  const clone = value => JSON.parse(JSON.stringify(value));
  const makeId = prefix => prefix + "-" + (globalThis.crypto?.randomUUID?.() ||
    (Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10)));

  function createProject(options = {}) {
    return {
      schemaVersion: 1,
      id: options.id || makeId("project"),
      title: String(options.title || "Min BEGAVO-film").slice(0, 100),
      aspectRatio: ["portrait", "square", "landscape"].includes(options.aspectRatio) ? options.aspectRatio : "portrait",
      clips: [],
      overlays: [],
      audioTracks: [],
      createdAt: options.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  function assertProject(project) {
    if (!project || project.schemaVersion !== 1 || !Array.isArray(project.clips) ||
        !Array.isArray(project.overlays) || !Array.isArray(project.audioTracks)) {
      throw new TypeError("BEGAVO Timeline: ogiltigt projekt.");
    }
  }

  function refreshTimeline(project) {
    let cursor = 0;
    project.clips = project.clips.map((clip, index) => {
      const duration = Math.max(0, (clip.outPoint - clip.inPoint) / Math.max(0.25, Number(clip.playbackRate) || 1));
      const next = { ...clip, order: index, timelineStart: cursor, timelineEnd: cursor + duration };
      cursor += duration;
      return next;
    });
    project.duration = cursor;
    project.updatedAt = new Date().toISOString();
    return project;
  }

  function addClip(project, input) {
    assertProject(project);
    const next = clone(project);
    const duration = Number(input?.duration);
    const inPoint = Math.max(0, Number(input?.inPoint) || 0);
    const outPoint = input?.outPoint == null ? duration : Number(input.outPoint);
    if (!input?.assetId || !Number.isFinite(duration) || duration <= 0 ||
        !Number.isFinite(outPoint) || outPoint <= inPoint || outPoint > duration + 0.05) {
      throw new RangeError("BEGAVO Timeline: kontrollera videoklippets källa och längd.");
    }
    const clip = {
      id: input.id || makeId("clip"),
      assetId: String(input.assetId),
      name: String(input.name || "Videoklipp").slice(0, 120),
      duration,
      inPoint,
      outPoint: Math.min(duration, outPoint),
      playbackRate: Math.max(0.25, Math.min(4, Number(input.playbackRate) || 1)),
      filter: String(input.filter || "none")
    };
    const index = Number.isInteger(input.index) ? Math.max(0, Math.min(next.clips.length, input.index)) : next.clips.length;
    next.clips.splice(index, 0, clip);
    return refreshTimeline(next);
  }

  function splitClip(project, clipId, atSeconds) {
    assertProject(project);
    const next = clone(project);
    const index = next.clips.findIndex(clip => clip.id === clipId);
    if (index < 0) throw new Error("BEGAVO Timeline: klippet hittades inte.");
    const clip = next.clips[index];
    const splitAt = Number(atSeconds);
    if (!Number.isFinite(splitAt) || splitAt <= clip.inPoint + 0.05 || splitAt >= clip.outPoint - 0.05) {
      throw new RangeError("BEGAVO Timeline: delningen måste ligga inne i klippet.");
    }
    const first = { ...clip, outPoint: splitAt };
    const second = { ...clip, id: makeId("clip"), inPoint: splitAt };
    next.clips.splice(index, 1, first, second);
    return refreshTimeline(next);
  }

  function moveClip(project, clipId, newIndex) {
    assertProject(project);
    const next = clone(project);
    const from = next.clips.findIndex(clip => clip.id === clipId);
    if (from < 0) throw new Error("BEGAVO Timeline: klippet hittades inte.");
    if (!Number.isInteger(newIndex)) throw new TypeError("BEGAVO Timeline: ogiltig placering.");
    const [clip] = next.clips.splice(from, 1);
    next.clips.splice(Math.max(0, Math.min(next.clips.length, newIndex)), 0, clip);
    return refreshTimeline(next);
  }

  function removeClip(project, clipId) {
    assertProject(project);
    const next = clone(project);
    const index = next.clips.findIndex(clip => clip.id === clipId);
    if (index < 0) return next;
    next.clips.splice(index, 1);
    return refreshTimeline(next);
  }

  function setClipTrim(project, clipId, inPoint, outPoint) {
    assertProject(project);
    const next = clone(project);
    const clip = next.clips.find(item => item.id === clipId);
    if (!clip) throw new Error("BEGAVO Timeline: klippet hittades inte.");
    const start = Number(inPoint), end = Number(outPoint);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 ||
        end > clip.duration || end - start < 0.1) {
      throw new RangeError("BEGAVO Timeline: ogiltiga klippunkter.");
    }
    clip.inPoint = start;
    clip.outPoint = end;
    return refreshTimeline(next);
  }

  function addTextOverlay(project, input) {
    assertProject(project);
    const next = clone(project);
    const start = Math.max(0, Number(input?.start) || 0);
    const end = Number(input?.end);
    const text = String(input?.text || "").trim().slice(0, 180);
    if (!text || !Number.isFinite(end) || end <= start) {
      throw new RangeError("BEGAVO Timeline: texten behöver innehåll och en giltig visningstid.");
    }
    next.overlays.push({
      id: input.id || makeId("text"),
      type: "text",
      text,
      start,
      end,
      position: ["top", "center", "bottom"].includes(input.position) ? input.position : "bottom"
    });
    next.updatedAt = new Date().toISOString();
    return next;
  }

  function addAudioTrack(project, input) {
    assertProject(project);
    const next = clone(project);
    const start = Math.max(0, Number(input?.start) || 0);
    const duration = Number(input?.duration);
    const volume = Number(input?.volume ?? 1);
    if (!input?.assetId || !Number.isFinite(duration) || duration <= 0 ||
        !Number.isFinite(volume) || volume < 0 || volume > 1) {
      throw new RangeError("BEGAVO Timeline: kontrollera ljudspårets källa, längd och volym.");
    }
    next.audioTracks.push({
      id: input.id || makeId("audio"),
      assetId: String(input.assetId),
      name: String(input.name || "Ljudspår").slice(0, 120),
      start,
      duration,
      volume,
      loop: Boolean(input.loop),
      fadeIn: Math.max(0, Number(input.fadeIn) || 0),
      fadeOut: Math.max(0, Number(input.fadeOut) || 0)
    });
    next.updatedAt = new Date().toISOString();
    return next;
  }

  function removeAudioTrack(project, trackId) {
    assertProject(project);
    const next = clone(project);
    next.audioTracks = next.audioTracks.filter(track => track.id !== trackId);
    next.updatedAt = new Date().toISOString();
    return next;
  }

  function serializeProject(project) {
    assertProject(project);
    return JSON.stringify(project);
  }

  function parseProject(serialized) {
    const project = JSON.parse(serialized);
    assertProject(project);
    return refreshTimeline(project);
  }

  function createRecorder(stream, options = {}) {
    if (!stream || typeof stream.getTracks !== "function") {
      throw new TypeError("BEGAVO Engine: a valid MediaStream is required.");
    }
    if (!window.MediaRecorder) throw new Error("Videoinspelning stöds inte i den här webbläsaren.");
    const requestedType = options.mimeType || chooseMimeType();
    if (requestedType && !window.MediaRecorder.isTypeSupported(requestedType)) {
      throw new Error("Det valda videoformatet stöds inte på den här enheten.");
    }
    const recorderOptions = { ...options };
    if (requestedType) recorderOptions.mimeType = requestedType;
    return new MediaRecorder(stream, recorderOptions);
  }

  window.BEGAVOVideoEngine = Object.freeze({
    version: VERSION,
    capabilities,
    chooseMimeType,
    createRecorder,
    createProject,
    addClip,
    splitClip,
    moveClip,
    removeClip,
    setClipTrim,
    addTextOverlay,
    serializeProject,
    parseProject
  });
})();
