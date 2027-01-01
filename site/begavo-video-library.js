// BEGAVO Video: exact approved image-category layout; category and subcategory images open directly beneath each other.
(() => {
 if (new URLSearchParams(location.search).has("id") || !window.supabase) return;
 const CATS=window.BEGAVO_VIDEO_CATEGORIES||[];
 const LABEL=window.BEGAVO_VIDEO_CATEGORY_LABEL||(x=>x||"Okategoriserad");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const title=document.getElementById("title"); if(!title||!CATS.length)return;
 const art={
 "Fordon":"photo-1492144534655-ae79c964c9d7","Boende och fastigheter":"photo-1600585154340-be6161a56a0c",
 "Produkter och prylar":"photo-1494438639946-1ebd1d20bf85","Jobb och företag":"photo-1497366754035-f200968a6e72",
 "Musik och artister":"photo-1506157786151-b8491531f063","Film och underhållning":"photo-1485846234645-a62644f84728",
 "Sport och fritid":"photo-1461896836934-ffe607ba8211","Flyg, båtar och resor":"photo-1567899378494-47b22a2ae96a",
 "Reklam och marknadsföring":"photo-1497366811353-6870744d04b2","Övrigt":"photo-1490312278390-ab64016e0aa9"
 };
 const sport="photo-1461896836934-ffe607ba8211";
 const subImages=[
 ["Bil","photo-1492144534655-ae79c964c9d7"],["Motorcykel","photo-1558981806-ec527fa84c39"],["Moped","photo-1558981403-c5f9899a28bc"],
 ["Båt","photo-1567899378494-47b22a2ae96a"],["Yacht","photo-1567899378494-47b22a2ae96a"],["Flyg","photo-1436491865332-7a61a109cc05"],
 ["Helikopter","photo-1474302770737-173ee21bab63"],["Hus","photo-1600585154340-be6161a56a0c"],["Lägenhet","photo-1600210492486-724fe5c67fb0"],
 ["Hotell","photo-1566073771259-6a8506099945"],["Öar","photo-1500375592092-40eb2168fd21"],["Renovering","photo-1503387762-592deb58ef4e"],
 ["Elektronik","photo-1519389950473-47ba0277781c"],["Verktyg","photo-1581244277943-fe4a9c777189"],["Kläder","photo-1483985988355-763728e1935b"],
 ["Hem","photo-1600210492486-724fe5c67fb0"],["Fritid","photo-1478131143081-80f7f84ca84d"],["Barn","photo-1503919005314-30d93d07d823"],
 ["Talanger","photo-1506157786151-b8491531f063"],["Live","photo-1501386761578-eac5c94b800a"],["Musikvideo","photo-1516280440614-37939bbacd81"],
 ["DJ","photo-1571266028243-d220c9c3b9c9"],["Dans","photo-1508700115892-45ecd05ae2ad"],["Extremsport","photo-1522163182402-834f871fd851"],
 ["Adrenalin","photo-1531415074968-036ba1b575da"],["Motorsport","photo-1503736334956-4c8f8e92946d"],["Träning","photo-1517836357463-d25dfeac3438"],
 ["Friluftsliv","photo-1478131143081-80f7f84ca84d"],["Sport","photo-1461896836934-ffe607ba8211"]
 ];
 const photoFor=(label,parent,index)=>{
  const found=subImages.find(([k])=>label.toLowerCase().includes(k.toLowerCase()));
  if(found)return found[1];
  if(parent==="Sport och fritid")return sport;
  const parentPhoto=art[parent]||"photo-1490312278390-ab64016e0aa9";
  return parentPhoto;
 };
 const root=document.createElement("section");root.id="begavo-video-library-enhanced";root.style.cssText="margin-top:22px";
 root.innerHTML=`
 <style>
 #begavo-video-library-enhanced{--gold:#e8bd68;color:#f5f6f7}
 #begavo-video-library-enhanced .bv-intro{color:#b7c1ce;margin:0 0 15px;line-height:1.5}
 #begavo-video-library-enhanced .bv-categories{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px;align-items:start}
 #begavo-video-library-enhanced .bv-group{display:grid;gap:8px;min-width:0}
 #begavo-video-library-enhanced .bv-group.is-expanded{grid-column:1/-1}
 #begavo-video-library-enhanced .bv-cat{position:relative;overflow:hidden;isolation:isolate;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;gap:5px;width:100%;min-height:145px;padding:14px;border:1px solid rgba(255,255,255,.35);border-radius:16px;background-size:cover;background-position:center;color:#fff;text-align:left;cursor:pointer;box-shadow:inset 0 -70px 45px -20px #000c,0 8px 22px #0006;font:inherit}
 #begavo-video-library-enhanced .bv-cat strong{font-size:clamp(18px,3vw,23px);font-weight:950;text-shadow:0 2px 8px #000}
 #begavo-video-library-enhanced .bv-cat small{font-size:11px;color:#ffe8b7;font-weight:800}
 #begavo-video-library-enhanced .bv-cat:after{content:"⌄";position:absolute;right:12px;top:12px;width:29px;height:29px;display:grid;place-items:center;border:2px solid var(--gold);border-radius:50%;background:#05080dcc;color:var(--gold);font-size:20px}
 #begavo-video-library-enhanced .bv-group.is-expanded .bv-cat{border-color:#f1c979;box-shadow:0 0 0 2px #e8bd6855,inset 0 -70px 45px -20px #000c}
 #begavo-video-library-enhanced .bv-subs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 #begavo-video-library-enhanced .bv-sub{position:relative;overflow:hidden;isolation:isolate;display:flex;align-items:flex-end;min-height:86px;padding:8px;border:1px solid rgba(232,189,104,.75);border-radius:10px;background-size:cover;background-position:center;color:#fff;text-align:left;font-size:12px;font-weight:850;text-shadow:0 2px 5px #000;cursor:pointer;box-shadow:inset 0 -40px 28px -10px #000d}
 #begavo-video-library-enhanced .bv-sub:before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,transparent 30%,#000b)}
 #begavo-video-library-enhanced .bv-sub[aria-pressed=true]{outline:2px solid #ffe2a0}
 #begavo-video-library-enhanced .bv-video-heading{grid-column:1/-1;margin:20px 0 0;font-size:18px}
 #begavo-video-library-enhanced .bv-grid{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
 #begavo-video-library-enhanced .bv-card{display:block;overflow:hidden;text-decoration:none;color:#f3f5f7;background:#151e29;border:1px solid #2b3949;border-radius:14px}
 #begavo-video-library-enhanced .bv-card video{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:#000}
 #begavo-video-library-enhanced .bv-info{display:block;padding:13px}
 #begavo-video-library-enhanced .bv-meta{display:block;color:#e4c27e;margin-top:7px;font-size:12px}
 #begavo-video-library-enhanced .bv-date{display:block;color:#aeb9c6;margin-top:6px;font-size:12px}
 #begavo-video-library-enhanced .bv-empty{grid-column:1/-1;color:#aeb9c6;padding:14px 0}
 @media(min-width:760px){#begavo-video-library-enhanced .bv-categories{grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}#begavo-video-library-enhanced .bv-group.is-expanded .bv-subs{grid-template-columns:repeat(4,minmax(0,1fr))}#begavo-video-library-enhanced .bv-cat{min-height:180px}#begavo-video-library-enhanced .bv-sub{min-height:110px;font-size:14px}}
 </style>
 <p class="bv-intro">Utforska BEGAVO Video – välj en bildkategori och hitta videor i dess underkategorier.</p>
 <div class="bv-categories" id="bvCategories" aria-label="Videokategorier"></div>
 <h2 class="bv-video-heading">Videor</h2><div class="bv-grid" id="bvVideoGrid" aria-live="polite"></div>`;
 title.after(root);
 const old=document.getElementById("videoLibrary");if(old)old.hidden=true;
 const categoryBox=root.querySelector("#bvCategories"),grid=root.querySelector("#bvVideoGrid");
 let selected="",selectedSub="",videos=[];
 const client=window.supabase.createClient("https://sgbtdwfiijfwfykolobn.supabase.co","sb_publishable_kHISVDpH3EF0Eiv-V4AdCw_TB_8zdHl");
 function renderCategories(){
  categoryBox.innerHTML="";
  CATS.forEach(([name,children],index)=>{
   const group=document.createElement("section");group.className="bv-group"+(selected===name?" is-expanded":"");
   const key=name==="Sport och fritid"?sport:(art[name]||"photo-1490312278390-ab64016e0aa9");
   const hero=document.createElement("button");hero.type="button";hero.className="bv-cat";
   hero.style.backgroundImage="linear-gradient(180deg,rgba(0,0,0,.04),rgba(0,0,0,.88)),url('https://images.unsplash.com/"+key+"?auto=format&fit=crop&w=1000&q=85')";
   hero.innerHTML="<strong>"+esc(name==="Produkter och prylar"?"PRYLAR":name==="Boende och fastigheter"?"BOENDE":name==="Jobb och företag"?"JOBB":name.toUpperCase())+"</strong><small>Visa underkategorier</small>";
   hero.setAttribute("aria-expanded",String(selected===name));
   hero.addEventListener("click",()=>{selected=selected===name?"":name;selectedSub="";renderCategories();renderVideos();});
   group.append(hero);
   if(selected===name){
    const subs=document.createElement("div");subs.className="bv-subs";
    children.forEach((sub,i)=>{
     const b=document.createElement("button");b.type="button";b.className="bv-sub";b.textContent=sub;
     const photo=photoFor(sub,name,i);
     b.style.backgroundImage="linear-gradient(180deg,rgba(0,0,0,.02),rgba(0,0,0,.88)),url('https://images.unsplash.com/"+photo+"?auto=format&fit=crop&w=600&q=80')";
     b.setAttribute("aria-pressed",String(selectedSub===sub));
     b.addEventListener("click",()=>{selectedSub=selectedSub===sub?"":sub;renderCategories();renderVideos();});
     subs.append(b);
    });
    group.append(subs);
   }
   categoryBox.append(group);
  });
 }
 function renderVideos(){
  const list=videos.filter(v=>(!selected||LABEL(v.category)===selected)&&(!selectedSub||v.subcategory===selectedSub));
  if(!list.length){grid.innerHTML='<p class="bv-empty">Inga publicerade videor i det här urvalet ännu.</p>';return;}
  grid.innerHTML=list.map(v=>{
   const url=client.storage.from("begavo-videos").getPublicUrl(v.video_path).data.publicUrl;
   return '<a class="bv-card" href="/video.html?id='+encodeURIComponent(v.id)+'"><video src="'+esc(url)+'" muted playsinline preload="metadata"></video><span class="bv-info"><strong>'+esc(v.title||"Video från BEGAVO")+'</strong><small class="bv-meta">'+esc(LABEL(v.category))+(v.subcategory?' · '+esc(v.subcategory):'')+'</small><small class="bv-date">'+new Date(v.created_at).toLocaleDateString("sv-SE")+'</small></span></a>';
  }).join("");
 }
 renderCategories();
 client.from("begavo_videos").select("id,title,video_path,created_at,category,subcategory").eq("published",true).order("created_at",{ascending:false}).limit(100).then(({data,error})=>{
  if(error){grid.innerHTML='<p class="bv-empty">Videorna kunde inte hämtas just nu.</p>';return;}
  videos=data||[];renderVideos();
 });
})();