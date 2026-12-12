/* BEGAVO – kostnadsfri annonswidget för externa webbplatser.
   Lägg in: <div data-begavo-widget></div>
   <script async src="https://begavo.se/begavo-widget.js"></script>
*/
(function () {
  "use strict";
  const API = "https://sgbtdwfiijfwfykolobn.supabase.co/rest/v1/annonser";
  const KEY = "sb_publishable_kHISVDpH3EF0Eiv-V4AdCw_TB_8zdHl";
  const ROOT = "https://begavo.se/";
  const script = document.currentScript;
  const limit = Math.max(1, Math.min(12, Number(script && script.dataset.limit) || 5));
  const country = String((script && script.dataset.country) || "SE").toUpperCase();
  const targets = document.querySelectorAll("[data-begavo-widget]");
  if (!targets.length) return;

  const style = document.createElement("style");
  style.textContent = ".begavo-widget{font:14px/1.45 system-ui,sans-serif;color:#eee;background:#111;border:1px solid #b99a55;border-radius:12px;padding:14px;max-width:760px}.begavo-widget a{color:inherit;text-decoration:none}.begavo-widget-head{display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #6f5a31;padding-bottom:10px;margin-bottom:10px}.begavo-widget-brand{font-weight:800;letter-spacing:2px;color:#d9bd79}.begavo-widget-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.begavo-widget-card{display:block;min-width:0;background:#202020;border-radius:8px;overflow:hidden;border:1px solid #333}.begavo-widget-card img{display:block;width:100%;height:110px;object-fit:cover;background:#292929}.begavo-widget-card div{padding:9px}.begavo-widget-card strong{display:block;overflow-wrap:anywhere}.begavo-widget-meta{display:block;color:#c5b88f;font-size:12px;margin-top:4px}.begavo-widget-foot{display:block;text-align:right;color:#d9bd79;font-size:12px;margin-top:12px}.begavo-widget-error{color:#ddd}";
  document.head.appendChild(style);

  function pick(ad, keys) {
    for (const key of keys) if (ad && ad[key] !== undefined && ad[key] !== null && ad[key] !== "") return ad[key];
    return "";
  }
  function imageFor(ad) {
    let value = pick(ad, ["bild_url", "image_url", "foto_url", "photo_url", "bild", "image"]);
    if (!value && Array.isArray(ad.bilder) && ad.bilder.length) {
      const first = ad.bilder[0];
      value = typeof first === "string" ? first : pick(first, ["url", "bild_url", "image_url"]);
    }
    if (typeof value !== "string") return "";
    try {
      const url = new URL(value, ROOT);
      return url.protocol === "https:" ? url.href : "";
    } catch (_) { return ""; }
  }
  function render(target, ads) {
    const wrap = document.createElement("section");
    wrap.className = "begavo-widget";
    const head = document.createElement("div");
    head.className = "begavo-widget-head";
    const brand = document.createElement("span");
    brand.className = "begavo-widget-brand";
    brand.textContent = "BEGAVO";
    const tagline = document.createElement("span");
    tagline.textContent = "Fordon och prylar. Ny ägare, nytt liv.";
    head.append(brand, tagline);
    wrap.appendChild(head);
    if (!ads.length) {
      const empty = document.createElement("p");
      empty.textContent = "Just nu finns inga annonser att visa.";
      wrap.appendChild(empty);
    } else {
      const grid = document.createElement("div");
      grid.className = "begavo-widget-grid";
      ads.forEach(ad => {
        if (String(ad.status || "").toLowerCase() !== "approved") return;
        const card = document.createElement("a");
        card.className = "begavo-widget-card";
        card.href = ROOT + (ad.id != null ? "?annons=" + encodeURIComponent(ad.id) : "");
        card.target = "_blank";
        card.rel = "noopener noreferrer";
        const imgUrl = imageFor(ad);
        if (imgUrl) {
          const img = document.createElement("img");
          img.src = imgUrl;
          img.alt = String(pick(ad, ["rubrik", "titel", "title", "namn"]) || "Annons på BEGAVO");
          img.loading = "lazy";
          card.appendChild(img);
        }
        const body = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = String(pick(ad, ["rubrik", "titel", "title", "namn", "modell"]) || "Annons på BEGAVO");
        const meta = document.createElement("span");
        meta.className = "begavo-widget-meta";
        const bits = [pick(ad, ["pris", "price", "belopp"]), pick(ad, ["fordonstyp", "kategori", "typ", "category"]), pick(ad, ["ort", "plats", "stad", "location"])].filter(Boolean);
        meta.textContent = bits.join(" · ");
        body.append(title, meta);
        card.appendChild(body);
        grid.appendChild(card);
      });
      wrap.appendChild(grid);
    }
    const foot = document.createElement("a");
    foot.className = "begavo-widget-foot";
    foot.href = ROOT;
    foot.target = "_blank";
    foot.rel = "noopener noreferrer";
    foot.textContent = "Se alla annonser på begavo.se ↗";
    wrap.appendChild(foot);
    target.replaceChildren(wrap);
  }

  targets.forEach(target => {
    target.textContent = "Hämtar annonser från BEGAVO…";
    fetch(API + "?select=id,rubrik,beskrivning,pris,kategori,ort,bild_url,bilder,skapad,created_at,country_code,status&status=eq.approved&country_code=eq." + encodeURIComponent(country) + "&order=created_at.desc&limit=" + limit, {
      headers: { apikey: KEY, Authorization: "Bearer " + KEY }
    })
      .then(response => { if (!response.ok) throw new Error("feed"); return response.json(); })
      .then(ads => render(target, Array.isArray(ads) ? ads : []))
      .catch(() => { target.textContent = "BEGAVO-annonserna kunde inte hämtas just nu."; });
  });
})();