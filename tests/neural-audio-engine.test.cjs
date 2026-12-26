const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../site/neural-audio-engine.js');
function node() {
 const params={value:0,setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}};
 return {gain:params,frequency:{value:0,setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){},start(){this.started=true;},stop(){this.stopped=true;}};
}
test('creates a local cinematic score and starts/stops its voices',()=>{
 const context={currentTime:0,createGain:node,createBiquadFilter:node,createOscillator:node};
 const destination={};
 const score=window.BegavoAudioEngine.createCinematicScore(context,destination);
 assert.equal(window.BegavoAudioEngine.version,'1.0.0-local-score');
 score.start();
 assert.equal(score!==null,true);
 score.stop();
});
