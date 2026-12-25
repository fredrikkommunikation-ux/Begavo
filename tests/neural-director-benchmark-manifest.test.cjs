"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { validateBenchmarkManifest } = require("../scripts/validate-neural-director-benchmark.cjs");

const fixturePath = path.join(__dirname, "fixtures/neural-director-benchmark-manifest.json");
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

function validCase(overrides = {}) {
  return {
    caseId: "sample-001",
    mediaSha256: "a".repeat(64),
    durationSeconds: 18.5,
    width: 1920,
    height: 1080,
    hasSpeech: true,
    hasMusic: false,
    language: "sv",
    rightsReference: "consent-record-001",
    annotationVersion: "v1",
    split: "train",
    ...overrides
  };
}

test("accepts the intentionally empty, versioned benchmark fixture", () => {
  assert.deepEqual(validateBenchmarkManifest(fixture), { valid: true, errors: [] });
});

test("accepts a fully documented benchmark case", () => {
  const manifest = { ...fixture, status: "ready-for-review", cases: [validCase()] };
  assert.deepEqual(validateBenchmarkManifest(manifest), { valid: true, errors: [] });
});

test("rejects malformed checksums, dimensions, rights and split labels", () => {
  const manifest = {
    ...fixture,
    status: "ready-for-review",
    cases: [validCase({
      mediaSha256: "not-a-hash",
      width: 0,
      height: 1080.5,
      rightsReference: "https://example.com/consent",
      split: "test"
    })]
  };
  const result = validateBenchmarkManifest(manifest);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("mediaSha256")));
  assert.ok(result.errors.some((error) => error.includes("width")));
  assert.ok(result.errors.some((error) => error.includes("height")));
  assert.ok(result.errors.some((error) => error.includes("rightsReference")));
  assert.ok(result.errors.some((error) => error.includes("split")));
});

test("rejects duplicate case IDs and non-positive durations", () => {
  const first = validCase();
  const second = validCase({ durationSeconds: 0, split: "validation", mediaSha256: "b".repeat(64) });
  const result = validateBenchmarkManifest({
    ...fixture, status: "ready-for-review", cases: [first, second]
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("unique")));
  assert.ok(result.errors.some((error) => error.includes("durationSeconds")));
});

test("requires documented speech and music flags and annotation version", () => {
  const item = validCase({ hasSpeech: "yes", hasMusic: 0, annotationVersion: "" });
  const result = validateBenchmarkManifest({
    ...fixture, status: "ready-for-review", cases: [item]
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("hasSpeech")));
  assert.ok(result.errors.some((error) => error.includes("hasMusic")));
  assert.ok(result.errors.some((error) => error.includes("annotationVersion")));
});

test("rejects direct identifiers and prohibited personal or media fields", () => {
  const item = validCase({ caseId: "person@example.com", ownerName: "Example", sourceUrl: "https://example.com/video" });
  const result = validateBenchmarkManifest({
    ...fixture, status: "ready-for-review", cases: [item]
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("direct identifiers")));
  assert.ok(result.errors.some((error) => error.includes("caseId")));
});

test("prevents the same source video crossing dataset splits", () => {
  const hash = "c".repeat(64);
  const result = validateBenchmarkManifest({
    ...fixture,
    status: "ready-for-review",
    cases: [
      validCase({ mediaSha256: hash, split: "train" }),
      validCase({ caseId: "sample-002", mediaSha256: hash, split: "held-out-test" })
    ]
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("leaks the same source media")));
});
