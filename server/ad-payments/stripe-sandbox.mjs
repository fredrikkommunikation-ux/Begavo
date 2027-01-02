// Server-only preparation. No route, database write, scheduled job, live-mode support or auto-run.
import { createHmac, timingSafeEqual } from "node:crypto";

const SERVICE = "begavo_ad_fee_sandbox";
const API = "https://api.stripe.com/v1";
const API_VERSION = "2026-12-16.endive";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION = /^cs_test_[a-zA-Z0-9_]+$/;
const INTENT = /^pi_[a-zA-Z0-9]+$/;
const CHARGE = /^ch_[a-zA-Z0-9]+$/;
const TRANSACTION = /^txn_[a-zA-Z0-9]+$/;
const EVENT = /^evt_[a-zA-Z0-9]+$/;
const typeSet = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed", "checkout.session.expired"]);
const minor = n => Number.isSafeInteger(n) && n >= 0 && n <= 100000000;
const demand = (value, message) => { if (!value) throw new Error(message); };

export function makeSandboxOrder({ id, listing, userId, pricePolicy, now = Date.now() }) {
  // listing and policy must be fetched by a trusted server, never taken from browser input.
  demand(UUID.test(id) && UUID.test(listing?.id) && UUID.test(userId), "Invalid order or owner identifiers");
  demand(listing.ownerId === userId && listing.sandbox === true, "Only owned synthetic sandbox listings are allowed");
  demand(pricePolicy?.mode === "sandbox_only" && pricePolicy.currency === "SEK", "Sandbox price policy required");
  demand(typeof listing.category === "string" && Object.hasOwn(pricePolicy.prices_ore ?? {}, listing.category),
    "Undecided category");
  const amount = pricePolicy.prices_ore[listing.category];
  demand(minor(amount), "Undecided or invalid amount");
  demand(Number.isSafeInteger(now) && now > 0, "Invalid creation time");
  return { id, listingId: listing.id, userId, category: listing.category, currency: "sek",
    amount, sandbox: true, createdAt: now, status: amount === 0 ? "free" : "awaiting_payment",
    sessionId: null, paymentIntentId: null };
}

function checkOrder(order) {
  demand(order?.sandbox === true && UUID.test(order.id) && UUID.test(order.listingId) &&
    UUID.test(order.userId) && order.currency === "sek" && minor(order.amount), "Invalid sandbox order");
}

function safeSandboxOrigin(value) {
  const url = new URL(value);
  demand(url.protocol === "https:" && !url.username && !url.password &&
    url.pathname === "/" && !url.search && !url.hash &&
    !["begavo.se", "www.begavo.se"].includes(url.hostname.toLowerCase()),
    "A separate HTTPS sandbox origin is required");
  return url.origin;
}
function validateCheckout(session, order) {
  checkOrder(order);
  demand(order.amount > 0 && session?.object === "checkout.session" && session.livemode === false &&
    SESSION.test(session.id) && session.mode === "payment" &&
    session.currency === "sek" && session.amount_total === order.amount &&
    session.client_reference_id === order.id && session.metadata?.begavo_order_id === order.id &&
    session.metadata?.begavo_service === SERVICE &&
    (!order.sessionId || session.id === order.sessionId), "Checkout does not match sandbox order");
}
export function createStripeSandboxClient({ enabled, secretKey, returnOrigin, fetchImpl = globalThis.fetch }) {
  // The caller must explicitly supply server-side sandbox configuration. Never use live credentials.
  demand(enabled === true && /^(sk|rk)_test_[A-Za-z0-9]+$/.test(secretKey || ""), "Stripe sandbox is disabled or test key missing");
  const origin = safeSandboxOrigin(returnOrigin);
  demand(typeof fetchImpl === "function", "Fetch unavailable");
  async function request(path, { method = "GET", body, key } = {}) {
    const headers = { Authorization: "Bearer " + secretKey, "Stripe-Version": API_VERSION };
    if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
    if (key) headers["Idempotency-Key"] = key;
    const response = await fetchImpl(API + path, { method, headers, body, redirect: "error", signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("Stripe sandbox request failed (" + response.status + ")");
    return response.json();
  }
  return Object.freeze({
    async createCheckout(order, now = Date.now()) {
      checkOrder(order);
      demand(order.status === "awaiting_payment" && order.amount > 0 && order.sessionId === null,
        "No checkout for free, paid or previously attached order");
      // A retry is permitted only during a short window, well within Stripe's key retention.
      demand(Number.isSafeInteger(order.createdAt) && now >= order.createdAt &&
        now - order.createdAt < 3600000, "Order expired; reconcile before retrying");
      const data = new URLSearchParams({
        mode: "payment",
        "payment_method_types[0]": "card",
        "line_items[0][price_data][currency]": "sek",
        "line_items[0][price_data][unit_amount]": String(order.amount),
        "line_items[0][price_data][product_data][name]": "BEGAVO annonsavgift – TEST",
        "line_items[0][quantity]": "1",
        "adaptive_pricing[enabled]": "false",
        "automatic_tax[enabled]": "false",
        client_reference_id: order.id,
        "metadata[begavo_order_id]": order.id,
        "metadata[begavo_service]": SERVICE,
        "payment_intent_data[metadata][begavo_order_id]": order.id,
        "payment_intent_data[metadata][begavo_service]": SERVICE,
        success_url: origin + "/payment-test?result=return",
        cancel_url: origin + "/payment-test?result=cancel"
      });
      const session = await request("/checkout/sessions", { method:"POST", body:data, key:"ad-sandbox-" + order.id });
      validateCheckout(session, order);
      demand(session.status === "open" && session.payment_status === "unpaid", "Unexpected checkout status");
      const url = new URL(session.url);
      demand(url.protocol === "https:" && url.hostname === "checkout.stripe.com" && !url.username && !url.password,
        "Unexpected checkout URL");
      // Persist sessionId uniquely BEFORE sharing url with a tester. No publishing is performed here.
      return { sessionId: session.id, url: url.href };
    },
    async getCheckout(sessionId) {
      demand(SESSION.test(sessionId), "Invalid test checkout identifier");
      const session = await request("/checkout/sessions/" + sessionId);
      demand(session?.id === sessionId && session.livemode === false, "Unexpected checkout");
      return session;
    },
    async getIntent(intentId) {
      demand(INTENT.test(intentId), "Invalid payment intent identifier");
      const query = new URLSearchParams({ "expand[]": "latest_charge.balance_transaction" });
      const intent = await request("/payment_intents/" + intentId + "?" + query);
      demand(intent?.id === intentId && intent.livemode === false, "Unexpected payment intent");
      return intent;
    }
  });
}

export function verifyStripeSandboxEvent(rawBody, signature, signingSecret, nowSeconds = Math.floor(Date.now()/1000)) {
  demand(typeof rawBody === "string" || Buffer.isBuffer(rawBody), "Original webhook body required");
  const bytes = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");
  demand(bytes.length > 0 && bytes.length <= 1024*1024, "Invalid webhook body length");
  demand(typeof signature === "string" && signature.length <= 4096 &&
    typeof signingSecret === "string" && signingSecret.startsWith("whsec_"), "Invalid webhook credentials");
  const parts = signature.split(",").map(x=>x.trim());
  const times = parts.filter(x=>x.startsWith("t=")).map(x=>x.slice(2));
  const sigs = parts.filter(x=>x.startsWith("v1=")).map(x=>x.slice(3)).filter(x=>/^[0-9a-f]{64}$/i.test(x));
  demand(times.length === 1 && /^\d+$/.test(times[0]) && Number.isSafeInteger(Number(times[0])) &&
    Number.isSafeInteger(nowSeconds) && Math.abs(nowSeconds-Number(times[0])) <= 300 && sigs.length,
    "Invalid or stale webhook signature");
  const expected = createHmac("sha256", signingSecret).update(times[0] + ".").update(bytes).digest();
  demand(sigs.some(sig=>timingSafeEqual(expected, Buffer.from(sig,"hex"))), "Webhook signature mismatch");
  const event = JSON.parse(bytes.toString("utf8"));
  demand(event?.object === "event" && event.livemode === false && EVENT.test(event.id), "Not a Stripe sandbox event");
  return event;
}

export async function resolveSandboxWebhook({ rawBody, signature, signingSecret, client, findOrderBySession, nowSeconds }) {
  const event = verifyStripeSandboxEvent(rawBody, signature, signingSecret, nowSeconds);
  if (!typeSet.has(event.type)) return { ignored: true, eventId: event.id };
  const hint = event.data?.object;
  demand(hint?.object === "checkout.session" && hint.livemode === false && SESSION.test(hint.id),
    "Invalid sandbox checkout event");
  if (hint.metadata?.begavo_service !== SERVICE) return { ignored: true, eventId: event.id };
  const order = await findOrderBySession(hint.id);
  demand(order?.sessionId === hint.id, "Expected stored sandbox order");
  // Read authoritative current Stripe state; the redirect and webhook data alone cannot mark paid.
  const session = await client.getCheckout(hint.id);
  validateCheckout(session, order);
  const intentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  let nextStatus = order.status;
  let nextIntent = order.paymentIntentId;
  if (session.status === "complete" && session.payment_status === "paid") {
    demand(INTENT.test(intentId) && (!nextIntent || nextIntent === intentId), "Invalid payment intent");
    nextStatus = "paid"; nextIntent = intentId;
  } else if (order.status !== "paid") {
    if (session.status === "expired") nextStatus = "expired";
    else if (event.type === "checkout.session.async_payment_failed" && session.payment_status === "unpaid") nextStatus = "failed";
  }
  demand(order.status === "paid" || ["awaiting_payment","expired","failed"].includes(order.status), "Unexpected order state");
  // Consumer must persist eventId uniquely and transition in ONE atomic transaction using expected current state;
  // no DB or publication is touched by this library. Re-read+retry on a concurrent update.
  return { ignored: false, eventId: event.id, orderId: order.id, sessionId: session.id,
    expectedStatus: order.status, nextStatus, paymentIntentId: nextIntent,
    changed: nextStatus !== order.status || nextIntent !== order.paymentIntentId, testOnly: true };
}

export function buildSandboxFinancePreview(order, intent) {
  checkOrder(order);
  demand(order.status === "paid" && INTENT.test(order.paymentIntentId) && order.amount > 0, "Paid sandbox order required");
  demand(intent?.object === "payment_intent" && intent.id === order.paymentIntentId && intent.livemode === false &&
    intent.status === "succeeded" && intent.currency === "sek" && intent.amount_received === order.amount &&
    intent.metadata?.begavo_service === SERVICE && intent.metadata?.begavo_order_id === order.id, "Intent mismatch");
  const charge = intent.latest_charge;
  demand(charge?.object === "charge" && CHARGE.test(charge.id) && charge.livemode === false &&
    charge.paid === true && charge.captured === true && charge.currency === "sek" &&
    charge.amount === order.amount && charge.amount_captured === order.amount &&
    charge.amount_refunded === 0 && charge.refunded === false && charge.disputed === false, "Charge unsettled, refunded, or disputed");
  const tx = charge.balance_transaction;
  demand(tx?.object === "balance_transaction" && TRANSACTION.test(tx.id) && tx.source === charge.id &&
    tx.currency === "sek" && tx.amount === order.amount && minor(tx.fee) &&
    Number.isSafeInteger(tx.net) && tx.net === tx.amount-tx.fee &&
    ["available","pending"].includes(tx.status) && Number.isSafeInteger(tx.created) && tx.created > 0,
    "Missing or inconsistent Stripe settlement data");
  // A reconciliation preview, not booked revenue, tax treatment, a bank payout or a posted voucher.
  return Object.freeze({
    testOnly: true, source: "stripe_ads_test", orderId: order.id,
    externalReference: tx.id, currency: "SEK", grossOre: tx.amount, feeOre: tx.fee, netOre: tx.net,
    stripeBalanceStatus: tx.status, transactionDate: new Date(tx.created*1000).toISOString().slice(0,10)
  });
}

export function sandboxFinanceCsv(previews) {
  const seen = new Set(), rows = [];
  const sek = value => (value/100).toFixed(2).replace(".",",");
  for (const p of previews) {
    demand(p?.testOnly === true && p.source === "stripe_ads_test" && p.currency === "SEK" &&
      UUID.test(p.orderId) && TRANSACTION.test(p.externalReference) && minor(p.grossOre) && minor(p.feeOre) &&
      Number.isSafeInteger(p.netOre) && p.netOre === p.grossOre-p.feeOre &&
      /^\d{4}-\d{2}-\d{2}$/.test(p.transactionDate) &&
      ["available","pending"].includes(p.stripeBalanceStatus), "Invalid test reconciliation record");
    demand(!seen.has(p.externalReference), "Duplicate balance transaction");
    seen.add(p.externalReference);
    rows.push(["TEST",p.transactionDate,p.orderId,p.externalReference,"SEK",sek(p.grossOre),sek(p.feeOre),sek(p.netOre),p.stripeBalanceStatus].join(";"));
  }
  return "\ufeff" + ["Miljö;Datum (UTC);Order-ID;Stripe-referens;Valuta;Brutto;Avgift;Netto;Stripe-saldo",...rows].join("\r\n") + "\r\n";
}
