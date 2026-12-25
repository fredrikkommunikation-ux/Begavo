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
    createRecorder
  });
})();
