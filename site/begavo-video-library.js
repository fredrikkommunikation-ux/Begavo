// BEGAVO Video library: category and subcategory browsing for the YouTube-style gallery.
(() => {
 if (new URLSearchParams(location.search).has("id") || !window.supabase) return;
 const CATS = window.BEGAVO_VIDEO_CATEGORIES || [];
 const LABEL = window.BEGAVO_VIDEO_CATEGORY_LABEL || (x => x || "Okategoriserad");
 const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const title = document.getElementById("title");
 if (!title) return;
 const root = document.createElement("section");
 root.id = "begavo-video-library-enhanced";
 root.style.cssText = "margin-top:20px";
 root.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:16px"><select id="bvCategory" aria-label="Välj videokategori" style="min-height:46px;padding:10px;border-radius:10px;background:#172331;color:#fff;border:1px solid #3b4a5d;font:inherit"><option value="">Alla videokategorier</option></select><select id="bvSubcategory" aria-label="Välj underkategori" disabled style="min-height:46px;padding:10px;border-radius:10px;background:#172331;color:#fff;border:1px solid #3b4a5d;font:inherit"><option value="">Alla underkategorier</option></select></div><div id="bvVideoGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px"></div>';
 title.after(root);
 const old = document.getElementById("videoLibrary");
 if (old) old.hidden = true;
 const category = root.querySelector("#bvCategory");
 const subcategory = root.querySelector("#bvSubcategory");
 const grid = root.querySelector("#bvVideoGrid");
 CATS.forEach(([name])=>{const o=document.createElement("option");o.value=name;o.textContent=name;category.append(o);});
 let videos=[];
 const client=window.supabase.createClient("https://sgbtdwfiijfwfykolobn.supabase.co","sb_publishable_kHISVDpH3EF0Eiv-V4AdCw_TB_8zdHl");
 const fillSubs=()=>{subcategory.innerHTML='<option value="">Alla underkategorier</option>';const children=CATS.find(x=>x[0]===category.value)?.[1]||[];children.forEach(name=>{const o=document.createElement("option");o.value=name;o.textContent=name;subcategory.append(o);});subcategory.disabled=!category.value||!children.length;};
 const render=()=>{
  const selected=category.value,sub= subcategory.value;
  const list=videos.filter(v=>(!selected||LABEL(v.category)===selected)&&(!sub||v.subcategory===sub));
  if(!list.length){grid.innerHTML='<p style="color:#aeb9c6">Inga videor i den här kategorin ännu.</p>';return;}
  grid.innerHTML=list.map(v=>{
   const url=client.storage.from("begavo-videos").getPublicUrl(v.video_path).data.publicUrl;
   const cat=LABEL(v.category);
   return '<a href="/video.html?id='+encodeURIComponent(v.id)+'" style="display:block;overflow:hidden;text-decoration:none;color:#f3f5f7;background:#151e29;border:1px solid #2b3949;border-radius:14px"><video src="'+esc(url)+'" muted playsinline preload="metadata" style="display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:#000"></video><span style="display:block;padding:13px"><strong style="display:block;line-height:1.35">'+esc(v.title||"Video från BEGAVO")+'</strong><small style="display:block;color:#e4c27e;margin-top:7px">'+esc(cat)+(v.subcategory?' · '+esc(v.subcategory):'')+'</small><small style="display:block;color:#aeb9c6;margin-top:6px">'+new Date(v.created_at).toLocaleDateString("sv-SE")+'</small></span></a>';
  }).join("");
 };
 category.addEventListener("change",()=>{fillSubs();render();});
 subcategory.addEventListener("change",render);
 fillSubs();
 client.from("begavo_videos").select("id,title,video_path,created_at,category,subcategory").eq("published",true).order("created_at",{ascending:false}).limit(100).then(({data,error})=>{
  if(error){grid.innerHTML='<p style="color:#aeb9c6">Videorna kunde inte hämtas just nu.</p>';return;}
  videos=data||[];render();
 });
})();
