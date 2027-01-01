// BEGAVO Video: tydlig kategoriöversikt med valbara underkategorier.
(() => {
 if (new URLSearchParams(location.search).has("id") || !window.supabase) return;
 const CATS = window.BEGAVO_VIDEO_CATEGORIES || [];
 const LABEL = window.BEGAVO_VIDEO_CATEGORY_LABEL || (x => x || "Okategoriserad");
 const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const title = document.getElementById("title");
 if (!title || !CATS.length) return;
 const icons = {"Fordon":"🚗","Boende och fastigheter":"🏡","Produkter och prylar":"🛍️","Jobb och företag":"💼","Musik och artister":"🎤","Film och underhållning":"🎬","Sport och fritid":"🏄","Flyg, båtar och resor":"🛥️","Reklam och marknadsföring":"📣","Övrigt":"✨"};
 const root = document.createElement("section");
 root.id = "begavo-video-library-enhanced";
 root.style.cssText = "margin-top:22px";
 root.innerHTML = `
  <style>
   #begavo-video-library-enhanced .bv-intro{color:#aeb9c6;margin:0 0 15px;line-height:1.5}
   #begavo-video-library-enhanced .bv-categories{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:9px}
   #begavo-video-library-enhanced .bv-cat{display:flex;align-items:center;gap:9px;min-height:54px;padding:10px 12px;border:1px solid #34465b;border-radius:12px;background:linear-gradient(145deg,#172536,#101923);color:#eaf0f6;font:700 13px/1.3 inherit;text-align:left;cursor:pointer}
   #begavo-video-library-enhanced .bv-cat .bv-icon{font-size:21px}
   #begavo-video-library-enhanced .bv-cat[aria-pressed=true]{border-color:#e4c27e;background:linear-gradient(145deg,#3b3020,#182332);box-shadow:inset 0 0 0 1px #e4c27e55}
   #begavo-video-library-enhanced .bv-subwrap{margin:17px 0 20px;padding:14px;border:1px solid #2b3949;border-radius:13px;background:#101923}
   #begavo-video-library-enhanced .bv-subtitle{margin:0 0 10px;color:#e4c27e;font-size:13px;font-weight:800}
   #begavo-video-library-enhanced .bv-subs{display:flex;flex-wrap:wrap;gap:8px}
   #begavo-video-library-enhanced .bv-sub{border:1px solid #46566a;border-radius:999px;padding:8px 12px;background:#172331;color:#e8edf2;font:600 12px inherit;cursor:pointer}
   #begavo-video-library-enhanced .bv-sub[aria-pressed=true]{border-color:#e4c27e;color:#ffe1a3;background:#302719}
   #begavo-video-library-enhanced .bv-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px}
   #begavo-video-library-enhanced .bv-card{display:block;overflow:hidden;text-decoration:none;color:#f3f5f7;background:#151e29;border:1px solid #2b3949;border-radius:14px}
   #begavo-video-library-enhanced .bv-card video{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:#000}
   #begavo-video-library-enhanced .bv-info{display:block;padding:13px}
   #begavo-video-library-enhanced .bv-meta{display:block;color:#e4c27e;margin-top:7px;font-size:12px}
   #begavo-video-library-enhanced .bv-date{display:block;color:#aeb9c6;margin-top:6px;font-size:12px}
   #begavo-video-library-enhanced .bv-empty{color:#aeb9c6;padding:14px 0}
  </style>
  <p class="bv-intro">Utforska BEGAVO Video. Välj ett ämne och fördjupa dig i underkategorierna.</p>
  <div class="bv-categories" id="bvCategories" aria-label="Videokategorier"></div>
  <div class="bv-subwrap" id="bvSubWrap" hidden><p class="bv-subtitle" id="bvSubTitle">Välj underkategori</p><div class="bv-subs" id="bvSubs"></div></div>
  <div class="bv-grid" id="bvVideoGrid" aria-live="polite"></div>`;
 title.after(root);
 const old = document.getElementById("videoLibrary");
 if (old) old.hidden = true;
 const categoryBox=root.querySelector("#bvCategories"),subWrap=root.querySelector("#bvSubWrap"),subTitle=root.querySelector("#bvSubTitle"),subBox=root.querySelector("#bvSubs"),grid=root.querySelector("#bvVideoGrid");
 let selected="",selectedSub="",videos=[];
 const client=window.supabase.createClient("https://sgbtdwfiijfwfykolobn.supabase.co","sb_publishable_kHISVDpH3EF0Eiv-V4AdCw_TB_8zdHl");
 function renderCategories(){
  categoryBox.innerHTML="";
  const all=document.createElement("button");all.type="button";all.className="bv-cat";all.setAttribute("aria-pressed",String(!selected));all.innerHTML='<span class="bv-icon">🌍</span><span>Alla videor</span>';
  all.addEventListener("click",()=>{selected="";selectedSub="";renderCategories();renderSubs();renderVideos();});categoryBox.append(all);
  CATS.forEach(([name])=>{const b=document.createElement("button");b.type="button";b.className="bv-cat";b.setAttribute("aria-pressed",String(selected===name));b.innerHTML='<span class="bv-icon">'+(icons[name]||"📹")+'</span><span>'+esc(name)+'</span>';b.addEventListener("click",()=>{selected=selected===name?"":name;selectedSub="";renderCategories();renderSubs();renderVideos();});categoryBox.append(b);});
 }
 function renderSubs(){
  const children=CATS.find(x=>x[0]===selected)?.[1]||[];
  subWrap.hidden=!selected||!children.length;
  subTitle.textContent=selected?selected+" · Underkategorier":"Underkategorier";
  subBox.innerHTML="";
  if(!selected)return;
  const add=(name,label)=>{const b=document.createElement("button");b.type="button";b.className="bv-sub";b.textContent=label;b.setAttribute("aria-pressed",String(selectedSub===name));b.addEventListener("click",()=>{selectedSub=name;renderSubs();renderVideos();});subBox.append(b);};
  add("","Alla underkategorier");
  children.forEach(name=>add(name,name));
 }
 function renderVideos(){
  const list=videos.filter(v=>(!selected||LABEL(v.category)===selected)&&(!selectedSub||v.subcategory===selectedSub));
  if(!list.length){grid.innerHTML='<p class="bv-empty">Inga videor i den här kategorin ännu. Välj en annan kategori eller kom tillbaka snart.</p>';return;}
  grid.innerHTML=list.map(v=>{
   const url=client.storage.from("begavo-videos").getPublicUrl(v.video_path).data.publicUrl;
   const cat=LABEL(v.category);
   return '<a class="bv-card" href="/video.html?id='+encodeURIComponent(v.id)+'"><video src="'+esc(url)+'" muted playsinline preload="metadata"></video><span class="bv-info"><strong>'+esc(v.title||"Video från BEGAVO")+'</strong><small class="bv-meta">'+esc(cat)+(v.subcategory?' · '+esc(v.subcategory):'')+'</small><small class="bv-date">'+new Date(v.created_at).toLocaleDateString("sv-SE")+'</small></span></a>';
  }).join("");
 }
 renderCategories();renderSubs();
 client.from("begavo_videos").select("id,title,video_path,created_at,category,subcategory").eq("published",true).order("created_at",{ascending:false}).limit(100).then(({data,error})=>{
  if(error){grid.innerHTML='<p class="bv-empty">Videorna kunde inte hämtas just nu.</p>';return;}
  videos=data||[];renderVideos();
 });
})();