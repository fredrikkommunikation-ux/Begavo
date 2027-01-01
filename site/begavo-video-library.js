// BEGAVO Video: tydlig kategoriöversikt med valbara underkategorier.
(() => {
 if (new URLSearchParams(location.search).has("id") || !window.supabase) return;
 const CATS = window.BEGAVO_VIDEO_CATEGORIES || [];
 const LABEL = window.BEGAVO_VIDEO_CATEGORY_LABEL || (x => x || "Okategoriserad");
 const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const title = document.getElementById("title");
 if (!title || !CATS.length) return;
 const art = {
  "Fordon":["🚘","linear-gradient(135deg,#40251b,#151d2b 68%)","Motorer, fart och fordon"],
  "Boende och fastigheter":["🏡","linear-gradient(135deg,#24463e,#151d2b 68%)","Hem, hotell och exklusiva platser"],
  "Produkter och prylar":["💎","linear-gradient(135deg,#40334f,#151d2b 68%)","Teknik, prylar och upptäckter"],
  "Jobb och företag":["🏢","linear-gradient(135deg,#24415b,#151d2b 68%)","Företag, karriär och möjligheter"],
  "Musik och artister":["🎤","linear-gradient(135deg,#542747,#151d2b 68%)","Artister, musik och talanger"],
  "Film och underhållning":["🎬","linear-gradient(135deg,#54341e,#151d2b 68%)","Film, humor och virala klipp"],
  "Sport och fritid":["🔥","linear-gradient(135deg,#5a321b,#151d2b 68%)","Action, äventyr och adrenalin"],
  "Flyg, båtar och resor":["🌍","linear-gradient(135deg,#174b59,#151d2b 68%)","Resor, superyachter och flyg"],
  "Reklam och marknadsföring":["📣","linear-gradient(135deg,#4b4420,#151d2b 68%)","Varumärken och presentationer"],
  "Övrigt":["✨","linear-gradient(135deg,#3b4054,#151d2b 68%)","Allt det andra – och det oväntade"]
 };
 const root = document.createElement("section");
 root.id = "begavo-video-library-enhanced";
 root.style.cssText = "margin-top:22px";
 root.innerHTML = `
  <style>
   #begavo-video-library-enhanced .bv-intro{color:#aeb9c6;margin:0 0 15px;line-height:1.5}
   #begavo-video-library-enhanced .bv-categories{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
   #begavo-video-library-enhanced .bv-cat{position:relative;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;gap:8px;min-height:150px;padding:16px;border:1px solid #405064;border-radius:17px;background:var(--bv-art);color:#f7f8fa;text-align:left;cursor:pointer;overflow:hidden;font-family:inherit;font-size:15px;font-weight:700;line-height:1.25;box-shadow:inset 0 -75px 55px -35px #080d15}
   #begavo-video-library-enhanced .bv-cat .bv-icon{font-size:38px;line-height:1;filter:drop-shadow(0 3px 8px #0008)}
   #begavo-video-library-enhanced .bv-cat[aria-pressed=true]{border-color:#e4c27e;background:linear-gradient(145deg,#3b3020,#182332);box-shadow:inset 0 0 0 1px #e4c27e55}
   #begavo-video-library-enhanced .bv-subwrap{margin:14px 0 20px;padding:15px;border:1px solid #3b4b60;border-radius:16px;background:linear-gradient(145deg,#172332,#101721);box-shadow:0 12px 30px #0004}
   #begavo-video-library-enhanced .bv-subtitle{margin:0 0 10px;color:#e4c27e;font-size:13px;font-weight:800}
   #begavo-video-library-enhanced .bv-subs{display:flex;flex-wrap:wrap;gap:8px}
   #begavo-video-library-enhanced .bv-sub{border:1px solid #53647a;border-radius:999px;padding:9px 13px;background:#202e3e;color:#f1f4f7;font-family:inherit;font-size:12px;font-weight:650;cursor:pointer}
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
  const all=document.createElement("button");all.type="button";all.className="bv-cat";all.style.setProperty("--bv-art","linear-gradient(135deg,#24465a,#151d2b 70%)");all.setAttribute("aria-pressed",String(!selected));all.innerHTML='<span class="bv-icon">🌐</span><strong>Alla videor</strong><small>Utforska hela BEGAVO Video</small>';
  all.addEventListener("click",()=>{selected="";selectedSub="";renderCategories();renderSubs();renderVideos();});categoryBox.append(all);
  CATS.forEach(([name])=>{const [emoji,bg,desc]=art[name]||["📹","linear-gradient(135deg,#344052,#151d2b 70%)","Upptäck videor"];const b=document.createElement("button");b.type="button";b.className="bv-cat";b.style.setProperty("--bv-art",bg);b.setAttribute("aria-pressed",String(selected===name));b.innerHTML='<span class="bv-icon">'+emoji+'</span><strong>'+esc(name)+'</strong><small>'+esc(desc)+'</small>';b.addEventListener("click",()=>{selected=selected===name?"":name;selectedSub="";renderCategories();renderSubs();renderVideos();});categoryBox.append(b);});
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