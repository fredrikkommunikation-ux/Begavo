/* BEGAVO Character Motion Rig — free, browser-local articulated sprite animator.
 * Animates separately prepared transparent character parts. It does not pretend a
 * single flattened photograph contains separable limbs or finger pixels.
 */
(() => {
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
  const mix=(a,b,t)=>a+(b-a)*t;
  const wave=(t,phase=0)=>Math.sin(t*Math.PI*2+phase);
  const MODES=Object.freeze({
    idle:{speed:0.18,arm:0.025,leg:0.012,head:0.012,fingers:0.025},
    walk:{speed:1,arm:0.24,leg:0.22,head:0.035,fingers:0.045},
    run:{speed:1.75,arm:0.58,leg:0.52,head:0.07,fingers:0.08},
    wave:{speed:1,arm:0.72,leg:0.015,head:0.025,fingers:0.18},
    point:{speed:0.3,arm:0.12,leg:0.01,head:0.018,fingers:0.1},
    grip:{speed:0.6,arm:0.035,leg:0.01,head:0.01,fingers:0.16}
  });
  function modeFor(action='') {
    const s=String(action).toLocaleLowerCase('sv-SE');
    if(/spring|springer|springa|run|running/.test(s))return 'run';
    if(/gå |går |promenad|walk|walking/.test(s))return 'walk';
    if(/vink|wave/.test(s))return 'wave';
    if(/pek|point/.test(s))return 'point';
    if(/grepp|håller|grip|hold|grab|knyter näven/.test(s))return 'grip';
    return 'idle';
  }
  function sample(actionInput,seconds,phase=0) {
    const track=actionInput&&typeof actionInput==='object'?actionInput:null;
    const action=track?(track.handAction||track.action||''):actionInput;
    const modeName=MODES[action]?action:modeFor(action);
    const mode=MODES[modeName]||MODES.idle;
    const intensity=track&&Number.isFinite(Number(track.intensity))?clamp(Number(track.intensity),0,1):1;
    const t=Math.max(0,Number(seconds)||0)*mode.speed+phase;
    const gait=wave(t);
    return {
      mode:modeName,
      intensity,
      facialExpression:track?String(track.facialExpression||''):'',
      gaze:track?String(track.gaze||''):'',
      bodyLanguage:track?String(track.bodyLanguage||''):'',
      handAction:track?String(track.handAction||''):'',
      torso:{rotation:wave(t*0.5)*0.018*intensity},
      head:{rotation:wave(t*0.5+0.7)*mode.head*intensity},
      leftArm:{rotation:gait*mode.arm*intensity},
      rightArm:{rotation:-gait*mode.arm*intensity},
      leftLeg:{rotation:-gait*mode.leg*intensity},
      rightLeg:{rotation:gait*mode.leg*intensity},
      fingers:{curl:mode.fingers*(0.5+0.5*Math.sin(t*1.7))*intensity}
    };
  }
  function drawPart(ctx,part,pivot,angle,scale=1) {
    if(!part||!part.image)return;
    ctx.save();ctx.translate(pivot.x,pivot.y);ctx.rotate(angle||0);
    const w=part.width||part.image.width,h=part.height||part.image.height;
    ctx.drawImage(part.image,-(part.anchorX??0.5)*w,-(part.anchorY??0.5)*h,w*scale,h*scale);
    ctx.restore();
  }
  function createRig(parts,capture) {
    if(!parts||!capture||!capture.joints)return null;
    return {
      parts,
      joints:capture.joints,
      poseSegments:capture.poseSegments||{},
      restPose:capture.restPose||{},
      hands:capture.hands||{}
    };
  }
  function drawRig(ctx,rig,track,progress=0) {
    if(!rig||!rig.parts||!rig.joints)return false;
    const p=sample(track,progress*5);
    const j=rig.joints,parts=rig.parts,pose=rig.poseSegments||{};
    const root=j.root||{x:0,y:0};
    const draw=(name,pivot,angle)=>drawPart(ctx,parts[name],pivot,angle);
    const measured=(name)=>{
      const current=pose[name]&&pose[name].angle;
      const base=rig.restPose&&rig.restPose[name];
      return Number.isFinite(current)?current-(Number.isFinite(base)?base:current):0;
    };
    draw('torso',root,measured('torso')+p.torso.rotation);
    draw('head',j.neck||root,measured('head')+p.head.rotation);
    draw('leftUpperArm',j.leftShoulder||root,measured('leftUpperArm')+p.leftArm.rotation);
    draw('leftForearm',j.leftElbow||root,measured('leftForearm')+p.leftArm.rotation*0.55);
    draw('leftHand',j.leftWrist||root,p.leftArm.rotation*0.3);
    draw('leftFingers',j.leftFingers||j.leftWrist||root,p.fingers.curl);
    draw('rightUpperArm',j.rightShoulder||root,measured('rightUpperArm')+p.rightArm.rotation);
    draw('rightForearm',j.rightElbow||root,measured('rightForearm')+p.rightArm.rotation*0.55);
    draw('rightHand',j.rightWrist||root,p.rightArm.rotation*0.3);
    draw('rightFingers',j.rightFingers||j.rightWrist||root,-p.fingers.curl);
    draw('leftLeg',j.leftHip||root,measured('leftLeg')+p.leftLeg.rotation);
    draw('rightLeg',j.rightHip||root,measured('rightLeg')+p.rightLeg.rotation);
    draw('leftShin',j.leftKnee||root,measured('leftShin'));
    draw('rightShin',j.rightKnee||root,measured('rightShin'));
    for(const side of ['left','right']){
      const hand=rig.hands&&rig.hands[side];
      if(!hand)continue;
      for(const [digit,data] of Object.entries(hand.fingers||{})){
        const names=['proximal','middle','distal'];
        (data.segments||[]).forEach((segment,index)=>{
          if(!segment) return;
          const partName=side+digit[0].toUpperCase()+digit.slice(1)+names[index];
          const pivot=segment.from;
          const curl=(data.flexion&&Number.isFinite(data.flexion[index])?data.flexion[index]:0)*0.08;
          const base=rig.restPose?.hands?.[side]?.[digit]?.[index];
          const relative=segment.angle-(Number.isFinite(base)?base:segment.angle);
          draw(partName,pivot,relative+(side==='left'?1:-1)*curl);
        });
      }
    }
    return true;
  }
  window.BegavoCharacterMotion=Object.freeze({version:'0.2.0-performance-rig',sample,modeFor,createRig,drawRig});
})();
