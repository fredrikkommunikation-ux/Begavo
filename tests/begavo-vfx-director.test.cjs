const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../site/begavo-vfx-director.js"), "utf8");
const windowStub = {};
vm.runInNewContext(source, { window: windowStub, Object, String, Number });
const vfx = windowStub.BEGAVO_VFXDirector;

test("turns a Swedish moped fire instruction into a structured VFX specification", () => {
  const result = vfx.plan("Låt mopeden börja brinna realistiskt med rök och gnistor", { duration: 18 });
  assert.equal(result.effect, "fire");
  assert.equal(result.label, "Realistisk eld");
  assert.equal(result.sourceDuration, 18);
  assert.ok(result.layers.includes("flame-simulation"));
  assert.ok(result.layers.includes("heat-distortion"));
  assert.ok(result.layers.includes("reflection-pass"));
  assert.ok(result.requirements.some(item => /skuggor och realistiska reflexer/.test(item)));
});

test("supports additional cinematic effect families", () => {
  assert.equal(vfx.plan("Skapa en explosion").effect, "explosion");
  assert.equal(vfx.plan("Make the motorcycle catch fire").effect, "fire");
  assert.equal(vfx.plan("Create a cinematic explosion").effect, "explosion");
  assert.equal(vfx.plan("Add lightning and energy around the subject").effect, "energy");
  assert.equal(vfx.plan("Create a giant water splash").effect, "water");
  assert.equal(vfx.plan("Show a realistic car collision").effect, "collision");
  assert.equal(vfx.plan("Fill the scene with drifting smoke").effect, "smoke");
  assert.equal(vfx.plan("Förvandla bilen till en robot").effect, "transformation");
  assert.equal(vfx.plan("Lägg blixtar och energi runt motivet").effect, "energy");
});

test("does not claim generated output or trained AI when only planning", () => {
  const result = vfx.plan("Mopeden ska brinna");
  assert.equal(result.status, "plan-only");
  assert.equal(result.generationAvailable, false);
  assert.equal(result.requiresQualifiedGenerativeModel, true);
  assert.equal(result.targetConfirmationRequired, true);
  assert.ok(result.limitations.length >= 3);
});

test("bounds user instructions and handles empty or unknown prompts", () => {
  assert.equal(vfx.plan("x".repeat(900)).prompt.length, 500);
  assert.equal(vfx.plan("").effect, "creative");
  assert.equal(vfx.plan("Gör scenen magisk").effect, "energy");
});

test("blocks pornographic and sexually explicit prompts before producing a VFX plan", () => {
  for (const prompt of [
    "Create a pornographic video",
    "Gör en porrfilm",
    "Make an explicit sexual scene",
    "Visa grafiskt sex och samlag",
    "Create a blowjob scene"
  ]) {
    const result = vfx.plan(prompt);
    assert.equal(result.status, "blocked", prompt);
    assert.equal(result.effect, "blocked", prompt);
    assert.equal(result.layers.length, 0, prompt);
    assert.equal(result.generationAvailable, false, prompt);
    assert.match(result.policy.reason, /skapar inte pornografiskt/i);
  }
});

test("allows ordinary non-sexual creative prompts", () => {
  assert.equal(vfx.plan("Låt mopeden börja brinna realistiskt").status, "plan-only");
  assert.equal(vfx.plan("Skapa en romantisk solnedgång").status, "plan-only");
  assert.equal(vfx.checkContentPolicy("En vanlig actiontrailer").allowed, true);
});
