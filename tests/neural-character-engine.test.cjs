'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('site/neural-character-engine.js','utf8');
function makeContext(){
 const noop=()=>{};
 const gradient={addColorStop:noop};
 const ctx={canvas:{width:540,height:960},save:noop,restore:noop,translate:noop,rotate:noop,beginPath:noop,moveTo:noop,lineTo:noop,quadraticCurveTo:noop,closePath:noop,fill:noop,stroke:noop,arc:noop,ellipse:noop,roundRect:noop,
 createLinearGradient:()=>gradient,createRadialGradient:()=>gradient};
 return ctx;
}
function engine(){const sandbox={window:{}};vm.runInNewContext(source,sandbox);return sandbox.window.BegavoCharacterEngine;}
test('exports free local character engine with action mapping',()=>{
 const e=engine();assert.equal(e.version,'1.0.0-free-procedural');
 assert.equal(e.modeFor({action:'En säljare springer genom öknen'}),'run');
 assert.equal(e.modeFor({action:'personen vinkar'}),'wave');
 assert.equal(e.modeFor({action:'personen pekar'}),'point');
 assert.equal(e.modeFor({action:'personen greppar ratten'}),'grip');
});
test('recognizes person-directed scenes and ignores non-person scenes',()=>{
 const e=engine();assert.equal(e.hasPerson({action:'En bil kör över bron'}),false);
 assert.equal(e.hasPerson({action:'En försäljare springer mot bilen'}),true);
});
test('renders a complete articulated figure with independently animated fingers',()=>{
 const e=engine(),ctx=makeContext();
 const result=e.draw(ctx,{action:'En person vinkar med handen'},.4,{width:540,height:960});
 assert.equal(result.animated,true);assert.equal(result.mode,'wave');assert.equal(result.fingers,10);
 assert.equal(e.draw(ctx,{action:'En bil kör snabbt'},.4,{width:540,height:960}),false);
});
