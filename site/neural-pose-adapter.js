/* BEGAVO Pose Adapter — converts on-device pose/hand landmarks into rig joints.
 * Input format is compatible with MediaPipe Holistic/Pose + Hand landmark arrays.
 * This module performs geometry only; it does not claim to detect landmarks itself.
 */
(() => {
  'use strict';
  const POSE = Object.freeze({
    nose:0,leftShoulder:11,rightShoulder:12,leftElbow:13,rightElbow:14,
    leftWrist:15,rightWrist:16,leftHip:23,rightHip:24,
    leftKnee:25,rightKnee:26,leftAnkle:27,rightAnkle:28
  });
  const DIGITS = Object.freeze({
    thumb:[1,2,3,4],index:[5,6,7,8],middle:[9,10,11,12],
    ring:[13,14,15,16],pinky:[17,18,19,20]
  });
  const finite = n => Number.isFinite(n);
  function point(value,width,height) {
    if(!value||!finite(value.x)||!finite(value.y))return null;
    const visibility=finite(value.visibility)?value.visibility:(finite(value.presence)?value.presence:1);
    if(visibility<0.15)return null;
    return {x:value.x*width,y:value.y*height,z:finite(value.z)?value.z:0,visibility};
  }
  function mid(a,b) {
    if(!a||!b)return a||b||null;
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2,visibility:Math.min(a.visibility??1,b.visibility??1)};
  }
  function vector(a,b) {
    if(!a||!b)return null;
    const dx=b.x-a.x,dy=b.y-a.y;
    return {angle:Math.atan2(dy,dx),length:Math.hypot(dx,dy),from:a,to:b};
  }
  function angleAt(a,b,c) {
    if(!a||!b||!c)return null;
    const u={x:a.x-b.x,y:a.y-b.y},v={x:c.x-b.x,y:c.y-b.y};
    const den=Math.hypot(u.x,u.y)*Math.hypot(v.x,v.y);
    if(!den)return null;
    return Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y)/den)));
  }
  function unwrapLandmarks(list) {
    return Array.isArray(list)&&Array.isArray(list[0])?list[0]:list;
  }
  function handData(raw,width,height) {
    const list=unwrapLandmarks(raw);
    if(!Array.isArray(list)||list.length<21)return null;
    const landmarks=list.slice(0,21).map(p=>point(p,width,height));
    if(!landmarks[0])return null;
    const fingers={};
    for(const [name,ids] of Object.entries(DIGITS)){
      const [mcp,pip,dip,tip]=ids;
      const a=landmarks[mcp],b=landmarks[pip],c=landmarks[dip],d=landmarks[tip];
      fingers[name]={
        landmarks:[a,b,c,d],
        segments:[vector(a,b),vector(b,c),vector(c,d)],
        flexion:[angleAt(a,b,c),angleAt(b,c,d)]
      };
    }
    return {wrist:landmarks[0],landmarks,fingers};
  }
  function fromMediaPipe({poseLandmarks,leftHandLandmarks,rightHandLandmarks,width,height}={}) {
    if(!(finite(width)&&width>0&&finite(height)&&height>0))throw new TypeError('Positive canvas width and height are required.');
    const list=unwrapLandmarks(poseLandmarks);
    const p={};
    if(Array.isArray(list)){
      for(const [name,index] of Object.entries(POSE))p[name]=point(list[index],width,height);
    }
    const joints={
      root:mid(p.leftHip,p.rightHip),
      neck:mid(p.leftShoulder,p.rightShoulder),
      nose:p.nose,
      leftShoulder:p.leftShoulder,rightShoulder:p.rightShoulder,
      leftElbow:p.leftElbow,rightElbow:p.rightElbow,
      leftWrist:p.leftWrist,rightWrist:p.rightWrist,
      leftHip:p.leftHip,rightHip:p.rightHip,
      leftKnee:p.leftKnee,rightKnee:p.rightKnee,
      leftAnkle:p.leftAnkle,rightAnkle:p.rightAnkle,
      leftFingers:p.leftWrist,rightFingers:p.rightWrist
    };
    const poseSegments={
      torso:vector(joints.root,joints.neck),
      head:vector(joints.neck,joints.nose),
      leftUpperArm:vector(p.leftShoulder,p.leftElbow),
      leftForearm:vector(p.leftElbow,p.leftWrist),
      rightUpperArm:vector(p.rightShoulder,p.rightElbow),
      rightForearm:vector(p.rightElbow,p.rightWrist),
      leftLeg:vector(p.leftHip,p.leftKnee),
      leftShin:vector(p.leftKnee,p.leftAnkle),
      rightLeg:vector(p.rightHip,p.rightKnee),
      rightShin:vector(p.rightKnee,p.rightAnkle)
    };
    const hands={
      left:handData(leftHandLandmarks,width,height),
      right:handData(rightHandLandmarks,width,height)
    };
    const restPose={};
    for(const [name,segment] of Object.entries(poseSegments))if(segment)restPose[name]=segment.angle;
    restPose.hands={};
    for(const side of ['left','right']){
      restPose.hands[side]={};
      for(const [digit,data] of Object.entries(hands[side]?.fingers||{})){
        restPose.hands[side][digit]=(data.segments||[]).map(segment=>segment?.angle??0);
      }
    }
    return {
      coordinateSpace:'pixels',width,height,joints,poseSegments,hands,restPose,
      detected:!!(joints.root||joints.neck||joints.leftWrist||joints.rightWrist)
    };
  }
  window.BegavoPoseAdapter=Object.freeze({version:'0.1.0',fromMediaPipe,handData,angleAt});
})();
