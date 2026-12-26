/* BEGAVO Performance Capture Bridge
 * Connects a real camera and a supplied markerless landmark detector to the
 * pose/hand adapter. No detector model is bundled or downloaded implicitly.
 */
(() => {
 'use strict';
 function createSession({videoElement,detector,mediaDevices,onFrame=()=>{},requestFrame,cancelFrame}={}){
  if(!videoElement)throw new TypeError('A video element is required.');
  if(!detector||typeof detector.detectForVideo!=='function')throw new TypeError('A markerless landmark detector is required.');
  const media=mediaDevices||(typeof navigator!=='undefined'?navigator.mediaDevices:null);
  const raf=requestFrame||(typeof window!=='undefined'?window.requestAnimationFrame.bind(window):null);
  const caf=cancelFrame||(typeof window!=='undefined'?window.cancelAnimationFrame.bind(window):null);
  if(!media||typeof media.getUserMedia!=='function')throw new Error('Camera access is not available.');
  if(!raf||!caf)throw new Error('Animation frame scheduling is not available.');
  let stream=null,frameId=0,running=false,lastTimestamp=-1;
  function loop(timestamp){
   if(!running)return;
   if(timestamp>lastTimestamp&&videoElement.readyState>=2){
    lastTimestamp=timestamp;
    const result=detector.detectForVideo(videoElement,timestamp)||{};
    const width=videoElement.videoWidth||videoElement.clientWidth||1;
    const height=videoElement.videoHeight||videoElement.clientHeight||1;
    const adapter=typeof window!=='undefined'?window.BegavoPoseAdapter:null;
    const pose=adapter&&typeof adapter.fromMediaPipe==='function'?adapter.fromMediaPipe({
     poseLandmarks:result.poseLandmarks,
     leftHandLandmarks:result.leftHandLandmarks,
     rightHandLandmarks:result.rightHandLandmarks,
     width,height
    }):null;
    onFrame({
     timestamp,width,height,pose,
     faceLandmarks:result.faceLandmarks||null,
     faceBlendshapes:result.faceBlendshapes||null,
     raw:result
    });
   }
   frameId=raf(loop);
  }
  return {
   get running(){return running;},
   async start(){
    if(running)return;
    stream=await media.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}}});
    videoElement.srcObject=stream;
    try{await videoElement.play();}
    catch(error){stream.getTracks().forEach(track=>track.stop());stream=null;videoElement.srcObject=null;throw error;}
    running=true;frameId=raf(loop);
   },
   stop(){
    running=false;
    if(frameId)caf(frameId);
    frameId=0;
    if(stream)stream.getTracks().forEach(track=>track.stop());
    stream=null;
    try{videoElement.pause();}catch(error){}
    videoElement.srcObject=null;
   }
  };
 }
 window.BegavoPerformanceCapture=Object.freeze({version:'0.1.0-camera-bridge',createSession});
})();
