import fs from "node:fs";
const API="https://sgbtdwfiijfwfykolobn.supabase.co/rest/v1/annonser";
const KEY="sb_publishable_kHISVDpH3EF0Eiv-V4AdCw_TB_8zdHl";
const BASE="https://begavo.se/";
const FIELDS="id,rubrik,beskrivning,pris,kategori,ort,bild_url,created_at,country_code,status";
function esc(v){return String(v??"").replace(/[&<>"\']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "\'":"&#39;"}[c]));}
function clean(v){return String(v??"").replace(/[\\u0000-\\u001f\\u007f]/g," ").replace(/\\s+/g," ").trim();}
function page(ad){
 const title=clean(ad.rubrik)||"Begagnad annons", cat=clean(ad.kategori), place=clean(ad.ort), desc=clean(ad.beskrivning).slice(0,600);
 const amount=ad.pris==null?"":new Intl.NumberFormat("sv-SE",{maximumFractionDigits:0}).format(Number(ad.pris))+" kr";
 const url=BASE+"annons-"+ad.id+".html";
 const img=typeof ad.bild_url==="string"&&ad.bild_url.startsWith("https://")?ad.bild_url:"";
 const heading=title+" – "+(cat||"begagnat")+(place?" i "+place:"")+" | BEGAVO";
 const summary=[title,cat,place,amount,desc].filter(Boolean).join(" · ").slice(0,300);
 const ld={"@context":"https://schema.org","@type":"WebPage","name":heading,"url":url,"description":summary,"inLanguage":"sv-SE","isPartOf":{"@type":"WebSite","name":"BEGAVO","url":BASE}};
 const content=[ "<h1>"+esc(title)+"</h1>",cat?"<p class=meta>"+esc(cat)+"</p>":"",amount?"<p class=price>"+esc(amount)+"</p>":"",place?"<p class=meta>Plats: "+esc(place)+"</p>":"",desc?"<h2>Beskrivning</h2><p class=description>"+esc(desc)+"</p>":"",img?'<img class=photo src="'+esc(img)+'" alt="'+esc(title)+'">':"",'<p><a class=cta href="'+BASE+"?annons="+encodeURIComponent(ad.id)+'">Visa annons och kontakta säljaren på BEGAVO</a></p>','<p><a href="'+BASE+'">Till BEGAVO – fordon och prylar</a></p>'].join("\n");
 return '<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(heading)+'</title><meta name="description" content="'+esc(summary)+'"><meta name="robots" content="index,follow,max-image-preview:large"><link rel="canonical" href="'+esc(url)+'"><meta property="og:type" content="website"><meta property="og:site_name" content="BEGAVO"><meta property="og:title" content="'+esc(heading)+'"><meta property="og:description" content="'+esc(summary)+'"><meta property="og:url" content="'+esc(url)+'">'+(img?'<meta property="og:image" content="'+esc(img)+'"> ':"")+'<script type="application/ld+json">'+JSON.stringify(ld).replace(/</g,"\\u003c")+'</script><style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:16px/1.6 Arial}main{max-width:820px;margin:36px auto;padding:24px;background:#121d30;border:1px solid #29384f;border-radius:16px}.brand{color:#ffb21c;font-weight:800;letter-spacing:3px}h1{line-height:1.2}.meta{color:#a9b6c8}.price{font-size:1.5rem;color:#ffb21c;font-weight:800}.description{white-space:pre-wrap;overflow-wrap:anywhere}.photo{display:block;max-width:100%;max-height:520px;object-fit:contain;margin:20px auto;border-radius:10px}.cta{display:inline-block;background:#ffb21c;color:#111;padding:12px 18px;border-radius:9px;text-decoration:none;font-weight:800}a{color:#ffcf70}</style></head><body><main><div class=brand>BEGAVO</div>'+content+'</main></body></html>\n';
}
const ads=[];
for(let offset=0;;offset+=1000){const u=API+"?select="+FIELDS+"&status=eq.approved&order=created_at.desc&limit=1000&offset="+offset;const r=await fetch(u,{headers:{apikey:KEY,Accept:"application/json"}});if(!r.ok)throw new Error("Supabase "+r.status+" "+await r.text());const batch=await r.json();if(!Array.isArray(batch))throw new Error("Unexpected API response");ads.push(...batch.filter(a=>a&&a.id&&a.status==="approved"));if(batch.length<1000)break;}
const keep=new Set(ads.map(a=>"annons-"+a.id+".html"));
for(const f of fs.readdirSync(".")){if(/^annons-[0-9a-f-]+\\.html$/i.test(f)&&!keep.has(f))fs.rmSync(f);}
for(const ad of ads)fs.writeFileSync("annons-"+ad.id+".html",page(ad),"utf8");
const old=fs.readFileSync("sitemap.xml","utf8"), urls=new Map();
for(const m of old.matchAll(/<url>\\s*<loc>(https:\\/\\/begavo\\.se\\/[^<]+)<\\/loc>\\s*<lastmod>(\\d{4}-\\d{2}-\\d{2})<\\/lastmod>\\s*<\\/url>/g)){if(!/\\/annons-[0-9a-f-]+\\.html$/i.test(m[1]))urls.set(m[1],m[2]);}
for(const ad of ads){const d=new Date(ad.created_at);urls.set(BASE+"annons-"+ad.id+".html",isNaN(d)?"2026-12-12":d.toISOString().slice(0,10));}
const entries=[...urls].sort((a,b)=>a[0].localeCompare(b[0])).map(x=>"  <url>\\n    <loc>"+esc(x[0])+"</loc>\\n    <lastmod>"+x[1]+"</lastmod>\\n  </url>").join("\\n");
fs.writeFileSync("sitemap.xml",'<?xml version="1.0" encoding="UTF-8"?>\\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\\n'+entries+"\\n</urlset>\\n","utf8");
console.log("Generated "+ads.length+" approved-ad pages; sitemap has "+urls.size+" URLs.");