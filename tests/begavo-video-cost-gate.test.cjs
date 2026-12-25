const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync(
  "supabase/functions/begavo-video-assist/index.ts",
  "utf8"
);

test("external video-assist requests fail closed unless both paid gates are explicit", () => {
  const ownerGate = source.indexOf('Deno.env.get("BEGAVO_VIDEO_ASSIST_OWNER_APPROVED") === "true"');
  const paidGate = source.indexOf('Deno.env.get("BEGAVO_VIDEO_ASSIST_PAID_ALLOWED") === "true"');
  const denyGate = source.indexOf("if (!ownerApproved || !paidUsageAllowed)");
  const providerCall = source.indexOf('fetch("https://api.openai.com/v1/responses")');

  assert.notEqual(ownerGate, -1, "owner approval must default to false");
  assert.notEqual(paidGate, -1, "paid usage must default to false");
  assert.ok(denyGate > ownerGate && denyGate > paidGate, "both flags must be checked");
  assert.ok(providerCall > denyGate, "the provider call must occur after the fail-closed gate");
});
