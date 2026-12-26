const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('site/neural-film-compositor.js','utf8');
function load(providedWindow){const window=providedWindow||{MediaRecorder:function(){}};if(window.MediaRecorder)window.MediaRecorder.isTypeSupported=()=>true;const document={createElement(){return {getContext(){return {};}};}};const sandbox={window,document,Blob,Number,String,Math,TypeError,Error,Object,Array,URL};vm.runInNewContext(source,sandbox);return window.BegavoFilmCompositor;}
test('normalizes variable-length real video sequences and durations',()=>{const api=load();const clips=api.normalizeClips([{src:'https://cdn.example/one.mp4',title:'Opening',durationSeconds:6,transition:'fade'},{url:'https://cdn.example/two.mp4',duration:9}]);assert.equal(clips.length,2);assert.equal(clips[0].durationSeconds,6);assert.equal(clips[0].transition,'fade');assert.equal(clips[1].durationSeconds,9);});
test('rejects empty or excessive film sequence lists',()=>{const api=load();assert.throws(()=>api.normalizeClips([]),/between 1 and 24/);assert.throws(()=>api.normalizeClips(Array.from({length:25},()=>({src:'https://cdn.example/a.mp4'}))),/between 1 and 24/);});
test('refuses to render when browser media recording is unavailable',async()=>{const api=load({});await assert.rejects(api.compose([{src:'https://cdn.example/clip.mp4',durationSeconds:3}]),/Browser video recording/);});
