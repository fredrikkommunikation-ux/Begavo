'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('site/neural-pose-adapter.js','utf8');
function api(){const sandbox={window:{}};vm.runInNewContext(source,sandbox);return sandbox.window.BegavoPoseAdapter;}
test('exports browser-local pose adapter',()=>{
 const a=api();assert.equal(a.version,'0.1.0');assert.equal(typeof a.fromMediaPipe,'function');
});
test('maps normalized body landmarks to pixel joints and segment angles',()=>{
 const a=api(),pose=Array.from({length:33},()=>({x:0.5,y:0.5,z:0,visibility:1}));
 pose[11]={x:.4,y:.2};pose[12]={x:.6,y:.2};pose[13]={x:.3,y:.35};pose[14]={x:.7,y:.35};
 pose[15]={x:.25,y:.5};pose[16]={x:.75,y:.5};pose[23]={x:.45,y:.6};pose[24]={x:.55,y:.6};
 pose[25]={x:.43,y:.8};pose[26]={x:.57,y:.8};pose[27]={x:.42,y:.98};pose[28]={x:.58,y:.98};
 const rig=a.fromMediaPipe({poseLandmarks:pose,width:1000,height:500});
 assert.equal(rig.detected,true);assert.equal(rig.joints.neck.x,500);assert.equal(rig.joints.neck.y,100);
 assert.ok(Math.abs(rig.poseSegments.leftUpperArm.angle)>0);
 assert.equal(rig.restPose.leftUpperArm,rig.poseSegments.leftUpperArm.angle);
 assert.equal(rig.coordinateSpace,'pixels');
});
test('extracts all five finger chains from 21 hand landmarks',()=>{
 const a=api(),hand=Array.from({length:21},(_,i)=>({x:.3+i*.01,y:.4+i*.005,z:0}));
 const result=a.handData(hand,1000,500);
 assert.ok(result);assert.equal(Object.keys(result.fingers).length,5);
 assert.equal(result.fingers.index.segments.length,3);
 assert.equal(result.landmarks.length,21);
});
test('rejects invalid canvas dimensions and low-confidence joints',()=>{
 const a=api();assert.throws(()=>a.fromMediaPipe({width:0,height:100}),/width and height/);
 const pose=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}));
 const rig=a.fromMediaPipe({poseLandmarks:pose,width:100,height:100});
 assert.equal(rig.detected,false);assert.equal(rig.joints.root,null);
});
