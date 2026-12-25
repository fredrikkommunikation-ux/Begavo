/* BEGAVO Video Engine — browser-first media foundation.
 * No vendor lock-in: all editing and export primitives run on the user's device.
 */
(() => {
  "use strict";
  const VERSION = "0.4.0";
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
      mediaType: input.mediaType === "image" ? "image" : "video",
      motion: input.motion === "none" ? "none" : (input.motion === "ken-burns" ? "ken-burns" : (input.mediaType === "image" ? "ken-burns" : "none")),
      name: String(input.name || "Videoklipp").slice(0, 120),
      duration,
      inPoint,
      outPoint: Math.min(duration, outPoint),
      playbackRate: Math.max(0.25, Math.min(4, Number(input.playbackRate) || 1)),
      filter: String(input.filter || "none"),
      transitionIn: Math.max(0, Math.min(2, Number(input.transitionIn ?? 0.25))),
      transitionOut: Math.max(0, Math.min(2, Number(input.transitionOut ?? 0.25)))
    };
    const index = Number.isInteger(input.index) ? Math.max(0, Math.min(next.clips.length, input.index)) : next.clips.length;
    next.clips.splice(index, 0, clip);
    return refreshTimeline(next);
  }

  function addImageClip(project, input) {
    const duration = Number(input?.duration) || 4;
    return addClip(project, {
      ...input,
      mediaType: "image",
      duration,
      inPoint: 0,
      outPoint: duration,
      name: input?.name || "Stillbild"
    });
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

  // Deterministic local edit assistant: suggestions only; never changes the user's timeline.
  function suggestEditPlan(project, options = {}) {
    assertProject(project);
    const clips = project.clips.map((clip, index) => {
      const name = String(clip.name || "").toLowerCase();
      const duration = Math.max(0, (Number(clip.outPoint) - Number(clip.inPoint)) / Math.max(0.25, Number(clip.playbackRate) || 1));
      const hasIntroCue = /intro|start|öppning|overview|översikt|front|wide|helbild/.test(name);
      const hasDetailCue = /detail|detalj|close|närbild|interior|interiör/.test(name);
      const hasEndCue = /end|slut|final|avslut/.test(name);
      const tooLong = duration > 8;
      return { id: clip.id, originalIndex: index, name: clip.name, duration, hasIntroCue, hasDetailCue, hasEndCue, tooLong };
    });
    if (!clips.length) return { recommendations: [], proposedOrder: [], estimatedDuration: 0, changed: false };
    const scored = clips.map(item => ({
      ...item,
      score: (item.hasIntroCue ? -30 : 0) + (item.hasEndCue ? 30 : 0) +
        (item.hasDetailCue ? 8 : 0) + (item.originalIndex * 0.01)
    }));
    const ordered = scored.slice().sort((a,b) => a.score - b.score);
    const target = Math.max(10, Math.min(60, Number(options.targetSeconds) || 30));
    const recommendations = [];
    if (!clips.some(item => item.hasIntroCue)) recommendations.push("Överväg att börja med en tydlig översiktsbild som visar vad filmen handlar om.");
    if (!clips.some(item => item.hasDetailCue)) recommendations.push("Lägg gärna in en närbild som visar en viktig detalj.");
    if (!clips.some(item => item.hasEndCue)) recommendations.push("Avsluta med en stark helbild eller en tydlig slutbild.");
    if (clips.some(item => item.tooLong)) recommendations.push("Några klipp är längre än 8 sekunder. Prova att korta dem för ett jämnare tempo.");
    const estimatedDuration = clips.reduce((sum,item) => sum + item.duration,0);
    if (estimatedDuration > target) recommendations.push("Filmen är längre än måltiden. Korta klippen eller välj de starkaste ögonblicken.");
    if (estimatedDuration < target * 0.55) recommendations.push("Filmen är kort i förhållande till måltiden. Lägg bara till material som tillför något.");
    return {
      recommendations,
      proposedOrder: ordered.map(item => item.id),
      estimatedDuration: Math.round(estimatedDuration * 10) / 10,
      targetSeconds: target,
      changed: ordered.some((item,index) => item.id !== clips[index].id),
      note: "Förslag från BEGAVO:s lokala regelmotor. Tidslinjen ändras inte förrän användaren själv väljer att använda förslaget."
    };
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


  function updateTextOverlay(project, overlayId, input) {
    assertProject(project);
    const next = clone(project);
    const overlay = next.overlays.find(item => item.id === overlayId);
    if (!overlay) throw new Error("BEGAVO Timeline: textningen hittades inte.");
    const start = Number(input?.start);
    const end = Number(input?.end);
    const text = String(input?.text || "").trim().slice(0, 180);
    if (!text || !Number.isFinite(start) || !Number.isFinite(end) ||
        start < 0 || end <= start) {
      throw new RangeError("BEGAVO Timeline: texten behöver innehåll och en giltig visningstid.");
    }
    overlay.text = text;
    overlay.start = start;
    overlay.end = end;
    overlay.position = ["top", "center", "bottom"].includes(input.position) ? input.position : "bottom";
    next.updatedAt = new Date().toISOString();
    return next;
  }

  function removeTextOverlay(project, overlayId) {
    assertProject(project);
    const next = clone(project);
    next.overlays = next.overlays.filter(item => item.id !== overlayId);
    next.updatedAt = new Date().toISOString();
    return next;
  }

  function formatSrtTime(seconds) {
    const safe = Math.max(0, Number(seconds) || 0);
    const totalMs = Math.round(safe * 1000);
    const hours = Math.floor(totalMs / 3600000);
    const minutes = Math.floor((totalMs % 3600000) / 60000);
    const secs = Math.floor((totalMs % 60000) / 1000);
    const millis = totalMs % 1000;
    return String(hours).padStart(2, "0") + ":" +
      String(minutes).padStart(2, "0") + ":" +
      String(secs).padStart(2, "0") + "," +
      String(millis).padStart(3, "0");
  }

  function exportSrt(project) {
    assertProject(project);
    const captions = project.overlays
      .filter(item => item.type === "text" && String(item.text || "").trim() && Number(item.end) > Number(item.start))
      .slice()
      .sort((a, b) => Number(a.start) - Number(b.start));
    return captions.map((item, index) =>
      (index + 1) + "\n" +
      formatSrtTime(item.start) + " --> " + formatSrtTime(item.end) + "\n" +
      String(item.text).replace(/\r\n?/g, "\n").trim()
    ).join("\n\n") + (captions.length ? "\n" : "");
  }

  // Only BEGAVO library tracks with documented sync + redistribution rights may be selected.
  // User-uploaded audio remains available as a separate user responsibility.
  function validateMusicLicense(license) {
    if (!license || typeof license !== "object") return false;
    const validUrl = value => {
      try { return new URL(value).protocol === "https:"; }
      catch (_) { return false; }
    };
    return license.verificationStatus === "verified" &&
      license.commercialUse === true &&
      license.synchronizationRights === true &&
      license.redistributionRights === true &&
      license.modificationAllowed === true &&
      validUrl(license.licenseUrl) &&
      validUrl(license.sourceUrl) &&
      typeof license.verifiedAt === "string" &&
      Number.isFinite(Date.parse(license.verifiedAt)) &&
      typeof license.attribution === "string" &&
      license.attribution.trim().length > 0;
  }

  function addAudioTrack(project, input) {
    assertProject(project);
    const next = clone(project);
    const start = Math.max(0, Number(input?.start) || 0);
    const duration = Number(input?.duration);
    const volume = Number(input?.volume ?? 1);
    const sourceType = input?.sourceType === "library" ? "library" : "user-upload";
    if (sourceType === "library" && !validateMusicLicense(input?.license)) {
      throw new Error("BEGAVO Musikbank: spåret saknar verifierade rättigheter för kommersiell synkronisering och distribution.");
    }
    if (!input?.assetId || !Number.isFinite(duration) || duration <= 0 ||
        !Number.isFinite(volume) || volume < 0 || volume > 1) {
      throw new RangeError("BEGAVO Timeline: kontrollera ljudspårets källa, längd och volym.");
    }
    next.audioTracks.push({
      id: input.id || makeId("audio"),
      assetId: String(input.assetId),
      sourceType,
      license: sourceType === "library" ? clone(input.license) : null,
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

  function setAudioTrackVolume(project, trackId, volume) {
    assertProject(project);
    const value = Number(volume);
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new RangeError("BEGAVO Timeline: ljudvolym måste vara mellan 0 och 1.");
    }
    const next = clone(project);
    const track = next.audioTracks.find(item => item.id === trackId);
    if (!track) throw new Error("BEGAVO Timeline: ljudspåret hittades inte.");
    track.volume = value;
    next.updatedAt = new Date().toISOString();
    return next;
  }

  function setAudioTrackFades(project, trackId, fadeIn, fadeOut) {
    assertProject(project);
    const inValue = Number(fadeIn);
    const outValue = Number(fadeOut);
    if (!Number.isFinite(inValue) || !Number.isFinite(outValue) ||
        inValue < 0 || outValue < 0) {
      throw new RangeError("BEGAVO Timeline: ljudtoningar måste vara noll eller längre.");
    }
    const next = clone(project);
    const track = next.audioTracks.find(item => item.id === trackId);
    if (!track) throw new Error("BEGAVO Timeline: ljudspåret hittades inte.");
    track.fadeIn = Math.min(track.duration, inValue);
    track.fadeOut = Math.min(track.duration, outValue);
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


  function getOutputDimensions(aspectRatio, quality = "1080") {
    const height = quality === "720" ? 1280 : 1920;
    if (aspectRatio === "landscape") return { width: Math.round(height * 16 / 9), height };
    if (aspectRatio === "square") return { width: height, height };
    return { width: Math.round(height * 9 / 16), height };
  }

  function drawCover(ctx, video, width, height, filter) {
    const vw = video.videoWidth || width, vh = video.videoHeight || height;
    const scale = Math.max(width / vw, height / vh);
    const sw = width / scale, sh = height / scale;
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    const filters = {
      none: "none", vivid: "saturate(1.35) contrast(1.08)",
      warm: "sepia(.22) saturate(1.2)", mono: "grayscale(1)",
      cinematic: "contrast(1.18) saturate(.82)"
    };
    ctx.save();
    ctx.filter = filters[filter] || "none";
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
    ctx.restore();
  }

  function drawImageCover(ctx, bitmap, width, height, filter, progress = 0, motion = "ken-burns") {
    const baseScale = Math.max(width / bitmap.width, height / bitmap.height);
    const amount = Math.max(0, Math.min(1, Number(progress) || 0));
    const zoom = motion === "ken-burns" ? 1 + 0.10 * amount : 1;
    const scale = baseScale * zoom;
    const sw = width / scale, sh = height / scale;
    const horizontalTravel = Math.max(0, bitmap.width - sw);
    const verticalTravel = Math.max(0, bitmap.height - sh);
    const sx = motion === "ken-burns" ? horizontalTravel * (0.12 + 0.76 * amount) : horizontalTravel / 2;
    const sy = motion === "ken-burns" ? verticalTravel * (0.78 - 0.66 * amount) : verticalTravel / 2;
    const filters = {
      none: "none", vivid: "saturate(1.35) contrast(1.08)",
      warm: "sepia(.22) saturate(1.2)", mono: "grayscale(1)",
      cinematic: "contrast(1.18) saturate(.82)"
    };
    ctx.save();
    ctx.filter = filters[filter] || "none";
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
    ctx.restore();
  }

  function drawTransition(ctx, elapsed, duration, transitionIn, transitionOut, width, height) {
    let opacity = 0;
    if (transitionIn > 0 && elapsed < transitionIn) opacity = Math.max(opacity, 1 - elapsed / transitionIn);
    const remaining = duration - elapsed;
    if (transitionOut > 0 && remaining < transitionOut) opacity = Math.max(opacity, 1 - Math.max(0, remaining) / transitionOut);
    if (opacity > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, opacity);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  function drawOverlays(ctx, project, time, width, height) {
    const active = project.overlays.filter(item => time >= item.start && time <= item.end);
    active.forEach(item => {
      const fontSize = Math.round(width * 0.058);
      const maxTextWidth = width * 0.84;
      ctx.save();
      ctx.font = "800 " + fontSize + "px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const words = String(item.text).replace(/\r\n?/g, "\n").split(/\s+/);
      const lines = [];
      let line = "";
      words.forEach(word => {
        const candidate = line ? line + " " + word : word;
        if (line && ctx.measureText(candidate).width > maxTextWidth && lines.length < 2) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      });
      if (line) lines.push(line);
      const visibleLines = lines.slice(0, 3);
      if (lines.length > 3 && visibleLines[2]) visibleLines[2] += "…";
      const lineHeight = fontSize * 1.24;
      const blockHeight = visibleLines.length * lineHeight;
      const y = item.position === "top" ? height * 0.14 :
        item.position === "center" ? height * 0.5 : height * 0.84;
      const top = y - blockHeight / 2 - fontSize * 0.42;
      const maxLine = Math.max(...visibleLines.map(value => ctx.measureText(value).width), 0);
      const plateWidth = Math.min(width * 0.94, maxLine + fontSize * 1.15);
      ctx.fillStyle = "rgba(0,0,0,.62)";
      ctx.fillRect((width - plateWidth) / 2, top, plateWidth, blockHeight + fontSize * 0.84);
      visibleLines.forEach((value, index) => {
        const yy = y + (index - (visibleLines.length - 1) / 2) * lineHeight;
        ctx.lineWidth = Math.max(2, fontSize * 0.09);
        ctx.strokeStyle = "rgba(0,0,0,.9)";
        ctx.fillStyle = "#fff";
        ctx.strokeText(value, width / 2, yy, maxTextWidth);
        ctx.fillText(value, width / 2, yy, maxTextWidth);
      });
      ctx.restore();
    });
  }

  async function exportProject(project, options = {}) {
    assertProject(project);
    if (!project.clips.length) throw new Error("Lägg till minst ett videoklipp före export.");
    if (!window.MediaRecorder || typeof document === "undefined") {
      throw new Error("Videoexport stöds inte i den här webbläsaren.");
    }
    const mimeType = chooseMimeType();
    if (!mimeType) throw new Error("Webbläsaren saknar ett kompatibelt exportformat.");
    const dimensions = getOutputDimensions(project.aspectRatio, options.quality);
    const canvas = document.createElement("canvas");
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Kunde inte starta videorenderingen.");
    const canvasStream = canvas.captureStream(Number(options.fps) || 30);
    let audioContext = null, audioDestination = null, recorder = null;
    const objectUrls = [], mediaElements = [];
    let cancelled = false;
    const chunks = [];
    const abort = () => { cancelled = true; };
    if (options.signal) {
      if (options.signal.aborted) throw new Error("Exporten avbröts.");
      options.signal.addEventListener("abort", abort, { once: true });
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass && (project.audioTracks.length || options.includeOriginalAudio !== false)) {
        audioContext = new AudioContextClass();
        if (audioContext.state === "suspended") await audioContext.resume();
        audioDestination = audioContext.createMediaStreamDestination();
      }
      const outputTracks = [...canvasStream.getVideoTracks()];
      if (audioDestination) outputTracks.push(...audioDestination.stream.getAudioTracks());
      const outputStream = new MediaStream(outputTracks);
      recorder = new MediaRecorder(outputStream, { mimeType });
      const stopped = new Promise((resolve, reject) => {
        recorder.ondataavailable = event => { if (event.data && event.data.size) chunks.push(event.data); };
        recorder.onerror = event => reject(event.error || new Error("Videoinspelningen misslyckades."));
        recorder.onstop = () => resolve();
      });
      recorder.start(1000);

      let elapsed = 0;
      const total = project.duration || 0.1;
      for (let index = 0; index < project.clips.length; index++) {
        if (cancelled) throw new Error("Exporten avbröts.");
        const clip = project.clips[index];
        const asset = await loadAsset(clip.assetId);
        if (!asset?.blob) throw new Error("En videofil saknas i projektet: " + clip.name);
        if (clip.mediaType === "image") {
          if (typeof createImageBitmap !== "function") {
            throw new Error("Stillbildsrendering stöds inte i den här webbläsaren.");
          }
          const bitmap = await createImageBitmap(asset.blob);
          if (index === 0 && audioContext && audioDestination) {
            for (const track of project.audioTracks) {
              const audioAsset = await loadAsset(track.assetId);
              if (!audioAsset?.blob) continue;
              const decoded = await audioContext.decodeAudioData(await audioAsset.blob.arrayBuffer());
              const source = audioContext.createBufferSource();
              const gain = audioContext.createGain();
              source.buffer = decoded;
              source.loop = Boolean(track.loop);
              gain.gain.value = Math.max(0, Math.min(1, Number(track.volume) || 0));
              source.connect(gain).connect(audioDestination);
              const start = audioContext.currentTime + Math.max(0, Number(track.start) || 0);
              const duration = Math.max(0.1, Number(track.duration) || decoded.duration);
              if (track.fadeIn > 0) {
                gain.gain.setValueAtTime(0, start);
                gain.gain.linearRampToValueAtTime(track.volume, start + Math.min(track.fadeIn, duration));
              }
              if (track.fadeOut > 0) {
                const fadeAt = Math.max(start, start + duration - track.fadeOut);
                gain.gain.setValueAtTime(track.volume, fadeAt);
                gain.gain.linearRampToValueAtTime(0, start + duration);
              }
              source.start(start, 0);
              source.stop(start + duration);
            }
          }
          const clipDuration = clip.outPoint - clip.inPoint;
          const clipStart = performance.now();
          await new Promise((resolve, reject) => {
            const frame = () => {
              if (cancelled) { reject(new Error("Exporten avbröts.")); return; }
              const localElapsed = Math.min(clipDuration, (performance.now() - clipStart) / 1000);
              drawImageCover(ctx, bitmap, canvas.width, canvas.height, clip.filter, localElapsed / Math.max(0.1, clipDuration), clip.motion);
              drawOverlays(ctx, project, elapsed + localElapsed, canvas.width, canvas.height);
              drawTransition(ctx, localElapsed, clipDuration, clip.transitionIn, clip.transitionOut, canvas.width, canvas.height);
              if (typeof options.onProgress === "function") options.onProgress(Math.min(1, (elapsed + localElapsed) / total));
              if (localElapsed >= clipDuration) { resolve(); return; }
              requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
          });
          bitmap.close?.();
          elapsed += clipDuration;
          continue;
        }
        const url = URL.createObjectURL(asset.blob);
        objectUrls.push(url);
        const video = document.createElement("video");
        video.src = url;
        video.muted = true;
        video.playsInline = true;
        video.preload = "auto";
        mediaElements.push(video);
        await new Promise((resolve, reject) => {
          video.onloadedmetadata = resolve;
          video.onerror = () => reject(new Error("Kunde inte läsa videoklippet: " + clip.name));
          video.load();
        });
        if (audioContext && audioDestination && options.includeOriginalAudio !== false) {
          try {
            const source = audioContext.createMediaElementSource(video);
            const gain = audioContext.createGain();
            gain.gain.value = Math.max(0, Math.min(1, Number(options.originalVolume ?? 1)));
            source.connect(gain).connect(audioDestination);
            video.muted = false;
          } catch (_) { /* Some browsers limit media-element audio routing. */ }
        }
        video.playbackRate = Math.max(0.25, Math.min(4, Number(clip.playbackRate) || 1));
        video.currentTime = clip.inPoint;
        await new Promise((resolve, reject) => {
          const ready = () => { cleanup(); resolve(); };
          const fail = () => { cleanup(); reject(new Error("Videoklippet kunde inte startas.")); };
          const cleanup = () => { video.removeEventListener("seeked", ready); video.removeEventListener("error", fail); };
          video.addEventListener("seeked", ready, { once: true });
          video.addEventListener("error", fail, { once: true });
          if (Math.abs(video.currentTime - clip.inPoint) < 0.02) ready();
        });
        if (index === 0) {
      const audioNodes = [];
      if (audioContext && audioDestination) {
        for (const track of project.audioTracks) {
          const asset = await loadAsset(track.assetId);
          if (!asset?.blob) continue;
          const decoded = await audioContext.decodeAudioData(await asset.blob.arrayBuffer());
          const source = audioContext.createBufferSource();
          const gain = audioContext.createGain();
          source.buffer = decoded;
          source.loop = Boolean(track.loop);
          gain.gain.value = Math.max(0, Math.min(1, Number(track.volume) || 0));
          source.connect(gain).connect(audioDestination);
          const start = audioContext.currentTime + Math.max(0, Number(track.start) || 0);
          const duration = Math.max(0.1, Number(track.duration) || decoded.duration);
          if (track.fadeIn > 0) {
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(track.volume, start + Math.min(track.fadeIn, duration));
          }
          if (track.fadeOut > 0) {
            const fadeAt = Math.max(start, start + duration - track.fadeOut);
            gain.gain.setValueAtTime(track.volume, fadeAt);
            gain.gain.linearRampToValueAtTime(0, start + duration);
          }
          source.start(start, 0);
          source.stop(start + duration);
          audioNodes.push(source);
        }
      }

        }
        await video.play();
        const clipDuration = (clip.outPoint - clip.inPoint) / video.playbackRate;
        const clipStart = performance.now();
        await new Promise((resolve, reject) => {
          const frame = () => {
            if (cancelled) { reject(new Error("Exporten avbröts.")); return; }
            const localElapsed = Math.min(clipDuration, (performance.now() - clipStart) / 1000);
            drawCover(ctx, video, canvas.width, canvas.height, clip.filter);
            drawOverlays(ctx, project, elapsed + localElapsed, canvas.width, canvas.height);
            drawTransition(ctx, localElapsed, clipDuration, clip.transitionIn, clip.transitionOut, canvas.width, canvas.height);
            if (typeof options.onProgress === "function") {
              options.onProgress(Math.min(1, (elapsed + localElapsed) / total));
            }
            if (localElapsed >= clipDuration || video.ended) { resolve(); return; }
            requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        video.pause();
        elapsed += clipDuration;
      }
      if (recorder.state !== "inactive") recorder.stop();
      await stopped;
      if (!chunks.length) throw new Error("Exporten gav ingen videofil.");
      return new Blob(chunks, { type: mimeType });
    } catch (error) {
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch (_) {}
      }
      throw error;
    } finally {
      if (options.signal) options.signal.removeEventListener("abort", abort);
      mediaElements.forEach(video => { try { video.pause(); video.removeAttribute("src"); video.load(); } catch (_) {} });
      objectUrls.forEach(url => URL.revokeObjectURL(url));
      if (audioContext) await audioContext.close().catch(() => {});
    }
  }

  function openLocalDatabase() {
    if (typeof indexedDB === "undefined") {
      return Promise.reject(new Error("Lokal projektlagring stöds inte i den här webbläsaren."));
    }
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("begavo-video-engine", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects");
        if (!db.objectStoreNames.contains("assets")) db.createObjectStore("assets");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Kunde inte öppna BEGAVO:s lokala lagring."));
    });
  }

  async function saveProject(project) {
    assertProject(project);
    const db = await openLocalDatabase();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction("projects", "readwrite");
        tx.objectStore("projects").put(clone(project), project.id);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error("Projektet kunde inte sparas."));
        tx.onabort = () => reject(tx.error || new Error("Projektsparningen avbröts."));
      });
      return project.id;
    } finally { db.close(); }
  }

  async function listProjects() {
    const db = await openLocalDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const request = db.transaction("projects", "readonly").objectStore("projects").getAll();
        request.onsuccess = () => resolve((request.result || []).map(value => parseProject(JSON.stringify(value)))
          .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))));
        request.onerror = () => reject(request.error || new Error("Kunde inte läsa sparade projekt."));
      });
    } finally { db.close(); }
  }

  async function loadProject(projectId) {
    const db = await openLocalDatabase();
    try {
      const value = await new Promise((resolve, reject) => {
        const tx = db.transaction("projects", "readonly");
        const request = tx.objectStore("projects").get(projectId);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error("Projektet kunde inte läsas."));
      });
      return value ? parseProject(JSON.stringify(value)) : null;
    } finally { db.close(); }
  }

  async function deleteProject(projectId) {
    const db = await openLocalDatabase();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction("projects", "readwrite");
        tx.objectStore("projects").delete(projectId);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error("Projektet kunde inte tas bort."));
      });
    } finally { db.close(); }
  }

  async function saveAsset(file, assetId = makeId("asset")) {
    if (!file || typeof file.size !== "number" || file.size <= 0 ||
        !["video/","audio/","image/"].some(prefix => String(file.type || "").startsWith(prefix))) {
      throw new TypeError("BEGAVO Engine: välj en giltig video-, ljud- eller bildfil.");
    }
    if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      const available = Number(estimate.quota || 0) - Number(estimate.usage || 0);
      if (available > 0 && file.size > available * 0.9) {
        throw new Error("Det finns inte tillräckligt med ledigt lagringsutrymme på enheten. Ta bort gamla utkast eller välj en mindre fil.");
      }
    }
    const db = await openLocalDatabase();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction("assets", "readwrite");
        tx.objectStore("assets").put({
          id: assetId,
          blob: file,
          name: String(file.name || "mediafil").slice(0, 180),
          type: String(file.type || "application/octet-stream"),
          size: file.size,
          savedAt: new Date().toISOString()
        }, assetId);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error("Mediefilen kunde inte sparas lokalt."));
        tx.onabort = () => reject(tx.error || new Error("Lagringen av mediefilen avbröts."));
      });
      return assetId;
    } finally { db.close(); }
  }

  async function loadAsset(assetId) {
    const db = await openLocalDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("assets", "readonly");
        const request = tx.objectStore("assets").get(assetId);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error("Mediefilen kunde inte läsas."));
      });
    } finally { db.close(); }
  }

  async function deleteAsset(assetId) {
    const db = await openLocalDatabase();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction("assets", "readwrite");
        tx.objectStore("assets").delete(assetId);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error("Mediefilen kunde inte tas bort."));
      });
    } finally { db.close(); }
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
    exportProject,
    createProject,
    addClip,
    addImageClip,
    splitClip,
    moveClip,
    suggestEditPlan,
    removeClip,
    setClipTrim,
    addTextOverlay,
    removeTextOverlay,
    updateTextOverlay,
    exportSrt,
    addAudioTrack,
    validateMusicLicense,
    removeAudioTrack,
    setAudioTrackVolume,
    setAudioTrackFades,
    saveProject,
    listProjects,
    loadProject,
    deleteProject,
    saveAsset,
    loadAsset,
    deleteAsset,
    serializeProject,
    parseProject
  });
})();
