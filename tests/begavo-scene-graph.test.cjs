const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../site/begavo-scene-graph.js"), "utf8");
const windowStub = {};
vm.runInNewContext(source, { window: windowStub, Object, String, Number, Math, Set, Array, Boolean, TypeError, RangeError });
const graphApi = windowStub.BEGAVO_SceneGraph;

test("creates a normalized, versioned scene graph with camera and render settings", () => {
  const graph = graphApi.createSceneGraph({
    projectId: "film-01", name: "Moped scene", duration: 12, frameRate: 24,
    resolution: { width: 1920, height: 1080 },
    assets: [{ id: "plate", type: "video", name: "Original footage", uri: "local:video-1" }],
    shots: [{ id: "shot-a", start: 0, duration: 8, camera: { focalLengthMm: 35, position: { z: 4 } },
      layers: [{ id: "base", type: "footage", start: 0, end: 8, assetId: "plate" }] }]
  });
  assert.equal(graph.schema, "begavo.scene-graph");
  assert.equal(graph.version, 1);
  assert.equal(graph.project.frameRate, 24);
  assert.equal(graph.shots[0].camera.focalLengthMm, 35);
  assert.equal(graph.shots[0].layers[0].assetId, "plate");
  assert.equal(graphApi.validateSceneGraph(graph).valid, true);
  assert.equal(graph.capabilities.generativeVfxAvailable, false);
  assert.equal(Object.isFrozen(graph.shots[0].camera), true);
});

test("rejects missing asset references and duplicate identifiers", () => {
  const missing = graphApi.createSceneGraph({
    duration: 10,
    shots: [{ id: "s1", start: 0, duration: 5, layers: [{ id: "l1", type: "footage", start: 0, end: 4, assetId: "absent" }] }]
  });
  assert.ok(graphApi.validateSceneGraph(missing).errors.includes("missing-asset:absent"));

  const duplicate = graphApi.createSceneGraph({
    duration: 10,
    shots: [{ id: "same", start: 0, duration: 2 }, { id: "same", start: 3, duration: 2 }]
  });
  assert.ok(graphApi.validateSceneGraph(duplicate).errors.includes("duplicate-shot-id:same"));
});

test("bounds unsafe ranges, remote asset URLs, and excessive input collections", () => {
  const graph = graphApi.createSceneGraph({
    duration: 4,
    assets: [
      { id: "remote", type: "video", uri: "https://example.com/video.mp4" },
      { id: "local", type: "image", uri: "blob:local-image" }
    ],
    shots: [{ start: -10, duration: 99, layers: [{ type: "vfx", start: -3, end: 80, opacity: 8 }] }]
  });
  assert.equal(graph.assets.length, 1);
  assert.equal(graph.shots[0].start, 0);
  assert.equal(graph.shots[0].duration, 4);
  assert.equal(graph.shots[0].layers[0].start, 0);
  assert.equal(graph.shots[0].layers[0].end, 4);
  assert.equal(graph.shots[0].layers[0].opacity, 1);
  assert.equal(graphApi.validateSceneGraph(graph).valid, true);
});

test("adds shots immutably and refuses invalid graph references", () => {
  const initial = graphApi.createSceneGraph({ duration: 10, shots: [{ id: "one", start: 0, duration: 3 }] });
  const extended = graphApi.addShot(initial, { id: "two", start: 4, duration: 3 });
  assert.equal(initial.shots.length, 1);
  assert.equal(extended.shots.length, 2);
  assert.equal(graphApi.validateSceneGraph(extended).valid, true);
  assert.throws(() => graphApi.addShot(initial, { id: "bad", start: 9, duration: 1, layers: [{ id: "broken", type: "footage", start: 0, end: 1, assetId: "missing" }] }), /Invalid shot/);
});
