const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('site/neural-local-video-engine.js','utf8');
function load(navigator={}){const window={};const context={window,navigator,fetch:async()=>({ok:false,status:404,json:async()=>({})}),AbortController,setTimeout,clearTimeout,URL,TypeError,Error,String,Number,Object,RegExp};vm.runInNewContext(source,context);return window.BegavoLocalVideoEngine;}
test('exposes local-only inference bridge and detects missing companion',async()=>{const e=load({gpu:{},deviceMemory:8,hardwareConcurrency:8});assert.equal(e.version,'0.1.0-local-bridge');const s=await e.inspect();assert.equal(s.inferenceLocation,'this-device-only');assert.equal(s.webgpuAvailable,true);assert.equal(s.companionAvailable,false);assert.equal(s.canGenerate,false);});
test('blocks explicit sexual prompts before contacting local model',async()=>{let calls=0;const window={};const context={window,navigator:{},fetch:async()=>{calls++;return {ok:true,json:async()=>({jobId:'12345678-1234-1234-1234-123456789012'})};},AbortController,setTimeout,clearTimeout,URL,TypeError,Error,String,Number,Object,RegExp};vm.runInNewContext(source,context);await assert.rejects(()=>window.BegavoLocalVideoEngine.createJob('Skapa pornografi'),/skapar inte/);assert.equal(calls,0);});
test('refuses empty prompts',async()=>{const e=load({});await assert.rejects(()=>e.createJob('  '),/Beskriv filmen/);});
test('validates job IDs before polling or downloading',async()=>{const e=load({});await assert.rejects(()=>e.getJob('../etc/passwd'),/Ogiltigt jobb-ID/);await assert.rejects(()=>e.getVideo('x'),/Ogiltigt jobb-ID/);});

test('sends every director shot to the local companion',async()=>{let body=null;const window={};const context={window,navigator:{},fetch:async(url,options)=>{body=JSON.parse(options.body);return {ok:true,json:async()=>({jobId:'12345678-1234-1234-1234-123456789012'})};},AbortController,setTimeout,clearTimeout,URL,TypeError,Error,String,Number,Object,RegExp};vm.runInNewContext(source,context);await window.BegavoLocalVideoEngine.createJob('first shot',{shots:[{label:'one',prompt:'first shot'},{label:'two',prompt:'second shot'}]});assert.equal(body.shots.length,2);assert.equal(body.shots[1].prompt,'second shot');});
