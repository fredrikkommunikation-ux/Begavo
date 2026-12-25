const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync(
  "supabase/functions/begavo-video-assist/index.ts",
  "utf8"
);

test("video director creates plans without a metered AI provider", () => {
  assert.match(source, /function makeLocalPlan\(/);
  assert.match(source, /engine: "begavo-local-rules-v1"/);
  assert.match(source, /external_ai_calls: false/);
  assert.doesNotMatch(source, /OPENAI_API_KEY|api\.openai\.com|BEGAVO_VIDEO_ASSIST_PAID_ALLOWED/);
  assert.doesNotMatch(source, /fetch\(["']https:\/\//);
});

test("video director validates prompt size and requires a signed-in user", () => {
  assert.match(source, /MAX_PROMPT_CHARS = 2_000/);
  assert.match(source, /authClient\.auth\.getUser\(token\)/);
  assert.match(source, /prompt\.length < 4/);
  assert.match(source, /prompt\.length > MAX_PROMPT_CHARS/);
});
