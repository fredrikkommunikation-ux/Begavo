// Search discovery for already-public BEGAVO videos. No privileged credentials or stored snapshots.
const BASE = "https://begavo.se";
const SB = "https://sgbtdwfiijfwfykolobn.supabase.co";
const KEY = "sb_publishable_kHISVDpH3EF0Eiv-V4AdCw_TB_8zdHl";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields = "id,title,caption,video_path,created_at,duration_seconds,category,subcategory";
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clean = value => String(value ?? "").replace(/[\u0000-\u001f\u007f]/g," ").trim();
const watch = id => BASE + "/watch/" + id.toLowerCase() + "/";
function media(v) {
  // The upload feature stores paths below the user's UUID in this public bucket.
  const path = String(v.video_path || "");
  if (!/^[0-9a-f-]{36}\/[A-Za-z0-9_-]+\.(?:mp4|webm|mov|m4v)$/i.test(path)) return null;
  return SB + "/storage/v1/object/public/begavo-videos/" + path.split("/").map(encodeURIComponent).join("/");
}
function valid(v) { return v && UUID.test(v.id) && Boolean(media(v)); }
async function getVideos(id, limit) {
  const url = new URL(SB + "/rest/v1/begavo_videos");
  url.searchParams.set("select", fields);
  url.searchParams.set("published", "eq.true");
  url.searchParams.set("order", "created_at.desc,id.asc");
  url.searchParams.set("limit", String(limit));
  if (id) url.searchParams.set("id", "eq." + id);
  const res = await fetch(url, {headers:{apikey:KEY,Accept:"application/json","Cache-Control":"no-cache"},signal:AbortSignal.timeout(6000),cache:"no-store"});
  if (!res.ok) throw new Error("Public videos unavailable");
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.some(v=>!v || !UUID.test(v.id) || v.published === false || (id && v.id.toLowerCase() !== id))) throw new Error("Unrecognized video response");
  return rows.filter(valid);
}
const css = "body{margin:0;background:#090e15;color:#f4f7fb;font:16px/1.6 system-ui,sans-serif}main{max-width:780px;padding:20px;margin:auto}a{color:#e9c77f}h1{font-size:clamp(26px,5vw,40px);line-height:1.2;overflow-wrap:anywhere}video{display:block;width:100%;max-height:70vh;background:#000;border-radius:12px}p{overflow-wrap:anywhere}.meta{color:#aab8c8}.button{display:inline-block;padding:12px 16px;margin:12px 8px 0 0;border:1px solid #536a85;border-radius:8px;text-decoration:none}.item{margin:12px 0;padding:16px;background:#141e2a;border:1px solid #2b3b4e;border-radius:12px}";
function html(title,description,url,body) {
  return "<!doctype html><html lang='sv'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>"+esc(title)+" | BEGAVO Video</title><meta name='description' content='"+esc(description)+"'><meta name='robots' content='index,follow'><link rel='canonical' href='"+esc(url)+"'><meta property='og:site_name' content='BEGAVO'><meta property='og:type' content='website'><meta property='og:title' content='"+esc(title)+" | BEGAVO Video'><meta property='og:description' content='"+esc(description)+"'><meta property='og:url' content='"+esc(url)+"'><style>"+css+"</style></head><body><main><a href='/video-gallery.html'>BEGAVO Video Gallery</a>"+body+"</main></body></html>";
}
function response(request,body,status=200,type="text/html; charset=utf-8") {
  return new Response(request.method==="HEAD"?null:body,{status,headers:{
    "Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
    ...(status!==200?{"X-Robots-Tag":"noindex"}:{}),
    ...(status===503?{"Retry-After":"120"}:{})
  }});
}
export async function videoDiscovery(request,url) {
  const path = url.pathname;
  const isSitemap = path === "/video-pages-sitemap.xml";
  const isDirectory = path === "/video-discover/";
  const isWatch = path.startsWith("/watch/");
  if (!isSitemap && !isDirectory && !isWatch) return null;
  if (!["GET","HEAD"].includes(request.method)) return response(request,"Method not allowed",405,"text/plain; charset=utf-8");
  try {
    if (isWatch) {
      const match = /^\/watch\/([0-9a-f-]{36})\/$/.exec(path);
      if (!match || !UUID.test(match[1])) return response(request,"Videon finns inte.",404,"text/plain; charset=utf-8");
      const [v] = await getVideos(match[1],1);
      if (!v) return response(request,"Videon finns inte eller är inte längre publicerad.",404,"text/plain; charset=utf-8");
      const title=clean(v.title)||"BEGAVO Video";
      const caption=clean(v.caption);
      const meta=[clean(v.category),clean(v.subcategory)].filter(Boolean).join(" · ");
      const duration=Number(v.duration_seconds);
      return response(request,html(title,[caption,meta].filter(Boolean).join(" · ")||title,
        watch(v.id),"<h1>"+esc(title)+"</h1><video controls playsinline preload='none' src='"+esc(media(v))+"'></video>"+
        (caption?"<p>"+esc(caption)+"</p>":"")+
        "<p class='meta'>"+esc(meta)+(Number.isFinite(duration)&&duration>0?" · "+Math.round(duration)+" sek":"")+"</p>"+
        "<a class='button' href='/video.html?id="+esc(v.id)+"'>Öppna i videogalleriet – gilla, kommentera och dela</a><a class='button' href='/video-discover/'>Fler videor / More videos</a>"));
    }
    const videos=await getVideos(null,isSitemap?1000:100);
    if (isSitemap) {
      const entries=videos.map(v=>{
        const date=new Date(v.created_at);
        return "<url><loc>"+watch(v.id)+"</loc>"+(!Number.isNaN(date.getTime())?"<lastmod>"+date.toISOString().slice(0,10)+"</lastmod>":"")+"</url>";
      });
      return response(request,"<?xml version='1.0' encoding='UTF-8'?><urlset xmlns='http://www.sitemaps.org/schemas/sitemap/0.9'><url><loc>"+BASE+"/video-discover/</loc></url>"+entries.join("")+"</urlset>",200,"application/xml; charset=utf-8");
    }
    return response(request,html("Publicerade videor / Published videos","Upptäck publicerade videor på BEGAVO från hela världen.",BASE+"/video-discover/",
      "<h1>Publicerade videor / Published videos</h1><p>Upptäck de senaste publicerade videorna. / Discover the latest published videos.</p>"+
      (videos.length?videos.map(v=>"<article class='item'><h2><a href='"+watch(v.id)+"'>"+esc(clean(v.title)||"BEGAVO Video")+"</a></h2><p>"+esc(clean(v.caption))+"</p></article>").join(""):"<p>Inga publicerade videor just nu.</p>")+"<a class='button' href='/video-gallery.html'>Till videogalleriet</a>"));
  } catch {
    // Network/permission failures must never look like deleted videos or an empty sitemap.
    return response(request,"Videorna är tillfälligt otillgängliga. Försök igen senare.",503,"text/plain; charset=utf-8");
  }
}
