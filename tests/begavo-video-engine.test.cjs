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
  URL,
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
assert.equal(typeof engine.exportProject, "function");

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

test("local edit assistant proposes an order without mutating the timeline", () => {
  let project = engine.createProject({ id: "smart-edit" });
  project = engine.addClip(project, { id: "detail", assetId: "a1", duration: 10, name: "Närbild detalj" });
  project = engine.addClip(project, { id: "end", assetId: "a2", duration: 5, name: "Slutbild" });
  project = engine.addClip(project, { id: "intro", assetId: "a3", duration: 4, name: "Översikt intro" });
  const before = project.clips.map(clip => clip.id);
  const plan = engine.suggestEditPlan(project, { targetSeconds: 20 });
  assert.deepEqual(Array.from(plan.proposedOrder), ["intro", "detail", "end"]);
  assert.equal(plan.estimatedDuration, 19);
  assert.equal(plan.changed, true);
  assert.ok(plan.recommendations.some(item => item.includes("närbild")) === false);
  assert.deepEqual(Array.from(project.clips, clip => clip.id), before);
});

test("local edit assistant handles an empty project safely", () => {
  const plan = engine.suggestEditPlan(engine.createProject());
  assert.deepEqual(Array.from(plan.proposedOrder), []);
  assert.equal(plan.estimatedDuration, 0);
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

test("requires documented verified synchronization and redistribution rights for library music", () => {
  const validLicense = {
    verificationStatus: "verified",
    commercialUse: true,
    synchronizationRights: true,
    redistributionRights: true,
    modificationAllowed: true,
    licenseUrl: "https://licenses.example/track-1",
    sourceUrl: "https://audio.example/track-1",
    verifiedAt: "2026-12-25T10:00:00.000Z",
    attribution: "Composer — Track title"
  };
  assert.equal(engine.validateMusicLicense(validLicense), true);
  assert.equal(engine.validateMusicLicense({ ...validLicense, redistributionRights: false }), false);
  assert.equal(engine.validateMusicLicense({ ...validLicense, licenseUrl: "http://licenses.example/track-1" }), false);
  assert.throws(() => engine.addAudioTrack(engine.createProject(), {
    id: "unverified-library-track", assetId: "music-1", duration: 30,
    sourceType: "library", license: { ...validLicense, verificationStatus: "pending" }
  }), /saknar verifierade rättigheter/);
  const project = engine.addAudioTrack(engine.createProject(), {
    id: "verified-library-track", assetId: "music-2", duration: 30,
    sourceType: "library", license: validLicense
  });
  assert.equal(project.audioTracks[0].sourceType, "library");
  assert.equal(project.audioTracks[0].license.redistributionRights, true);
});

test("keeps personal audio uploads separate from the BEGAVO licensed library", () => {
  const project = engine.addAudioTrack(engine.createProject(), {
    id: "personal-audio", assetId: "my-audio", duration: 12
  });
  assert.equal(project.audioTracks[0].sourceType, "user-upload");
  assert.equal(project.audioTracks[0].license, null);
});

test("supports still-image clips as timed video scenes", () => {
  const project = engine.addImageClip(engine.createProject(), {
    id: "image-scene", assetId: "still-1", name: "Stillbild", duration: 5
  });
  assert.equal(project.clips[0].mediaType, "image");
  assert.equal(project.clips[0].outPoint, 5);
  assert.equal(project.duration, 5);
});

test("stores playback and transition decisions on clips", () => {
  const project = engine.addClip(engine.createProject(), {
    id: "styled", assetId: "video-styled", duration: 10,
    playbackRate: 1.5, transitionIn: 0.5, transitionOut: 0.75
  });
  assert.equal(project.clips[0].playbackRate, 1.5);
  assert.equal(project.clips[0].transitionIn, 0.5);
  assert.equal(project.clips[0].transitionOut, 0.75);
});

test("gives still-image scenes a subtle Ken Burns motion by default and allows disabling it", () => {
  const moving = engine.addImageClip(engine.createProject(), {
    id: "moving-image", assetId: "still-motion", duration: 6
  });
  assert.equal(moving.clips[0].motion, "ken-burns");
  const still = engine.addImageClip(engine.createProject(), {
    id: "still-image", assetId: "still-static", duration: 6, motion: "none"
  });
  assert.equal(still.clips[0].motion, "none");
});

test("exports timed text overlays as valid SubRip captions", () => {
  let project = engine.createProject();
  project = engine.addTextOverlay(project, {text:"Hej BEGAVO",start:1.25,end:3.5,position:"bottom"});
  project = engine.addTextOverlay(project, {text:"Nästa rad",start:4,end:5.125,position:"center"});
  assert.equal(engine.exportSrt(project),
    "1\n00:00:01,250 --> 00:00:03,500\nHej BEGAVO\n\n2\n00:00:04,000 --> 00:00:05,125\nNästa rad\n");
});

test("edits timed captions without mutating the source project", () => {
  let project = engine.addTextOverlay(engine.createProject(), {
    id: "caption-edit", text: "Old text", start: 0, end: 2, position: "bottom"
  });
  const changed = engine.updateTextOverlay(project, "caption-edit", {
    text: "New text", start: 1, end: 4, position: "top"
  });
  assert.equal(changed.overlays[0].text, "New text");
  assert.equal(changed.overlays[0].start, 1);
  assert.equal(changed.overlays[0].end, 4);
  assert.equal(changed.overlays[0].position, "top");
  assert.equal(project.overlays[0].text, "Old text");
  assert.throws(() => engine.updateTextOverlay(project, "caption-edit", {
    text: "Invalid", start: 3, end: 2
  }), RangeError);
});

test("removes a caption overlay without changing the source project", () => {
  let project = engine.addTextOverlay(engine.createProject(), {
    id: "caption-one", text: "Ta bort mig", start: 0, end: 2
  });
  const changed = engine.removeTextOverlay(project, "caption-one");
  assert.equal(changed.overlays.length, 0);
  assert.equal(project.overlays.length, 1);
});

test("sets bounded fade-in and fade-out values on one audio track", () => {
  let project = engine.addAudioTrack(engine.createProject(), {
    id: "music-fade", assetId: "music-file", duration: 12, volume: 0.7
  });
  const changed = engine.setAudioTrackFades(project, "music-fade", 2.5, 3);
  assert.equal(changed.audioTracks[0].fadeIn, 2.5);
  assert.equal(changed.audioTracks[0].fadeOut, 3);
  assert.equal(project.audioTracks[0].fadeIn, 0);
  assert.equal(engine.setAudioTrackFades(project, "music-fade", 20, 20).audioTracks[0].fadeIn, 12);
  assert.throws(() => engine.setAudioTrackFades(project, "music-fade", -1, 0), RangeError);
  assert.throws(() => engine.setAudioTrackFades(project, "missing", 1, 1), /hittades inte/);
});

test("updates one audio track volume without changing other project data", () => {
  let project = engine.addAudioTrack(engine.createProject(), {
    id: "voice", assetId: "voice-file", duration: 9, volume: 0.8
  });
  const changed = engine.setAudioTrackVolume(project, "voice", 0.35);
  assert.equal(changed.audioTracks[0].volume, 0.35);
  assert.equal(project.audioTracks[0].volume, 0.8);
  assert.throws(() => engine.setAudioTrackVolume(project, "voice", 1.5), RangeError);
});
