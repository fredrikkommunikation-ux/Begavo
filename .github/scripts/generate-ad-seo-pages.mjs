import fs from "node:fs";

const API = "https://sgbtdwfiijfwfykolobn.supabase.co/rest/v1/annonser";
const KEY = "sb_publishable_kHISVDpH3EF0Eiv-V4AdCw_TB_8zdHl";
const BASE = "https://begavo.se/";
const FIELDS = "id,rubrik,beskrivning,pris,kategori,ort,bild_url,created_at,country_code,status";
const CURRENCY_BY_COUNTRY = {"AW":"AWG","AF":"AFN","AO":"AOA","AI":"XCD","AX":"EUR","AL":"ALL","AD":"EUR","AE":"AED","AR":"ARS","AM":"AMD","AS":"USD","TF":"EUR","AG":"XCD","AU":"AUD","AT":"EUR","AZ":"AZN","BI":"BIF","BE":"EUR","BJ":"XOF","BQ":"USD","BF":"XOF","BD":"BDT","BG":"BGN","BH":"BHD","BS":"BSD","BA":"BAM","BL":"EUR","BY":"BYN","BZ":"BZD","BM":"BMD","BO":"BOB","BR":"BRL","BB":"BBD","BN":"BND","BT":"INR","BV":"NOK","BW":"BWP","CF":"XAF","CA":"CAD","CC":"AUD","CH":"CHF","CL":"CLP","CN":"CNY","CI":"XOF","CM":"XAF","CD":"CDF","CG":"XAF","CK":"NZD","CO":"COP","KM":"KMF","CV":"CVE","CU":"CUP","CW":"XCG","CX":"AUD","KY":"KYD","CY":"EUR","CZ":"CZK","DE":"EUR","DJ":"DJF","DM":"XCD","DK":"DKK","DO":"DOP","DZ":"DZD","EC":"USD","EG":"EGP","ER":"ERN","EH":"MAD","ES":"EUR","EE":"EUR","ET":"ETB","FI":"EUR","FJ":"FJD","FK":"FKP","FR":"EUR","FO":"DKK","FM":"USD","GA":"XAF","GB":"GBP","GE":"GEL","GG":"GBP","GH":"GHS","GI":"GIP","GN":"GNF","GP":"EUR","GM":"GMD","GW":"XOF","GQ":"XAF","GR":"EUR","GD":"XCD","GL":"DKK","GT":"GTQ","GF":"EUR","GU":"USD","GY":"GYD","HK":"HKD","HM":"AUD","HN":"HNL","HR":"EUR","HT":"HTG","HU":"HUF","ID":"IDR","IM":"GBP","IN":"INR","IO":"USD","IE":"EUR","IR":"IRR","IQ":"IQD","IS":"ISK","IL":"ILS","IT":"EUR","JM":"JMD","JE":"GBP","JO":"JOD","JP":"JPY","KZ":"KZT","KE":"KES","KG":"KGS","KH":"KHR","KI":"AUD","KN":"XCD","KR":"KRW","KW":"KWD","LA":"LAK","LB":"LBP","LR":"LRD","LY":"LYD","LC":"XCD","LI":"CHF","LK":"LKR","LS":"ZAR","LT":"EUR","LU":"EUR","LV":"EUR","MO":"MOP","MF":"EUR","MA":"MAD","MC":"EUR","MD":"MDL","MG":"MGA","MV":"MVR","MX":"MXN","MH":"USD","MK":"MKD","ML":"XOF","MT":"EUR","MM":"MMK","ME":"EUR","MN":"MNT","MP":"USD","MZ":"MZN","MR":"MRU","MS":"XCD","MQ":"EUR","MU":"MUR","MW":"MWK","MY":"MYR","YT":"EUR","NA":"ZAR","NC":"XPF","NE":"XOF","NG":"NGN","NI":"NIO","NU":"NZD","NL":"EUR","NO":"NOK","NP":"NPR","NR":"AUD","NZ":"NZD","OM":"OMR","PK":"PKR","PA":"PAB","PN":"NZD","PE":"PEN","PH":"PHP","KP":"KPW","PT":"EUR","PY":"PYG","PS":"ILS","PF":"XPF","QA":"QAR","RE":"EUR","RO":"RON","RU":"RUB","RW":"RWF","SA":"SAR","SD":"SDG","SN":"XOF","SG":"SGD","GS":"GBP","SH":"SHP","SJ":"NOK","SB":"SBD","SL":"SLE","SO":"SOS","PM":"EUR","RS":"RSD","SS":"SSP","ST":"STN","SR":"SRD","SK":"EUR","SI":"EUR","SE":"SEK","SZ":"SZL","SX":"XCG","SC":"SCR","SY":"SYP","TC":"USD","TD":"XAF","TG":"XOF","TH":"THB","TJ":"TJS","TK":"NZD","TM":"TMT","TL":"USD","TO":"TOP","TT":"TTD","TN":"TND","TR":"TRY","TV":"AUD","TW":"TWD","TZ":"TZS","UG":"UGX","UA":"UAH","UM":"USD","UY":"UYU","US":"USD","UZ":"UZS","VA":"EUR","VC":"XCD","VE":"VES","VG":"USD","VI":"USD","VN":"VND","VU":"VUV","WF":"XPF","WS":"WST","YE":"YER","ZA":"ZAR","ZM":"ZMW","ZW":"USD"};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}
function clean(value) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}
function makePage(ad) {
  const title = clean(ad.rubrik) || "Begagnad annons";
  const category = clean(ad.kategori);
  const place = clean(ad.ort);
  const description = clean(ad.beskrivning).slice(0, 600);
  const currency = CURRENCY_BY_COUNTRY[String(ad.country_code || "SE").toUpperCase()] || "SEK";
  const price = ad.pris == null || ad.pris === "" ? "" :
    new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 0 }).format(Number(ad.pris)) + (currency === "SEK" ? " kr" : " " + currency);
  const url = BASE + "annons-" + ad.id + ".html";
  const image = typeof ad.bild_url === "string" && ad.bild_url.startsWith("https://") ? ad.bild_url : "";
  const heading = title + " – " + (category || "begagnat") + (place ? " i " + place : "") + " | BEGAVO";
  const summary = [title, category, place, price, description].filter(Boolean).join(" · ").slice(0, 300);
  const structured = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "name": heading,
    "url": url,
    "description": summary,
    "inLanguage": "sv-SE",
    "isPartOf": { "@type": "WebSite", "name": "BEGAVO", "url": BASE }
  };
  const body = [
    "<h1>" + esc(title) + "</h1>",
    category ? "<p class='meta'>" + esc(category) + "</p>" : "",
    price ? "<p class='price'>" + esc(price) + "</p>" : "",
    place ? "<p class='meta'>Plats: " + esc(place) + "</p>" : "",
    description ? "<h2>Beskrivning</h2><p class='description'>" + esc(description) + "</p>" : "",
    image ? "<img class='photo' src='" + esc(image) + "' alt='" + esc(title) + "'>" : "",
    "<p><a class='cta' href='" + BASE + "?annons=" + encodeURIComponent(ad.id) + "'>Visa annons och kontakta säljaren på BEGAVO</a></p>",
    "<p><a href='" + BASE + "'>Till BEGAVO – fordon och prylar</a></p>"
  ].filter(Boolean).join("\n");
  return "<!doctype html>\n<html lang='sv'><head><meta charset='utf-8'>\n" +
    "<meta name='viewport' content='width=device-width,initial-scale=1'>\n" +
    "<title>" + esc(heading) + "</title>\n" +
    "<meta name='description' content='" + esc(summary) + "'>\n" +
    "<meta name='robots' content='index,follow,max-image-preview:large'>\n" +
    "<link rel='canonical' href='" + esc(url) + "'>\n" +
    "<meta property='og:type' content='website'><meta property='og:site_name' content='BEGAVO'>\n" +
    "<meta property='og:title' content='" + esc(heading) + "'><meta property='og:description' content='" + esc(summary) + "'>\n" +
    "<meta property='og:url' content='" + esc(url) + "'>" +
    (image ? "<meta property='og:image' content='" + esc(image) + "'>" : "") +
    "<script type='application/ld+json'>" + JSON.stringify(structured).replace(/</g, "\\u003c") + "</script>\n" +
    "<style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:16px/1.6 Arial}main{max-width:820px;margin:36px auto;padding:24px;background:#121d30;border:1px solid #29384f;border-radius:16px}.brand{color:#ffb21c;font-weight:800;letter-spacing:3px}h1{line-height:1.2}.meta{color:#a9b6c8}.price{font-size:1.5rem;color:#ffb21c;font-weight:800}.description{white-space:pre-wrap;overflow-wrap:anywhere}.photo{display:block;max-width:100%;max-height:520px;object-fit:contain;margin:20px auto;border-radius:10px}.cta{display:inline-block;background:#ffb21c;color:#111;padding:12px 18px;border-radius:9px;text-decoration:none;font-weight:800}a{color:#ffcf70}</style>\n" +
    "</head><body><main><div class='brand'>BEGAVO</div>\n" + body + "\n</main></body></html>\n";
}

const ads = [];
for (let offset = 0; ; offset += 1000) {
  const endpoint = API + "?select=" + FIELDS + "&status=eq.approved&order=created_at.desc&limit=1000&offset=" + offset;
  const response = await fetch(endpoint, { headers: { apikey: KEY, Accept: "application/json" } });
  if (!response.ok) throw new Error("Supabase API returned " + response.status + ": " + await response.text());
  const batch = await response.json();
  if (!Array.isArray(batch)) throw new Error("Unexpected Supabase response");
  ads.push(...batch.filter(ad => ad && ad.id && ad.status === "approved"));
  if (batch.length < 1000) break;
}

const wanted = new Set(ads.map(ad => "annons-" + ad.id + ".html"));
for (const filename of fs.readdirSync(".")) {
  if (/^annons-[0-9a-f-]+\.html$/i.test(filename) && !wanted.has(filename)) fs.rmSync(filename);
}
for (const ad of ads) fs.writeFileSync("annons-" + ad.id + ".html", makePage(ad), "utf8");

const sitemap = fs.readFileSync("sitemap.xml", "utf8");
const urls = new Map();
for (const match of sitemap.matchAll(/<url>\s*<loc>(.*?)<\/loc>\s*<lastmod>(.*?)<\/lastmod>\s*<\/url>/gs)) {
  if (match[1].startsWith(BASE) && !/\/annons-[0-9a-f-]+\.html$/i.test(match[1])) urls.set(match[1], match[2]);
}
// Remove any legacy ad URL that no longer belongs to an approved listing.
// This final pass is intentionally independent of the source sitemap's formatting.
for (const url of urls.keys()) {
  let pathname = "";
  try { pathname = new URL(url).pathname; } catch { urls.delete(url); continue; }
  const match = pathname.match(/^\\/((?:annons-[0-9a-f-]+)\\.html)$/i);
  if (match && !wanted.has(match[1])) urls.delete(url);
}

// Preserve the generated country-market directory in the final sitemap.
if (fs.existsSync("markets/index.html")) {
  urls.set(BASE + "markets/", new Date().toISOString().slice(0, 10));
}

for (const ad of ads) {
  const date = new Date(ad.created_at);
  urls.set(BASE + "annons-" + ad.id + ".html", Number.isNaN(date.getTime()) ? new Date().toISOString().slice(0, 10) : date.toISOString().slice(0, 10));
}
const entries = [...urls.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  .map(([url, lastmod]) => "  <url>\n    <loc>" + esc(url) + "</loc>\n    <lastmod>" + lastmod + "</lastmod>\n  </url>").join("\n");
fs.writeFileSync("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries + "\n</urlset>\n", "utf8");
console.log("Generated " + ads.length + " approved-ad pages; sitemap now has " + urls.size + " URLs.");
