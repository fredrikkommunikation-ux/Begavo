/* BEGAVO Film Compositor
 * Joins genuine generated or recorded video clips into one continuous film.
 * This is a media compositor, not a video-generation model.
 */
(() => {
 'use strict';
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number.isFinite(Number(value))?Number(value):min));
 function normalizeClips(input){
  if(!Array.isArray(input)||input.length<1||input.length>24)throw new TypeError('Provide between 1 and 24 video sequences.');
  return input.map((clip,index)=>{
   const src=typeof clip?.src==='string'?clip.src:(typeof clip?.url==='string'?clip.url:'');
   if(!src&&!(typeof Blob!=='undefined'&&clip?.blob instanceof Blob))throw new TypeError('Sequence '+(index+1)+' has no video source.');
   const durationSeconds=clamp(clip.durationSeconds??clip.duration,1,60);
   return {id:String(clip.id||'sequence-'+(index+1)),title:String(clip.title||'Sequence '+(index+1)),src,blob:clip.blob||null,durationSeconds,transition:clip.transition==='fade'?'fade':'cut',startSeconds:Math.max(0,Number(clip.startSeconds)||0)};
  });
 }
 function create(options={}){
  const media=options.media||{};
  const win=options.window||(typeof window!=='undefined'?window:null);
  const doc=options.document||(typeof document!=='undefined'?document:null);
  return Object.freeze({
   version:'0.1.0-local-film-compositor',
   normalizeClips,
   async compose(input,{width=1280,height=720,fps=24,bitrate=5000000,audioFiles=[],onProgress=()=>{}}={}){
    const clips=normalizeClips(input);
    if(!win||!doc||!win.MediaRecorder||!doc.createElement)throw new Error('Browser video recording is not supported.');
    const raf=win.requestAnimationFrame?.bind(win),caf=win.cancelAnimationFrame?.bind(win);
    if(!raf||!caf)throw new Error('Browser frame scheduling is not supported.');
    const canvas=doc.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Film canvas could not be created.');
    const videos=[],ownedUrls=[],audioContext=options.audioContext||(win.AudioContext||win.webkitAudioContext?new (win.AudioContext||win.webkitAudioContext)():null);
    if(!audioContext)throw new Error('AudioContext is not supported in this browser.');
    const destination=audioContext.createMediaStreamDestination();
    const sources=[];
    let musicElement=null,musicUrl=null,musicSource=null;
    const stream=canvas.captureStream(fps);
    destination.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
    const mime=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(type=>win.MediaRecorder.isTypeSupported(type));
    if(!mime)throw new Error('No supported WebM recording format was found.');
    let recorder=null,rafId=0;
    const chunks=[];
    const loadVideo=clip=>new Promise((resolve,reject)=>{
     const video=doc.createElement('video');video.playsInline=true;video.preload='auto';video.crossOrigin='anonymous';video.muted=false;
     const src=clip.blob?URL.createObjectURL(clip.blob):clip.src;
     if(clip.blob)ownedUrls.push(src);
     video.onloadedmetadata=()=>resolve(video);
     video.onerror=()=>reject(new Error('Could not load video sequence: '+clip.title));
     video.src=src;video.load();videos.push(video);
    });
    try{
     await Promise.all(clips.map(loadVideo));
     for(const video of videos){
      const source=audioContext.createMediaElementSource(video),gain=audioContext.createGain();
      gain.gain.value=1;source.connect(gain);gain.connect(destination);sources.push({source,gain});
     }
     if(audioFiles.length){
      const file=audioFiles[0];
      musicUrl=URL.createObjectURL(file);musicElement=doc.createElement('audio');musicElement.src=musicUrl;musicElement.loop=true;musicElement.preload='auto';
      musicSource=audioContext.createMediaElementSource(musicElement);
      const musicGain=audioContext.createGain();musicGain.gain.value=.28;musicSource.connect(musicGain);musicGain.connect(destination);
     }
     recorder=new win.MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:bitrate});
     const finished=new Promise((resolve,reject)=>{
      recorder.ondataavailable=event=>{if(event.data&&event.data.size)chunks.push(event.data);};
      recorder.onerror=()=>reject(new Error('Film recording failed.'));
      recorder.onstop=()=>resolve(new Blob(chunks,{type:mime}));
     });
     if(audioContext.state==='suspended')await audioContext.resume();
     if(musicElement)await musicElement.play();
     recorder.start(500);
     const total=clips.reduce((sum,clip)=>sum+clip.durationSeconds,0);
     let elapsedTotal=0;
     const drawVideo=(video,fade=0)=>{
      ctx.fillStyle='#05070a';ctx.fillRect(0,0,width,height);
      const ratio=Math.max(width/video.videoWidth,height/video.videoHeight);
      const w=video.videoWidth*ratio,h=video.videoHeight*ratio;
      ctx.drawImage(video,(width-w)/2,(height-h)/2,w,h);
      if(fade>0){ctx.fillStyle='rgba(0,0,0,'+clamp(fade,0,1)+')';ctx.fillRect(0,0,width,height);}
     };
     const tick=()=>new Promise(resolve=>{
      let last=0;
      const frame=now=>{
       if(now-last>=1000/fps){last=now;}
       rafId=raf(frame);
       resolve();
      };
      rafId=raf(frame);
     });
     for(let index=0;index<clips.length;index++){
      const clip=clips[index],video=videos[index];
      video.currentTime=clip.startSeconds;
      await new Promise(resolve=>{
       if(video.readyState>=2)resolve();
       else{const done=()=>{video.removeEventListener('seeked',done);resolve();};video.addEventListener('seeked',done,{once:true});}
      });
      await video.play();
      const start=performance.now(),durationMs=clip.durationSeconds*1000;
      while(performance.now()-start<durationMs&&!video.ended){
       drawVideo(video);
       const local=Math.min(1,(performance.now()-start)/durationMs);
       onProgress(Math.min(1,(elapsedTotal+local*clip.durationSeconds)/total));
       await tick();
      }
      video.pause();elapsedTotal+=clip.durationSeconds;
      if(clip.transition==='fade'){
       const fadeStart=performance.now();
       while(performance.now()-fadeStart<350){
        const alpha=(performance.now()-fadeStart)/350;
        drawVideo(video,alpha);await tick();
       }
      }
     }
     if(recorder.state!=='inactive')recorder.stop();
     const blob=await finished;
     if(!blob.size)throw new Error('Film export returned an empty file.');
     return blob;
    }finally{
     if(rafId)caf(rafId);
     if(recorder&&recorder.state!=='inactive'){try{recorder.stop();}catch(error){}}
     stream.getTracks().forEach(track=>track.stop());
     videos.forEach(video=>{try{video.pause();video.removeAttribute('src');video.load();}catch(error){}});
     sources.forEach(item=>{try{item.source.disconnect();item.gain.disconnect();}catch(error){}});
     if(musicElement){try{musicElement.pause();musicElement.removeAttribute('src');musicElement.load();}catch(error){}}
     if(musicSource){try{musicSource.disconnect();}catch(error){}}
     if(musicUrl)URL.revokeObjectURL(musicUrl);
     ownedUrls.forEach(url=>URL.revokeObjectURL(url));
     if(!options.audioContext){try{await audioContext.close();}catch(error){}}
    }
   }
  });
 }
 const api=create();
 window.BegavoFilmCompositor=api;
})();
