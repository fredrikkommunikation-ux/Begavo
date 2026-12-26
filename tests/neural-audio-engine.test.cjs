const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../site/neural-audio-engine.js');
function node(){
 const param={value:0,setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}};
 return {gain:param,frequency:{value:0,setValueAtTime(){},linearRampToValueAtTime(){}},detune:{value:0},connect(){},disconnect(){},start(){this.started=true;},stop(){this.stopped=true;}};
}
test('creates an original harmonic cinematic score and starts/stops its voices',()=>{
 const context={currentTime:0,createGain:node,createBiquadFilter:node,createOscillator:node};
 const destination={};
 const score=window.BegavoAudioEngine.createCinematicScore(context,destination);
 assert.equal(window.BegavoAudioEngine.version,'1.1.0-cinematic-harmonic-score');
 score.start();
 assert.ok(score);
 score.stop();
});
test('rejects a missing audio destination',()=>{
 assert.throws(()=>window.BegavoAudioEngine.createCinematicScore({},null),/ljudutgång/);
});