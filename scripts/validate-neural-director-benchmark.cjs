#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const SPLITS = new Set(["train", "validation", "held-out-test"]);
const REQUIRED_FIELDS = [
  "caseId", "mediaSha256", "durationSeconds", "width", "height",
  "hasSpeech", "hasMusic", "language", "rightsReference",
  "annotationVersion", "split"
];
const FORBIDDEN_KEYS = new Set([
  "name", "fullName", "email", "phone", "address", "faceImage",
  "faceEmbedding", "rawTranscript", "sourceUrl", "mediaUrl", "downloadUrl"
]);
const DIRECT_IDENTIFIER = /(?:https?:\/\/|www\.)|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?\d[\d ()-]{7,}\d)/i;

function containsForbiddenMetadata(value, pathName = "case") {
  if (!value || typeof value !== "object") return false;
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (DIRECT_IDENTIFIER.test(key)) return true;
    if (child && typeof child === "object" && containsForbiddenMetadata(child, `${pathName}.${key}`)) return true;
  }
  return false;
}

function validateBenchmarkManifest(manifest) {
  const errors = [];
  const fail = (message) => errors.push(message);

  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { valid: false, errors: ["Manifest must be a JSON object."] };
  }
  if (manifest.schemaVersion !== 1) fail("schemaVersion must be 1.");
  if (manifest.project !== "BEGAVO Neural Director") fail("project must identify BEGAVO Neural Director.");
  if (!Array.isArray(manifest.splits) || manifest.splits.length !== 3 ||
      !["train", "validation", "held-out-test"].every((split) => manifest.splits.includes(split))) {
    fail("splits must contain train, validation and held-out-test.");
  }
  if (!Array.isArray(manifest.requiredCaseFields) ||
      REQUIRED_FIELDS.some((field) => !manifest.requiredCaseFields.includes(field))) {
    fail("requiredCaseFields is missing one or more required fields.");
  }
  if (!Array.isArray(manifest.cases)) {
    fail("cases must be an array.");
    return { valid: false, errors };
  }

  const ids = new Set();
  const mediaSplits = new Map();
  for (const [index, item] of manifest.cases.entries()) {
    const prefix = `cases[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      fail(`${prefix} must be an object.`);
      continue;
    }
    if (containsForbiddenMetadata(item)) {
      fail(`${prefix} contains direct identifiers, source URLs or prohibited personal/media fields.`);
    }
    for (const field of REQUIRED_FIELDS) {
      if (!(field in item)) fail(`${prefix} is missing ${field}.`);
    }
    if (typeof item.caseId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(item.caseId) ||
        DIRECT_IDENTIFIER.test(item.caseId)) {
      fail(`${prefix}.caseId must be an opaque identifier (1–80 safe characters).`);
    } else if (ids.has(item.caseId)) {
      fail(`${prefix}.caseId must be unique.`);
    } else {
      ids.add(item.caseId);
    }
    if (typeof item.mediaSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(item.mediaSha256)) {
      fail(`${prefix}.mediaSha256 must be a 64-character SHA-256 hex digest.`);
    } else if (SPLITS.has(item.split)) {
      const priorSplit = mediaSplits.get(item.mediaSha256);
      if (priorSplit && priorSplit !== item.split) {
        fail(`${prefix}.mediaSha256 leaks the same source media across dataset splits.`);
      } else {
        mediaSplits.set(item.mediaSha256, item.split);
      }
    }
    if (!Number.isFinite(item.durationSeconds) || item.durationSeconds <= 0 || item.durationSeconds > 86400) {
      fail(`${prefix}.durationSeconds must be greater than 0 and at most 86400.`);
    }
    for (const dimension of ["width", "height"]) {
      if (!Number.isInteger(item[dimension]) || item[dimension] < 1 || item[dimension] > 32768) {
        fail(`${prefix}.${dimension} must be an integer from 1 to 32768.`);
      }
    }
    for (const flag of ["hasSpeech", "hasMusic"]) {
      if (typeof item[flag] !== "boolean") fail(`${prefix}.${flag} must be boolean.`);
    }
    if (typeof item.language !== "string" || item.language.length > 35 ||
        (item.language && !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(item.language))) {
      fail(`${prefix}.language must be a short BCP-47 language tag or empty string.`);
    }
    if (typeof item.rightsReference !== "string" || !item.rightsReference.trim() ||
        item.rightsReference.length > 200 || DIRECT_IDENTIFIER.test(item.rightsReference)) {
      fail(`${prefix}.rightsReference must be an opaque reference to documented consent or license evidence, not a URL or personal identifier.`);
    }
    if (typeof item.annotationVersion !== "string" || !item.annotationVersion.trim() ||
        item.annotationVersion.length > 40) {
      fail(`${prefix}.annotationVersion must be a non-empty version label.`);
    }
    if (!SPLITS.has(item.split)) fail(`${prefix}.split is not an allowed split.`);
  }

  if (manifest.cases.length === 0 && manifest.status !== "empty-by-design") {
    fail("An empty manifest must use status empty-by-design.");
  }
  if (manifest.cases.length > 0 && manifest.status === "empty-by-design") {
    fail("A populated manifest cannot use status empty-by-design.");
  }

  return { valid: errors.length === 0, errors };
}

module.exports = { validateBenchmarkManifest };

if (require.main === module) {
  const file = process.argv[2] || path.join(__dirname, "../tests/fixtures/neural-director-benchmark-manifest.json");
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    process.stderr.write(`Cannot read benchmark manifest: ${error.message}\n`);
    process.exitCode = 1;
  }
  if (manifest) {
    const result = validateBenchmarkManifest(manifest);
    if (!result.valid) {
      process.stderr.write(result.errors.map((error) => `- ${error}`).join("\n") + "\n");
      process.exitCode = 1;
    } else {
      process.stdout.write("Benchmark manifest valid.\n");
    }
  }
}
