/* BEGAVO Local Video Engine bridge.
 * Talks only to a loopback companion process. No hosted inference fallback.
 */
(() => {
 'use strict';
 const BASE='http://127.0.0.1:8765';
 const TIMEOUT_MS=1800;
 const blocked=/\b(porn|pornografi|pornografisk|xxx|hardcore|explicit sex|sexuellt explicit|naken|nakenhet|nude|nudity|erotisk|erotik|sexscen|sexuell handling|blowjob|oral sex|genital|penis|vagina|masturbat|orgasm|fetish|fetisch)\b/i;
 const clampText=value=>String(value||'').trim().slice(0,1600);
 const normalizeShots=shots=>Array.isArray(shots)?shots.slice(0,8).map((shot,index)=>({label:String(shot?.label||'Sekvens '+(index+1)).slice(0,80),prompt:clampText(shot?.prompt)})):null;
 async function request(path,options={}){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),options.timeout||TIMEOUT_MS);
  try{return await fetch(BASE+path,{...options,signal:controller.signal,mode:'cors',credentials:'omit',cache:'no-store',headers:{...(options.headers||{})}});}
  finally{clearTimeout(timer);}
 }
 async function inspect(){
  const nav=typeof navigator!=='undefined'?navigator:{};
  const base={version:'0.1.0-local-bridge',inferenceLocation:'this-device-only',webgpuAvailable:!!nav.gpu,deviceMemoryGiB:Number.isFinite(nav.deviceMemory)?nav.deviceMemory:null,hardwareConcurrency:Number(nav.hardwareConcurrency)||null,companionAvailable:false,modelReady:false,safetyScannerReady:false,canGenerate:false,reason:'Lokal motor är inte ansluten.'};
  try{const response=await request('/health');if(!response.ok)throw new Error('Local companion returned '+response.status);const health=await response.json();return Object.freeze({...base,...health,companionAvailable:true,canGenerate:health.canGenerate===true});}
  catch(error){return Object.freeze({...base,reason:error?.name==='AbortError'?'Den lokala motorn svarade inte i tid.':'Ingen lokal videomotor hittades på den här enheten.'});}
 }
 async function createJob(prompt,options={}){
  const text=clampText(prompt);
  if(!text)throw new TypeError('Beskriv filmen först.');
  if(blocked.test(text))throw new Error('BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll.');
  const response=await request('/v1/jobs',{method:'POST',timeout:15000,headers:{'content-type':'application/json'},body:JSON.stringify({prompt:text,shots:normalizeShots(options.shots),seed:Number.isInteger(options.seed)?options.seed:-1})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'Den lokala videomotorn kunde inte starta.');
  if(!data.jobId)throw new Error('Den lokala motorn returnerade inget jobb-ID.');
  return data;
 }
 async function getJob(jobId){
  if(!/^[a-f0-9-]{20,64}$/i.test(String(jobId)))throw new TypeError('Ogiltigt jobb-ID.');
  const response=await request('/v1/jobs/'+encodeURIComponent(jobId),{timeout:10000});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'Kunde inte läsa jobbstatus.');
  return data;
 }
 async function getVideo(jobId){
  if(!/^[a-f0-9-]{20,64}$/i.test(String(jobId)))throw new TypeError('Ogiltigt jobb-ID.');
  const response=await request('/v1/jobs/'+encodeURIComponent(jobId)+'/video',{timeout:30000});
  if(!response.ok)throw new Error('Filmen är inte färdig eller har inte godkänts av säkerhetskontrollen.');
  return await response.blob();
 }
 window.BegavoLocalVideoEngine=Object.freeze({version:'0.1.0-local-bridge',inspect,createJob,getJob,getVideo});
 const statusEl=typeof document!=='undefined'?document.getElementById('localEngineStatus'):null;
 if(statusEl)inspect().then(state=>{
  if(state.canGenerate)statusEl.textContent='Lokal AI-videomotor redo: '+state.model+'. Generering sker på din egen dator.';
  else if(state.companionAvailable)statusEl.textContent='Lokal motor hittad men inte redo: '+(state.reason||'kontrollera modell och säkerhet.');
  else statusEl.textContent='Lokal AI-motor är ännu inte installerad på den här enheten. Ingen extern videotjänst används.';
 }).catch(()=>{if(statusEl)statusEl.textContent='Lokal AI-motor kunde inte kontrolleras.';});
})();