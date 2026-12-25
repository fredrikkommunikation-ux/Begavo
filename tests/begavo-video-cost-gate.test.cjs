const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync(
  "supabase/functions/begavo-video-assist/index.ts",
  "utf8"
);
const workflow = fs.readFileSync(
  ".github/workflows/validate-begavo-video-ai.yml",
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

test("video validation uses only the standard GitHub-hosted runner", () => {
  assert.match(workflow, /runs-on: ubuntu-latest/);
  assert.doesNotMatch(workflow, /runs-on:\s*\[?\s*self-hosted|larger-runner|codespaces/i);
});

test("local director provides varied story templates and useful shot direction", () => {
  for (const key of ["vehicle", "property", "food", "travel", "tutorial", "portrait", "product", "general"]) {
    assert.match(source, new RegExp(key));
  }
  assert.match(source, /framing:/);
  assert.match(source, /lighting:/);
  assert.match(source, /purpose:/);
  assert.match(source, /accessibility:/);
  assert.match(source, /export_guidance:/);
  assert.match(source, /visual_analysis_advice:/);
  assert.match(source, /brightness_variation > 0\.35/);
  assert.doesNotMatch(source, /\\\\n/);
});

test("scene durations add up exactly to the requested runtime", () => {
  assert.match(source, /const baseSeconds = Math\.floor\(seconds \/ count\)/);
  assert.match(source, /const remainder = seconds % count/);
  assert.match(source, /baseSeconds \+ \(i < remainder \? 1 : 0\)/);
});

test("selected video analysis stays on-device and sends only aggregate measurements", () => {
  const frontend = fs.readFileSync("site/begavo-video.js", "utf8");
  assert.match(frontend, /getImageData\(0,0,24,24\)/);
  assert.match(frontend, /visual_analysis:visualAnalysis/);
  assert.doesNotMatch(frontend, /toDataURL\(|captureAiVideoFrames|frames\}/);
  assert.match(source, /rawAnalysis = body\?\.visual_analysis/);
  assert.match(frontend, /Ingen bild skickades till extern AI/);
});
