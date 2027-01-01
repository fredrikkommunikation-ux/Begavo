/* BEGAVO sponsored placements – deliberately separate from ordinary ads. */
(() => {
"use strict";
const $=id=>document.getElementById(id);
const bucket="begavo-sponsor-images";
const kinds={partner:"Företagspartnerskap",advertising:"Reklamplats",sponsoring:"Sponsring och samarbete",international:"Internationellt partnerskap"};
const states={new:"Ny",reviewing:"Under behandling",free_approved:"Gratis godkänd",paid_offer:"Prisförslag sparat",declined:"Avslagen"};
let client,rerender,active=[],editing=null,applicationId=null,adminEpoch=0,admin=false,submitting=false,refreshing=false;
let browserId; try { browserId=sessionStorage.getItem("begavo-sponsor-session"); if(!browserId){browserId=crypto.randomUUID();sessionStorage.setItem("begavo-sponsor-session",browserId);} } catch {try{browserId=crypto.randomUUID();}catch{}}
const tracked=new Set();let observer,bannerId=null,bannerKey="",bannerPaused=false;
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const btn=(text,action,cls="bs-button")=>{const b=node("button",text,cls);b.type="button";b.addEventListener("click",action);return b};
const https=value=>{try {const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&u.hostname.includes(".")&&!u.hostname.endsWith(".local")&&!u.hostname.endsWith(".internal")&&!/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)?u.href:null}catch{return null}};
const imageUrl=path=>/^[0-9a-f-]{36}\.jpg$/.test(path||"")?client.storage.from(bucket).getPublicUrl(path).data.publicUrl:null;
function notice(id,message,isError=false){const e=$(id);if(e){e.textContent=message;e.classList.toggle("bs-error",isError)}}
function open(dialog){if(!dialog.open){dialog.showModal();}}
function close(dialog){if(dialog.open)dialog.close()}
function record(id,event){
 if(!client||!browserId)return;
 const key=id+":"+event+":"+new Date().toISOString().slice(0,10);
 if(tracked.has(key))return;tracked.add(key);
 client.rpc("begavo_sponsor_event",{p_campaign:id,p_event:event,p_browser:browserId}).then(({error})=>{if(error)tracked.delete(key)}).catch(()=>tracked.delete(key));
}
function makePlacement(c) {
 const url=https(c.link_url),image=imageUrl(c.image_path);if(!url||!image)return null;
 const card=node("aside",null,"bs-placement");card.dataset.sponsorId=c.id;
 const link=node("a",null,"bs-placement-link");link.href=url;link.target="_blank";link.rel="noopener noreferrer sponsored nofollow";link.addEventListener("click",()=>record(c.id,"click"));
 const img=node("img");img.src=image;img.alt=c.advertiser;img.loading="lazy";img.decoding="async";img.addEventListener("error",()=>{img.hidden=true});
 const details=node("div",null,"bs-placement-text");details.append(node("span","REKLAM","bs-placement-label"),node("strong",c.title||c.advertiser),node("span","Besök företaget ↗","bs-visit"));
 link.append(img,details);card.append(link);return card;
}
function renderBanner(advance=false){
 const host=$("bsBanner");if(!host||!client)return;
 const campaigns=active.filter(c=>(isOngoing(c.ends_at)||Date.parse(c.ends_at)>Date.now())&&https(c.link_url)&&imageUrl(c.image_path));
 if(!campaigns.length){if(observer)observer.disconnect();host.replaceChildren();host.hidden=true;bannerId=null;bannerKey="";return}
 let index=campaigns.findIndex(c=>c.id===bannerId);
 if(index<0)index=0;else if(advance&&campaigns.length>1)index=(index+1)%campaigns.length;
 const campaign=campaigns[index],key=JSON.stringify([campaign,campaigns.length,bannerPaused]);
 if(key===bannerKey&&!host.hidden)return;
 const card=makePlacement(campaign);if(!card)return;
 if(observer)observer.disconnect();
 host.replaceChildren(card);host.hidden=false;bannerId=campaign.id;bannerKey=key;
 if(campaigns.length>1){
  const control=btn(bannerPaused?"Starta":"Pausa",()=>{bannerPaused=!bannerPaused;renderBanner();$("bsBanner")?.querySelector(".bs-rotation")?.focus()},"bs-rotation");
  control.setAttribute("aria-label",bannerPaused?"Starta reklamväxling":"Pausa reklamväxling");host.append(control);
 }
 if("IntersectionObserver" in window){
  if(!observer)observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting&&entry.intersectionRatio>=.45){record(entry.target.dataset.sponsorId,"impression");observer.unobserve(entry.target)}},{threshold:.45});
  observer.observe(card);
 }
}
function renderPlacements(target){
 // The sponsor lives outside every listing grid. Clear any pre-existing legacy cards only.
 if(target)target.querySelectorAll(".bs-placement").forEach(e=>e.remove());
 renderBanner();
}
async function loadActive(){
 if(!client)return;
 try {const {data,error}=await client.rpc("begavo_sponsor_active");if(error)throw error;
   const next=Array.isArray(data)?data:[];if(JSON.stringify(next)!==JSON.stringify(active)){active=next;renderBanner();rerender?.()}
 } catch {if(active.length){active=[];renderBanner();rerender?.()}}
}
async function checkAdmin(){
 const version=++adminEpoch;
 if(!client)return false;
 try{
  const {data:{session}}=await client.auth.getSession();
  let allowed=false;
  if(session&&!session.user?.is_anonymous){const r=await client.rpc("begavo_is_admin");allowed=!r.error&&r.data===true}
  if(version!==adminEpoch)return false;
  admin=allowed;
  $("bsAdminBell").hidden=!allowed;$("bsAdminLink").hidden=!allowed;
  if(!allowed){close($("bsAdminDialog"));$("bsApplications").replaceChildren();$("bsCampaigns").replaceChildren();$("bsBadge").hidden=true;}
  else await updateBadge(version);
  return allowed;
 }catch {if(version===adminEpoch){admin=false;$("bsAdminBell").hidden=true;$("bsAdminLink").hidden=true;close($("bsAdminDialog"))}return false}
}
async function updateBadge(version=adminEpoch){
 if(!admin||!client)return;
 const {count,error}=await client.from("begavo_sponsor_applications").select("id",{count:"exact",head:true}).is("read_at",null);
 if(version!==adminEpoch||!admin)return;
 const badge=$("bsBadge");badge.hidden=!!error||!count;badge.textContent=count>99?"99+":String(count||0);
 $("bsAdminBell").setAttribute("aria-label",error?"Reklam och sponsring":count+" olästa partneransökningar");
}
const get=id=>$(id).value.trim();
$("bsApplyOpen").addEventListener("click",()=>{notice("bsApplyStatus","");open($("bsApplyDialog"))});
$("bsApplyClose").addEventListener("click",()=>close($("bsApplyDialog")));
$("bsApplyForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!client||submitting)return;submitting=true;$("bsApplySend").disabled=true;
 notice("bsApplyStatus","Skickar ansökan…");
 try{
 const website=get("bsWebsite");if(website&&!https(website))throw new Error("Ange en giltig webbadress som börjar med https://.");
 const {data,error}=await client.rpc("begavo_sponsor_apply",{p_company:get("bsCompany"),p_contact:get("bsContact"),p_email:get("bsEmail"),p_website:website,p_kind:get("bsKind"),p_budget:get("bsBudget"),p_message:get("bsMessage"),p_trap:get("bsTrap")});
 if(error||!data)throw new Error(error?.message?.startsWith("För många")?error.message:"Ansökan kunde inte skickas. Kontrollera uppgifterna och försök igen.");
 e.target.reset();notice("bsApplyStatus","Tack! Din ansökan är sparad. BEGAVO återkommer till dig. Ingen betalning har gjorts.");updateBadge();
 }catch(err){notice("bsApplyStatus",err.message||"Något gick fel. Försök igen.",true)}
 finally{submitting=false;$("bsApplySend").disabled=false}
});
function money(v){return Number(v).toLocaleString("sv-SE",{style:"currency",currency:"SEK"})}
function isOngoing(value){return value==="infinity";}
function endControls(){const unlimited=$("bsUnlimited").checked;$("bsEnd").disabled=unlimited;$("bsEnd").required=!unlimited;}
$("bsUnlimited").addEventListener("change",endControls);
function dateLocal(date){const d=new Date(date);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function timeText(v){return new Date(v).toLocaleString("sv-SE")}
function paymentControls(){
 const paid=get("bsPricing")==="paid";
 $("bsPaidFields").hidden=!paid;$("bsPrice").required=paid;
 $("bsSave").textContent=paid?"Spara reklam":"Spara / publicera gratis";
}
function resetEditor(c=null,app=null,price=null){
 editing=c;applicationId=c?.application_id||app?.id||null;
 $("bsCampaignForm").reset();$("bsEditorTitle").textContent=c?"Redigera reklam":"Skapa reklam";
 $("bsAdvertiser").value=c?.advertiser||app?.company||"";$("bsTitle").value=c?.title||"";$("bsDescription").value=c?.description||"";$("bsLink").value=c?.link_url||app?.website||"";
 $("bsPricing").value=c?.pricing||(price?"paid":"free");$("bsPrice").value=c?.price_sek||price||"";$("bsPaid").checked=c?.payment_status==="confirmed";
 $("bsState").value=c?.state||(price?"draft":"active");$("bsStart").value=dateLocal(c?.starts_at||Date.now());$("bsUnlimited").checked=!c||isOngoing(c.ends_at);$("bsEnd").value=dateLocal(c&&!isOngoing(c.ends_at)?c.ends_at:Date.now()+7*86400000);endControls();
 $("bsImage").required=!c;const img=$("bsImagePreview");img.hidden=!c;if(c)img.src=imageUrl(c.image_path)||"";else img.removeAttribute("src");
 paymentControls();notice("bsCampaignStatus","");$("bsEditorTitle").scrollIntoView({block:"start",behavior:"smooth"});
}
$("bsPricing").addEventListener("change",paymentControls);
$("bsNewCampaign").addEventListener("click",()=>resetEditor());
$("bsImage").addEventListener("change",()=>{const file=$("bsImage").files[0];if(!file)return;const img=$("bsImagePreview"),url=URL.createObjectURL(file);img.onload=()=>URL.revokeObjectURL(url);img.onerror=()=>URL.revokeObjectURL(url);img.src=url;img.hidden=false});
async function jpeg(file){
 if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024)throw new Error("Välj JPG, PNG eller WebP, högst 12 MB.");
 const url=URL.createObjectURL(file);const img=new Image();
 try{
 await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error("Bilden kunde inte läsas."));img.src=url});
 if(!img.naturalWidth||!img.naturalHeight)throw new Error("Ogiltig bild.");
 const factor=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*factor));canvas.height=Math.max(1,Math.round(img.naturalHeight*factor));
 const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.85));if(!blob||blob.size>3145728)throw new Error("Bilden är för stor.");return blob;
 }finally{URL.revokeObjectURL(url)}
}
const assertResult=r=>{if(r.error)throw r.error;return r.data};
$("bsCampaignForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!admin||!client)return;const b=$("bsSave");if(b.disabled)return;b.disabled=true;notice("bsCampaignStatus","Sparar reklam…");
 let uploaded=null;
 try{
  const link=https(get("bsLink"));if(!link)throw new Error("Ange en giltig https-länk.");
  const start=new Date(get("bsStart")),unlimited=$("bsUnlimited").checked,end=unlimited?null:new Date(get("bsEnd"));if(!Number.isFinite(+start)||(!unlimited&&(!Number.isFinite(+end)||end<=start)))throw new Error("Slutdatum måste vara efter startdatum.");
  const pricing=get("bsPricing"),paid=pricing==="paid",price=paid?Number(get("bsPrice")):0,payment_status=paid?($("bsPaid").checked?"confirmed":"awaiting"):"not_required",state=get("bsState");
  if(paid&&(!Number.isFinite(price)||price<=0))throw new Error("Ange ett pris större än noll.");
  if(state==="active"&&paid&&payment_status!=="confirmed")throw new Error("Betald reklam kan publiceras först när du markerat betalningen som mottagen. Välj annars utkast.");
  let path=editing?.image_path;const file=$("bsImage").files[0];
  if(file){const blob=await jpeg(file);path=crypto.randomUUID()+".jpg";const res=await client.storage.from(bucket).upload(path,blob,{contentType:"image/jpeg",upsert:false});assertResult(res);uploaded=path}
  if(!path)throw new Error("Välj en reklambild.");
  const payload={application_id:applicationId,advertiser:get("bsAdvertiser"),title:get("bsTitle"),description:get("bsDescription"),link_url:link,image_path:path,pricing,price_sek:price,payment_status,state,starts_at:start.toISOString(),ends_at:unlimited?"infinity":end.toISOString()};
  if(editing)assertResult(await client.from("begavo_sponsor_campaigns").update(payload).eq("id",editing.id).select("id").single());
  else assertResult(await client.from("begavo_sponsor_campaigns").insert(payload).select("id").single());
  const old=editing?.image_path;uploaded=null;if(old&&old!==path)await client.storage.from(bucket).remove([old]);
  resetEditor();notice("bsCampaignStatus",state==="active"?"Reklamen är sparad och publicerad enligt dina inställningar.":"Reklamen är sparad.");
  await Promise.all([loadActive(),loadAdmin()]);
 }catch(err){if(uploaded)await client.storage.from(bucket).remove([uploaded]).catch(()=>{});notice("bsCampaignStatus",err.message||"Kunde inte spara reklamen.",true)}
 finally{b.disabled=false}
});
async function updateApplication(a,state,offer=null){
 const payload={state,offer_sek:offer,read_at:a.read_at||new Date().toISOString()};
 assertResult(await client.from("begavo_sponsor_applications").update(payload).eq("id",a.id).select("id").single());
}
function applicationRow(a){
 const item=node("article",null,"bs-admin-card");const title=node("strong",a.company+" · "+kinds[a.kind]);item.append(title,node("p",(a.read_at?"":"NY · ")+states[a.state]+" · "+timeText(a.created_at),"bs-muted"));
 const details=node("details");details.append(node("summary","Visa ansökan"));const content=node("div",null,"bs-app-details");
 content.append(node("p",a.contact_name+" · "+a.email),node("p",a.message));if(a.website){const u=https(a.website);if(u){const l=node("a",u);l.href=u;l.target="_blank";l.rel="noopener noreferrer";content.append(l)}}
 if(a.budget)content.append(node("p","Budget: "+a.budget));if(a.offer_sek)content.append(node("p","Prisförslag: "+money(a.offer_sek)));
 content.append(node("p",a.email_error?"E-postnotisen kunde inte köas.":a.email_request_id?"Mejl: begäran skickad till e-posttjänsten.":"Mejlstatus ej tillgänglig.","bs-muted"));
 const actions=node("div",null,"bs-actions");
 const action=fn=>async()=>{try{await fn();await Promise.all([loadAdmin(),updateBadge()])}catch(err){notice("bsAdminStatus",err.message||"Åtgärden misslyckades.",true)}};
 const offer=node("input");offer.type="number";offer.min="0.01";offer.step="0.01";offer.placeholder="Pris i kr";offer.setAttribute("aria-label","Prisförslag i kronor");if(a.offer_sek)offer.value=a.offer_sek;
 actions.append(btn("Godkänn gratis",action(async()=>{await updateApplication(a,"free_approved");resetEditor(null,a)})),
 offer,btn("Spara prisförslag",action(async()=>{const p=Number(offer.value);if(!(p>0))throw new Error("Ange ett pris större än noll.");await updateApplication(a,"paid_offer",p);resetEditor(null,a,p)})),
 btn("Avslå",action(()=>updateApplication(a,"declined"))));
 const mail=node("a","Kontakta företaget","bs-button");mail.href="mailto:"+encodeURIComponent(a.email)+"?subject="+encodeURIComponent("BEGAVO – Partnerskap & annonsering");actions.append(mail);
 if(!a.read_at)actions.append(btn("Markera som läst",action(()=>updateApplication(a,a.state==="new"?"reviewing":a.state,a.offer_sek))));
 content.append(actions);details.append(content);item.append(details);return item;
}
function campaignRow(c,stats){
 const item=node("article",null,"bs-admin-card"),s=stats.find(x=>x.campaign_id===c.id)||{};
 const running=c.state==="active"&&Date.parse(c.starts_at)<=Date.now()&&(isOngoing(c.ends_at)||Date.parse(c.ends_at)>Date.now());
 item.append(node("strong",c.title+" · "+c.advertiser),node("p",(running?"Visas nu":c.state==="active"?"Schemalagd / avslutad":c.state==="paused"?"Pausad":"Utkast")+" · "+(c.pricing==="free"?"Gratis":money(c.price_sek)+" · "+(c.payment_status==="confirmed"?"Betalning markerad mottagen":"Väntar på betalning")),"bs-muted"),node("p",timeText(c.starts_at)+" – "+(isOngoing(c.ends_at)?"Tills vidare":timeText(c.ends_at))),node("p","Visningar: "+(s.impressions||0)+" · Klick: "+(s.clicks||0)));
 const controls=node("div",null,"bs-actions");
 controls.append(btn("Redigera",()=>resetEditor(c)),btn(c.state==="active"?"Pausa":"Aktivera",async()=>{
  try{if(c.pricing==="paid"&&c.payment_status!=="confirmed"&&c.state!=="active")throw new Error("Markera mottagen betalning via Redigera först.");
  assertResult(await client.from("begavo_sponsor_campaigns").update({state:c.state==="active"?"paused":"active"}).eq("id",c.id).select("id").single());await Promise.all([loadAdmin(),loadActive()]);}catch(err){notice("bsAdminStatus",err.message,true)}
 }),btn("Ta bort",async()=>{
  if(!confirm("Ta bort reklamen permanent?"))return;
  try{assertResult(await client.from("begavo_sponsor_campaigns").delete().eq("id",c.id).select("id").single());await client.storage.from(bucket).remove([c.image_path]);await Promise.all([loadAdmin(),loadActive()]);}catch(err){notice("bsAdminStatus",err.message,true)}
 }));
 item.append(controls);return item;
}
async function loadAdmin(){
 if(!admin||!client||refreshing)return;refreshing=true;const version=adminEpoch;
 notice("bsAdminStatus","Hämtar reklam och ansökningar…");
 try{
 const [apps,campaigns,stats]=await Promise.all([client.from("begavo_sponsor_applications").select("*").order("created_at",{ascending:false}).limit(150),client.from("begavo_sponsor_campaigns").select("*").order("created_at",{ascending:false}).limit(150),client.rpc("begavo_sponsor_stats")]);
 if(!admin||version!==adminEpoch)return;
 const a=assertResult(apps)||[],c=assertResult(campaigns)||[],s=assertResult(stats)||[];
 $("bsApplications").replaceChildren(...(a.length?a.map(applicationRow):[node("p","Inga ansökningar ännu.")]));
 $("bsCampaigns").replaceChildren(...(c.length?c.map(x=>campaignRow(x,s)):[node("p","Ingen reklam ännu. Skapa en kampanj ovan.")]));
 notice("bsAdminStatus","");await updateBadge(version);
 }catch(err){if(version===adminEpoch)notice("bsAdminStatus","Kunde inte ladda: "+(err.message||"försök igen"),true)}
 finally{refreshing=false}
}
async function openAdmin(){if(!await checkAdmin())return;open($("bsAdminDialog"));resetEditor();await loadAdmin()}
$("bsAdminBell").addEventListener("click",openAdmin);$("bsAdminLink").addEventListener("click",openAdmin);
$("bsAdminClose").addEventListener("click",()=>close($("bsAdminDialog")));$("bsAdminRefresh").addEventListener("click",loadAdmin);
function attach(c,render){if(client)return;client=c;rerender=render;loadActive();checkAdmin();c.auth.onAuthStateChange(()=>{++adminEpoch;admin=false;$("bsAdminBell").hidden=true;$("bsAdminLink").hidden=true;close($("bsAdminDialog"));setTimeout(checkAdmin,0)});setInterval(()=>{if(!document.hidden){loadActive();if(admin)updateBadge()}},45000);setInterval(()=>{const host=$("bsBanner");if(!document.hidden&&!bannerPaused&&host&&!host.matches(":hover")&&!host.contains(document.activeElement))renderBanner(true);},10000);document.addEventListener("visibilitychange",()=>{if(!document.hidden){loadActive();checkAdmin()}})}
window.BEGAVOSponsors={attach,render:renderPlacements};
})();