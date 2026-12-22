import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BOOKNOFEES_API_KEY = Deno.env.get("BOOKNOFEES_API_KEY") ?? "";
const API = "https://booknofees.com/api/v1/stays/search";
const COUNTRIES = ["SE", "DE", "ES", "IT"];
const PERMISSION = "BookNoFees approved BEGAVO Open Partner API publisher access; email confirmation 2026-12-21";

const headers = {
  apikey: SERVICE_KEY,
  Authorization: "Bearer " + SERVICE_KEY,
  "Content-Type": "application/json"
};

function clean(value: unknown, max = 500): string {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function pick(obj: Record<string, any>, keys: string[]): any {
  for (const key of keys) {
    const value = obj?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return null;
}
function itemsFrom(payload: any): Record<string, any>[] {
  if (Array.isArray(payload)) return payload;
  for (const value of [payload?.stays, payload?.items, payload?.results, payload?.listings, payload?.data]) {
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.stays)) return value.stays;
    if (Array.isArray(value?.items)) return value.items;
  }
  return [];
}
function firstImage(stay: Record<string, any>): string | null {
  const images = stay.images ?? stay.photos ?? stay.gallery ?? [];
  if (Array.isArray(images)) {
    for (const item of images) {
      const url = typeof item === "string" ? item : pick(item ?? {}, ["url", "src", "image_url", "original_url"]);
      if (typeof url === "string" && /^https:\/\//i.test(url)) return clean(url, 2000);
    }
  }
  const image = pick(stay, ["photo_url", "image_url", "cover_image", "main_image", "thumbnail"]);
  return typeof image === "string" && /^https:\/\//i.test(image) ? clean(image, 2000) : null;
}
function priceValue(stay: Record<string, any>): number | null {
  const raw = pick(stay, ["price", "price_from", "nightly_price"]);
  const candidate = typeof raw === "object" ? pick(raw, ["amount", "value"]) : raw;
  if (candidate === null) return null;
  const n = Number(String(candidate).replace(",", ".").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function normalize(stay: Record<string, any>, country: string) {
  const id = clean(pick(stay, ["id", "uuid", "listing_uuid", "property_id"]), 200);
  const title = clean(pick(stay, ["title", "name", "headline"]), 300);
  const url = clean(pick(stay, ["url", "canonical_url", "listing_url", "public_url"]), 2000);
  if (!id || !title || !/^https:\/\//i.test(url)) return null;
  const rawCountry = pick(stay, ["country_code", "country_iso", "country"]);
  const countryCode = clean(rawCountry ?? country, 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(countryCode)) return null;
  const destination = clean(pick(stay, ["destination", "town", "city", "location", "region"]), 200);
  const host = clean(pick(stay, ["host_name", "owner_name", "property_manager", "company_name"]), 200);
  const description = clean(pick(stay, ["description", "summary", "short_description"]), 5000);
  const currency = clean(pick(stay, ["currency", "price_currency"]) ?? (stay.price && typeof stay.price === "object" ? stay.price.currency : ""), 3).toUpperCase();
  return {
    source_key: "booknofees",
    external_id: id,
    source_name: "BookNoFees",
    source_url: url,
    company_name: host || "BookNoFees",
    title,
    description: description || null,
    price: priceValue(stay),
    currency: currency || null,
    category: "Semesterboenden",
    location: destination || null,
    country_code: countryCode,
    image_url: firstImage(stay),
    permission_confirmed: true,
    permission_reference: PERMISSION,
    status: "pending",
    source_metadata: stay,
    updated_at: new Date().toISOString()
  };
}
async function rest(path: string, init: RequestInit = {}) {
  return fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) }
  });
}
async function fetchCountry(country: string) {
  const url = new URL(API);
  // Use only the documented Partner API search parameters.
  url.searchParams.set("country", country);
  url.searchParams.set("guests", "2");
  const response = await fetch(url.toString(), {
    headers: {
      Authorization: "Bearer " + BOOKNOFEES_API_KEY,
      Accept: "application/json",
      "User-Agent": "BEGAVO-Publisher/1.0 (+https://begavo.se)"
    },
    signal: AbortSignal.timeout(25000)
  });
  const body = await response.text();
  if (!response.ok) {
    // Keep diagnostics useful without logging credentials or response headers.
    throw new Error("BookNoFees " + country + " HTTP " + response.status + ": " + clean(body, 700));
  }
  let payload: any;
  try { payload = JSON.parse(body); } catch { throw new Error("BookNoFees " + country + " returned non-JSON response"); }
  return itemsFrom(payload);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("POST required", { status: 405 });
  if (!SUPABASE_URL || !SERVICE_KEY || !BOOKNOFEES_API_KEY) {
    return Response.json({ error: "BookNoFees integration is not configured" }, { status: 503 });
  }
  try {
    const stateResponse = await rest("begavo_external_feed_state?id=eq.1&select=trigger_secret");
    if (!stateResponse.ok) return Response.json({ error: "Trigger state unavailable" }, { status: 503 });
    const state = await stateResponse.json();
    const expected = state?.[0]?.trigger_secret;
    if (!expected || req.headers.get("x-begavo-trigger") !== expected) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const all: Record<string, any>[] = [];
    const countryCounts: Record<string, number> = {};
    for (const country of COUNTRIES) {
      const stays = await fetchCountry(country);
      countryCounts[country] = stays.length;
      for (const stay of stays) {
        const row = normalize(stay, country);
        if (row) all.push(row);
      }
    }

    const deduped = new Map<string, Record<string, any>>();
    for (const row of all) deduped.set(row.external_id, row);
    const rows = [...deduped.values()];

    for (let i = 0; i < rows.length; i += 100) {
      const response = await rest("begavo_external_ads?on_conflict=source_key,external_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(rows.slice(i, i + 100))
      });
      if (!response.ok) throw new Error("BEGAVO upsert failed HTTP " + response.status + ": " + clean(await response.text(), 700));
    }

    let expired = 0;
    // Never expire existing rows if the provider unexpectedly returned no usable listings.
    if (rows.length > 0) {
      const existingResponse = await rest("begavo_external_ads?source_key=eq.booknofees&status=eq.approved&permission_confirmed=eq.true&select=id,external_id&limit=10000");
      if (!existingResponse.ok) throw new Error("Could not reconcile previous BookNoFees listings");
      const existing = await existingResponse.json();
      const activeIds = new Set(rows.map(row => String(row.external_id)));
      const obsolete = existing.filter((row: any) => !activeIds.has(String(row.external_id))).map((row: any) => row.id);
      for (let i = 0; i < obsolete.length; i += 100) {
        const ids = obsolete.slice(i, i + 100);
        const response = await rest("begavo_external_ads?id=in.(" + ids.join(",") + ")", {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ status: "expired", updated_at: new Date().toISOString() })
        });
        if (!response.ok) throw new Error("Could not expire removed BookNoFees listings");
      }
      expired = obsolete.length;
    }

    return Response.json({ success: true, source: "BookNoFees", countries: countryCounts, imported: rows.length, expired });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown sync error";
    console.error("BookNoFees sync failed:", message);
    return Response.json({ error: message }, { status: 500 });
  }
});