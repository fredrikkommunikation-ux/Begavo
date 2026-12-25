const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

class FakeCanvas {}
const sandbox = {
  window: {},
  navigator: {},
  document: {},
  HTMLCanvasElement: FakeCanvas,
  MediaRecorder: class {},
  console,
  Date,
  Math,
  JSON,
  Object,
  Array,
  String,
  Number,
  TypeError,
  RangeError,
  Error,
  setTimeout,
  clearTimeout
};
sandbox.window.MediaRecorder = sandbox.MediaRecorder;
sandbox.MediaRecorder.isTypeSupported = () => true;
sandbox.globalThis = sandbox;
vm.runInNewContext(
  fs.readFileSync("site/begavo-video-engine.js", "utf8"),
  sandbox,
  { filename: "begavo-video-engine.js" }
);
const engine = sandbox.window.BEGAVOVideoEngine;

test("creates a clean local-first project with a versioned schema", () => {
  const project = engine.createProject({ id: "p1", title: "Testfilm" });
  assert.equal(project.id, "p1");
  assert.equal(project.schemaVersion, 1);
  assert.deepEqual(Array.from(project.clips), []);
});

test("adds clips, splits them and keeps a continuous timeline", () => {
  let project = engine.createProject({ id: "p1" });
  project = engine.addClip(project, { id: "c1", assetId: "local-1", duration: 12, name: "Klipp 1" });
  assert.equal(project.duration, 12);
  project = engine.splitClip(project, "c1", 5);
  assert.equal(project.clips.length, 2);
  assert.equal(project.clips[0].outPoint, 5);
  assert.equal(project.clips[1].inPoint, 5);
  assert.equal(project.clips[1].timelineStart, 5);
  assert.equal(project.duration, 12);
});

test("reorders and removes clips without mutating the source project", () => {
  let project = engine.createProject({ id: "p2" });
  project = engine.addClip(project, { id: "a", assetId: "a", duration: 4 });
  project = engine.addClip(project, { id: "b", assetId: "b", duration: 6 });
  const originalOrder = project.clips.map(clip => clip.id);
  const moved = engine.moveClip(project, "b", 0);
  assert.deepEqual(Array.from(moved.clips, clip => clip.id), ["b", "a"]);
  assert.deepEqual(Array.from(project.clips, clip => clip.id), originalOrder);
  const removed = engine.removeClip(moved, "b");
  assert.equal(removed.duration, 4);
  assert.equal(removed.clips[0].timelineStart, 0);
});

test("rejects invalid trims and split positions", () => {
  const project = engine.addClip(engine.createProject(), {
    id: "clip", assetId: "local", duration: 10
  });
  assert.throws(() => engine.setClipTrim(project, "clip", 8, 2), RangeError);
  assert.throws(() => engine.splitClip(project, "clip", 10), RangeError);
});


test("accounts for playback speed and manages independent audio tracks", () => {
  let project = engine.createProject({ id: "p4" });
  project = engine.addClip(project, {
    id: "fast", assetId: "local-fast", duration: 10, playbackRate: 2
  });
  assert.equal(project.duration, 5);
  project = engine.addAudioTrack(project, {
    id: "music", assetId: "local-music", duration: 20,
    start: 0, volume: 0.25, fadeIn: 1, fadeOut: 2, loop: true
  });
  assert.equal(project.audioTracks[0].volume, 0.25);
  assert.equal(project.audioTracks[0].loop, true);
  project = engine.removeAudioTrack(project, "music");
  assert.equal(project.audioTracks.length, 0);
});

test("adds text overlays and round-trips project JSON", () => {
  let project = engine.addClip(engine.createProject({ id: "p3" }), {
    id: "clip", assetId: "local", duration: 8
  });
  project = engine.addTextOverlay(project, {
    id: "title", text: "BEGAVO", start: 1, end: 4, position: "top"
  });
  const restored = engine.parseProject(engine.serializeProject(project));
  assert.equal(restored.overlays[0].text, "BEGAVO");
  assert.equal(restored.overlays[0].position, "top");
  assert.equal(restored.duration, 8);
});
