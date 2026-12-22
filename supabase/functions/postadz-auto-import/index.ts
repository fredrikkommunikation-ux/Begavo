import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const FEED_BASE = "https://govfusjyabfwujvykbkh.supabase.co/functions/v1/rss";
const PERMISSION = "https://postadz.com/es/feeds — explicit permission to republish feed listings with link to original listing";
const MAX_AGE_DAYS = 30;

const countries = [
  ["united-states","US","USA"],["canada","CA","Kanada"],["united-kingdom","GB","Storbritannien"],["australia","AU","Australien"],
  ["new-zealand","NZ","Nya Zeeland"],["ireland","IE","Irland"],["india","IN","Indien"],["pakistan","PK","Pakistan"],
  ["bangladesh","BD","Bangladesh"],["sri-lanka","LK","Sri Lanka"],["nepal","NP","Nepal"],["philippines","PH","Filippinerna"],
  ["indonesia","ID","Indonesien"],["malaysia","MY","Malaysia"],["singapore","SG","Singapore"],["thailand","TH","Thailand"],
  ["vietnam","VN","Vietnam"],["china","CN","Kina"],["hong-kong","HK","Hongkong"],["taiwan","TW","Taiwan"],
  ["japan","JP","Japan"],["south-korea","KR","Sydkorea"],["mexico","MX","Mexiko"],["guatemala","GT","Guatemala"],
  ["el-salvador","SV","El Salvador"],["honduras","HN","Honduras"],["costa-rica","CR","Costa Rica"],["panama","PA","Panama"],
  ["cuba","CU","Kuba"],["dominican-republic","DO","Dominikanska republiken"],["jamaica","JM","Jamaica"],["trinidad-and-tobago","TT","Trinidad och Tobago"],
  ["puerto-rico","PR","Puerto Rico"],["brazil","BR","Brasilien"],["argentina","AR","Argentina"],["chile","CL","Chile"],
  ["colombia","CO","Colombia"],["peru","PE","Peru"],["ecuador","EC","Ecuador"],["uruguay","UY","Uruguay"],
  ["venezuela","VE","Venezuela"],["spain","ES","Spanien"],["portugal","PT","Portugal"],["france","FR","Frankrike"],
  ["germany","DE","Tyskland"],["italy","IT","Italien"],["netherlands","NL","Nederländerna"],["belgium","BE","Belgien"],
  ["switzerland","CH","Schweiz"],["austria","AT","Österrike"],["poland","PL","Polen"],["czech-republic","CZ","Tjeckien"],
  ["hungary","HU","Ungern"],["romania","RO","Rumänien"],["greece","GR","Grekland"],["sweden","SE","Sverige"],
  ["norway","NO","Norge"],["denmark","DK","Danmark"],["finland","FI","Finland"],["iceland","IS","Island"],
  ["ukraine","UA","Ukraina"],["russia","RU","Ryssland"],["turkey","TR","Turkiet"],["israel","IL","Israel"],
  ["united-arab-emirates","AE","Förenade Arabemiraten"],["saudi-arabia","SA","Saudiarabien"],["qatar","QA","Qatar"],
  ["kuwait","KW","Kuwait"],["bahrain","BH","Bahrain"],["oman","OM","Oman"],["iraq","IQ","Irak"],
  ["iran","IR","Iran"],["egypt","EG","Egypten"],["morocco","MA","Marocko"],["nigeria","NG","Nigeria"],
  ["ghana","GH","Ghana"],["kenya","KE","Kenya"],["uganda","UG","Uganda"],["tanzania","TZ","Tanzania"],
  ["ethiopia","ET","Etiopien"],["south-africa","ZA","Sydafrika"]
] as const;

const currencyByCountry: Record<string,string> = {
  US:"USD",CA:"CAD",GB:"GBP",AU:"AUD",NZ:"NZD",CR:"CRC",GT:"GTQ",SV:"USD",HN:"HNL",PA:"PAB",CU:"CUP",DO:"DOP",JM:"JMD",TT:"TTD",PR:"USD",IN:"INR",PK:"PKR",BD:"BDT",LK:"LKR",NP:"NPR",PH:"PHP",
  ID:"IDR",MY:"MYR",SG:"SGD",TH:"THB",VN:"VND",CN:"CNY",HK:"HKD",TW:"TWD",JP:"JPY",KR:"KRW",MX:"MXN",
  BR:"BRL",AR:"ARS",CL:"CLP",CO:"COP",PE:"PEN",EC:"USD",UY:"UYU",VE:"VES",ES:"EUR",PT:"EUR",FR:"EUR",
  DE:"EUR",IT:"EUR",NL:"EUR",BE:"EUR",CH:"CHF",AT:"EUR",PL:"PLN",CZ:"CZK",HU:"HUF",RO:"RON",GR:"EUR",
  SE:"SEK",NO:"NOK",DK:"DKK",FI:"EUR",IS:"ISK",UA:"UAH",RU:"RUB",TR:"TRY",IL:"ILS",AE:"AED",SA:"SAR",
  QA:"QAR",KW:"KWD",BH:"BHD",OM:"OMR",IQ:"IQD",IR:"IRR",EG:"EGP",MA:"MAD",NG:"NGN",GH:"GHS",KE:"KES",
  UG:"UGX",TZ:"TZS",ET:"ETB",ZA:"ZAR",IE:"EUR"
};

function decodeXml(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">")
    .replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)));
}
function tag(xml: string, name: string): string {
  const re = new RegExp("<" + name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&") + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/" + name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&") + ">", "i");
  return decodeXml(xml.match(re)?.[1] ?? "").trim();
}
function attr(xml: string, tagName: string, attrName: string): string {
  const re = new RegExp("<" + tagName + "\\b[^>]*\\b" + attrName + '="([^"]+)"', "i");
  return decodeXml(xml.match(re)?.[1] ?? "").trim();
}
function plain(s: string): string {
  return decodeXml(s.replace(/<[^>]*>/g," ").replace(/\s+/g," ")).trim();
}
function categoryFor(sourceCategory: string, title: string, description: string): string | null {
  const c = sourceCategory.toLowerCase();
  if (c.includes("wanted") || c.includes("tickets")) return null;
  const t = title.toLowerCase();
  const all = (title + " " + description).toLowerCase();
  if (/\b(a-traktor|epa-traktor|epa)\b/.test(t)) return "A-traktorer";
  if (/\b(electric scooter|e-scooter|elsparkcykel|trottinette electrique)\b/.test(t)) return "Elsparkcyklar";
  if (c.includes("cars, trucks") || c.includes("vehicles") || c.includes("cars") || c.includes("motorcycles") ||
      /\b(car for sale|used car|automobile|voiture|coche|auto for sale|sedan|suv|pickup truck|camioneta|motorhome|autocaravana|motorcycle|motorbike|motocicleta|motociclette|motorrad|surron|moped|scooter|campervan|caravan|remorque|trailer|ram 1500|toyota|honda|ford|bmw|mercedes|audi|volkswagen|nissan|hyundai|kia|chevrolet|jeep)\b/.test(t)) {
    if (/\b(moped|mopeds|vespa|scooter|scooters|ciclomotor)\b/.test(t)) return "Mopeder";
    if (/\b(motorcycle|motorbike|surron|harley|dirt bike|motorcykel|motocicleta|motociclette|motorrad|mc)\b/.test(t)) return "MC";
    if (/\b(motorhome|rv|campervan|autocaravana)\b/.test(t)) return "Husbilar";
    if (/\b(caravan|travel trailer|husvagn)\b/.test(t)) return "Husvagnar";
    if (/\b(trailer|utility trailer|remorque)\b/.test(t)) return "Släp";
    if (/\b(car|sedan|suv|pickup|truck|vehicle|automobile|voiture|coche|auto|camioneta|toyota|honda|ford|bmw|mercedes|audi|volkswagen|nissan|hyundai|kia|chevrolet|ram|jeep)\b/.test(t)) return "Bilar";
  }
  if (c.includes("rvs") || c.includes("campers") || c.includes("motorhomes")) return /\b(caravan|travel trailer|husvagn)\b/.test(t) ? "Husvagnar" : "Husbilar";
  if (c.includes("trailers") || c.includes("caravans")) return "Släp";
  if (c.includes("electronics") || c.includes("cell phones") || c.includes("computers") || c.includes("technology") || c.includes("video gaming") || c.includes("electronica") || c.includes("électronique") ||
      /\b(nintendo|switch 2|playstation|xbox|headphones|earbuds|laptop|notebook|computer|desktop pc|tablet|ipad|iphone|smartphone|mobile phone|television|smart tv|monitor|camera|speaker|audio system|graphics card|gpu|video game console)\b/.test(all)) return "Elektronik";
  if (c.includes("photo") || c.includes("music instruments") || c.includes("cds") || c.includes("books")) return "Övrigt";
  if (c.includes("tools") || c.includes("tooling") || c.includes("heavy equipment") || c.includes("herramientas") || c.includes("outils") || c.includes("werkzeuge") ||
      /\b(power tool|drill|circular saw|chainsaw|wrench|tool set|compressor|welder|herramienta|taladro|sierra circular|motosierra|clé anglaise|perceuse|werkzeug|bohrmaschine|kettensäge)\b/.test(all)) return "Verktyg";
  if (c.includes("furniture") || c.includes("appliances") || c.includes("household") || c.includes("home & garden") || c.includes("home and garden") || c.includes("meubles") || c.includes("muebles") || c.includes("möbel") ||
      /\b(sofa|couch|sectional|armchair|dining table|coffee table|chair|bed frame|mattress|wardrobe|dresser|refrigerator|fridge|freezer|washing machine|washer|dryer|dishwasher|oven|microwave|furniture)\b/.test(all)) return "Hem & inredning";
  if (c.includes("clothes") || c.includes("clothing") || c.includes("fashion") || c.includes("accessories") ||
      /\b(jacket|jackets|coat|dress|jeans|sneakers|shoes|boots|handbag|clothing|clothes|hoodie|t-shirt|shirt|sweater|apparel|trousers|trainers)\b/.test(all)) return "Kläder & skor";
  if (c.includes("baby") || c.includes("kid stuff") || c.includes("kids") || c.includes("children") || c.includes("toys") || c.includes("games") ||
      /\b(stroller|pram|baby crib|baby seat|toddler|kids toy|lego set|soft toy|soft toys|teddy bear|doll|action figure|toy)\b/.test(all)) return "Barn & familj";
  if (c.includes("sporting") || c.includes("sports") || c.includes("bikes") || c.includes("outdoors") ||
      /\b(bicycle|bike|hybrid bike|mountain bike|road bike|fishing rod|treadmill|gym equipment|camping tent|kayak)\b/.test(all)) return "Fritid & sport";
  if (c.includes("auto parts") || /\b(car parts|auto parts|spare parts)\b/.test(all)) return "Bilar";
  if (c.includes("toys") || c.includes("games") || /\b(toy|toys|board game|video game|lego)\b/.test(all)) return "Barn & familj";
  if (c.includes("antiques") || c.includes("jewelry") || c.includes("farm") || c.includes("garden") || c.includes("boats") ||
      c.includes("books") || c.includes("arts") || c.includes("crafts") || c.includes("collectibles") || c.includes("free stuff") ||
      c.includes("barter") || c.includes("general") || c.includes("beauty") || c.includes("health") || c.includes("materials") ||
      /\b(antique|jewellery|jewelry|watch|collectible|vinyl record|musical instrument|garden equipment|boat|books?|artwork|craft|free stuff|barter)\b/.test(all)) return "Övrigt";
  if (c.includes("for sale") || c.includes("for-sale")) return "Övrigt";
  return null;
}
function currencyAndPrice(description: string, cc: string): {price:number|null,currency:string} {
  const currency = currencyByCountry[cc] ?? "USD";
  const patterns = [
    /(?:asking\s+price|price|pris|precio|prix|preis|prezzo)\s*[:\-]?\s*(?:USD|CAD|AUD|NZD|GBP|EUR|INR|SEK|NOK|DKK|CHF|PLN|AED|GTQ|HNL|PAB|CUP|DOP|JMD|TTD|R\$|\$|£|€)?\s*([0-9][0-9,\.\s]{0,14})/i,
    /(?:USD|CAD|AUD|NZD|GBP|EUR|INR|SEK|NOK|DKK|CHF|PLN|AED)\s*([0-9][0-9,\.\s]{0,14})/i,
    /[\$£€]\s*([0-9][0-9,\.\s]{0,14})/
  ];
  for (const re of patterns) {
    const m = description.match(re);
    if (m?.[1]) {
      const raw = m[1].trim().replace(/\s/g,"");
      const normalized = raw.includes(",") && raw.includes(".") ? raw.replace(/,/g,"") : raw.replace(/,/g,"");
      const n = Number(normalized);
      if (Number.isFinite(n) && n > 0 && n < 100000000) return {price:n,currency};
    }
  }
  return {price:null,currency};
}
function suspicious(text: string): boolean {
  const blocked = [
    /\b(payday loan|cash advance|crypto investment|bitcoin investment|escort|adult services|pesticide|poison|chemical supply|prescription drugs|misoprostol|cytotec|no prescription required|without prescription|prescription not required|antibiotics|controlled medication|miracle cure|weight loss pills|wire transfer only|deposit before viewing|job vacancy|room for rent|apartment for rent|course|training|work from home|job|jobs|vacancy|vacancies|paid task|photo task|moving service|moving help|travel options|book your|vacation|holiday package|cleaning service|plumbing service|web design|seo service|consulting|tutoring|lesson|lessons|classes|classroom|handyman|pet sitting|babysitting|delivery service|transport service|repair service|installation service|maintenance service|appliance repair|repair in|repair services|service center|service centre|technician|game night|board game night|meetup|meet up|party|parties|event|events|social gathering|watch .* videos|video subtitles|livebridge|streaming service|translation app|language app|tickets?|event pass|admission ticket|reservation|printable pdf|pdf download|digital download|downloadable|e-?book|digital file|domain only|website only|domain for sale|website for sale)\b/i,
    /\b(\d+\s*(br|ba)|apartment|rental|lease|tenanted flat|investment flat|real estate|property investment|rooms rented|monthly rent|coliving)\b|\/mo\b/i,
    /\b(bathroom renovation|renovation service|consultants?|bookkeeping|tax prep|spiritual readings?|healing healer|airport transfers?|golf transfers?|private airport transfer|service-area business)\b/i,
    /\b(flea market|swap meet|vendor event|market event)\b/i,
    /^\s*caut\b|\b(caut să cumpăr|caut sa cumpar|wanted to buy|looking to buy|seeking to buy)\b/i,
    /\b(wholesale|wholesalers|distribution partners|telegram channel|free worldwide shipping|browse our extensive selection|clothing store|different styles, colors and sizes available|available designs and pictures|sneakersbasket|germannstor|each item sold separately|full range of sizes|sizes ranging from)\b/i,
    /\b(dietary supplement|supplement drink mix|supplement in capsules|health supplements?|nmn capsules|skincare|face fluid|cosmetics|newly released|christmas gift idea|product link|store price|starting price|minimum order|min order|temu\.to|printify\.me|shop artworks|business for sale|selling a business|first session free|stretching session|duct cleaning|furnace cleaning|general listing|scrap4fun|cricut ecuador|call to book|book a live session|ready business|готовый бизнес|продам готовый бизнес)\b/i,
    /\b(artheroes\.com|shop[- ]artworks|alamiengroup\.com|solartodo limited|cricut ecuador|scrap4fun|2pairs\/lot|get coupon|retro basketball jersey|retro sports jerseys|متجر ايوان سنتر|for offices and companies|site work confirmed per machine|center-pivot retrofit kit)\b/i,
    /\b(plotter de corte|guía digital|guia digital|digital guide|pdf\s*(download|guide)|downloadable pdf|e-?book)\b|\bpdf\b/i,
    /\b(anxiety pills|white powder|cocaine|heroin|fentanyl|methamphetamine|methamphetamine|opioids?|oxycodone|xanax|alprazolam|diazepam|clonazepam|adderall|stimulant pills|buy pills|buy powder|telegram@|telegram channel)\b/i,
    /\b(best ai tools to create|listingrva ai|décapage de billets|decapage de billets|nettoyage de billets|ssd solution monetaire|monetaire laboratoire|supplements and peptides|peptides tested|p3ps|peptides?|luckanime\.com|sneakers basket|fan-inspired|starting at \$[0-9]|order here|model options|shop our collection|a closer look at our|akc registered.*puppies|christmas trees for sale|multiple sizes available|brand-new refrigerators|stock is limited|deliver everywhere in the united states|goldenstatefoods\.com|njbinglab|pfa filter columns|pfa crucible|facebook\.com\/marketplace\/item)\b/i,
    /\b(lm electronics|official warranty.*cod|building permits.*suppliers|builder profiles|public mobile canada|new customers get \$|rakuten canada|new members get \$|materialsdesk|inventory and receiving kit|tattoo artist|maltipoo puppies|puppies for sale|norel dr wilsz|bridal makeup artist|mindset coaching|dry fruits, nuts, seeds|where to buy bengali fish|menu template|editable english.*chinese takeaway|industrial lubricants.*supplier|maintenance products supplier)\b/i,
    /\b(csv cleanup script|digital eating-plan guide|digital soup meal plan|digital fasting program|ageless body secret|quick note on the digital|double block and bleed valves|fep dropper bottle|gas washing bottles|solar street lights.*manufacturer|solar garden lights manufacturer|gym equipment manufacturer|commercial gym equipment|maquina de sentadilla hack|máquina de sentadilla hack|maquina de poleas comercial|máquina de poleas comercial|gimnasios profesionales|gimnasios en méxico|supplier of .*valves|manufacturer of .*lights|vacuum pump.*vacuum tank)\b/i
  ];
  return blocked.some(pattern => pattern.test(text)) ||
    /\b(domain|website)\b.*\b(zu verkaufen|for sale)\b/i.test(text);
}
function parseItems(data: string, cc: string, countryName: string, diagnostics: Record<string,number>) {
  const out: Record<string,unknown>[] = [];
  const now = Date.now();
  const reject = (reason:string) => { diagnostics[reason] = (diagnostics[reason] ?? 0) + 1; };
  const add = (raw: {title:string; id:string; link:string; date:string; category:string; description:string; image:string}) => {
    diagnostics.items_seen = (diagnostics.items_seen ?? 0) + 1;
    const title = plain(raw.title).slice(0,250);
    const link = raw.link || raw.id;
    if (!title || !/^https:\/\/postadz\.com\/ad\/[0-9a-f-]{36}$/i.test(link)) { reject("missing_title_or_valid_link"); return; }
    const published = Date.parse(raw.date);
    if (!Number.isFinite(published) || published < now - MAX_AGE_DAYS*86400000 || published > now + 86400000) { reject("missing_invalid_or_older_than_30_days"); return; }
    const description = plain(raw.description).slice(0,3500);
    if (!description) { reject("missing_description"); return; }
    if (suspicious(title + " " + description)) { reject("blocked_content_or_non_product"); return; }
    const category = categoryFor(plain(raw.category),title,description);
    if (!category) { reject("unmapped_category"); return; }
    const image = raw.image || (raw.description.match(/<img\b[^>]*\bsrc=["'](https:\/\/[^"']+)["']/i)?.[1] ?? "");
    if (!image || !/^https:\/\//i.test(image)) { reject("missing_https_image"); return; }
    diagnostics.accepted = (diagnostics.accepted ?? 0) + 1;
    const loc = description.match(/(?:location|located in|place)\s*:\s*([^\n\r.]{2,100})/i)?.[1]?.trim();
    const p = currencyAndPrice(title + " " + description,cc);
    out.push({
      source_key:"postadz", external_id:link.split("/").pop()!, source_name:"Post Adz", source_url:link,
      company_name:"Säljare via Post Adz", title, description, price:p.price, currency:p.currency, category,
      location:loc ? loc.slice(0,180) + ", " + countryName : countryName,
      country_code:cc, image_url:image, status:"pending", permission_confirmed:true, permission_reference:PERMISSION,
      starts_at:new Date(published).toISOString(),
      expires_at:new Date(published + MAX_AGE_DAYS*86400000).toISOString(),
      updated_at:new Date().toISOString()
    });
  };
  if (/^\s*[{[]/.test(data)) {
    try {
      const feed = JSON.parse(data);
      if (Array.isArray(feed.items)) for (const item of feed.items) {
        const attachments = Array.isArray(item.attachments) ? item.attachments : [];
        const image = attachments.find((a:Record<string,unknown>)=>String(a.mime_type??"").startsWith("image/"))?.url ?? "";
        add({title:String(item.title??""),id:String(item.id??""),link:String(item.url??item.external_url??""),date:String(item.date_modified??item.date_published??""),category:Array.isArray(item.tags)?item.tags.join(" "):"",description:String(item.content_text??item.content_html??item.summary??""),image:String(image)});
      }
      return out;
    } catch (e) { throw new Error("Invalid JSON feed: " + String(e).slice(0,120)); }
  }
  const blocks = [...data.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)];
  for (const match of blocks) {
    const item = match[2];
    const isAtom = match[1].toLowerCase()==="entry";
    const link = isAtom
      ? (item.match(/<link\b(?=[^>]*\brel=["']alternate["'])[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i)?.[1] ?? item.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i)?.[1] ?? "")
      : tag(item,"link");
    const id = isAtom ? tag(item,"id") : tag(item,"guid");
    const description = tag(item,"content:encoded") || tag(item,"content") || tag(item,"description") || tag(item,"summary");
    const image = attr(item,"enclosure","url") || attr(item,"media:content","url") || attr(item,"media:thumbnail","url") ||
      (item.match(/<link\b(?=[^>]*\brel=["']enclosure["'])[^>]*\bhref=["'](https:\/\/[^"']+)["']/i)?.[1] ?? "");
    add({
      title:tag(item,"title"), id, link, date:tag(item,"updated") || tag(item,"pubDate") || tag(item,"published"),
      category:tag(item,"category"), description, image
    });
  }
  return out;
}
function contentKey(row: Record<string,unknown>): string {
  const title = String(row.title ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  return title + "|" + String(row.category ?? "") + "|" + String(row.price ?? "");
}

type FeedSource = { url: string; cc: string; name: string };
function xmlAttr(attrs: string, name: string): string {
  const match = attrs.match(new RegExp("\\b" + name + "=[\"']([^\"']+)[\"']", "i"));
  return (match?.[1] ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");
}
async function loadFeedSources(): Promise<{feeds: FeedSource[]; mode: string}> {
  const fallback: FeedSource[] = [
    ...countries.map(([slug,cc,name]) => ({url: FEED_BASE + "?country=" + slug + "&category=for-sale", cc, name})),
    ...countries.map(([slug,cc,name]) => ({url: FEED_BASE + "?country=" + slug + "&category=vehicles", cc, name}))
  ];
  try {
    const response = await fetch("https://postadz.com/feeds.opml", {
      headers: {"Accept":"text/x-opml, application/xml, text/xml"},
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error("OPML HTTP " + response.status);
    const opml = await response.text();
    const feeds: FeedSource[] = [];
    const seen = new Set<string>();
    for (const match of opml.matchAll(/<outline\b([^>]*)>/gi)) {
      const attrs = match[1];
      const rawUrl = xmlAttr(attrs, "xmlUrl");
      if (!rawUrl) continue;
      let url: URL;
      try { url = new URL(rawUrl); } catch { continue; }
      if (url.protocol !== "https:" || url.hostname !== "govfusjyabfwujvykbkh.supabase.co") continue;
      if (!url.pathname.includes("/functions/v1/rss")) continue;
      const label = xmlAttr(attrs, "text") || xmlAttr(attrs, "title");
      const countrySlug = url.searchParams.get("country");
      const stateSlug = url.searchParams.get("state");
      let cc = "US";
      let name = label || "USA";
      if (countrySlug) {
        const country = countries.find(([slug]) => slug === countrySlug);
        if (!country) continue;
        cc = country[1];
        name = country[2];
      } else if (stateSlug) {
        cc = "US";
        name = (label || stateSlug.replace(/-/g, " ")) + ", USA";
      } else if (/\/functions\/v1\/rss\/[^/]+$/.test(url.pathname)) {
        cc = "US";
        name = (label || url.pathname.split("/").pop()?.replace(/-/g, " ") || "USA") + ", USA";
      } else {
        continue;
      }
      url.searchParams.set("category", "for-sale");
      const normalized = url.toString();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      feeds.push({url: normalized, cc, name});
    }
    if (feeds.length >= 80) {
      const vehicleFeeds: FeedSource[] = countries.map(([slug,cc,name]) => ({
        url: FEED_BASE + "?country=" + slug + "&category=vehicles", cc, name
      }));
      const countryFeeds = feeds.filter(feed => new URL(feed.url).searchParams.has("country"));
      const localFeeds = feeds.filter(feed => !new URL(feed.url).searchParams.has("country"));
      const combined = [...countryFeeds, ...vehicleFeeds, ...localFeeds];
      const uniqueFeeds = [...new Map(combined.map(feed => [feed.url, feed])).values()];
      return {feeds: uniqueFeeds, mode: "postadz-global-countries-first+vehicle-feeds+local-feeds"};
    }
    throw new Error("OPML contained only " + feeds.length + " usable feeds");
  } catch (error) {
    return {feeds: fallback, mode: "country-fallback: " + String(error).slice(0,100)};
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed",{status:405});
  if (!SUPABASE_URL || !SERVICE_KEY) return Response.json({error:"Missing Supabase configuration"},{status:503});
  const stateResponse = await fetch(SUPABASE_URL + "/rest/v1/begavo_external_feed_state?id=eq.1&select=next_country_index,trigger_secret", {
    headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY}
  });
  if (!stateResponse.ok) return Response.json({error:"Importer state unavailable"},{status:500});
  const stateRows = await stateResponse.json();
  const triggerSecret = String(stateRows?.[0]?.trigger_secret ?? "");
  if (!triggerSecret || req.headers.get("x-begavo-trigger") !== triggerSecret) return Response.json({error:"Unauthorized trigger"},{status:401});
  const feedErrors: string[] = [];
  const diagnostics: Record<string,number> = {};
  const loadedFeeds = await loadFeedSources();
  const feedSources = loadedFeeds.feeds;
  const cursor = Number(stateRows?.[0]?.next_country_index ?? 0) % feedSources.length;
  const selected = Array.from({length:Math.min(24,feedSources.length)},(_,i)=>feedSources[(cursor+i)%feedSources.length]);
  const collected: Record<string,unknown>[] = [];
  let feedsOk = 0;
  let feedsWithAds = 0;
  for (let i=0;i<selected.length;i+=8) {
    const batch = selected.slice(i,i+8);
    const results = await Promise.all(batch.map(async (feed) => {
      try {
        const response = await fetch(feed.url, {headers:{"Accept":"application/feed+json, application/atom+xml, application/rss+xml;q=0.9, */*;q=0.5"},signal:AbortSignal.timeout(12000)});
        if (!response.ok) throw new Error("HTTP " + response.status);
        const xml = await response.text();
        if (!xml.includes("<rss") && !xml.includes("<feed") && !/^\s*[{[]/.test(xml)) throw new Error("Unsupported feed format");
        const feedDiagnostics: Record<string,number> = {};
        const rows = parseItems(xml,feed.cc,feed.name,feedDiagnostics);
        return {cc:feed.cc,rows,feedDiagnostics};
      } catch (e) {
        feedErrors.push(feed.name + ": " + String(e).slice(0,100));
        return {cc:feed.cc,rows:[] as Record<string,unknown>[],feedDiagnostics:{feed_fetch_or_parse_error:1}};
      }
    }));
    for (const result of results) {
      feedsOk++;
      if (result.rows.length) feedsWithAds++;
      for (const [key,value] of Object.entries(result.feedDiagnostics ?? {})) diagnostics[key] = (diagnostics[key] ?? 0) + Number(value);
      collected.push(...result.rows);
    }
  }
  const unique = new Map<string,Record<string,unknown>>();
  for (const row of collected) unique.set(String(row.external_id),row);
  const existingResponse = await fetch(SUPABASE_URL + "/rest/v1/begavo_external_ads?source_key=eq.postadz&select=external_id,title,category,price,status&limit=10000", {
    headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY}
  });
  if (!existingResponse.ok) return Response.json({error:"Existing listing check failed"},{status:500});
  const existingRows = await existingResponse.json();
  const existingById = new Map<string,Record<string,unknown>>(
    (existingRows ?? []).map((r:Record<string,unknown>)=>[String(r.external_id),r])
  );
  // Previously rejected records must be re-evaluated. The old importer
  // skipped every known external_id, which made a corrected feed item
  // permanently ineligible even when it later gained a valid image/category.
  const seenContent = new Set<string>(
    (existingRows ?? [])
      .filter((r:Record<string,unknown>)=>r.status==="approved")
      .map((r:Record<string,unknown>)=>contentKey(r))
  );
  const rows: Record<string,unknown>[] = [];
  let previouslyRejectedRechecked = 0;
  let alreadyApprovedSkipped = 0;
  let duplicateContentSkipped = 0;
  for (const row of unique.values()) {
    const existing = existingById.get(String(row.external_id));
    if (existing?.status === "approved") { alreadyApprovedSkipped++; continue; }
    if (existing?.status === "rejected") previouslyRejectedRechecked++;
    const key = contentKey(row);
    if (seenContent.has(key)) { duplicateContentSkipped++; continue; }
    seenContent.add(key);
    rows.push(row);
  }
  const limitedRows = rows.slice(0,500);
  let imported = 0;
  for (let i=0;i<rows.length;i+=100) {
    const batch = rows.slice(i,i+100);
    const response = await fetch(SUPABASE_URL + "/rest/v1/begavo_external_ads?on_conflict=source_key,external_id",{
      method:"POST",
      headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=representation"},
      body:JSON.stringify(batch)
    });
    if (!response.ok) {
      const error = await response.text();
      console.error("Post Adz upsert failed",response.status,error.slice(0,500));
      return Response.json({error:"Database import failed",feeds_checked:feedsOk,items_found:rows.length},{status:500});
    }
    const saved = await response.json();
    imported += Array.isArray(saved) ? saved.length : batch.length;
  }
  const nextCursor = (cursor + selected.length) % feedSources.length;
  const stateUpdate = await fetch(SUPABASE_URL + "/rest/v1/begavo_external_feed_state?id=eq.1", {
    method:"PATCH",
    headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"Content-Type":"application/json",Prefer:"return=minimal"},
    body:JSON.stringify({next_country_index:nextCursor,last_run_at:new Date().toISOString(),last_result:{feeds_checked:feedsOk,feeds_with_ads:feedsWithAds,eligible_items:rows.length,imported,feed_sources_total:feedSources.length,feed_source_mode:loadedFeeds.mode,previously_rejected_rechecked:previouslyRejectedRechecked,already_approved_skipped:alreadyApprovedSkipped,duplicate_content_skipped:duplicateContentSkipped,filter_diagnostics:diagnostics,feed_errors:feedErrors.slice(0,10)},updated_at:new Date().toISOString()})
  });
  if (!stateUpdate.ok) console.error("Could not save importer cursor",await stateUpdate.text());
  return Response.json({success:true,feeds_checked:feedsOk,feeds_with_ads:feedsWithAds,eligible_items:limitedRows.length,imported,next_country_index:nextCursor,feed_sources_total:feedSources.length,feed_source_mode:loadedFeeds.mode,previously_rejected_rechecked:previouslyRejectedRechecked,already_approved_skipped:alreadyApprovedSkipped,duplicate_content_skipped:duplicateContentSkipped,filter_diagnostics:diagnostics,feed_errors:feedErrors.slice(0,10)});
});