// BEGAVO Studio: direct mobile camera capture, upload and browser-side creative looks.
(() => {
  const section = document.getElementById("begavo-video-hub");
  if (!section) return;
  const studioScriptUrl = document.currentScript?.src || window.location.href;
  // Gör genvägen till videoflödet tydlig på både mobil och desktop.
  if (!document.getElementById("begavo-video-browse-visibility")) {
    const style = document.createElement("style");
    style.id = "begavo-video-browse-visibility";
    style.textContent = `.begavo-video-hero-link{display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:10px!important;min-height:54px!important;padding:14px 22px!important;margin:14px 0 18px!important;border:2px solid #f4f6f8!important;border-radius:10px!important;background:linear-gradient(145deg,#263548,#142131)!important;color:#fff!important;font-size:16px!important;font-weight:900!important;line-height:1.35!important;text-decoration:none!important;box-shadow:0 0 0 2px rgba(213,170,85,.48),0 8px 20px rgba(0,0,0,.28)!important}.begavo-video-hero-link:focus-visible{outline:3px solid #fff!important;outline-offset:4px!important}.begavo-video-hero-link:hover{background:#30445b!important;color:#fff!important}@media(max-width:600px){.begavo-video-hero-link{display:flex!important;width:100%!important;min-height:56px!important;margin:16px 0 18px!important;padding:15px 12px!important;text-align:center!important;font-size:16px!important}}`;
    document.head.appendChild(style);
  }
  const feed = section.querySelector("[data-video-feed]");
  const editor = section.querySelector("[data-video-editor]");
  const openBtn = section.querySelector("[data-open-editor]");
  const closeBtn = section.querySelector("[data-close-editor]");
  const form = section.querySelector("form");
  const fileInput = section.querySelector("#begavoVideoFile");
  const preview = section.querySelector("#begavoVideoPreview");
  const status = section.querySelector("[data-video-status]");
  const loginHint = section.querySelector("[data-video-login]");
  const refreshFeedBtn = section.querySelector("[data-refresh-feed]");
  let selectedFile = null;
  let selectedDuration = 0;
  let studioRendered = false;
  let audioContext = null;
  let studioAudioContext = null;
  let studioPreviewSource = null;
  let beatTimer = null;
  const draftDbName = "begavo-studio-drafts";
  function openDraftDb(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open(draftDbName,1);
      request.onupgradeneeded=()=>request.result.createObjectStore("drafts");
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  }
  async function saveDraft(){
    if(!selectedFile)return;
    try{
      const db=await openDraftDb();
      const values={file:selectedFile,title:form.querySelector("#begavoVideoTitle").value,caption:form.querySelector("#begavoVideoCaption").value,overlay:form.querySelector("#begavoOverlayText").value,filter:form.querySelector("#begavoVideoFilter").value,effect:form.querySelector("#begavoAIEffect").value,visualFx:form.querySelector("#begavoVisualFx").value,motionFx:form.querySelector("#begavoMotionFx").value,soundtrack:form.querySelector("#begavoSoundtrack").value,transition:form.querySelector("#begavoTransition").value,trimStart:form.querySelector("#begavoTrimStart").value,trimEnd:form.querySelector("#begavoTrimEnd").value,aspectRatio:form.querySelector("#begavoAspectRatio").value,playbackSpeed:form.querySelector("#begavoPlaybackSpeed").value,textPosition:form.querySelector("#begavoTextPosition").value,originalVolume:form.querySelector("#begavoOriginalVolume").value,musicVolume:form.querySelector("#begavoMusicVolume").value,faceFilter:form.querySelector("#begavoFaceFilter").value,exportQuality:form.querySelector("#begavoExportQuality").value,savedAt:Date.now()};
      await new Promise((resolve,reject)=>{const tx=db.transaction("drafts","readwrite");const store=tx.objectStore("drafts");store.put({...values,kind:"original"},"original");store.delete("final");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
      db.close();
      return true;
    }catch(error){console.warn("BEGAVO local draft save:",error);return false;}
  }
  async function restoreDraft(){
    try{
      const db=await openDraftDb();
      const values=await new Promise((resolve,reject)=>{const tx=db.transaction("drafts","readonly");const store=tx.objectStore("drafts");const req=store.get("final");req.onsuccess=()=>{if(req.result){resolve(req.result);return;}const original=store.get("original");original.onsuccess=()=>{if(original.result){resolve(original.result);return;}const legacy=store.get("current");legacy.onsuccess=()=>resolve(legacy.result);legacy.onerror=()=>reject(legacy.error);};original.onerror=()=>reject(original.error);};req.onerror=()=>reject(req.error);});
      db.close();
      if(!values?.file)return;
      selectedFile=values.file instanceof File?values.file:new File([values.file],"begavo-utkast.webm",{type:values.file.type||"video/webm"});
      if(typeof enableSaveVideo==="function")enableSaveVideo();
      studioRendered=values.kind==="final";
      preview.src=URL.createObjectURL(selectedFile);preview.hidden=false;
      ["begavoVideoTitle","begavoVideoCaption","begavoOverlayText","begavoVideoFilter","begavoAIEffect","begavoVisualFx","begavoMotionFx","begavoSoundtrack","begavoTransition","begavoTrimStart","begavoTrimEnd","begavoAspectRatio","begavoPlaybackSpeed","begavoTextPosition","begavoOriginalVolume","begavoMusicVolume","begavoFaceFilter","begavoExportQuality"].forEach((id)=>{
        const key={begavoVideoTitle:"title",begavoVideoCaption:"caption",begavoOverlayText:"overlay",begavoVideoFilter:"filter",begavoAIEffect:"effect",begavoVisualFx:"visualFx",begavoMotionFx:"motionFx",begavoSoundtrack:"soundtrack",begavoTransition:"transition",begavoTrimStart:"trimStart",begavoTrimEnd:"trimEnd",begavoAspectRatio:"aspectRatio",begavoPlaybackSpeed:"playbackSpeed",begavoTextPosition:"textPosition",begavoOriginalVolume:"originalVolume",begavoMusicVolume:"musicVolume",begavoFaceFilter:"faceFilter",begavoExportQuality:"exportQuality"}[id];
        const control=section.querySelector("#"+id);if(control&&values[key]!==undefined)control.value=(id==="begavoAIEffect"&&["portraitGlow","soft"].includes(values[key]))?"none":values[key];
      });
      preview.onloadedmetadata=()=>{
        selectedDuration=preview.duration;
        updateVisualPreview();
        updateFaceStickerPreview();
        setStatus("Ditt videoutkast har återställts från den här enheten. Fortsätt redigera eller publicera.");
      };
    }catch(error){console.warn("BEGAVO local draft restore:",error);}
  }
  const bucket = "begavo-videos";
  const maxBytes = 20 * 1024 * 1024;
  const maxDuration = 60;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const getClient = () => { try { return typeof supabaseClient !== "undefined" ? supabaseClient : null; } catch (_) { return null; } };
  const setStatus = (message, error=false) => { status.textContent = message; status.dataset.error = error ? "1" : "0"; };
  const studioStages=[...section.querySelectorAll("[data-studio-stage]")];
  function showStudioStage(name){
    studioStages.forEach(stage=>{stage.hidden=stage.dataset.studioStage!==name;});
    if(typeof enableSaveVideo==="function")enableSaveVideo();
    if(saveOriginalButton){saveOriginalButton.hidden=!selectedFile||name!=="capture";saveOriginalButton.disabled=!selectedFile;}
    editor.scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function saveFinalDraft(){
    if(!selectedFile)return false;
    try{
      const db=await openDraftDb();
      await new Promise((resolve,reject)=>{
        const tx=db.transaction("drafts","readwrite");
        const store=tx.objectStore("drafts");
        const request=store.get("original");
        request.onsuccess=()=>store.put({...request.result,file:selectedFile,savedAt:Date.now(),kind:"final"},"final");
        request.onerror=()=>reject(request.error);
        tx.oncomplete=resolve;
        tx.onerror=()=>reject(tx.error);
      });
      db.close();
      return true;
    }catch(error){console.warn("BEGAVO final draft save:",error);return false;}
  }
  function stopBeat(){ if(beatTimer){clearInterval(beatTimer);beatTimer=null;} if(audioContext){audioContext.close().catch(()=>{});audioContext=null;} }
  function playOriginalBeat(preset){
    stopBeat();
    if(!preset || preset==="none") return;
    const Ctx=window.AudioContext||window.webkitAudioContext;
    if(!Ctx) return;
    audioContext=new Ctx();
    const ctx=audioContext;
    const master=ctx.createGain(); master.gain.value=.12; master.connect(ctx.destination);
    const patterns={
      pulse:[110,0,165,0,110,0,196,0],
      calm:[220,0,261.63,0,196,0,261.63,0],
      electro:[55,0,82.4,0,110,0,82.4,0]
    };
    const notes=patterns[preset]||patterns.pulse;
    let step=0;
    const hit=()=>{
      const now=ctx.currentTime, freq=notes[step%notes.length];
      if(freq){
        const osc=ctx.createOscillator(), gain=ctx.createGain();
        osc.type=preset==="calm"?"sine":"triangle";
        osc.frequency.setValueAtTime(freq,now);
        gain.gain.setValueAtTime(.0001,now);
        gain.gain.exponentialRampToValueAtTime(.22,now+.025);
        gain.gain.exponentialRampToValueAtTime(.0001,now+.24);
        osc.connect(gain);gain.connect(master);osc.start(now);osc.stop(now+.26);
      }
      step++;
    };
    hit(); beatTimer=setInterval(hit,300);
  }
  async function loadFeed(){
    const client=getClient();
    if(!client){feed.innerHTML='<p class="begavo-video-empty">Videoflödet kunde inte ansluta just nu.</p>';return;}
    const {data,error}=await client.from("begavo_videos").select("id,title,caption,video_path,duration_seconds,soundtrack_preset,created_at").eq("published",true).order("created_at",{ascending:false}).limit(18);
    if(error){feed.innerHTML='<p class="begavo-video-empty">Videoflödet kunde inte laddas just nu.</p>';console.warn("BEGAVO video feed:",error.message);return;}
    if(!data?.length){feed.innerHTML='<div class="begavo-video-empty"><strong>Här börjar BEGAVO Video.</strong><span>Publicera den första korta annonsfilmen och visa vad som förtjänar en ny ägare.</span></div>';return;}
    const ids=data.map(v=>v.id);
    const {data:{session}}=await client.auth.getSession();
    const likeQuery=client.from("begavo_video_likes").select(session?"video_id,user_id":"video_id").in("video_id",ids);
    const [{data:likes}, {data:comments}] = await Promise.all([
      likeQuery,
      client.from("begavo_video_comments").select("video_id").in("video_id",ids)
    ]);
    feed.innerHTML=data.map(v=>{
      const url=client.storage.from(bucket).getPublicUrl(v.video_path).data.publicUrl;
      const count=(likes||[]).filter(x=>x.video_id===v.id).length;
      const liked=!!session&&(likes||[]).some(x=>x.video_id===v.id&&x.user_id===session.user.id);
      const commentCount=(comments||[]).filter(x=>x.video_id===v.id).length;
      return '<article class="begavo-video-card" id="video-'+v.id+'" data-video-id="'+v.id+'" data-soundtrack="'+esc(v.soundtrack_preset)+'"><video src="'+esc(url)+'" playsinline controls preload="metadata"></video><div class="begavo-video-info"><div class="begavo-video-title">'+esc(v.title)+'</div><p>'+esc(v.caption)+'</p><div class="begavo-video-actions"><button type="button" data-like="'+v.id+'" aria-pressed="'+liked+'">♥ <span>'+count+'</span></button><button type="button" data-comments="'+v.id+'">Kommentarer · '+commentCount+'</button><button type="button" data-share="'+v.id+'">Dela</button><button type="button" data-report="'+v.id+'">Anmäl</button></div><div class="begavo-video-comments" data-comments-box="'+v.id+'" hidden><div class="begavo-video-comment-list"></div><form data-comment-form="'+v.id+'"><input maxlength="500" placeholder="Skriv en kommentar…" required><button type="submit">Skicka</button></form></div></div></article>';
    }).join("");
    const requestedVideo=new URLSearchParams(location.search).get("video");
    if(requestedVideo){
      const target=feed.querySelector('[data-video-id="'+CSS.escape(requestedVideo)+'"]');
      if(target)setTimeout(()=>target.scrollIntoView({behavior:"smooth",block:"start"}),100);
    }
    if("IntersectionObserver" in window){
      const observer=new IntersectionObserver(entries=>{
        entries.forEach(entry=>{
          const video=entry.target;
          if(entry.isIntersecting&&entry.intersectionRatio>=.65){video.muted=true;video.play().catch(()=>{});}
          else video.pause();
        });
      },{threshold:[0,.65,1]});
      feed.querySelectorAll("video").forEach(video=>observer.observe(video));
    }
  }
  if(refreshFeedBtn) refreshFeedBtn.addEventListener("click",async()=>{
    refreshFeedBtn.disabled=true;
    refreshFeedBtn.textContent="↻ Hämtar videos…";
    try{await loadFeed();refreshFeedBtn.textContent="✓ Videos uppdaterade";}
    catch(error){console.warn("BEGAVO manual video refresh:",error);refreshFeedBtn.textContent="Kunde inte uppdatera";}
    finally{setTimeout(()=>{refreshFeedBtn.disabled=false;refreshFeedBtn.textContent="↻ Uppdatera videos";},1400);}
  });
  async function updateAuth(){
    const client=getClient();
    if(!client){loginHint.hidden=false;openBtn.disabled=false;return;}
    const {data:{session}}=await client.auth.getSession();
    // Let visitors open the studio; authentication is required only when publishing.
    openBtn.disabled=false;
    loginHint.hidden=!!session;
    const seller=document.querySelector(".seller-start");
    if(seller) seller.hidden=!session;
  }
  openBtn.addEventListener("click",async()=>{
    await updateAuth();
    editor.hidden=false;
    const client=getClient();
    const {data:{session}}=client?await client.auth.getSession():{data:{session:null}};
    setStatus(session?"Välj en video från mobilen eller spela in direkt.":"Du kan öppna och redigera här. Logga in eller skapa konto när du vill publicera videon.",!session);
    editor.scrollIntoView({behavior:"smooth",block:"start"});
  });
  closeBtn.addEventListener("click",()=>{editor.hidden=true;stopBeat();preview.pause();closeCamera();});
  fileInput.addEventListener("change",async()=>{
    selectedFile=fileInput.files?.[0]||null;
    if(saveOriginalButton){saveOriginalButton.hidden=true;saveOriginalButton.disabled=true;}
    if(typeof enableSaveVideo==="function")enableSaveVideo();
    selectedDuration=0;studioRendered=false;
    if(!selectedFile){showStudioStage("capture");return;}
    if(!selectedFile.type.startsWith("video/")){setStatus("Välj en videofil från mobilen eller datorn.",true);fileInput.value="";selectedFile=null;showStudioStage("capture");return;}
    if(selectedFile.size>maxBytes){setStatus("Videon får vara högst 20 MB i den kostnadsfria startversionen.",true);fileInput.value="";selectedFile=null;showStudioStage("capture");return;}
    preview.src=URL.createObjectURL(selectedFile);preview.hidden=false;
    showStudioStage("capture");
    saveDraft().then(saved=>setStatus(saved?"Videon är säkrad som utkast. Spara originalet på mobilen för att fortsätta.":"Videon är vald. Spara originalet på mobilen för att fortsätta."));
    preview.onloadedmetadata=()=>{
      selectedDuration=preview.duration;
      if(preview.duration>maxDuration){setStatus("Videon får vara högst 60 sekunder.",true);selectedFile=null;selectedDuration=0;fileInput.value="";preview.hidden=true;enableSaveVideo();showStudioStage("capture");return;}
      section.querySelector("#begavoTrimStart").value="0";
      section.querySelector("#begavoTrimEnd").value=String(Math.min(preview.duration,60));
      updateVisualPreview();
    };
    preview.onerror=()=>setStatus("Videon är vald och sparad, men mobilen kan inte visa en förhandsvisning av formatet här.",true);
  });
  
  const cameraPanel=section.querySelector("[data-camera-panel]");
  const cameraPreview=section.querySelector("#begavoCameraPreview");
  const cameraOpen=section.querySelector("[data-start-camera]");
  const recordStart=section.querySelector("[data-record-start]");
  const recordStop=section.querySelector("[data-record-stop]");
  const cameraClose=section.querySelector("[data-camera-close]");
  const cameraSwitch=section.querySelector("[data-camera-switch]");
  let cameraStream=null, cameraRecorder=null, cameraChunks=[], cameraTimer=null;
  let cameraRecordingStream=null, cameraRenderCanvas=null, cameraRenderFrame=0;
  let cameraFacingMode="user";
  function stopCameraRender(){
    if(cameraRenderFrame)cancelAnimationFrame(cameraRenderFrame);
    cameraRenderFrame=0;
    if(cameraRecordingStream){cameraRecordingStream.getTracks().forEach(track=>track.stop());cameraRecordingStream=null;}
    cameraRenderCanvas=null;
  }
  function createCameraRecordingStream(){
    stopCameraRender();
    const canvas=document.createElement("canvas");
    const width=cameraPreview.videoWidth||720;
    const height=cameraPreview.videoHeight||1280;
    const scale=Math.min(1,1280/Math.max(width,height));
    canvas.width=Math.max(2,Math.round(width*scale/2)*2);
    canvas.height=Math.max(2,Math.round(height*scale/2)*2);
    const context=canvas.getContext("2d",{alpha:false});
    if(!context||!canvas.captureStream)throw new Error("Canvas recording unavailable");
    cameraRenderCanvas=canvas;
    const draw=()=>{
      if(!cameraRenderCanvas||!cameraStream)return;
      context.save();
      context.clearRect(0,0,canvas.width,canvas.height);
      context.filter=liveFilterCss[liveFilter.value]||"none";
      if(cameraFacingMode==="user"){
        context.translate(canvas.width,0);
        context.scale(-1,1);
      }
      context.drawImage(cameraPreview,0,0,canvas.width,canvas.height);
      context.restore();
      cameraRenderFrame=requestAnimationFrame(draw);
    };
    draw();
    const rendered=canvas.captureStream(30);
    cameraStream.getAudioTracks().forEach(track=>rendered.addTrack(track));
    cameraRecordingStream=rendered;
    return rendered;
  }
  const liveFilter=section.querySelector("#begavoLiveFilter");
  const liveFilterCss={none:"none",warm:"sepia(.28) saturate(1.2) contrast(1.04)",mono:"grayscale(1) contrast(1.12)",cinema:"contrast(1.18) saturate(1.15) brightness(.94)",bright:"brightness(1.12) saturate(1.18)",neon:"saturate(1.9) contrast(1.35) hue-rotate(12deg)",vintage:"sepia(.48) contrast(1.12) saturate(.82)"};
  function applyLiveFilter(){
    cameraPreview.style.filter=liveFilterCss[liveFilter.value]||"none";
    const standard=section.querySelector("#begavoVideoFilter");
    const creative=section.querySelector("#begavoAIEffect");
    if(["warm","mono","cinema","bright"].includes(liveFilter.value)){standard.value=liveFilter.value;creative.value="none";}
    else if(liveFilter.value==="neon"){standard.value="none";creative.value="neon";}
    else if(liveFilter.value==="vintage"){standard.value="none";creative.value="vintage";}
    else{standard.value="none";creative.value="none";}
    updateVisualPreview();
  }
  liveFilter.addEventListener("change",applyLiveFilter);
  function updateCameraFacingUI(){
    cameraPreview.style.transform=cameraFacingMode==="user"?"scaleX(-1)":"none";
    cameraSwitch.textContent=cameraFacingMode==="user"?"Byt till bakkamera":"Byt till selfiekamera";
  }
  async function requestCamera(facingMode){
    return navigator.mediaDevices.getUserMedia({
      video:{facingMode:{ideal:facingMode},width:{ideal:1280},height:{ideal:1920}},
      audio:true
    });
  }
  function closeCamera(){
    if(cameraTimer){clearTimeout(cameraTimer);cameraTimer=null;}
    if(cameraRecorder&&cameraRecorder.state!=="inactive")cameraRecorder.stop();
    if(cameraStream){cameraStream.getTracks().forEach(track=>track.stop());cameraStream=null;}
    stopCameraRender();
    cameraPreview.srcObject=null;stopFaceTracking(cameraPreview);cameraPreview.style.transform="none";cameraPreview.style.filter="none";cameraPanel.hidden=true;recordStart.disabled=false;recordStop.disabled=true;cameraSwitch.disabled=false;updateCameraFacingUI();
  }
  cameraOpen.addEventListener("click",async()=>{
    if(!navigator.mediaDevices?.getUserMedia){setStatus("Direktinspelning stöds inte i den här webbläsaren. Välj en videofil i stället.",true);return;}
    cameraOpen.disabled=true;
    try{
      cameraFacingMode="user";
      cameraStream=await requestCamera(cameraFacingMode);
      cameraPreview.srcObject=cameraStream;cameraPanel.hidden=false;await cameraPreview.play();applyLiveFilter();cameraSwitch.disabled=false;updateCameraFacingUI();updateFaceStickerPreview();
      setStatus("Selfiekameran är redo. Byt till bakkameran om du vill, eller tryck på Spela in när du är redo.");
    }catch(error){closeCamera();setStatus("Kunde inte öppna kameran. Kontrollera webbläsarens kamera- och mikrofontillstånd.",true);}
    finally{cameraOpen.disabled=false;}
  });
  cameraSwitch.addEventListener("click",async()=>{
    if(!cameraStream||cameraRecorder?.state==="recording")return;
    cameraSwitch.disabled=true;
    const previous=cameraFacingMode;
    const next=previous==="environment"?"user":"environment";
    cameraStream.getTracks().forEach(track=>track.stop());
    cameraStream=null;stopFaceTracking(cameraPreview);cameraPreview.srcObject=null;
    try{
      cameraStream=await requestCamera(next);
      cameraFacingMode=next;
      cameraPreview.srcObject=cameraStream;
      await cameraPreview.play();
      applyLiveFilter();
      updateCameraFacingUI();
      updateFaceStickerPreview();
      setStatus(next==="user"?"Selfiekameran är aktiv.":"Bakkameran är aktiv.");
    }catch(error){
      try{
        cameraStream=await requestCamera(previous);
        cameraFacingMode=previous;
        cameraPreview.srcObject=cameraStream;
        await cameraPreview.play();
        applyLiveFilter();
        updateCameraFacingUI();
        updateFaceStickerPreview();
        setStatus("Den andra kameran kunde inte öppnas. Den tidigare kameran är återställd.",true);
      }catch(_){
        closeCamera();
        setStatus("Kameran kunde inte startas igen. Stäng kameran och försök på nytt.",true);
      }
    }finally{cameraSwitch.disabled=false;}
  });
  recordStart.addEventListener("click",()=>{
    if(!cameraStream)return;
    const types=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"];
    const mimeType=types.find(type=>MediaRecorder.isTypeSupported(type))||"";
    try{
      cameraChunks=[];
      const recordingStream=createCameraRecordingStream();
      cameraRecorder=new MediaRecorder(recordingStream,mimeType?{mimeType}:undefined);
      cameraRecorder.ondataavailable=event=>{if(event.data?.size)cameraChunks.push(event.data);};
      cameraRecorder.onerror=()=>setStatus("Inspelningen avbröts. Försök igen.",true);
      cameraRecorder.onstop=()=>{
        const blob=new Blob(cameraChunks,{type:cameraRecorder.mimeType||"video/webm"});
        closeCamera();
        if(blob.size>maxBytes){setStatus("Inspelningen blev större än 20 MB. Spela in ett kortare klipp.",true);return;}
        if(!blob.size){setStatus("Ingen video spelades in. Försök igen.",true);return;}
        selectedFile=new File([blob],"begavo-camera.webm",{type:blob.type});
        if(typeof enableSaveVideo==="function")enableSaveVideo();
        selectedDuration=0;studioRendered=false;preview.src=URL.createObjectURL(selectedFile);preview.hidden=false;
        showStudioStage("capture");
        saveDraft().then(saved=>setStatus(saved?"Inspelningen är säkrad som utkast. Spara originalet på mobilen för att fortsätta.":"Inspelningen finns i Studio. Spara originalet på mobilen för att fortsätta."));
        preview.onloadedmetadata=()=>{
          selectedDuration=preview.duration;
          if(!Number.isFinite(selectedDuration)||selectedDuration>maxDuration){selectedFile=null;selectedDuration=0;preview.hidden=true;enableSaveVideo();showStudioStage("capture");setStatus("Videon måste vara högst 60 sekunder.",true);return;}
          section.querySelector("#begavoTrimStart").value="0";
          section.querySelector("#begavoTrimEnd").value=String(Math.min(selectedDuration,60));
          updateVisualPreview();
        };
        preview.onerror=()=>setStatus("Inspelningen är sparad. Förhandsvisningen stöds inte av mobilen, men du kan fortfarande spara filen.",true);
      };
      cameraRecorder.start(250);recordStart.disabled=true;recordStop.disabled=false;cameraSwitch.disabled=true;
      setStatus("Spelar in… Max 60 sekunder.");
      cameraTimer=setTimeout(()=>{if(cameraRecorder?.state==="recording"){setStatus("60 sekunder uppnådda. Sparar inspelningen.");cameraRecorder.stop();}},60000);
    }catch(error){stopCameraRender();setStatus("Kunde inte starta inspelningen med livefilter på den här enheten. Välj en videofil i stället eller försök igen.",true);}
  });
  recordStop.addEventListener("click",()=>{if(cameraRecorder?.state==="recording"){recordStop.disabled=true;setStatus("Sparar ditt klipp…");cameraRecorder.stop();}});
  cameraClose.addEventListener("click",closeCamera);
  const studioShareButton=section.querySelector("[data-share-studio]");
  if(studioShareButton)studioShareButton.addEventListener("click",async()=>{
    if(!selectedFile){setStatus("Skapa eller välj en video först.",true);return;}
    const file=new File([selectedFile],selectedFile.name||"begavo-video.webm",{type:selectedFile.type||"video/webm"});
    try{
      if(navigator.canShare?.({files:[file]})&&navigator.share){
        await navigator.share({files:[file],title:"Min video från BEGAVO Studio",text:"Skapad i BEGAVO Studio"});
        setStatus("Videon har delats via enhetens delningsmeny.");
      }else{
        const saved=await saveFinalDraft();
        if(!saved)throw new Error("Videon kunde inte sparas lokalt.");
        const objectUrl=URL.createObjectURL(file),link=document.createElement("a");
        link.href=objectUrl;link.download=file.name;document.body.appendChild(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
        setStatus("Videon sparas till enheten. Öppna den sedan i valfri app för att dela.");
      }
    }catch(error){if(error?.name!=="AbortError")setStatus(error.message||"Delningen kunde inte startas.",true);}
  });
  const saveVideoButton=section.querySelector("[data-save-video]");
  const saveOriginalButton=section.querySelector("[data-save-original]");
  const openPublishButton=section.querySelector("[data-open-publish]");
  if(openPublishButton)openPublishButton.addEventListener("click",()=>showStudioStage("finish"));
  const enableSaveVideo=()=>{const stage=studioStages.find(item=>!item.hidden)?.dataset.studioStage;saveVideoButton.disabled=!selectedFile||stage!=="finish";saveVideoButton.hidden=!selectedFile||stage!=="finish";};
  if(saveOriginalButton)saveOriginalButton.addEventListener("click",async()=>{
    if(!selectedFile){setStatus("Spela in eller välj en video först.",true);return;}
    const url=URL.createObjectURL(selectedFile);
    const link=document.createElement("a");
    link.href=url;link.download=selectedFile.name||"begavo-original.webm";
    link.style.display="none";document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),120000);
    saveOriginalButton.disabled=true;
    const saved=await saveDraft();
    showStudioStage("edit");
    setStatus(saved?"Originalvideon har sparats. Nu kan du redigera den – originalet finns kvar.":"Nedladdningen har startat. Nu kan du redigera; kontrollera att mobilen sparade filen.");
  });
  enableSaveVideo();
  saveVideoButton.addEventListener("click",()=>{
    if(!selectedFile){setStatus("Spela in eller välj en video först.",true);return;}
    // Start the device download immediately in the user's tap handler.
    // IndexedDB is only a convenience backup and must never block saving.
    const url=URL.createObjectURL(selectedFile);
    const link=document.createElement("a");
    link.href=url;
    link.download=selectedFile.name||"begavo-video.webm";
    link.style.display="none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),120000);
    saveFinalDraft().then(saved=>{
      setStatus(saved
        ?"Nedladdningen har startat. Videon finns även som utkast på den här enheten."
        :"Nedladdningen har startat. Den lokala reservkopian kunde inte skapas, men den blockerar inte nedladdningen.");
    });
  });
  const exportButton=section.querySelector("[data-export-video]");

  // Neural Director is the local analysis "brain" for Studio. It only receives
  // the selected File object; the source video is never uploaded for analysis.
  const neuralPanel=document.createElement("section");
  neuralPanel.className="begavo-neural-studio-panel";
  neuralPanel.setAttribute("aria-label","BEGAVO automatisk klippanalys");
  neuralPanel.style.cssText="margin:14px 0;padding:14px;border:1px solid #465366;border-radius:14px;background:#111a25;color:#f5f7fa";
  const neuralTitle=document.createElement("strong");
  neuralTitle.textContent="🧠 Neural Director – smart klipphjälp";
  const neuralDescription=document.createElement("p");
  neuralDescription.textContent="Analysera videon lokalt. Välj ett klipp för vanlig redigering eller markera flera och skapa ett färdigt montage med filter, text och ljud.";
  neuralDescription.style.cssText="margin:8px 0;color:#c3ccd8;font-size:.92rem;line-height:1.45";
  const neuralAnalyze=document.createElement("button");
  neuralAnalyze.type="button";
  neuralAnalyze.textContent="Analysera videon";
  neuralAnalyze.style.cssText="min-height:44px;padding:10px 16px;border:0;border-radius:10px;background:#d9b45b;color:#171717;font-weight:800";
  const neuralStatus=document.createElement("p");
  neuralStatus.setAttribute("role","status");
  neuralStatus.setAttribute("aria-live","polite");
  neuralStatus.textContent="Redo när du har valt en video.";
  neuralStatus.style.cssText="margin:8px 0;color:#c3ccd8;font-size:.9rem";
  const neuralResults=document.createElement("div");
  neuralResults.setAttribute("aria-live","polite");
  neuralPanel.append(neuralTitle,neuralDescription,neuralAnalyze,neuralStatus,neuralResults);
  exportButton.parentNode.insertBefore(neuralPanel,exportButton);

  let neuralEnginePromise=null;
  let neuralAnalysis=null;
  let neuralSourceFile=null;
  let neuralAnalysisController=null;
  let neuralRenderController=null;
  let neuralOutputUrl=null;
  let selectedNeuralClips=new Set();
  const neuralMontageButton=document.createElement("button");
  neuralMontageButton.type="button";
  neuralMontageButton.textContent="Skapa montage av valda klipp";
  neuralMontageButton.disabled=true;
  neuralMontageButton.style.cssText="display:block;width:100%;min-height:46px;margin:12px 0 4px;padding:11px 14px;border:0;border-radius:10px;background:#d9b45b;color:#171717;font-weight:800";
  const neuralCancelButton=document.createElement("button");
  neuralCancelButton.type="button";
  neuralCancelButton.textContent="Avbryt";
  neuralCancelButton.hidden=true;
  neuralCancelButton.style.cssText="min-height:40px;padding:8px 12px;border:1px solid #8794a5;border-radius:9px;background:transparent;color:#fff";
  neuralPanel.insertBefore(neuralMontageButton,neuralResults);
  neuralPanel.insertBefore(neuralCancelButton,neuralResults);
  function loadNeuralDirector(){
    if(window.BEGAVO_NeuralDirector)return Promise.resolve(window.BEGAVO_NeuralDirector);
    if(neuralEnginePromise)return neuralEnginePromise;
    neuralEnginePromise=new Promise((resolve,reject)=>{
      window.__BEGAVO_NEURAL_DIRECTOR_ENABLED__=true;
      const script=document.createElement("script");
      script.src=new URL("begavo-neural-director.js",studioScriptUrl).href;
      script.onload=()=>{
        if(window.BEGAVO_NeuralDirector)resolve(window.BEGAVO_NeuralDirector);
        else reject(new Error("Neural Director kunde inte starta."));
      };
      script.onerror=()=>reject(new Error("Kunde inte ladda Neural Director. Kontrollera anslutningen och försök igen."));
      document.head.appendChild(script);
    }).catch(error=>{neuralEnginePromise=null;throw error;});
    return neuralEnginePromise;
  }
  function showNeuralClips(result){
    neuralResults.replaceChildren();
    selectedNeuralClips=new Set(result.clips.map(clip=>clip.id));
    neuralMontageButton.disabled=!selectedNeuralClips.size;
    neuralMontageButton.textContent="Skapa montage av "+selectedNeuralClips.size+" valda klipp";
    result.clips.forEach((clip,index)=>{
      const card=document.createElement("div");
      card.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 0;border-top:1px solid #354354";
      const details=document.createElement("div");
      const heading=document.createElement("strong");
      heading.textContent="Klipp "+(index+1)+" · "+clip.sourceStart.toFixed(1)+"–"+clip.sourceEnd.toFixed(1)+" s";
      const reason=document.createElement("p");
      reason.textContent=clip.reason+" · "+clip.duration.toFixed(1)+" sek";
      reason.style.cssText="margin:4px 0 0;color:#b8c2d0;font-size:.85rem";
      const evidence=document.createElement("p");
      evidence.textContent=(clip.evidenceLabel||"Underlag ej bedömt")+(Array.isArray(clip.evidence)&&clip.evidence.length?" · "+clip.evidence.join(" · "):"");
      evidence.style.cssText="margin:4px 0 0;color:#d9c58f;font-size:.8rem";
      details.append(heading,reason,evidence);
      const choose=document.createElement("label");
      choose.style.cssText="display:flex;align-items:center;gap:7px;margin-top:8px;font-size:.9rem";
      const checkbox=document.createElement("input");
      checkbox.type="checkbox";
      checkbox.checked=true;
      checkbox.addEventListener("change",()=>{
        if(checkbox.checked)selectedNeuralClips.add(clip.id);
        else selectedNeuralClips.delete(clip.id);
        neuralMontageButton.disabled=!selectedNeuralClips.size;
        neuralMontageButton.textContent="Skapa montage av "+selectedNeuralClips.size+" valda klipp";
      });
      choose.append(checkbox,document.createTextNode("Ta med i montaget"));
      details.appendChild(choose);
      const apply=document.createElement("button");
      apply.type="button";
      apply.textContent="Använd klippet";
      apply.style.cssText="min-height:40px;padding:8px 12px;border:1px solid #d9b45b;border-radius:9px;background:#202b39;color:#fff;font-weight:700";
      apply.addEventListener("click",()=>{
        const startControl=section.querySelector("#begavoTrimStart");
        const endControl=section.querySelector("#begavoTrimEnd");
        startControl.value=String(clip.sourceStart);
        endControl.value=String(clip.sourceEnd);
        [startControl,endControl].forEach(control=>{
          control.dispatchEvent(new Event("input",{bubbles:true}));
          control.dispatchEvent(new Event("change",{bubbles:true}));
        });
        if(typeof updateVisualPreview==="function")updateVisualPreview();
        saveDraft();
        setStatus("Neural Director valde klippet "+clip.sourceStart.toFixed(1)+"–"+clip.sourceEnd.toFixed(1)+" sekunder. Du kan fortsätta redigera innan export.");
        neuralStatus.textContent="Klippet är överfört till Studio. Granska förhandsvisningen innan export.";
      });
      card.append(details,apply);
      neuralResults.appendChild(card);
    });
    if(!result.clips.length){
      const empty=document.createElement("p");
      empty.textContent="Hittade inga säkra klippförslag. Du kan fortsätta redigera videon manuellt.";
      neuralResults.appendChild(empty);
    }
  }
  neuralAnalyze.addEventListener("click",async()=>{
    if(!selectedFile){neuralStatus.textContent="Välj en video först.";return;}
    neuralAnalysisController?.abort();
    neuralAnalysisController=new AbortController();
    const sourceAtStart=selectedFile;
    neuralAnalyze.disabled=true;
    neuralMontageButton.disabled=true;
    neuralResults.replaceChildren();
    neuralStatus.textContent="Startar lokal analys…";
    try{
      const director=await loadNeuralDirector();
      neuralAnalysis=await director.analyze(sourceAtStart,{signal:neuralAnalysisController.signal,onProgress:progress=>{
        if(progress.phase==="analyzing")neuralStatus.textContent="Analyserar bildruta "+progress.completed+" av "+progress.total+"…";
      }});
      if(selectedFile!==sourceAtStart)return;
      neuralSourceFile=sourceAtStart;
      showNeuralClips(neuralAnalysis);
      neuralStatus.textContent="Analysen är klar. "+neuralAnalysis.clips.length+" klippförslag skapades lokalt.";
    }catch(error){
      console.error("BEGAVO Neural Director:",error);
      neuralStatus.textContent=error.message||"Analysen kunde inte genomföras.";
    }finally{
      neuralAnalyze.disabled=false;
      neuralAnalysisController=null;
    }
  });
  neuralMontageButton.addEventListener("click",async()=>{
    if(!selectedFile||!neuralAnalysis||!selectedNeuralClips.size)return;
    const sourceFile=neuralSourceFile||selectedFile;
    const previousSelectedFile=selectedFile;
    const previousDuration=selectedDuration;
    const previousStudioRendered=studioRendered;
    const selected=neuralAnalysis.clips.filter(clip=>selectedNeuralClips.has(clip.id));
    neuralRenderController?.abort();
    neuralRenderController=new AbortController();
    const signal=neuralRenderController.signal;
    neuralMontageButton.disabled=true;
    neuralAnalyze.disabled=true;
    fileInput.disabled=true;
    neuralCancelButton.hidden=false;
    neuralCancelButton.onclick=()=>neuralRenderController?.abort();
    try{
      const director=await loadNeuralDirector();
      const plan=director.createRenderPlan({source:neuralAnalysis.source,clips:selected});
      const playbackSpeed=Math.max(.5,Math.min(2,Number(section.querySelector("#begavoPlaybackSpeed").value)||1));
      const renderedDuration=plan.outputDuration/playbackSpeed;
      if(renderedDuration>maxDuration)throw new Error("Montaget blir längre än BEGAVO:s nuvarande 60-sekundersgräns. Välj färre klipp eller öka uppspelningshastigheten.");
      const quality=section.querySelector("#begavoExportQuality").value==="720"?720:1080;
      const ratio=section.querySelector("#begavoAspectRatio").value;
      const sizes=quality===1080?{portrait:[1080,1920],square:[1080,1080],landscape:[1920,1080]}:{portrait:[720,1280],square:[720,720],landscape:[1280,720]};
      const [width,height]=sizes[ratio]||sizes.portrait;
      neuralStatus.textContent="Förbereder montage…";
      if(previousSelectedFile===sourceFile)await saveDraft();
      const blob=await director.renderPlanToBlob(sourceFile,plan,{
        width,height,fps:30,transitionSeconds:.18,timeoutMs:300000,signal,
        filter:section.querySelector("#begavoVideoFilter").value,
        effect:section.querySelector("#begavoAIEffect").value,
        visualFx:section.querySelector("#begavoVisualFx").value,
        motionFx:section.querySelector("#begavoMotionFx").value,
        faceFilter:section.querySelector("#begavoFaceFilter").value,
        overlayText:section.querySelector("#begavoOverlayText").value,
        textPosition:section.querySelector("#begavoTextPosition").value,
        soundtrack:section.querySelector("#begavoSoundtrack").value,
        musicVolume:Math.max(0,Math.min(1,Number(section.querySelector("#begavoMusicVolume").value)/100)),
        originalVolume:Math.max(0,Math.min(1,Number(section.querySelector("#begavoOriginalVolume").value)/100)),
        playbackSpeed,
        onProgress:progress=>{
          if(progress.phase==="rendering")neuralStatus.textContent="Skapar montage · klipp "+progress.clip+" av "+progress.clips+" · "+Math.round(progress.ratio*100)+" %";
        }
      });
      if(signal.aborted)throw new DOMException("Renderingen avbröts.","AbortError");
      if(blob.size>maxBytes)throw new Error("Montaget blev större än 20 MB. Välj färre eller kortare klipp och försök igen.");
      const extension=blob.type==="video/mp4"?"mp4":"webm";
      const renderedFile=new File([blob],"begavo-neural-montage."+extension,{type:blob.type||"video/webm"});
      selectedFile=renderedFile;
      selectedDuration=renderedDuration;
      studioRendered=true;
      const nextUrl=URL.createObjectURL(blob);
      const previousOutputUrl=neuralOutputUrl;
      const previousPreviewSrc=preview.src;
      neuralOutputUrl=nextUrl;
      preview.src=nextUrl;
      preview.load();
      const saved=await saveFinalDraft();
      if(!saved){
        selectedFile=previousSelectedFile;
        selectedDuration=previousDuration;
        studioRendered=previousStudioRendered;
        preview.src=previousPreviewSrc;
        preview.load();
        URL.revokeObjectURL(nextUrl);
        neuralOutputUrl=previousOutputUrl;
        throw new Error("Montaget skapades men kunde inte sparas i utkastet. Originalvideon är kvar.");
      }
      if(previousOutputUrl)URL.revokeObjectURL(previousOutputUrl);
      enableSaveVideo();
      showStudioStage("finish");
      setStatus("Neural Director skapade ett montage med "+plan.clips.length+" klipp. Du kan granska, spara eller publicera.");
      neuralStatus.textContent="Montaget är klart · "+plan.clips.length+" klipp · "+renderedDuration.toFixed(1)+" sekunder.";
    }catch(error){
      console.error("BEGAVO Neural Director montage:",error);
      neuralStatus.textContent=error.name==="AbortError"?"Montaget avbröts. Originalvideon är kvar.":(error.message||"Montaget kunde inte skapas.");
    }finally{
      neuralRenderController=null;
      fileInput.disabled=false;
      neuralMontageButton.disabled=!selectedNeuralClips.size;
      neuralAnalyze.disabled=false;
      neuralCancelButton.hidden=true;
    }
  });
  fileInput.addEventListener("change",()=>{
    neuralAnalysisController?.abort();
    neuralRenderController?.abort();
    neuralAnalysis=null;
    neuralSourceFile=null;
    selectedNeuralClips.clear();
    neuralMontageButton.disabled=true;
    neuralMontageButton.textContent="Skapa montage av valda klipp";
    neuralResults.replaceChildren();
    if(neuralOutputUrl){URL.revokeObjectURL(neuralOutputUrl);neuralOutputUrl=null;}
    neuralStatus.textContent=selectedFile?"Redo att analysera den valda videon lokalt.":"Redo när du har valt en video.";
  });
  window.addEventListener("pagehide",()=>{
    neuralAnalysisController?.abort();
    neuralRenderController?.abort();
    if(neuralOutputUrl){URL.revokeObjectURL(neuralOutputUrl);neuralOutputUrl=null;}
  });

  exportButton.addEventListener("click",async()=>{
    if(!selectedFile||!preview.src){setStatus("Välj en video först.",true);return;}
    if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){setStatus("Videoredigering med export stöds inte i den här webbläsaren ännu.",true);return;}
    const preset=section.querySelector("#begavoSoundtrack").value;
    const overlay=section.querySelector("#begavoOverlayText").value.trim();
    const faceFilter=section.querySelector("#begavoFaceFilter").value;
    const faceStickers={dog:"🐶",cat:"🐱",alien:"👽",crown:"👑",glasses:"🕶️",robot:"🤖",devil:"😈",flower:"🌸"};
    const faceSticker=faceStickers[faceFilter]||"";
    const filterName=section.querySelector("#begavoVideoFilter").value;
    const trimStart=Math.max(0,Number(section.querySelector("#begavoTrimStart").value)||0);
    const trimEnd=Math.min(preview.duration,Number(section.querySelector("#begavoTrimEnd").value)||preview.duration);
    const fade=section.querySelector("#begavoTransition").value==="fade";
    const aspectRatio=section.querySelector("#begavoAspectRatio").value;
    const exportQuality=section.querySelector("#begavoExportQuality").value==="720"?"720":"1080";
    const playbackSpeed=Math.max(.5,Math.min(2,Number(section.querySelector("#begavoPlaybackSpeed").value)||1));
    const textPosition=section.querySelector("#begavoTextPosition").value;
    const originalVolume=Math.max(0,Math.min(1,Number(section.querySelector("#begavoOriginalVolume").value)/100));
    const musicVolume=Math.max(0,Math.min(1,Number(section.querySelector("#begavoMusicVolume").value)/100));
    if(trimEnd<=trimStart||trimEnd-trimStart>maxDuration){setStatus("Kontrollera klippets start och slut.",true);exportButton.disabled=false;return;}
    const originalFile=selectedFile;
    exportButton.disabled=true;setStatus("Förbereder videoexporten…");
    let recorder, canvasStream, musicTimer, raf, audioDestination, faceTracker=null;
    try{
      if(faceSticker){setStatus("Laddar ansiktsspårning…");faceTracker=await ensureFaceTracker();}
      setStatus("Skapar din färdiga video med ljud och musik…");
      const Ctx=window.AudioContext||window.webkitAudioContext;
      if(!Ctx)throw new Error("Ljudmixning stöds inte i den här webbläsaren.");
      if(!studioAudioContext)studioAudioContext=new Ctx();
      await studioAudioContext.resume();
      const ctx=studioAudioContext;
      audioDestination=ctx.createMediaStreamDestination();
      if(!studioPreviewSource)studioPreviewSource=ctx.createMediaElementSource(preview);
      studioPreviewSource.disconnect();
      const originalGain=ctx.createGain();originalGain.gain.value=originalVolume;
      studioPreviewSource.connect(originalGain);originalGain.connect(audioDestination);originalGain.connect(ctx.destination);
      if(preset!=="none"){
        const musicGain=ctx.createGain();musicGain.gain.value=musicVolume;musicGain.connect(audioDestination);
        const patterns={pulse:[110,0,165,0,110,0,196,0],calm:[220,0,261.63,0,196,0,261.63,0],electro:[55,0,82.4,0,110,0,82.4,0]};
        const notes=patterns[preset]||patterns.pulse;let beat=0;
        const hit=()=>{
          const freq=notes[beat%notes.length],now=ctx.currentTime;beat++;
          if(!freq)return;
          const osc=ctx.createOscillator(),gain=ctx.createGain();
          osc.type=preset==="calm"?"sine":"triangle";osc.frequency.setValueAtTime(freq,now);
          gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.65,now+.025);gain.gain.exponentialRampToValueAtTime(.0001,now+.23);
          osc.connect(gain);gain.connect(musicGain);osc.start(now);osc.stop(now+.25);
        };
        hit();musicTimer=setInterval(hit,300);
      }
      const canvas=document.createElement("canvas");
      const canvasSizes=exportQuality==="1080"?{portrait:[1080,1920],square:[1080,1080],landscape:[1920,1080]}:{portrait:[720,1280],square:[720,720],landscape:[1280,720]};
      [canvas.width,canvas.height]=canvasSizes[aspectRatio]||canvasSizes.portrait;
      const ctx2d=canvas.getContext("2d");
      canvasStream=canvas.captureStream(30);
      const stream=new MediaStream([...canvasStream.getVideoTracks(),...audioDestination.stream.getAudioTracks()]);
      const mimeTypes=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm","video/mp4"];
      const mimeType=mimeTypes.find(type=>MediaRecorder.isTypeSupported(type));
      if(!mimeType)throw new Error("Den här webbläsaren kan inte exportera video i ett format BEGAVO stöder.");
      recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:exportQuality==="1080"?2400000:1400000,audioBitsPerSecond:128000});
      const chunks=[];
      const done=new Promise((resolve,reject)=>{
        recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
        recorder.onerror=()=>reject(new Error("Videon kunde inte exporteras."));
        recorder.onstop=()=>resolve(new Blob(chunks,{type:mimeType.split(";")[0]}));
      });
      let lastFaceDetection=0,lastFaceLandmarks=null;
      const draw=()=>{
        ctx2d.fillStyle="#05080d";ctx2d.fillRect(0,0,canvas.width,canvas.height);
        ctx2d.imageSmoothingEnabled=true;ctx2d.imageSmoothingQuality="high";
        const elapsed=Math.max(0,preview.currentTime-trimStart);
        const remaining=Math.max(0,trimEnd-preview.currentTime);
        const fadeAlpha=fade?Math.min(1,elapsed/.55,remaining/.55):1;
        ctx2d.save();ctx2d.globalAlpha=Math.max(0,fadeAlpha);
        const filters={none:"none",warm:"sepia(0.28) saturate(1.2) contrast(1.04)",mono:"grayscale(1) contrast(1.12)",cinema:"contrast(1.18) saturate(1.15) brightness(.94)",bright:"brightness(1.12) saturate(1.18)"};
        const looks={none:"",portraitGlow:"brightness(1.12) saturate(1.35) contrast(1.08)",dream:"saturate(1.28) brightness(1.12) blur(.15px)",neon:"saturate(1.9) contrast(1.35) hue-rotate(12deg)",vintage:"sepia(.48) contrast(1.12) saturate(.82)",comic:"contrast(1.55) saturate(1.65)",cyber:"hue-rotate(165deg) saturate(1.65) contrast(1.18)",sunset:"sepia(.22) saturate(1.65) hue-rotate(-12deg)",frost:"hue-rotate(175deg) saturate(.72) brightness(1.12)",noir:"grayscale(1) contrast(1.55) brightness(.88)",golden:"sepia(.32) saturate(1.55) brightness(1.12)",teal:"hue-rotate(155deg) saturate(1.3) contrast(1.12)",pastel:"saturate(.72) brightness(1.12) contrast(.9)",vivid:"saturate(2.1) contrast(1.15)",matte:"contrast(.88) saturate(.82) brightness(1.06)",retro80:"sepia(.18) hue-rotate(-18deg) saturate(1.8) contrast(1.15)",horror:"grayscale(.45) contrast(1.6) brightness(.78) sepia(.18)",underwater:"hue-rotate(175deg) saturate(1.25) brightness(.94)",heat:"sepia(.42) saturate(2) hue-rotate(-24deg)",moon:"grayscale(.5) hue-rotate(190deg) brightness(1.18) contrast(1.12)",golden:"sepia(.32) saturate(1.55) brightness(1.12)",teal:"hue-rotate(155deg) saturate(1.3) contrast(1.12)",pastel:"saturate(.72) brightness(1.12) contrast(.9)",vivid:"saturate(2.1) contrast(1.15)",matte:"contrast(.88) saturate(.82) brightness(1.06)",retro80:"sepia(.18) hue-rotate(-18deg) saturate(1.8) contrast(1.15)",horror:"grayscale(.45) contrast(1.6) brightness(.78) sepia(.18)",underwater:"hue-rotate(175deg) saturate(1.25) brightness(.94)",heat:"sepia(.42) saturate(2) hue-rotate(-24deg)",moon:"grayscale(.5) hue-rotate(190deg) brightness(1.18) contrast(1.12)",soft:"brightness(1.08) saturate(.88) blur(.08px)",bleach:"grayscale(.25) contrast(1.42) saturate(.72)",arctic:"hue-rotate(185deg) saturate(.82) contrast(1.12) brightness(1.06)",amber:"sepia(.38) saturate(1.48) hue-rotate(-8deg) contrast(1.08)",cyanotype:"grayscale(.7) sepia(.35) hue-rotate(165deg) saturate(1.5) contrast(1.2)",faded:"contrast(.82) saturate(.72) brightness(1.12)",tungsten:"sepia(.24) hue-rotate(-18deg) saturate(1.25) contrast(1.08)",technicolor:"saturate(1.85) contrast(1.22) hue-rotate(-5deg)",xpro:"contrast(1.28) saturate(1.55) hue-rotate(8deg)",emerald:"hue-rotate(75deg) saturate(1.28) contrast(1.12)",rose:"sepia(.18) hue-rotate(315deg) saturate(1.2) brightness(1.06)"};
        const lookName=section.querySelector("#begavoAIEffect").value;
        ctx2d.filter=[filters[filterName]||"none",looks[lookName]||""].filter(Boolean).join(" ");
        const vw=preview.videoWidth||720,vh=preview.videoHeight||1280;
        const cw=canvas.width,ch=canvas.height;
        const scale=Math.min(cw/vw,ch/vh),w=vw*scale,h=vh*scale;
        ctx2d.drawImage(preview,(cw-w)/2,(ch-h)/2,w,h);
        ctx2d.filter="none";
        if(faceTracker&&faceSticker){
          const now=performance.now();
          if(now-lastFaceDetection>85){
            lastFaceDetection=now;
            try{lastFaceLandmarks=faceTracker.detectForVideo(preview,now).faceLandmarks?.[0]||null;}
            catch(error){console.warn("BEGAVO export face tracking frame:",error);}
          }
          if(lastFaceLandmarks?.length){
            const xs=lastFaceLandmarks.map(point=>point.x),ys=lastFaceLandmarks.map(point=>point.y);
            const faceLeft=(cw-w)/2+Math.min(...xs)*w;
            const faceTop=(ch-h)/2+Math.min(...ys)*h;
            const faceWidth=(Math.max(...xs)-Math.min(...xs))*w;
            const faceHeight=(Math.max(...ys)-Math.min(...ys))*h;
            ctx2d.save();ctx2d.textAlign="center";ctx2d.textBaseline="middle";
            ctx2d.font=`${Math.round(Math.max(64,Math.min(ch*.2,faceWidth*.92)))}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
            ctx2d.shadowColor="rgba(0,0,0,.65)";ctx2d.shadowBlur=14;
            ctx2d.fillText(faceSticker,faceLeft+faceWidth/2,faceTop+faceHeight*.25);
            ctx2d.restore();
          }
        }
        if(overlay){
          ctx2d.fillStyle="rgba(0,0,0,.52)";const bandY=textPosition==="top"?Math.round(ch*.07):textPosition==="center"?Math.round(ch*.42):Math.round(ch*.82);
          ctx2d.fillRect(cw*.035,bandY,cw*.93,ch*.13);
          ctx2d.fillStyle="#f1ce86";ctx2d.font=`bold ${Math.round(ch*.033)}px Arial`;ctx2d.textAlign="center";
          const words=overlay.split(/\s+/);let line="",lines=[];
          for(const word of words){const test=line?line+" "+word:word;if(ctx2d.measureText(test).width>cw*.86&&line){lines.push(line);line=word;}else line=test;}
          if(line)lines.push(line);
          lines.slice(0,2).forEach((value,i)=>ctx2d.fillText(value,cw/2,bandY+ch*.055+i*ch*.045));
        }
        // Permanent, discreet BEGAVO brand mark embedded in every exported video.
        ctx2d.save();
        ctx2d.globalAlpha=.88;
        ctx2d.font="900 27px Arial,Helvetica,sans-serif";
        ctx2d.textAlign="left";
        ctx2d.textBaseline="middle";
        const brandWidth=ctx2d.measureText("BEGAVO").width;
        const brandX=cw-brandWidth-42, brandY=ch-62;
        ctx2d.fillStyle="rgba(4,7,11,.58)";
        ctx2d.fillRect(brandX-12,brandY-21,brandWidth+24,42);
        ctx2d.shadowColor="rgba(0,0,0,.7)";
        ctx2d.shadowBlur=5;
        ctx2d.fillStyle="#d2ad68";
        ctx2d.fillText("BEGA",brandX,brandY);
        const firstWidth=ctx2d.measureText("BEGA").width;
        ctx2d.fillStyle="#d2d7dc";
        ctx2d.fillText("VO",brandX+firstWidth,brandY);
        ctx2d.restore();
        ctx2d.restore();
        if(!preview.paused&&!preview.ended&&preview.currentTime<trimEnd)raf=requestAnimationFrame(draw);
      };
      preview.pause();
      preview.currentTime=trimStart;
      await new Promise(resolve=>{if(Math.abs(preview.currentTime-trimStart)<.03)resolve();else preview.addEventListener("seeked",resolve,{once:true});});
      preview.playbackRate=playbackSpeed;
      recorder.start(250);
      await preview.play();
      draw();
      const stopAtTrim=()=>{if(preview.currentTime>=trimEnd&&recorder.state!=="inactive"){preview.pause();recorder.stop();}};
      preview.addEventListener("timeupdate",stopAtTrim);
      preview.onended=()=>{if(recorder.state!=="inactive")recorder.stop();};
      const blob=await done;
      clearInterval(musicTimer);cancelAnimationFrame(raf);
      preview.removeEventListener("timeupdate",stopAtTrim);
      stream.getTracks().forEach(track=>track.stop());
      if(blob.size>maxBytes){selectedFile=originalFile;throw new Error("Den färdiga videon blev större än 20 MB. Välj kortare video eller exportera utan musik.");}
      const ext=blob.type==="video/mp4"?"mp4":"webm";
      selectedFile=new File([blob],"begavo-studio."+ext,{type:blob.type});
      selectedDuration=trimEnd-trimStart;studioRendered=true;
      preview.onloadedmetadata=()=>setStatus("Färdig i "+exportQuality+"p och 30 bilder/sekund! Klippet är trimmat och har ljud, filter och övergång. Du kan spara eller publicera.");
      preview.src=URL.createObjectURL(blob);preview.load();
      const finalSaved=await saveFinalDraft();
      if(!finalSaved)throw new Error("Den färdiga videon kunde inte sparas på enheten. Originalinspelningen finns kvar.");
      enableSaveVideo();
      showStudioStage("finish");
    }catch(error){
      if(recorder&&recorder.state!=="inactive")recorder.stop();
      if(musicTimer)clearInterval(musicTimer);
      if(canvasStream)canvasStream.getTracks().forEach(track=>track.stop());
      selectedFile=originalFile;
      console.error("BEGAVO video export:",error);
      setStatus(error.message||"Exporten misslyckades.",true);
    }finally{
      exportButton.disabled=false;
      preview.playbackRate=1;
      if(studioPreviewSource&&audioDestination){
        studioPreviewSource.disconnect();
        if(studioAudioContext)studioPreviewSource.connect(studioAudioContext.destination);
      }
    }
  });

    const filterControl=section.querySelector("#begavoVideoFilter");
  const effectControl=section.querySelector("#begavoAIEffect");
  const trimStartControl=section.querySelector("#begavoTrimStart");
  const trimEndControl=section.querySelector("#begavoTrimEnd");
  const previewFilters={none:"none",warm:"sepia(.28) saturate(1.2) contrast(1.04)",mono:"grayscale(1) contrast(1.12)",cinema:"contrast(1.18) saturate(1.15) brightness(.94)",bright:"brightness(1.12) saturate(1.18)"};
  const previewLooks={none:"",dream:"saturate(1.12) brightness(1.06)",neon:"saturate(1.9) contrast(1.35) hue-rotate(12deg)",vintage:"sepia(.48) contrast(1.12) saturate(.82)",comic:"contrast(1.55) saturate(1.65)",cyber:"hue-rotate(165deg) saturate(1.65) contrast(1.18)",sunset:"sepia(.22) saturate(1.65) hue-rotate(-12deg)",frost:"hue-rotate(175deg) saturate(.72) brightness(1.12)",noir:"grayscale(1) contrast(1.55) brightness(.88)",golden:"sepia(.32) saturate(1.55) brightness(1.12)",teal:"hue-rotate(155deg) saturate(1.3) contrast(1.12)",pastel:"saturate(.72) brightness(1.12) contrast(.9)",vivid:"saturate(2.1) contrast(1.15)",matte:"contrast(.88) saturate(.82) brightness(1.06)",retro80:"sepia(.18) hue-rotate(-18deg) saturate(1.8) contrast(1.15)",horror:"grayscale(.45) contrast(1.6) brightness(.78) sepia(.18)",underwater:"hue-rotate(175deg) saturate(1.25) brightness(.94)",heat:"sepia(.42) saturate(2) hue-rotate(-24deg)",moon:"grayscale(.5) hue-rotate(190deg) brightness(1.18) contrast(1.12)",soft:"brightness(1.08) saturate(.88) blur(.08px)",bleach:"grayscale(.25) contrast(1.42) saturate(.72)",arctic:"hue-rotate(185deg) saturate(.82) contrast(1.12) brightness(1.06)",amber:"sepia(.38) saturate(1.48) hue-rotate(-8deg) contrast(1.08)",cyanotype:"grayscale(.7) sepia(.35) hue-rotate(165deg) saturate(1.5) contrast(1.2)",faded:"contrast(.82) saturate(.72) brightness(1.12)",tungsten:"sepia(.24) hue-rotate(-18deg) saturate(1.25) contrast(1.08)",technicolor:"saturate(1.85) contrast(1.22) hue-rotate(-5deg)",xpro:"contrast(1.28) saturate(1.55) hue-rotate(8deg)",emerald:"hue-rotate(75deg) saturate(1.28) contrast(1.12)",rose:"sepia(.18) hue-rotate(315deg) saturate(1.2) brightness(1.06)"};
  function updateVisualPreview(){preview.style.filter=[previewFilters[filterControl.value]||"none",previewLooks[effectControl.value]||""].filter(Boolean).join(" ");}
  const proControls=["#begavoAspectRatio","#begavoExportQuality","#begavoPlaybackSpeed","#begavoTextPosition","#begavoOriginalVolume","#begavoMusicVolume"];
  proControls.forEach(selector=>{const control=section.querySelector(selector);control.addEventListener("input",()=>{saveDraft();const output=section.querySelector(selector+"Value");if(output)output.textContent=control.value+"%";});control.addEventListener("change",saveDraft);});
  section.querySelector("#begavoPlaybackSpeed").addEventListener("input",event=>{preview.playbackRate=Number(event.target.value)||1;});
  section.querySelector("#begavoOriginalVolume").addEventListener("input",event=>{section.querySelector("#begavoOriginalVolumeValue").textContent=event.target.value+"%";});
  section.querySelector("#begavoMusicVolume").addEventListener("input",event=>{section.querySelector("#begavoMusicVolumeValue").textContent=event.target.value+"%";});
  filterControl.addEventListener("input",updateVisualPreview);
  filterControl.addEventListener("change",updateVisualPreview);
  effectControl.addEventListener("input",updateVisualPreview);
  effectControl.addEventListener("change",updateVisualPreview);
  const faceFilterControl=section.querySelector("#begavoFaceFilter");
  const faceStickerMap={none:"",dog:"🐶",cat:"🐱",alien:"👽",crown:"👑",glasses:"🕶️",robot:"🤖",devil:"😈",flower:"🌸"};
  let faceLandmarker=null,faceTrackerLoading=null,faceTrackRafs=new Map();
  async function ensureFaceTracker(){
    if(faceLandmarker)return faceLandmarker;
    if(faceTrackerLoading)return faceTrackerLoading;
    faceTrackerLoading=(async()=>{
      const vision=await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14");
      const fileset=await vision.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
      faceLandmarker=await vision.FaceLandmarker.createFromOptions(fileset,{baseOptions:{modelAssetPath:"https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",delegate:"GPU"},runningMode:"VIDEO",numFaces:1});
      return faceLandmarker;
    })().catch(error=>{faceTrackerLoading=null;throw error;});
    return faceTrackerLoading;
  }
  function stopFaceTracking(video){
    const raf=faceTrackRafs.get(video);if(raf)cancelAnimationFrame(raf);
    faceTrackRafs.delete(video);
  }
  async function startFaceTracking(video,overlay,mirror=false){
    stopFaceTracking(video);
    const sticker=faceStickerMap[faceFilterControl.value]||"";
    overlay.textContent=sticker;
    overlay.classList.toggle("is-visible",!!sticker);
    if(!sticker)return;
    try{
      const tracker=await ensureFaceTracker();
      let lastDetect=0;
      const tick=(now)=>{
        if(!video.isConnected||video.paused||video.ended){faceTrackRafs.delete(video);return;}
        if(now-lastDetect>75&&video.readyState>=2){
          lastDetect=now;
          try{
            const result=tracker.detectForVideo(video,now);
            const landmarks=result.faceLandmarks?.[0];
            if(landmarks?.length){
              const xs=landmarks.map(p=>p.x),ys=landmarks.map(p=>p.y);
              let x=(Math.min(...xs)+Math.max(...xs))/2;
              if(mirror)x=1-x;
              const y=Math.min(...ys)+(Math.max(...ys)-Math.min(...ys))*.35;
              const width=Math.max(...xs)-Math.min(...xs);
              overlay.style.left=(x*100)+"%";
              overlay.style.top=(y*100)+"%";
              overlay.style.fontSize="clamp(48px,"+(Math.max(9,width*100*.72))+"vw,150px)";
              overlay.style.opacity="1";
            }else{overlay.style.opacity=".0";}
          }catch(error){console.warn("BEGAVO face tracking frame:",error);}
        }
        faceTrackRafs.set(video,requestAnimationFrame(tick));
      };
      faceTrackRafs.set(video,requestAnimationFrame(tick));
    }catch(error){
      overlay.style.left="50%";overlay.style.top="24%";overlay.style.opacity="1";
      setStatus("Ansiktsspårning kunde inte laddas just nu. Dekorationen visas ändå.",true);
      console.warn("BEGAVO face tracking:",error);
    }
  }
  function updateFaceStickerPreview(){
    const sticker=faceStickerMap[faceFilterControl.value]||"";
    const editVideo=section.querySelector("#begavoVideoPreview");
    const cameraVideo=section.querySelector("#begavoCameraPreview");
    const editOverlay=section.querySelector("#begavoEditFaceOverlay");
    const cameraOverlay=section.querySelector("#begavoCameraFaceOverlay");
    [editOverlay,cameraOverlay].forEach(node=>{if(node){node.textContent=sticker;node.classList.toggle("is-visible",!!sticker);}});
    if(editVideo&&!editVideo.paused)startFaceTracking(editVideo,editOverlay,false);
    if(cameraVideo?.srcObject)startFaceTracking(cameraVideo,cameraOverlay,cameraFacingMode==="user");
  }
  const editVideoForTracking=section.querySelector("#begavoVideoPreview");
  editVideoForTracking.addEventListener("play",()=>startFaceTracking(editVideoForTracking,section.querySelector("#begavoEditFaceOverlay"),false));
  editVideoForTracking.addEventListener("pause",()=>stopFaceTracking(editVideoForTracking));
  faceFilterControl.addEventListener("input",()=>{updateFaceStickerPreview();saveDraft();});
  faceFilterControl.addEventListener("change",updateFaceStickerPreview);
  updateFaceStickerPreview();
  ["#begavoVideoTitle","#begavoVideoCaption","#begavoOverlayText","#begavoVideoFilter","#begavoAIEffect","#begavoSoundtrack","#begavoTransition","#begavoTrimStart","#begavoTrimEnd"].forEach(selector=>{
    const control=section.querySelector(selector);
    control.addEventListener("input",()=>{updateVisualPreview();saveDraft();});
    control.addEventListener("change",saveDraft);
  });
  [trimStartControl,trimEndControl].forEach(control=>control.addEventListener("change",()=>{
    const start=Math.max(0,Number(trimStartControl.value)||0);
    const end=Math.min(preview.duration,Number(trimEndControl.value)||preview.duration);
    if(end<=start){setStatus("Sluttiden måste vara efter starttiden.",true);return;}
    setStatus("Klipp markerat: "+start.toFixed(1)+"–"+end.toFixed(1)+" sekunder.");
  }));
    function invalidateRenderedExport(){
    if(!studioRendered)return;
    studioRendered=false;
    setStatus("Inställningarna ändrades. Skapa videon klar igen när du är nöjd.");
  }
  ["#begavoSoundtrack","#begavoOverlayText","#begavoVideoFilter","#begavoAIEffect","#begavoFaceFilter","#begavoTransition","#begavoTrimStart","#begavoTrimEnd"].forEach(selector=>{
    const control=section.querySelector(selector);
    control.addEventListener("change",invalidateRenderedExport);
    if(control.tagName==="INPUT"||control.tagName==="TEXTAREA")control.addEventListener("input",invalidateRenderedExport);
  });
  section.querySelector("[data-preview-music]").addEventListener("click",async()=>{
    const preset=section.querySelector("#begavoSoundtrack").value;
    if(!selectedFile){setStatus("Välj eller spela in en video först.",true);return;}
    if(!preview.paused){preview.pause();stopBeat();setStatus("Förhandsvisningen är pausad.");return;}
    preview.muted=false;
    try{await preview.play();if(preset!=="none")playOriginalBeat(preset);setStatus(preset==="none"?"Spelar videon med originalljud.":"Spelar videon med originalljud och BEGAVO-musik samtidigt.");}
    catch(error){setStatus("Tryck på videons play-knapp för att starta ljudet.",true);}
  });
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const client=getClient();
    if(!client){setStatus("Publicering är tillfälligt otillgänglig. Försök igen lite senare.",true);return;}
    const {data:{session}}=await client.auth.getSession();
    if(!session){setStatus("Du behöver logga in först.",true);return;}
    if(!selectedFile){setStatus("Välj en video först.",true);return;}
    if(!selectedDuration||selectedDuration>maxDuration){setStatus("Videons längd kunde inte läsas. Välj filen igen.",true);return;}
    if(selectedFile.size>maxBytes){setStatus("Den färdiga videon får vara högst 20 MB.",true);return;}
    if(!form.querySelector("#begavoRights").checked){setStatus("Bekräfta att du har rätt att publicera videon och ljudet.",true);return;}
    const title=form.querySelector("#begavoVideoTitle").value.trim();
    const caption=form.querySelector("#begavoVideoCaption").value.trim();
    const preset=form.querySelector("#begavoSoundtrack").value;
    const needsRender=!["video/mp4","video/webm"].includes(selectedFile.type)||preset!=="none"||!!form.querySelector("#begavoOverlayText").value.trim()||form.querySelector("#begavoVideoFilter").value!=="none"||form.querySelector("#begavoAIEffect").value!=="none"||form.querySelector("#begavoFaceFilter").value!=="none"||form.querySelector("#begavoTransition").value!=="none"||Number(form.querySelector("#begavoTrimStart").value)>0||Number(form.querySelector("#begavoTrimEnd").value)<selectedDuration-.2;
    if(needsRender&&!studioRendered){setStatus("Tryck på ”Skapa färdig video” först så att musik, text och redigering verkligen bakas in i filmen.",true);return;}
    if(title.length<2){setStatus("Skriv en kort rubrik.",true);return;}
    const submit=form.querySelector("[type=submit]");
    submit.disabled=true;setStatus("Laddar upp videon…");
    const ext=selectedFile.type==="video/webm"?"webm":"mp4";
    const path=session.user.id+"/"+crypto.randomUUID()+"."+ext;
    try{
      const {error:uploadError}=await client.storage.from(bucket).upload(path,selectedFile,{contentType:selectedFile.type,upsert:false,cacheControl:"3600"});
      if(uploadError)throw uploadError;
      const {error:insertError}=await client.from("begavo_videos").insert({user_id:session.user.id,title,caption,video_path:path,duration_seconds:Number(selectedDuration.toFixed(2)),soundtrack_preset:preset,rights_confirmed:true,published:true});
      if(insertError){await client.storage.from(bucket).remove([path]);throw insertError;}
      form.reset();preview.pause();preview.removeAttribute("src");preview.load();preview.style.filter="none";preview.hidden=true;selectedFile=null;selectedDuration=0;studioRendered=false;editor.hidden=true;stopBeat();
      try{const db=await openDraftDb();await new Promise((resolve,reject)=>{const tx=db.transaction("drafts","readwrite");tx.objectStore("drafts").delete("original");tx.objectStore("drafts").delete("final");tx.objectStore("drafts").delete("current");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();}catch(_){} 
      setStatus("Videon är publicerad i BEGAVO Video.");
      await loadFeed();
    }catch(error){console.error("BEGAVO video upload:",error);setStatus(error.message||"Videon kunde inte publiceras.",true);}
    finally{submit.disabled=false;}
  });
  feed.addEventListener("click",async event=>{
    const client=getClient();
    const like=event.target.closest("[data-like]");
    const commentToggle=event.target.closest("[data-comments]");
    const share=event.target.closest("[data-share]");
    const report=event.target.closest("[data-report]");
    if(like){
      const {data:{session}}=await client.auth.getSession();
      if(!session){setStatus("Logga in för att gilla videor.",true);return;}
      const id=like.dataset.like, liked=like.getAttribute("aria-pressed")==="true";
      const result=liked?await client.from("begavo_video_likes").delete().eq("video_id",id).eq("user_id",session.user.id):await client.from("begavo_video_likes").insert({video_id:id,user_id:session.user.id});
      if(result.error){setStatus(result.error.message,true);return;}
      const n=Number(like.querySelector("span").textContent)+(liked?-1:1);like.querySelector("span").textContent=n;like.setAttribute("aria-pressed",String(!liked));
    }
    if(commentToggle){
      const box=feed.querySelector('[data-comments-box="'+commentToggle.dataset.comments+'"]');
      box.hidden=!box.hidden;
      if(!box.hidden){
        const {data}=await client.from("begavo_video_comments").select("body,created_at").eq("video_id",commentToggle.dataset.comments).order("created_at",{ascending:true}).limit(50);
        box.querySelector(".begavo-video-comment-list").innerHTML=(data||[]).map(x=>"<p>"+esc(x.body)+"</p>").join("")||"<p>Inga kommentarer ännu.</p>";
      }
    }
    if(share){
      const id=encodeURIComponent(share.dataset.share);
      const url=location.origin+location.pathname+"?video="+id+"#video-"+id;
      try{
        if(navigator.share){await navigator.share({title:"BEGAVO Video",text:"Se videon på BEGAVO – fordon och prylar. Ny ägare, nytt liv.",url});}
        else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);setStatus("Videolänken är kopierad. Dela den där du vill.");}
        else{window.prompt("Kopiera videolänken:",url);}
      }catch(error){if(error?.name!=="AbortError")setStatus("Delningen kunde inte öppnas. Kopiera länken manuellt: "+url,true);}
    }
    if(report){
      const {data:{session}}=await client.auth.getSession();
      if(!session){setStatus("Logga in för att anmäla en video.",true);return;}
      const reason=prompt("Varför vill du anmäla videon?");
      if(reason&&reason.trim().length>=3){
        const {error}=await client.from("begavo_video_reports").insert({video_id:report.dataset.report,reporter_id:session.user.id,reason:reason.trim().slice(0,300)});
        setStatus(error?(error.code==="23505"?"Du har redan anmält videon.":error.message):"Tack. Din anmälan har registrerats.",!!error);
      }
    }
  });
  // Dubbeltryck på en video gillar klippet; enskilt tryck behåller videons uppspelningskontroller.
  feed.addEventListener("dblclick",event=>{
    if(event.target.tagName!=="VIDEO")return;
    const card=event.target.closest("[data-video-id]");
    const like=card?.querySelector("[data-like]");
    if(like&&like.getAttribute("aria-pressed")!=="true")like.click();
  });
  feed.addEventListener("submit",async event=>{
    const f=event.target.closest("[data-comment-form]");
    if(!f)return;
    event.preventDefault();
    const client=getClient(),{data:{session}}=await client.auth.getSession();
    if(!session){setStatus("Logga in för att kommentera.",true);return;}
    const input=f.querySelector("input"),body=input.value.trim();
    if(!body)return;
    const {error}=await client.from("begavo_video_comments").insert({video_id:f.dataset.commentForm,user_id:session.user.id,body});
    if(error){setStatus(error.message,true);return;}
    input.value="";f.closest(".begavo-video-comments").querySelector(".begavo-video-comment-list").insertAdjacentHTML("beforeend","<p>"+esc(body)+"</p>");
  });
  feed.addEventListener("play",event=>{
    if(event.target.tagName==="VIDEO")feed.querySelectorAll("video").forEach(v=>{if(v!==event.target)v.pause();});
  },true);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopBeat();});
  updateAuth();loadFeed();restoreDraft().then(()=>{if(selectedFile){showStudioStage(studioRendered?"finish":"capture");if(saveOriginalButton)saveOriginalButton.hidden=studioRendered;}});
  const client=getClient();
  if(client){
    client.auth.onAuthStateChange(()=>updateAuth());
    try{
      client.channel("begavo-video-feed-live")
        .on("postgres_changes",{event:"*",schema:"public",table:"begavo_videos"},()=>loadFeed())
        .subscribe();
    }catch(error){console.warn("BEGAVO video live sync unavailable:",error);}
  }
})();