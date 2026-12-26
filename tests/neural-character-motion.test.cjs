'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('site/neural-character-motion.js','utf8');
test('exports free articulated rig API',()=>{
 const sandbox={window:{}};vm.runInNewContext(source,sandbox);
 const api=sandbox.window.BegavoCharacterMotion;
 assert.equal(api.version,'0.1.0-free-rig');
 assert.equal(typeof api.drawRig,'function');
});
test('maps action verbs to distinct body motion tracks',()=>{
 const sandbox={window:{}};vm.runInNewContext(source,sandbox);
 const api=sandbox.window.BegavoCharacterMotion;
 assert.equal(api.modeFor('En person springer genom öknen'),'run');
 assert.equal(api.modeFor('personen vinkar'),'wave');
 assert.equal(api.modeFor('personen pekar'),'point');
 assert.equal(api.modeFor('personen greppar ratten'),'grip');
 const run=api.sample('run',0.4),idle=api.sample('idle',0.4);
 assert.ok(Math.abs(run.leftArm.rotation)>Math.abs(idle.leftArm.rotation));
 assert.ok(run.fingers.curl>=0);
});
test('draws available separated body and finger layers with balanced canvas state',()=>{
 const sandbox={window:{}};vm.runInNewContext(source,sandbox);
 let saves=0,restores=0,draws=0;
 const ctx={save(){saves++},restore(){restores++},translate(){},rotate(){},drawImage(){draws++}};
 const image={width:20,height:30};
 const parts={torso:{image},head:{image},leftHand:{image},leftFingers:{image},rightHand:{image},rightFingers:{image}};
 const joints={root:{x:50,y:50},neck:{x:50,y:20},leftWrist:{x:30,y:50},leftFingers:{x:25,y:55},rightWrist:{x:70,y:50},rightFingers:{x:75,y:55}};
 assert.equal(sandbox.window.BegavoCharacterMotion.drawRig(ctx,{parts,joints},'wave',0.5),true);
 assert.ok(draws>=6);assert.equal(saves,restores);
});

test('samples actor-specific body, face, hand and gaze directions',()=>{const sandbox={window:{}};vm.runInNewContext(source,sandbox);const rig=sandbox.window.BegavoCharacterMotion;const track={action:'går',handAction:'vinkar',facialExpression:'brett leende',bodyLanguage:'axlarna skakar',gaze:'mot kameran',intensity:.8};const motion=rig.sample(track,1);assert.equal(motion.mode,'wave');assert.equal(motion.handAction,'vinkar');assert.equal(motion.facialExpression,'brett leende');assert.equal(motion.gaze,'mot kameran');assert.equal(motion.intensity,.8);});
