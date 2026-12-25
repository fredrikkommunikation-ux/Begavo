/* BEGAVO Studio Workbench — private development module.
 * Loaded only when the explicit development flag is enabled.
 * No external generation provider is called by this module.
 */
(() => {
  "use strict";
  if (window.BEGAVO_STUDIO_WORKBENCH !== true) return;
  const engine = window.BEGAVOVideoEngine;
  const hub = document.getElementById("begavo-video-hub");
  if (!engine || !hub || hub.querySelector("[data-begavo-workbench]")) return;

  const style = document.createElement("style");
  style.textContent = `
  [data-begavo-workbench]{--bw-bg:#101827;--bw-panel:#19263a;--bw-line:#31445e;color:#f5f7fb;background:var(--bw-bg);border:1px solid var(--bw-line);border-radius:18px;padding:16px;margin:18px 0;font:inherit}
  [data-begavo-workbench] *{box-sizing:border-box}
  .bw-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
  .bw-head h2{margin:0;font-size:22px}.bw-muted{color:#b4c0d0;font-size:13px}
  .bw-actions,.bw-controls{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
  .bw-btn{border:1px solid #536781;border-radius:10px;padding:11px 14px;background:#24364f;color:#fff;font-weight:800;cursor:pointer}
  .bw-btn.primary{background:#ffb21c;color:#171717;border-color:#ffb21c}
  .bw-btn:disabled{opacity:.45;cursor:not-allowed}
  .bw-preview{background:#05080d;border:1px solid var(--bw-line);border-radius:14px;overflow:hidden;display:grid;place-items:center;min-height:180px}
  .bw-preview video{display:block;width:100%;max-height:58vh;object-fit:contain}
  .bw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}
  .bw-field{display:grid;gap:6px;min-width:0}.bw-field label{font-size:13px;font-weight:800;color:#dce5f0}
  .bw-field input,.bw-field select,.bw-field textarea{width:100%;min-width:0;border:1px solid #536781;border-radius:9px;padding:11px;background:#f8fafc;color:#101827;font:inherit}
  .bw-field textarea{min-height:76px;resize:vertical}
  .bw-clips{display:grid;gap:8px;margin:12px 0}
  .bw-captions,.bw-audio-tracks{display:grid;gap:7px;margin:10px 0}
  .bw-caption{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:var(--bw-panel);border:1px solid var(--bw-line);border-radius:9px;font-size:13px}
  .bw-clip{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;padding:10px;background:var(--bw-panel);border:1px solid var(--bw-line);border-radius:10px}
  .bw-clip small{display:block;color:#b4c0d0;margin-top:4px}
  .bw-progress{height:9px;border-radius:99px;background:#29384f;overflow:hidden;margin:12px 0}
  .bw-progress>span{display:block;height:100%;width:0;background:#ffb21c;transition:width .15s}
  .bw-status{min-height:24px;color:#d9e3ef;font-size:13px;margin:8px 0}
  .bw-status[data-error="1"]{color:#ffb4a9}
  @media(max-width:560px){.bw-grid{grid-template-columns:1fr}.bw-clip{grid-template-columns:1fr}.bw-head h2{font-size:19px}}
  `;
  document.head.appendChild(style);

  const root = document.createElement("section");
  root.dataset.begavoWorkbench = "1";
  root.innerHTML = `
    <div class="bw-head"><div><h2>BEGAVO Studio</h2><div class="bw-muted">Skapa och redigera lokalt på din enhet.</div></div><span class="bw-muted">Privat utvecklingsläge</span></div>
    <div class="bw-actions">
      <button class="bw-btn primary" type="button" data-add-video>＋ Lägg till video</button>
      <button class="bw-btn" type="button" data-add-image>▧ Lägg till bild</button>
      <button class="bw-btn" type="button" data-add-audio>♪ Lägg till egen musik</button>
      <button class="bw-btn" type="button" data-record-voice>🎙️ Spela in berättarröst</button>
      <button class="bw-btn" type="button" data-save>Spara utkast</button>
      <button class="bw-btn" type="button" data-open-draft>Öppna senaste utkast</button>
      <span class="bw-muted" data-autosave role="status">Sparar ändringar automatiskt</span>
      <input type="file" accept="video/*" multiple hidden data-video-input>
      <input type="file" accept="audio/*" hidden data-audio-input>
      <input type="file" accept="image/*" multiple hidden data-image-input>
    </div>
    <div class="bw-preview"><video playsinline controls data-preview></video></div>
    <div class="bw-muted" data-preview-note>Välj en video för att börja. Originalfilerna stannar på din enhet.</div>
    <div class="bw-clips" data-clips></div>
    <div class="bw-audio-tracks" data-audio-tracks></div>
    <div class="bw-grid">
      <div class="bw-field"><label for="bw-trim-in">Börja klippet (sekunder)</label><input id="bw-trim-in" type="number" min="0" step=".1" value="0" data-trim-in></div>
      <div class="bw-field"><label for="bw-trim-out">Sluta klippet (sekunder)</label><input id="bw-trim-out" type="number" min=".1" step=".1" data-trim-out></div>
      <div class="bw-field"><label for="bw-speed">Uppspelningshastighet</label><select id="bw-speed" data-speed><option value="0.5">0,5× långsam</option><option value="0.75">0,75×</option><option value="1" selected>Normal</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option><option value="2">2× snabb</option></select></div>
      <div class="bw-field"><label for="bw-transition">Övergång</label><select id="bw-transition" data-transition><option value="fade">Mjuk toning</option><option value="cut">Direkt klipp</option></select></div>
      <div class="bw-field"><label for="bw-filter">Bildstil</label><select id="bw-filter" data-filter><option value="none">Original</option><option value="vivid">Klar och färgstark</option><option value="warm">Varm</option><option value="mono">Svartvit</option><option value="cinematic">Filmisk</option></select></div>
      <div class="bw-field"><label for="bw-motion">Rörelse på stillbilder</label><select id="bw-motion" data-motion><option value="ken-burns">Mjuk filmisk zoom</option><option value="none">Ingen rörelse</option></select></div>
      <div class="bw-field"><label for="bw-ratio">Videoformat</label><select id="bw-ratio" data-ratio><option value="portrait">Mobil 9:16</option><option value="landscape">Liggande 16:9</option><option value="square">Kvadrat 1:1</option></select></div>
      <div class="bw-field"><label for="bw-title">Text i filmen</label><input id="bw-title" maxlength="180" placeholder="Skriv en titel eller ett budskap" data-title></div>
      <div class="bw-field"><label for="bw-position">Textens placering</label><select id="bw-position" data-position><option value="bottom">Nederst</option><option value="center">Mitten</option><option value="top">Överst</option></select></div>
      <div class="bw-field"><label for="bw-caption-start">Text börjar (sekunder)</label><input id="bw-caption-start" type="number" min="0" step=".1" value="0" data-caption-start></div>
      <div class="bw-field"><label for="bw-caption-end">Text slutar (sekunder)</label><input id="bw-caption-end" type="number" min=".1" step=".1" data-caption-end></div>
      <div class="bw-field"><label for="bw-quality">Exportkvalitet</label><select id="bw-quality" data-quality><option value="720">HD 720p – snabbare</option><option value="1080" selected>Full HD 1080p</option></select></div>
      <div class="bw-field"><label for="bw-original-volume">Originalljud (%)</label><input id="bw-original-volume" type="range" min="0" max="100" value="100" data-original-volume></div>
    </div>
    <div class="bw-captions" data-captions></div>
    <div class="bw-actions">
      <button class="bw-btn" type="button" data-apply-trim>Uppdatera klipp</button>
      <button class="bw-btn" type="button" data-split> Dela vid pauspunkt</button>
      <button class="bw-btn" type="button" data-dictate>🎤 Diktera textning</button>
      <button class="bw-btn" type="button" data-add-title>Lägg till textning</button>
      <button class="bw-btn" type="button" data-export-srt>Hämta textning (.srt)</button>
      <span class="bw-muted">Röstinmatning använder webbläsarens talfunktion och kan kräva mikrofonåtkomst. Kontrollera texten innan du lägger till den.</span>
      <button class="bw-btn primary" type="button" data-export>Rendera färdig video</button>
    </div>
    <div class="bw-progress" role="progressbar" aria-label="Exportförlopp" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-progress><span></span></div>
    <div class="bw-status" role="status" aria-live="polite" data-status>Redo när du är det.</div>
    <a class="bw-btn primary" hidden data-download download="begavo-video.webm">Hämta färdig video</a>
  `;
  hub.appendChild(root);

  let project = engine.createProject();
  let activeClipId = null;
  let activeVideoUrl = null;
  let exportedUrl = null;
  let exportController = null;
  let voiceRecorder = null;
  let voiceStream = null;
  let voiceChunks = [];
  let captionRecognition = null;
  let editingCaptionId = null;
  let autosaveTimer = null;
  let hasProjectEdits = false;
  const $ = selector => root.querySelector(selector);
  const status = (message, error = false) => {
    const node = $("[data-status]");
    node.textContent = message;
    node.dataset.error = error ? "1" : "0";
  };
  const setProgress = value => {
    const bar = $("[data-progress]");
    const percent = Math.max(0, Math.min(100, Math.round(value * 100)));
    bar.setAttribute("aria-valuenow", String(percent));
    bar.firstElementChild.style.width = percent + "%";
  };
  const scheduleAutosave = (force = false) => {
    const indicator = $("[data-autosave]");
    if (project.clips.length || project.overlays.length || project.audioTracks.length || force) {
      hasProjectEdits = true;
    }
    if (!hasProjectEdits) {
      if (indicator) indicator.textContent = "Lägg till media för att börja";
      return;
    }
    if (indicator) indicator.textContent = "Sparar ändringar…";
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(async () => {
      try {
        await engine.saveProject(project);
        if (indicator) indicator.textContent = "Utkast sparat på enheten";
      } catch (_) {
        if (indicator) indicator.textContent = "Automatisk sparning kunde inte genomföras";
      }
    }, 700);
  };
  const activeClip = () => project.clips.find(clip => clip.id === activeClipId) || project.clips[0] || null;
  const refresh = () => {
    const list = $("[data-clips]");
    list.innerHTML = "";
    project.clips.forEach((clip, index) => {
      const row = document.createElement("div");
      row.className = "bw-clip";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = (index + 1) + ". " + clip.name;
      const meta = document.createElement("small");
      meta.textContent = ((clip.outPoint - clip.inPoint) / Math.max(0.25, Number(clip.playbackRate) || 1)).toFixed(1) + " sek · " + clip.filter;
      info.append(title, meta);
      const controls = document.createElement("div");
      controls.className = "bw-actions";
      [["Välj","select"],["↑","up"],["↓","down"],["Ta bort","remove"]].forEach(([label,action]) => {
        const button = document.createElement("button");
        button.type = "button";button.className = "bw-btn";button.textContent = label;
        button.addEventListener("click", () => {
          try {
            if (action === "select") { activeClipId = clip.id; loadPreview(clip); }
            if (action === "up" && index > 0) project = engine.moveClip(project, clip.id, index - 1);
            if (action === "down" && index < project.clips.length - 1) project = engine.moveClip(project, clip.id, index + 1);
            if (action === "remove") {
              project = engine.removeClip(project, clip.id);
              // Keep the source asset: split clips and saved drafts may still reference it.
              if (activeClipId === clip.id) activeClipId = project.clips[0]?.id || null;
              if (activeClipId) loadPreview(activeClip());
              else { $("[data-preview]").removeAttribute("src"); $("[data-preview]").load(); }
            }
            refresh();
          } catch (error) { status(error.message, true); }
        });
        controls.appendChild(button);
      });
      row.append(info, controls);
      list.appendChild(row);
    });
    if (!project.clips.length) list.innerHTML = '<div class="bw-muted">Dina videoklipp visas här.</div>';
    const captions = $("[data-captions]");
    captions.innerHTML = "";
    project.overlays.forEach((overlay, index) => {
      const row = document.createElement("div");
      row.className = "bw-caption";
      const label = document.createElement("span");
      label.textContent = (index + 1) + ". " + overlay.text + " · " + overlay.start.toFixed(1) + "–" + overlay.end.toFixed(1) + " s";
      const edit = document.createElement("button");
      edit.type = "button";edit.className = "bw-btn";edit.textContent = "Redigera";
      edit.addEventListener("click", () => {
        editingCaptionId = overlay.id;
        $("[data-title]").value = overlay.text;
        $("[data-caption-start]").value = String(overlay.start);
        $("[data-caption-end]").value = String(overlay.end);
        $("[data-position]").value = overlay.position || "bottom";
        $("[data-add-title]").textContent = "Spara textändring";
        $("[data-title]").focus();
        status("Ändra texten eller tiden och tryck på Spara textändring.");
      });
      const remove = document.createElement("button");
      remove.type = "button";remove.className = "bw-btn";remove.textContent = "Ta bort";
      remove.addEventListener("click", () => {
        project = engine.removeTextOverlay(project, overlay.id);
        if (editingCaptionId === overlay.id) {
          editingCaptionId = null;
          $("[data-add-title]").textContent = "Lägg till textning";
        }
        refresh();
        status("Textningen har tagits bort.");
      });
      row.append(label, edit, remove);
      captions.appendChild(row);
    });
    if (!project.overlays.length) captions.innerHTML = '<div class="bw-muted">Dina textningar visas här när du lägger till dem.</div>';
    const audioList = $("[data-audio-tracks]");
    audioList.innerHTML = "";
    project.audioTracks.forEach((track, index) => {
      const row = document.createElement("div");
      row.className = "bw-caption";
      const label = document.createElement("span");
      label.textContent = (index + 1) + ". " + track.name + " · " + Number(track.duration).toFixed(1) + " s";
      const volume = document.createElement("input");
      volume.type = "range";volume.min = "0";volume.max = "100";volume.value = String(Math.round(track.volume * 100));
      volume.setAttribute("aria-label", "Volym för " + track.name);
      volume.addEventListener("input", () => {
        project = engine.setAudioTrackVolume(project, track.id, Number(volume.value) / 100);
        label.textContent = (index + 1) + ". " + track.name + " · " + Number(track.duration).toFixed(1) + " s · " + volume.value + "%";
        scheduleAutosave(true);
      });
      const fadeIn = document.createElement("input");
      fadeIn.type = "number";fadeIn.min = "0";fadeIn.max = String(track.duration);fadeIn.step = "0.1";
      fadeIn.value = String(Number(track.fadeIn) || 0);
      fadeIn.title = "Tona in ljudet (sekunder)";
      fadeIn.setAttribute("aria-label", "Tona in " + track.name + " i sekunder");
      fadeIn.style.cssText = "width:76px;min-width:64px;padding:8px;border-radius:8px";
      fadeIn.addEventListener("change", () => {
        try {
          project = engine.setAudioTrackFades(project, track.id, Number(fadeIn.value), Number(fadeOut.value));
          fadeIn.value = String(project.audioTracks.find(item => item.id === track.id).fadeIn);
          scheduleAutosave(true);
          status("Ljudets intoning har uppdaterats.");
        } catch (error) { status(error.message, true); }
      });
      const fadeOut = document.createElement("input");
      fadeOut.type = "number";fadeOut.min = "0";fadeOut.max = String(track.duration);fadeOut.step = "0.1";
      fadeOut.value = String(Number(track.fadeOut) || 0);
      fadeOut.title = "Tona ut ljudet (sekunder)";
      fadeOut.setAttribute("aria-label", "Tona ut " + track.name + " i sekunder");
      fadeOut.style.cssText = "width:76px;min-width:64px;padding:8px;border-radius:8px";
      fadeOut.addEventListener("change", () => {
        try {
          project = engine.setAudioTrackFades(project, track.id, Number(fadeIn.value), Number(fadeOut.value));
          fadeOut.value = String(project.audioTracks.find(item => item.id === track.id).fadeOut);
          scheduleAutosave(true);
          status("Ljudets uttoning har uppdaterats.");
        } catch (error) { status(error.message, true); }
      });
      const fadeInLabel = document.createElement("label");
      fadeInLabel.textContent = "In (s)";fadeInLabel.appendChild(fadeIn);
      const fadeOutLabel = document.createElement("label");
      fadeOutLabel.textContent = "Ut (s)";fadeOutLabel.appendChild(fadeOut);
      fadeInLabel.style.cssText = "display:flex;align-items:center;gap:4px;font-size:12px";
      fadeOutLabel.style.cssText = "display:flex;align-items:center;gap:4px;font-size:12px";
      const remove = document.createElement("button");
      remove.type = "button";remove.className = "bw-btn";remove.textContent = "Ta bort";
      remove.addEventListener("click", () => {
        project = engine.removeAudioTrack(project, track.id);
        refresh();
        status("Ljudspåret har tagits bort från filmen. Originalfilen finns kvar i utkastet.");
      });
      row.append(label, volume, fadeInLabel, fadeOutLabel, remove);
      audioList.appendChild(row);
    });
    if (!project.audioTracks.length) audioList.innerHTML = '<div class="bw-muted">Dina musik- och berättarröstspår visas här.</div>';
    scheduleAutosave();
  };
  async function loadPreview(clip) {
    if (!clip) return;
    const asset = await engine.loadAsset(clip.assetId);
    if (!asset?.blob) { status("Mediefilen saknas i det lokala utkastet.", true); return; }
    if (activeVideoUrl) URL.revokeObjectURL(activeVideoUrl);
    activeVideoUrl = URL.createObjectURL(asset.blob);
    const video = $("[data-preview]");
    const preview = $(".bw-preview");
    const oldImage = preview.querySelector("[data-image-preview]");
    if (oldImage) oldImage.remove();
    const isImage = clip.mediaType === "image";
    video.pause();
    video.hidden = isImage;
    video.controls = !isImage;
    video.removeAttribute("src");
    video.load();
    if (isImage) {
      const image = document.createElement("img");
      image.dataset.imagePreview = "1";
      image.src = activeVideoUrl;
      image.alt = clip.name || "Förhandsvisning av stillbild";
      image.style.cssText = "display:block;width:100%;max-height:58vh;object-fit:contain";
      preview.appendChild(image);
    } else {
      video.src = activeVideoUrl;
      video.load();
      video.onloadedmetadata = () => {
        video.currentTime = clip.inPoint;
      video.playbackRate = Math.max(0.25, Math.min(4, Number(clip.playbackRate) || 1));
        $("[data-preview-note]").textContent = clip.name + " · " + video.duration.toFixed(1) + " sekunder";
      };
    }
    $("[data-trim-in]").value = clip.inPoint;
    $("[data-trim-out]").value = clip.outPoint;
    $("[data-filter]").value = clip.filter || "none";
    $("[data-motion]").value = clip.motion || "ken-burns";
    $("[data-speed]").value = String(clip.playbackRate || 1);
    $("[data-transition]").value = clip.transitionIn > 0 || clip.transitionOut > 0 ? "fade" : "cut";
    if (isImage) $("[data-preview-note]").textContent = clip.name + " · stillbild · " + (clip.outPoint - clip.inPoint).toFixed(1) + " sekunder";
    status("Klippet är klart att redigera.");
  }
  $("[data-add-video]").addEventListener("click", () => $("[data-video-input]").click());
  $("[data-add-audio]").addEventListener("click", () => $("[data-audio-input]").click());
  $("[data-add-image]").addEventListener("click", () => $("[data-image-input]").click());
  $("[data-video-input]").addEventListener("change", async event => {
    const files = Array.from(event.target.files || []);
    for (const file of files) {
      if (!file.type.startsWith("video/")) continue;
      try {
        const assetId = await engine.saveAsset(file);
        const probe = document.createElement("video");
        const url = URL.createObjectURL(file);
        probe.preload = "metadata";probe.src = url;
        await new Promise((resolve,reject) => {
          probe.onloadedmetadata = resolve;
          probe.onerror = () => reject(new Error("Videofilen kunde inte läsas."));
          probe.load();
        });
        project = engine.addClip(project, { assetId, name:file.name, duration:probe.duration });
        URL.revokeObjectURL(url);
        activeClipId = project.clips[project.clips.length - 1].id;
        await loadPreview(activeClip());
      } catch (error) { status(error.message || "Videon kunde inte läggas till.", true); }
    }
    refresh();event.target.value = "";
  });
  $("[data-image-input]").addEventListener("change", async event => {
    const files = Array.from(event.target.files || []);
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      try {
        const assetId = await engine.saveAsset(file);
        const bitmap = await createImageBitmap(file);
        bitmap.close?.();
        project = engine.addImageClip(project,{assetId,name:file.name,duration:4});
        activeClipId = project.clips[project.clips.length - 1].id;
        await loadPreview(activeClip());
      } catch (error) { status(error.message || "Bilden kunde inte läggas till.",true); }
    }
    refresh();event.target.value = "";
  });
  $("[data-record-voice]").addEventListener("click", async () => {
    const button = $("[data-record-voice]");
    if (voiceRecorder && voiceRecorder.state === "recording") {
      voiceRecorder.stop();
      button.disabled = true;
      button.textContent = "Bearbetar inspelning…";
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      status("Ljudinspelning stöds inte i den här webbläsaren.",true);return;
    }
    try {
      voiceStream = await navigator.mediaDevices.getUserMedia({audio:true});
      const preferred = ["audio/webm;codecs=opus","audio/webm","audio/mp4"].find(type => MediaRecorder.isTypeSupported?.(type));
      voiceRecorder = new MediaRecorder(voiceStream, preferred ? {mimeType:preferred} : undefined);
      voiceChunks = [];
      voiceRecorder.ondataavailable = event => { if (event.data?.size) voiceChunks.push(event.data); };
      voiceRecorder.onerror = () => {
        status("Berättarrösten kunde inte spelas in.",true);
        voiceStream?.getTracks().forEach(track => track.stop());
        voiceStream = null;voiceRecorder = null;
        button.disabled = false;button.textContent = "🎙️ Spela in berättarröst";
      };
      voiceRecorder.onstop = async () => {
        try {
          const blob = new Blob(voiceChunks,{type:voiceRecorder?.mimeType || "audio/webm"});
          if (!blob.size) throw new Error("Inspelningen blev tom. Försök igen.");
          const file = new File([blob],"begavo-berattarröst."+((blob.type||"").includes("mp4")?"m4a":"webm"),{type:blob.type});
          const audio = document.createElement("audio");
          const url = URL.createObjectURL(file);audio.src=url;
          await new Promise((resolve,reject)=>{audio.onloadedmetadata=resolve;audio.onerror=()=>reject(new Error("Ljudinspelningen kunde inte läsas."));audio.load();});
          const assetId = await engine.saveAsset(file);
          project = engine.addAudioTrack(project,{assetId,name:"Berättarröst",duration:audio.duration,volume:1,loop:false});
          URL.revokeObjectURL(url);
          refresh();status("Berättarrösten är tillagd som ett separat ljudspår.");
        } catch(error) { status(error.message || "Berättarrösten kunde inte sparas.",true); }
        finally {
          voiceStream?.getTracks().forEach(track=>track.stop());
          voiceStream=null;voiceRecorder=null;voiceChunks=[];
          button.disabled=false;button.textContent="🎙️ Spela in berättarröst";
        }
      };
      voiceRecorder.start(250);
      button.textContent = "■ Stoppa inspelning";
      status("Spelar in berättarröst. Tryck på Stoppa när du är klar.");
    } catch(error) {
      status(error.name === "NotAllowedError" ? "Mikrofonåtkomst nekades. Tillåt mikrofonen eller använd en uppladdad ljudfil." : "Mikrofonen kunde inte startas.",true);
      voiceStream?.getTracks().forEach(track=>track.stop());voiceStream=null;
    }
  });
  $("[data-audio-input]").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const assetId = await engine.saveAsset(file);
      const audio = document.createElement("audio");
      const url = URL.createObjectURL(file);audio.src = url;
      await new Promise((resolve,reject) => { audio.onloadedmetadata=resolve;audio.onerror=()=>reject(new Error("Ljudfilen kunde inte läsas."));audio.load(); });
      project = engine.addAudioTrack(project,{assetId,name:file.name,duration:audio.duration,volume:0.8,loop:true,fadeIn:1,fadeOut:1});
      URL.revokeObjectURL(url);
      refresh();status("Musikspåret har lagts till. Det är din egen uppladdade ljudfil.");
    } catch (error) { status(error.message || "Ljudfilen kunde inte läggas till.",true); }
    event.target.value = "";
  });
  $("[data-apply-trim]").addEventListener("click", () => {
    const clip = activeClip();if(!clip){status("Lägg till en video först.",true);return;}
    try {
      project = engine.setClipTrim(project,clip.id,Number($("[data-trim-in]").value),Number($("[data-trim-out]").value));
      const fade = $("[data-transition]").value === "fade" ? 0.35 : 0;
      const next = {...clip,filter:$("[data-filter]").value,motion:$("[data-motion]").value,playbackRate:Number($("[data-speed]").value),transitionIn:fade,transitionOut:fade};
      project.clips = project.clips.map(item => item.id === clip.id ? next : item);
      project = engine.parseProject(engine.serializeProject(project));
      refresh();status("Klippet har uppdaterats.");
    } catch(error) { status(error.message,true); }
  });
  $("[data-split]").addEventListener("click", () => {
    const clip = activeClip();
    if (!clip || clip.mediaType === "image") { status("Välj ett videoklipp och pausa där du vill dela.",true);return; }
    const at = Number($("[data-preview]").currentTime);
    try {
      project = engine.splitClip(project,clip.id,at);
      activeClipId = project.clips.find(item => item.id === clip.id)?.id || clip.id;
      refresh();status("Klippet har delats vid pauspositionen.");
    } catch(error) { status(error.message,true); }
  });
  $("[data-ratio]").addEventListener("change",event => { project.aspectRatio = event.target.value; scheduleAutosave(true); });
  $("[data-dictate]").addEventListener("click", () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      status("Röstinmatning stöds inte i den här webbläsaren. Skriv textningen i fältet i stället.", true);
      return;
    }
    if (captionRecognition) {
      captionRecognition.stop();
      captionRecognition = null;
      status("Röstinmatningen stoppades.");
      return;
    }
    try {
      captionRecognition = new Recognition();
      captionRecognition.lang = document.documentElement.lang === "sv" ? "sv-SE" : (document.documentElement.lang || "sv-SE");
      captionRecognition.interimResults = false;
      captionRecognition.continuous = false;
      captionRecognition.onresult = event => {
        const spoken = Array.from(event.results || []).map(result => result[0]?.transcript || "").join(" ").trim();
        if (spoken) {
          const field = $("[data-title]");
          field.value = (field.value ? field.value.trim() + " " : "") + spoken;
          field.focus();
          status("Taltexten är införd. Kontrollera texten och välj när den ska visas.");
        }
      };
      captionRecognition.onerror = event => status("Röstinmatningen kunde inte slutföras (" + event.error + "). Skriv textningen i fältet i stället.", true);
      captionRecognition.onend = () => { captionRecognition = null; };
      captionRecognition.start();
      status("Lyssnar efter textning. Tala tydligt och kontrollera texten efteråt.");
    } catch (error) {
      captionRecognition = null;
      status("Kunde inte starta röstinmatningen. Skriv textningen i fältet i stället.", true);
    }
  });
  $("[data-export-srt]").addEventListener("click", () => {
    try {
      const content = engine.exportSrt(project);
      if (!content) { status("Lägg till minst en textning innan du hämtar .srt-filen.", true); return; }
      const blob = new Blob(["\uFEFF", content], {type:"text/plain;charset=utf-8"});
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;link.download = "begavo-textning.srt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status("Textningsfilen är skapad och hämtad.");
    } catch (error) { status(error.message || "Textningsfilen kunde inte skapas.", true); }
  });
  $("[data-add-title]").addEventListener("click", () => {
    const text = $("[data-title]").value.trim();
    if (!text || !project.duration) { status("Skriv en text och lägg till video först.",true);return; }
    const input = {text,start:Number($("[data-caption-start]").value),end:Number($("[data-caption-end]").value) || project.duration,position:$("[data-position]").value};
    try {
      if (editingCaptionId) {
        project = engine.updateTextOverlay(project,editingCaptionId,input);
        editingCaptionId = null;
        $("[data-add-title]").textContent = "Lägg till textning";
        status("Textningen har uppdaterats.");
      } else {
        project = engine.addTextOverlay(project,input);
        status("Textningen har lagts till i filmen.");
      }
      refresh();
    } catch(error) { status(error.message,true); }
  });
  $("[data-open-draft]").addEventListener("click", async () => {
    try {
      const projects = await engine.listProjects();
      if (!projects.length) { status("Det finns inga sparade Studio-utkast ännu."); return; }
      project = await engine.loadProject(projects[0].id);
      activeClipId = project.clips[0]?.id || null;
      if (activeClipId) await loadPreview(activeClip());
      $("[data-ratio]").value = project.aspectRatio;
      refresh();status("Utkastet är öppnat på den här enheten.");
    } catch (error) { status(error.message || "Utkastet kunde inte öppnas.",true); }
  });
  $("[data-save]").addEventListener("click", async () => {
    try { await engine.saveProject(project);status("Utkastet är sparat på den här enheten."); }
    catch(error) { status(error.message || "Utkastet kunde inte sparas.",true); }
  });
  $("[data-export]").addEventListener("click", async () => {
    const button = $("[data-export]");
    if (exportController) { exportController.abort();exportController=null;button.textContent="Rendera färdig video";status("Exporten avbröts.");return; }
    if (!project.clips.length) { status("Lägg till minst ett klipp före export.",true);return; }
    exportController = new AbortController();
    button.textContent = "Avbryt export";
    $("[data-download]").hidden = true;setProgress(0);
    try {
      const blob = await engine.exportProject(project,{
        quality:$("[data-quality]").value,
        originalVolume:Number($("[data-original-volume]").value)/100,
        signal:exportController.signal,
        onProgress:setProgress
      });
      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
      exportedUrl = URL.createObjectURL(blob);
      const link = $("[data-download]");
      link.href = exportedUrl;link.hidden = false;
      link.textContent = "Hämta din färdiga video";
      setProgress(1);status("Videon är renderad. Tryck på Hämta för att spara den.");
    } catch(error) { status(error.message || "Exporten misslyckades.",true); }
    finally { exportController=null;button.textContent="Rendera färdig video"; }
  });
  window.addEventListener("beforeunload", () => {
    captionRecognition?.stop();
    voiceRecorder?.state === "recording" && voiceRecorder.stop();
    voiceStream?.getTracks().forEach(track => track.stop());
    if (activeVideoUrl) URL.revokeObjectURL(activeVideoUrl);
    if (exportedUrl) URL.revokeObjectURL(exportedUrl);
  }, { once:true });
  refresh();
  status("Studio-motorn är laddad. Lägg till dina första klipp.");
})();
