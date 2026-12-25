"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { FEATURE_NAMES, validatePairs, trainPairwiseRanker, parseJsonl } = require("../scripts/train-neural-director-ranker.cjs");

function pair(pairId, split, sourceVideoSha256, preferredFeatures, rejectedFeatures) {
  return {
    pairId, split, sourceVideoSha256,
    preferred: { caseId: pairId + "-good", features: preferredFeatures },
    rejected: { caseId: pairId + "-bad", features: rejectedFeatures }
  };
}
const highStory = Object.fromEntries(FEATURE_NAMES.map(name => [name, name === "storyRelevance" ? 0.9 : 0.2]));
const lowStory = Object.fromEntries(FEATURE_NAMES.map(name => [name, name === "storyRelevance" ? 0.1 : 0.2]));
const dataset = [
  pair("p-1", "train", "a".repeat(64), highStory, lowStory),
  pair("p-2", "train", "b".repeat(64), highStory, lowStory),
  pair("p-3", "train", "c".repeat(64), highStory, lowStory),
  pair("p-4", "validation", "d".repeat(64), highStory, lowStory)
];

test("trains a deterministic preference ranker and evaluates validation separately", () => {
  const first = trainPairwiseRanker(dataset, { epochs: 150 });
  const second = trainPairwiseRanker(dataset, { epochs: 150 });
  assert.deepEqual(first, second);
  assert.equal(first.trained, true);
  assert.equal(first.training.pairs, 3);
  assert.equal(first.validation.pairs, 1);
  assert.ok(first.weights.storyRelevance > 0);
  assert.equal(first.validation.accuracy, 1);
  assert.match(first.note, /not a qualified production model/i);
});

test("rejects held-out test data before training", () => {
  const result = validatePairs([pair("p-test", "held-out-test", "e".repeat(64), highStory, lowStory)]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("held-out-test")));
});

test("rejects source-video leakage between train and validation", () => {
  const result = validatePairs([
    pair("p-train", "train", "f".repeat(64), highStory, lowStory),
    pair("p-val", "validation", "f".repeat(64), highStory, lowStory)
  ]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("leaks source video")));
});

test("rejects out-of-range and unknown features", () => {
  const bad = { ...highStory, storyRelevance: 1.2, secretFeature: 0.8 };
  const result = validatePairs([pair("p-bad", "train", "1".repeat(64), bad, lowStory)]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("between 0 and 1")));
  assert.ok(result.errors.some(error => error.includes("unknown feature")));
});

test("parses JSONL preference records", () => {
  const parsed = parseJsonl(JSON.stringify(dataset[0]) + "\n" + JSON.stringify(dataset[1]));
  assert.equal(parsed.length, 2);
});
