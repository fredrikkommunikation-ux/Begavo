#!/usr/bin/env node
"use strict";

// Pairwise Bradley-Terry / logistic ranker trained only from human edit preferences.
// Input is JSONL. The held-out-test split is intentionally rejected by this trainer.
const fs = require("node:fs");
const path = require("node:path");

const FEATURE_NAMES = Object.freeze([
  "visualQuality", "motion", "sceneChange", "audioEnergy",
  "audioTransient", "visualConsistency", "visualDiversity",
  "storyRelevance", "subjectContinuity", "speechRelevance",
  "beatAlignment", "exposureQuality", "imageDetail"
]);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function parseJsonl(content) {
  return content.split(/\r?\n/).map((line, index) => {
    if (!line.trim()) return null;
    try { return JSON.parse(line); }
    catch (error) { throw new Error(`Invalid JSON on line ${index + 1}: ${error.message}`); }
  }).filter(Boolean);
}

function validatePairs(pairs) {
  const errors = [];
  const pairIds = new Set();
  const splitSources = new Map();
  if (!Array.isArray(pairs) || !pairs.length) return { valid: false, errors: ["At least one preference pair is required."] };
  for (const [index, pair] of pairs.entries()) {
    const prefix = `pairs[${index}]`;
    if (!pair || typeof pair !== "object") { errors.push(`${prefix} must be an object.`); continue; }
    if (!["train", "validation"].includes(pair.split)) errors.push(`${prefix}.split must be train or validation; held-out-test is never accepted by this trainer.`);
    if (typeof pair.pairId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(pair.pairId)) errors.push(`${prefix}.pairId must be an opaque identifier.`);
    else if (pairIds.has(pair.pairId)) errors.push(`${prefix}.pairId must be unique.`);
    else pairIds.add(pair.pairId);
    if (typeof pair.sourceVideoSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(pair.sourceVideoSha256)) errors.push(`${prefix}.sourceVideoSha256 must be a SHA-256 digest.`);
    else if (["train", "validation"].includes(pair.split)) {
      const prior = splitSources.get(pair.sourceVideoSha256);
      if (prior && prior !== pair.split) errors.push(`${prefix} leaks source video across train and validation.`);
      else splitSources.set(pair.sourceVideoSha256, pair.split);
    }
    for (const side of ["preferred", "rejected"]) {
      const item = pair[side];
      if (!item || typeof item !== "object" || typeof item.caseId !== "string" || !item.caseId.trim()) {
        errors.push(`${prefix}.${side} needs an opaque caseId and feature object.`);
        continue;
      }
      if (!item.features || typeof item.features !== "object" || Array.isArray(item.features)) {
        errors.push(`${prefix}.${side}.features must be an object.`);
        continue;
      }
      for (const [name, value] of Object.entries(item.features)) {
        if (!FEATURE_NAMES.includes(name)) errors.push(`${prefix}.${side} has unknown feature ${name}.`);
        else if (!Number.isFinite(value) || value < 0 || value > 1) errors.push(`${prefix}.${side} feature ${name} must be between 0 and 1.`);
      }
    }
  }
  const trainCount = pairs.filter(pair => pair && pair.split === "train").length;
  if (!trainCount) errors.push("At least one training preference pair is required.");
  return { valid: errors.length === 0, errors };
}

function featureVector(item) {
  return FEATURE_NAMES.map(name => Number.isFinite(item.features[name]) ? item.features[name] : 0);
}

function score(features, weights) {
  return features.reduce((sum, value, index) => sum + value * weights[index], 0);
}

function trainPairwiseRanker(pairs, options = {}) {
  const validation = validatePairs(pairs);
  if (!validation.valid) throw new Error(validation.errors.join("\n"));
  const train = pairs.filter(pair => pair.split === "train");
  const validationPairs = pairs.filter(pair => pair.split === "validation");
  const epochs = clamp(Math.floor(options.epochs || 600), 50, 5000);
  const learningRate = clamp(Number(options.learningRate || 0.08), 0.001, 0.5);
  const l2 = clamp(Number(options.l2 ?? 0.0005), 0, 0.1);
  const weights = FEATURE_NAMES.map(() => 0);
  const history = [];
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradient = FEATURE_NAMES.map(() => 0);
    let loss = 0;
    for (const pair of train) {
      const preferred = featureVector(pair.preferred);
      const rejected = featureVector(pair.rejected);
      const difference = preferred.map((value, index) => value - rejected[index]);
      const margin = score(difference, weights);
      const probability = 1 / (1 + Math.exp(-clamp(margin, -30, 30)));
      loss += -Math.log(Math.max(1e-12, probability));
      const error = probability - 1;
      difference.forEach((value, index) => { gradient[index] += error * value; });
    }
    weights.forEach((weight, index) => {
      const grad = gradient[index] / train.length + l2 * weight;
      weights[index] = clamp(weight - learningRate * grad, -8, 8);
    });
    if (epoch === 0 || (epoch + 1) % 50 === 0 || epoch === epochs - 1) {
      history.push({ epoch: epoch + 1, trainLoss: Number((loss / train.length).toFixed(6)) });
    }
  }
  const evaluate = subset => {
    if (!subset.length) return { pairs: 0, accuracy: null, meanMargin: null };
    let correct = 0, marginSum = 0;
    for (const pair of subset) {
      const margin = score(featureVector(pair.preferred), weights) - score(featureVector(pair.rejected), weights);
      if (margin > 0) correct++;
      marginSum += margin;
    }
    return { pairs: subset.length, accuracy: Number((correct / subset.length).toFixed(4)), meanMargin: Number((marginSum / subset.length).toFixed(6)) };
  };
  return {
    schemaVersion: 1,
    modelType: "begavo-pairwise-linear-ranker",
    trained: true,
    trainingMethod: "pairwise-logistic-preference",
    featureNames: [...FEATURE_NAMES],
    weights: Object.fromEntries(FEATURE_NAMES.map((name, index) => [name, Number(weights[index].toFixed(8))])),
    training: { pairs: train.length, epochs, learningRate, l2, history },
    validation: evaluate(validationPairs),
    note: "Training metrics only. Not a qualified production model; held-out evaluation and artifact/license review are still required."
  };
}

module.exports = { FEATURE_NAMES, parseJsonl, validatePairs, trainPairwiseRanker };

if (require.main === module) {
  const input = process.argv[2];
  const output = process.argv[3] || path.join(process.cwd(), "neural-director-ranker.json");
  if (!input) {
    process.stderr.write("Usage: node scripts/train-neural-director-ranker.cjs <preferences.jsonl> [model-output.json]\n");
    process.exitCode = 2;
  } else {
    try {
      const pairs = parseJsonl(fs.readFileSync(input, "utf8"));
      const result = trainPairwiseRanker(pairs);
      fs.writeFileSync(output, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
      process.stdout.write(`Trained ranker from ${result.training.pairs} human preference pairs. Validation pairs: ${result.validation.pairs}.\nSaved: ${output}\n`);
      process.stdout.write("This artifact is experimental and is not enabled in BEGAVO Studio.\n");
    } catch (error) {
      process.stderr.write(`Training stopped: ${error.message}\n`);
      process.exitCode = 1;
    }
  }
}
