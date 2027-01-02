import assert from "node:assert/strict";
import fs from "node:fs/promises";
const host = "https://begavo.se";
const live = process.argv.includes("--live");
async function read(path) {
  if (!live) return fs.readFile("site/" + (path.endsWith("/") ? path + "index.html" : path).replace(/^\//, ""));
  const response = await fetch(host + path, {redirect:"follow", headers:{"User-Agent":"BEGAVO-SEO-Check/1.0","Cache-Control":"no-cache"}});
  assert.equal(response.status, 200, path);
  assert(!/noindex/i.test(response.headers.get("x-robots-tag") || ""), path);
  return Buffer.from(await response.arrayBuffer());
}
const page = (await read("/")).toString();
const head = page.slice(0,page.indexOf("</head>"));
assert(head.includes('<title>BEGAVO – Köp och sälj begagnade fordon och prylar</title>'));
assert(head.includes('<link rel="icon" type="image/png" sizes="192x192" href="/begavo-search-icon.png">'));
const graph = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1])).find(x=>x["@graph"])["@graph"];
const org = graph.find(x=>x["@type"]==="Organization"), image=graph.find(x=>x["@type"]==="ImageObject");
assert.equal(org.name,"BEGAVO");
assert.equal(org.logo["@id"],image["@id"]);
assert.equal(image.contentUrl,host+"/begavo-brand-logo.webp");
assert.equal(image.width,1536); assert.equal(image.height,1536);
const logo=await read("/begavo-brand-logo.webp");
assert.equal(logo.toString("ascii",0,4),"RIFF");assert.equal(logo.toString("ascii",8,12),"WEBP");
const icon=await read("/begavo-search-icon.png");
assert.equal(icon.toString("hex",0,8),"89504e470d0a1a0a");
assert.equal(icon.readUInt32BE(16),192);assert.equal(icon.readUInt32BE(20),192);
const codes=["sv","en","de","ar","fi","pl","is","uk","x-default"];
for (const code of codes.filter(c=>c!=="x-default")) {
  const route=code==="sv"?"/":"/"+code+"/";
  const html=(await read(route)).toString().split("</head>")[0];
  assert(html.includes('rel="canonical" href="'+host+route+'"'), route);
  for(const lang of codes) {
    const url=lang==="sv"||lang==="x-default"?host+"/":host+"/"+lang+"/";
    assert(html.includes('hreflang="'+lang+'" href="'+url+'"'),route+" missing "+lang);
  }
}
const robots=(await read("/robots.txt")).toString();
for(const sitemap of ["/sitemap.xml","/video-pages-sitemap.xml","/brand-images-sitemap.xml"]) assert(robots.includes("Sitemap: "+host+sitemap),sitemap);
const imageSitemap=(await read("/brand-images-sitemap.xml")).toString();
assert(imageSitemap.includes("<image:loc>"+image.contentUrl+"</image:loc>"));
const sitemap=(await read("/sitemap.xml")).toString();
const urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]).sort();
const textSitemap=(await read("/sitemap.txt")).toString().trim().split(/\r?\n/).sort();
assert.deepEqual(textSitemap,urls,"Text sitemap must contain the same URLs as the XML sitemap");
console.log("BEGAVO brand SEO verification passed ("+(live?"production":"source")+")");
