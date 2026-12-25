const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require("node:path").join(__dirname, "../site/begavo-neural-director.js"), "utf8");
const windowStub = { __BEGAVO_NEURAL_DIRECTOR_DEV__: true };
vm.runInNewContext(source, { window: windowStub, Blob, DOMException, AbortController, Object, Number, Math, String, Float32Array });
const director = windowStub.BEGAVO_NeuralDirector;

test("creates a sorted render plan with exact output duration", () => {
  const plan = director.createRenderPlan({
    source: { duration: 20 },
    clips: [
      { id: "b", sourceStart: 8, sourceEnd: 12 },
      { id: "a", sourceStart: 1, sourceEnd: 4 }
    ]
  });
  assert.equal(plan.clips[0].id, "a");
  assert.equal(plan.clips[1].id, "b");
  assert.equal(plan.outputDuration, 7);
  assert.equal(plan.renderer, "pending-integration");
});

test("rejects clips outside the source duration", () => {
  assert.throws(() => director.createRenderPlan({
    source: { duration: 10 },
    clips: [{ sourceStart: 8, sourceEnd: 11 }]
  }), /tidsgränser/);
});

test("rejects overlapping source clips", () => {
  assert.throws(() => director.createRenderPlan({
    source: { duration: 10 },
    clips: [
      { sourceStart: 1, sourceEnd: 5 },
      { sourceStart: 4.5, sourceEnd: 7 }
    ]
  }), /överlappar/);
});

test("accepts an empty plan without inventing clips", () => {
  const plan = director.createRenderPlan({ source: { duration: 5 }, clips: [] });
  assert.equal(plan.clips.length, 0);
  assert.equal(plan.outputDuration, 0);
});

test("rejects a zero-length source", () => {
  assert.throws(() => director.createRenderPlan({
    source: { duration: 0 },
    clips: []
  }), /ogiltigt/);
});

test("rejects duplicate clip identifiers", () => {
  assert.throws(() => director.createRenderPlan({
    source: { duration: 10 },
    clips: [
      { id: "same", sourceStart: 1, sourceEnd: 3 },
      { id: "same", sourceStart: 5, sourceEnd: 7 }
    ]
  }), /unika/);
});

test("exposes the isolated multi-clip renderer", () => {
  assert.equal(typeof director.renderPlanToBlob, "function");
});

test("renderer refuses an empty edit plan before accessing browser media APIs", async () => {
  const file = new Blob(["video"], { type: "video/webm" });
  await assert.rejects(
    director.renderPlanToBlob(file, { source: { duration: 5 }, clips: [] }),
    /inga klipp/
  );
});
