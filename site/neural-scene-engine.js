/* BEGAVO Scene Event Engine
 * Converts director-authored multi-actor events into a shared scene timeline.
 * Browser-local orchestration; renderers consume activeEvents each frame.
 */
(() => {
 'use strict';
 const clean=(v,n=240)=>String(v??'').trim().slice(0,n);
 function normalizeEvents(scene={}){
  const duration=Math.max(1,Math.min(60,Number(scene.durationSeconds)||5));
  const supplied=Array.isArray(scene.events)?scene.events:[];
  return supplied.slice(0,12).map((e,i)=>({
   id:clean(e.id||('event-'+i),48)||('event-'+i),
   subject:clean(e.subject,100),
   action:clean(e.action,240),
   startSeconds:Math.max(0,Math.min(duration,Number(e.startSeconds)||0)),
   durationSeconds:Math.max(.1,Math.min(duration,Number(e.durationSeconds)||duration)),
   interaction:clean(e.interaction,180),
   soundCue:clean(e.soundCue,180)
  })).filter(e=>e.subject&&e.action);
 }
 function normalizeMotionTracks(scene={}){
  const duration=Math.max(1,Math.min(60,Number(scene.durationSeconds)||5));
  const supplied=Array.isArray(scene.motionTracks)?scene.motionTracks:[];
  return supplied.slice(0,12).map((track,i)=>{
   const startSeconds=Math.max(0,Math.min(duration-.1,Number(track.startSeconds)||0));
   return {
    id:clean(track.id||('motion-'+i),48)||('motion-'+i),
    subjectId:clean(track.subjectId,48),
    subject:clean(track.subject,100),
    action:clean(track.action,240),
    startSeconds,
    durationSeconds:Math.max(.1,Math.min(duration-startSeconds,Number(track.durationSeconds)||duration-startSeconds)),
    bodyLanguage:clean(track.bodyLanguage,180),
    facialExpression:clean(track.facialExpression,180),
    handAction:clean(track.handAction,180),
    gaze:clean(track.gaze,120),
    intensity:Math.max(0,Math.min(1,Number(track.intensity)||.5))
   };
  }).filter(track=>track.subject&&track.action);
 }
 function decorate(scene={},progress=0){
  const duration=Math.max(1,Math.min(60,Number(scene.durationSeconds)||5));
  const seconds=Math.max(0,Math.min(1,Number(progress)||0))*duration;
  const events=normalizeEvents(scene);
  const activeEvents=events.filter(e=>seconds>=e.startSeconds&&seconds<=e.startSeconds+e.durationSeconds);
  const motionTracks=normalizeMotionTracks(scene);
  const activeMotionTracks=motionTracks.filter(track=>seconds>=track.startSeconds&&seconds<=track.startSeconds+track.durationSeconds);
  const text=[scene.action,scene.effects,scene.sound,scene.renderPrompt].join(' ').toLocaleLowerCase('sv-SE');
  const weather=/regn|rain|storm|oväder/.test(text)?'rain':/snö|snow|snöfall/.test(text)?'snow':/dimma|fog|mist/.test(text)?'fog':/rök|smoke/.test(text)?'smoke':'clear';
  const soundscape=/ödesmusik|dramatic score|ödesmättad|suspense music/.test(text)?'dramatic':/skrattar|skratt|laugh|laughter/.test(text)?'laughter':'scene';
  return {...scene,activeEvents,motionTracks,activeMotionTracks,weather,soundscape,sceneTimeSeconds:seconds};
 }
 window.BegavoSceneEngine=Object.freeze({version:'1.1.0-film-performance-timeline',normalizeEvents,normalizeMotionTracks,decorate});
})();