import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const HEADERS = { apikey: KEY, Authorization: "Bearer " + KEY };
const JSON_HEADERS = { ...HEADERS, "Content-Type": "application/json" };

function clean(v: unknown, max = 500): string {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}
function feedUrl(value: string): boolean {
  try {
    const u = new URL(value);
    const h = u.hostname.toLowerCase();
    return u.protocol === "https:" && !u.username && !u.password &&
      (h === "feedflock.app" || h.endsWith(".feedflock.app")) &&
      !h.startsWith("localhost") && !h.includes("..");
  } catch { return false; }
}
function validExternalHttps(value: string): boolean {
  try {
    const u = new URL(value);
    const h = u.hostname.toLowerCase();
    return u.protocol === "https:" && !u.username && !u.password &&
      h.includes(".") && h !== "localhost" && !h.endsWith(".local") &&
      !h.endsWith(".internal") && !/^(\u005cd{1,3}\u005c.){3}\u005cd{1,3}$/.test(h) &&
      !h.startsWith("[") && !h.includes("..");
  } catch { return false; }
}
function category(raw: string): string {
  const s = raw.toLowerCase();
  if (/caravan|caravans/.test(s)) return "Husvagnar";
  if (/motorhome|camper|rv/.test(s)) return "Husbilar";
  if (/trailer/.test(s)) return "Släp";
  if (/motorcycle|motorbike|motorcykel|mc/.test(s)) return "MC";
  if (/moped/.test(s)) return "Mopeder";
  if (/scooter|kickbike|elspark/.test(s)) return "Elsparkcyklar";
  if (/car|automobile|vehicle|bil/.test(s)) return "Bilar";
  if (/tool|equipment|verktyg/.test(s)) return "Verktyg";
  if (/electronic|computer|phone|electronics/.test(s)) return "Elektronik";
  if (/clothing|shoe|apparel|fashion/.test(s)) return "Kläder & skor";
  if (/home|furniture|interior|household/.test(s)) return "Hem & inredning";
  if (/child|baby|family|toy/.test(s)) return "Barn & familj";
  if (/sport|leisure|outdoor|snowboard|bike|bicycle/.test(s)) return "Fritid & sport";
  return "Övrigt";
}
async function rest(path: string, init: RequestInit = {}) {
  return await fetch(SUPABASE_URL + "/rest/v1/" + path, { ...init, headers: { ...JSON_HEADERS, ...(init.headers ?? {}) } });
}
async function expireByPermission(permission: string) {
  const q = "begavo_external_ads?source_key=eq.feedflock&permission_reference=eq." +
    encodeURIComponent(permission) + "&status=eq.approved";
  return await rest(q, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "expired", updated_at: new Date().toISOString() }) });
}
async function fetchFeed(rawUrl: string): Promise<Response> {
  if (!feedUrl(rawUrl)) throw new Error("Feed URL must use the Feedflock HTTPS domain");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(rawUrl, { method: "GET", redirect: "manual", signal: controller.signal, headers: { Accept: "application/json" } });
  } finally { clearTimeout(timeout); }
}
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("POST required", { status: 405 });
  if (!SUPABASE_URL || !KEY) return new Response("Service unavailable", { status: 503 });
  try {
    const stateRes = await rest("begavo_external_feed_state?id=eq.1&select=trigger_secret&limit=1");
    if (!stateRes.ok) return new Response("Authentication unavailable", { status: 503 });
    const state = await stateRes.json();
    const expected = state?.[0]?.trigger_secret;
    const supplied = req.headers.get("x-begavo-trigger") ?? "";
    if (!expected || !supplied || supplied !== expected) return new Response("Unauthorized", { status: 401 });

    const reqRes = await rest("begavo_feed_connection_requests?status=in.(approved,connected)&select=id,company_name,country_code,feed_url,permission_reference,status&order=created_at.asc&limit=5");
    if (!reqRes.ok) { const detail = (await reqRes.text()).slice(0, 500); console.error("Approved feed query failed", reqRes.status, detail); return new Response("Feed query error " + reqRes.status + ": " + detail, { status: 503 }); }
    const feeds = await reqRes.json();
    const result = { checked: feeds.length, imported: 0, expired: 0, skipped: 0, errors: 0 };
    for (const feed of feeds) {
      try {
        const response = await fetchFeed(feed.feed_url);
        const feedStatus = clean(response.headers.get("x-feed-status"), 40).toLowerCase();
        if (response.status === 403 || response.status === 404 || feedStatus === "paused") {
          const expired = await expireByPermission(feed.permission_reference);
          if (!expired.ok) throw new Error("Could not expire opted-out listings");
          result.expired++;
          continue;
        }
        if (!response.ok) { result.skipped++; continue; }
        const raw = await response.text();
        if (new TextEncoder().encode(raw).length > 5_000_000) throw new Error("Feed exceeds 5 MB");
        const payload = JSON.parse(raw);
        const listings = Array.isArray(payload) ? payload :
          (Array.isArray(payload?.listningar) ? payload.listningar : (Array.isArray(payload?.listings) ? payload.listings :
          (Array.isArray(payload?.items) ? payload.items :
          (Array.isArray(payload?.products) ? payload.products : null))));
        const merchantId = clean(payload?.merchant_id || payload?.merchant?.id || feed.id, 200);
        if (!merchantId || !listings || listings.length > 2000) throw new Error("Invalid Feedflock JSON snapshot");

        const rows = [];
        const seen = new Set<string>();
        for (const ad of listings) {
          const ext = clean(ad?.external_id || ad?.extern_id || ad?.id || ad?.sku || ad?.variant_id, 200);
          const title = clean(ad?.title || ad?.titel || ad?.name || ad?.product_title, 300);
          const company = clean(ad?.company_name || ad?.företagsnamn || ad?.merchant_name || payload?.merchant_name || feed.company_name, 200);
          const sourceUrl = clean(ad?.source_url || ad?.product_url || ad?.url || ad?.link, 2000);
          const imageCandidate = ad?.image_url || ad?.bild_url || ad?.bild || ad?.image || ad?.featured_image ||
            (Array.isArray(ad?.images) ? (typeof ad.images[0] === "string" ? ad.images[0] : ad.images[0]?.url) : "");
          const imageUrl = clean(imageCandidate, 2000);
          const country = clean(ad?.country_code || ad?.land || ad?.country || payload?.country_code || payload?.land || feed.country_code, 2).toUpperCase();
          const categoryValue = ad?.category?.name || ad?.category_name || ad?.kategori || ad?.category || ad?.product_type || "";
          const rawCategory = clean(categoryValue, 100);
          const availability = clean(ad?.availability || ad?.stock_status || ad?.inventory_status || ad?.lagerstatus || ad?.status, 40).toLowerCase().replace(/[ -]+/g, "_");
          const unavailable = ["out_of_stock", "sold", "sold_out", "unavailable", "archived", "draft", "deleted", "false", "0"].includes(availability) ||
            ad?.available === false || ad?.in_stock === false;
          if (!ext || !title || !company || !validExternalHttps(sourceUrl) || !validExternalHttps(imageUrl) || !/^[A-Z]{2}$/.test(country) || !rawCategory || unavailable) continue;
          if (availability && !["in_stock", "available", "active", "instock", "true", "1", "on_hand", "published"].includes(availability)) continue;
          const stableId = merchantId + ":" + ext;
          seen.add(stableId);
          const priceValue = ad?.price?.amount ?? ad?.price?.value ?? ad?.price ?? ad?.pris;
          const price = priceValue === null || priceValue === undefined || priceValue === "" ? null : Number(priceValue);
          if (price !== null && (!Number.isFinite(price) || price < 0)) continue;
          const description = clean(ad?.description || ad?.beskrivning || ad?.body_html || ad?.body || ad?.summary, 5000);
          const condition = clean(ad?.condition || ad?.skick || ad?.item_condition, 40);
          const currency = clean(ad?.currency || ad?.valuta || ad?.price?.currency || payload?.currency || payload?.valuta, 3).toUpperCase();
          rows.push({
            source_key: "feedflock", external_id: stableId, merchant_id: merchantId,
            source_name: "Feedflock", source_url: sourceUrl, company_name: company,
            title, description: [description, condition ? "Skick: " + condition : ""].filter(Boolean).join("\n") || null,
            price, currency: currency || null,
            category: category(rawCategory), location: clean(ad?.location || ad?.city, 200) || null,
            country_code: country, image_url: imageUrl, permission_confirmed: true,
            permission_reference: feed.permission_reference, status: "pending",
            expires_at: ad?.expires_at && !Number.isNaN(Date.parse(ad.expires_at)) ? new Date(ad.expires_at).toISOString() : null,
            updated_at: new Date().toISOString()
          });
        }

        if (rows.length) {
          const upsert = await rest("begavo_external_ads?on_conflict=source_key,external_id", {
            method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows)
          });
          if (!upsert.ok) throw new Error("Listing upsert failed");
          result.imported += rows.length;
        }

        const existingRes = await rest("begavo_external_ads?source_key=eq.feedflock&permission_reference=eq." +
          encodeURIComponent(feed.permission_reference) + "&status=eq.approved&select=id,external_id&limit=5000");
        if (!existingRes.ok) throw new Error("Could not reconcile feed snapshot");
        const existing = await existingRes.json();
        const obsolete = existing.filter((item: any) => !seen.has(item.external_id)).map((item: any) => item.id);
        for (let i = 0; i < obsolete.length; i += 100) {
          const ids = obsolete.slice(i, i + 100);
          if (!ids.length) continue;
          const patch = await rest("begavo_external_ads?id=in.(" + ids.join(",") + ")", {
            method: "PATCH", headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ status: "expired", updated_at: new Date().toISOString() })
          });
          if (!patch.ok) throw new Error("Could not expire removed listings");
          result.expired += ids.length;
        }
        const mark = await rest("begavo_feed_connection_requests?id=eq." + feed.id, {
          method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "connected", updated_at: new Date().toISOString() })
        });
        if (!mark.ok) throw new Error("Could not update feed connection status");
      } catch (e) {
        result.errors++;
        console.error("Feedflock pull failed for request", feed.id, e);
      }
    }
    return new Response(JSON.stringify({ success: true, source: "feedflock", ...result }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  } catch (e) {
    console.error("Feedflock puller failed", e);
    return new Response(JSON.stringify({ error: "Feed pull failed" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});