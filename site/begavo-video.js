(() => {
  const section = document.getElementById("begavo-video-hub");
  if (!section) return;
  const feed = section.querySelector("[data-video-feed]");
  const editor = section.querySelector("[data-video-editor]");
  const openBtn = section.querySelector("[data-open-editor]");
  const closeBtn = section.querySelector("[data-close-editor]");
  const form = section.querySelector("form");
  const fileInput = section.querySelector("#begavoVideoFile");
  const preview = section.querySelector("#begavoVideoPreview");
  const status = section.querySelector("[data-video-status]");
  const loginHint = section.querySelector("[data-video-login]");
  let selectedFile = null;
  let audioContext = null;
  let beatTimer = null;
  const bucket = "begavo-videos";
  const maxBytes = 20 * 1024 * 1024;
  const maxDuration = 60;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const getClient = () => { try { return typeof supabaseClient !== "undefined" ? supabaseClient : null; } catch (_) { return null; } };
  const setStatus = (message, error=false) => { status.textContent = message; status.dataset.error = error ? "1" : "0"; };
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
      return '<article class="begavo-video-card" data-video-id="'+v.id+'" data-soundtrack="'+esc(v.soundtrack_preset)+'"><video src="'+esc(url)+'" playsinline controls preload="metadata"></video><div class="begavo-video-info"><div class="begavo-video-title">'+esc(v.title)+'</div><p>'+esc(v.caption)+'</p><div class="begavo-video-actions"><button type="button" data-like="'+v.id+'" aria-pressed="'+liked+'">♥ <span>'+count+'</span></button><button type="button" data-comments="'+v.id+'">Kommentarer · '+commentCount+'</button><button type="button" data-share="'+v.id+'">Dela</button><button type="button" data-report="'+v.id+'">Anmäl</button></div><div class="begavo-video-comments" data-comments-box="'+v.id+'" hidden><div class="begavo-video-comment-list"></div><form data-comment-form="'+v.id+'"><input maxlength="500" placeholder="Skriv en kommentar…" required><button type="submit">Skicka</button></form></div></div></article>';
    }).join("");
  }
  async function updateAuth(){
    const client=getClient();
    if(!client){loginHint.hidden=false;openBtn.disabled=true;return;}
    const {data:{session}}=await client.auth.getSession();
    openBtn.disabled=!session;
    loginHint.hidden=!!session;
    const seller=document.querySelector(".seller-start");
    if(seller) seller.hidden=!session;
  }
  openBtn.addEventListener("click",async()=>{
    await updateAuth();
    if(openBtn.disabled){setStatus("Logga in eller skapa ett konto för att publicera video.",true);return;}
    editor.hidden=false; editor.scrollIntoView({behavior:"smooth",block:"start"});
  });
  closeBtn.addEventListener("click",()=>{editor.hidden=true;stopBeat();preview.pause();});
  fileInput.addEventListener("change",()=>{
    selectedFile=fileInput.files?.[0]||null;
    if(!selectedFile)return;
    if(!["video/mp4","video/webm"].includes(selectedFile.type)){setStatus("Välj en MP4- eller WebM-video.",true);fileInput.value="";selectedFile=null;return;}
    if(selectedFile.size>maxBytes){setStatus("Videon får vara högst 20 MB i den kostnadsfria startversionen.",true);fileInput.value="";selectedFile=null;return;}
    preview.src=URL.createObjectURL(selectedFile);preview.hidden=false;
    preview.onloadedmetadata=()=>{
      if(preview.duration>maxDuration){setStatus("Videon får vara högst 60 sekunder.",true);selectedFile=null;fileInput.value="";preview.hidden=true;return;}
      setStatus("Video redo. Välj musikstil och publicera.");
    };
  });
  section.querySelector("[data-preview-music]").addEventListener("click",()=>{
    const preset=section.querySelector("#begavoSoundtrack").value;
    if(preset==="none"){stopBeat();setStatus("Originalvideons ljud spelas utan extra musik.");return;}
    playOriginalBeat(preset);setStatus("Förhandsvisar BEGAVO:s egenkomponerade syntmusik. Den är skapad i webbläsaren.");
  });
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const client=getClient();
    const {data:{session}}=await client.auth.getSession();
    if(!session){setStatus("Du behöver logga in först.",true);return;}
    if(!selectedFile){setStatus("Välj en video först.",true);return;}
    if(!form.querySelector("#begavoRights").checked){setStatus("Bekräfta att du har rätt att publicera videon och ljudet.",true);return;}
    const title=form.querySelector("#begavoVideoTitle").value.trim();
    const caption=form.querySelector("#begavoVideoCaption").value.trim();
    const preset=form.querySelector("#begavoSoundtrack").value;
    if(title.length<2){setStatus("Skriv en kort rubrik.",true);return;}
    const submit=form.querySelector("[type=submit]");
    submit.disabled=true;setStatus("Laddar upp videon…");
    const ext=selectedFile.type==="video/webm"?"webm":"mp4";
    const path=session.user.id+"/"+crypto.randomUUID()+"."+ext;
    try{
      const {error:uploadError}=await client.storage.from(bucket).upload(path,selectedFile,{contentType:selectedFile.type,upsert:false,cacheControl:"3600"});
      if(uploadError)throw uploadError;
      const {error:insertError}=await client.from("begavo_videos").insert({user_id:session.user.id,title,caption,video_path:path,duration_seconds:Number(preview.duration.toFixed(2)),soundtrack_preset:preset,rights_confirmed:true,published:true});
      if(insertError){await client.storage.from(bucket).remove([path]);throw insertError;}
      form.reset();preview.pause();preview.removeAttribute("src");preview.load();preview.hidden=true;selectedFile=null;editor.hidden=true;stopBeat();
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
      const url=location.origin+location.pathname+"#video-"+share.dataset.share;
      if(navigator.share){navigator.share({title:"BEGAVO Video",url}).catch(()=>{});}else if(navigator.clipboard){navigator.clipboard.writeText(url);setStatus("Videolänken är kopierad.");}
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
    if(event.target.tagName==="VIDEO"){
      feed.querySelectorAll("video").forEach(v=>{if(v!==event.target)v.pause();});
      const card=event.target.closest(".begavo-video-card");
      const preset=card?.dataset.soundtrack||"none";
      if(preset!=="none")playOriginalBeat(preset);else stopBeat();
    }
  },true);
  feed.addEventListener("pause",event=>{if(event.target.tagName==="VIDEO")stopBeat();},true);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopBeat();});
  updateAuth();loadFeed();
  const client=getClient();
  if(client)client.auth.onAuthStateChange(()=>updateAuth());
})();