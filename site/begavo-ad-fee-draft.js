/* BEGAVO: administrator-only publication-fee planning. Never a checkout or active fee source. */
(function (global) {
  "use strict";
  const KEY = "ad_fee_draft_v1";
  const CATEGORIES = Object.freeze([
    "Bil", "MC", "Moped", "Elsparkcykel", "A-traktor", "Husbil", "Husvagn",
    "Släp", "Båt", "Fartyg", "Båtdelar", "Flygplan", "Helikopter", "Flygplansdelar",
    "Verktyg", "Elektronik", "Kläder", "Hem", "Fritid", "Barn", "Övrigt",
    "Hus", "Lägenheter", "Semesterboenden", "Uthyres", "Fritidshus", "Hotell",
    "Lyxboenden", "Renovering", "Jobb", "Uppdrag", "Företag", "Träning",
    "Motorsport", "Friluftsliv", "Lagidrott", "Instrument", "Talanger", "Musikvideos", "Live"
  ]);
  const CONFIRMED = Object.freeze({
    Elektronik: 1000, Verktyg: 1000, Moped: 2000, Elsparkcykel: 2000,
    MC: 5000, Bil: 10000, "A-traktor": 10000, Husbil: 0, Husvagn: 0
  });
  const MAX_ORE = 100000000;
  function defaultPrices() {
    return Object.fromEntries(CATEGORIES.map(c => [
      c, Object.hasOwn(CONFIRMED, c) ? CONFIRMED[c] : null
    ]));
  }
  function validAmount(amount) {
    return amount === null || (Number.isSafeInteger(amount) &&
      amount >= 0 && amount <= MAX_ORE && amount % 100 === 0);
  }
  function parseAmount(raw) {
    const value = String(raw).trim();
    if (value === "") return null;
    if (!/^\d+$/.test(value)) throw new Error("Ange hela kronor (0 eller högre), eller lämna tomt.");
    const ore = Number(value) * 100;
    if (!validAmount(ore)) throw new Error("Priset måste vara mellan 0 och 1 000 000 kr.");
    return ore;
  }
  function normalize(saved) {
    if (!saved || saved.version !== 1 || saved.currency !== "SEK" ||
        saved.mode !== "draft_only" || !saved.prices_ore || typeof saved.prices_ore !== "object" ||
        Array.isArray(saved.prices_ore)) {
      throw new Error("Det sparade prisutkastet har ett okänt format.");
    }
    const prices = defaultPrices();
    for (const c of CATEGORIES) {
      if (!Object.hasOwn(saved.prices_ore, c)) continue;
      const amount = saved.prices_ore[c];
      if (!validAmount(amount)) throw new Error("Ogiltigt sparat pris för " + c + ".");
      prices[c] = amount;
    }
    return { version: 1, currency: "SEK", mode: "draft_only", prices_ore: prices };
  }
  function makeDraft(prices) {
    return normalize({ version: 1, currency: "SEK", mode: "draft_only", prices_ore: prices });
  }
  async function requireOwner(client) {
    const { data, error } = await client.auth.getSession();
    const user = data?.session?.user;
    if (error || !user || user.app_metadata?.role !== "admin" || user.is_anonymous)
      throw new Error("Ägarinloggning krävs.");
    const check = await client.rpc("begavo_admin_dashboard");
    if (check.error) throw new Error("Åtkomst nekad. Ägarkontot krävs.");
    return user;
  }
  async function loadDraft(client) {
    await requireOwner(client);
    const { data, error } = await client.from("begavo_admin_settings")
      .select("setting_value").eq("setting_key", KEY).maybeSingle();
    if (error) throw new Error("Prisutkastet kunde inte hämtas.");
    return { draft: data ? normalize(data.setting_value) : makeDraft(defaultPrices()), saved: !!data };
  }
  async function saveDraft(client, prices, expectedUserId) {
    const draft = makeDraft(prices);
    const user = await requireOwner(client);
    if (user.id !== expectedUserId) throw new Error("Kontot har ändrats. Öppna adminpanelen igen.");
    const { data, error } = await client.from("begavo_admin_settings")
      .upsert({
        setting_key: KEY, setting_value: draft,
        description: "Annonsavgifter: endast internt prisutkast. Ingen aktivering.",
        updated_by: user.id, updated_at: new Date().toISOString()
      }, { onConflict: "setting_key" }).select("setting_value").single();
    if (error || !data) throw new Error("Kunde inte spara prisutkastet.");
    const confirmed = normalize(data.setting_value);
    if (JSON.stringify(confirmed) !== JSON.stringify(draft))
      throw new Error("Sparat prisutkast kunde inte verifieras.");
    return confirmed;
  }

  let version = 0;
  let activeUser = null;
  let inputs = new Map();
  function elements() {
    return Object.fromEntries(["Section", "Form", "Confirmed", "Other", "Status", "Save"]
      .map(k => [k, global.document.getElementById("adFeeDraft" + k)]));
  }
  function close() {
    version++;
    activeUser = null;
    inputs = new Map();
    const e = elements();
    if (e.Section) e.Section.hidden = true;
    if (e.Form) { e.Form.hidden = true; e.Form.onsubmit = null; }
    if (e.Confirmed) e.Confirmed.replaceChildren();
    if (e.Other) e.Other.replaceChildren();
    if (e.Status) e.Status.textContent = "";
  }
  function putFields(e, draft) {
    inputs = new Map();
    e.Confirmed.replaceChildren();
    e.Other.replaceChildren();
    for (const category of CATEGORIES) {
      const row = global.document.createElement("div");
      row.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) minmax(100px,140px);align-items:center;gap:12px;padding:7px 0";
      const label = global.document.createElement("label");
      const field = global.document.createElement("input");
      field.id = "adFeeDraftPrice" + inputs.size;
      label.htmlFor = field.id;
      label.textContent = category + " (kr)";
      field.type = "number"; field.inputMode = "numeric"; field.min = "0";
      field.max = String(MAX_ORE / 100); field.step = "1";
      field.placeholder = "Ej bestämt";
      field.style.cssText = "width:100%;min-width:0;min-height:44px";
      const amount = draft.prices_ore[category];
      field.value = amount === null ? "" : String(amount / 100);
      row.append(label, field);
      (Object.hasOwn(CONFIRMED, category) ? e.Confirmed : e.Other).append(row);
      inputs.set(category, field);
    }
  }
  async function open(client) {
    close();
    const token = version;
    const e = elements();
    if (!e.Section || !e.Form) return;
    try {
      const user = await requireOwner(client);
      if (token !== version) return;
      activeUser = user.id;
      e.Section.hidden = false;
      e.Status.textContent = "Hämtar prisutkast…";
      const { draft, saved } = await loadDraft(client);
      if (token !== version) return;
      putFields(e, draft);
      e.Form.hidden = false;
      e.Save.disabled = false;
      e.Status.textContent = saved ? "Sparat prisutkast hämtat." : "Prisförslag – inte sparat ännu.";
      e.Form.onsubmit = async event => {
        event.preventDefault();
        if (token !== version || e.Save.disabled) return;
        e.Save.disabled = true;
        for (const field of inputs.values()) field.disabled = true;
        e.Status.textContent = "Sparar prisutkast…";
        try {
          const prices = Object.fromEntries([...inputs].map(([category, field]) =>
            [category, parseAmount(field.value)]));
          await saveDraft(client, prices, user.id);
          if (token === version) e.Status.textContent = "Prisutkast sparat. Inga avgifter har aktiverats.";
        } catch (error) {
          if (token === version) e.Status.textContent = error.message || "Kunde inte spara.";
        } finally {
          if (token === version) {
            for (const field of inputs.values()) field.disabled = false;
            e.Save.disabled = false;
          }
        }
      };
    } catch (error) {
      if (token === version && activeUser) e.Status.textContent = error.message || "Kunde inte hämta.";
    }
  }
  function authChanged(session) {
    const user = session?.user;
    if (activeUser && (!user || user.id !== activeUser || user.app_metadata?.role !== "admin" || user.is_anonymous))
      close();
  }
  if (typeof module !== "undefined" && module.exports)
    module.exports = { KEY, CATEGORIES, defaultPrices, parseAmount, normalize, makeDraft, loadDraft, saveDraft };
  else global.BEGAVOAdFeeDraft = { open, close, authChanged };
})(typeof window !== "undefined" ? window : globalThis);
