const test = require("node:test");
const assert = require("node:assert/strict");
const { compareModels } = require("../site/begavo-science-engine.js");

const observations = [
  { value: 10.1, sigma: 0.2 },
  { value: 19.8, sigma: 0.3 },
  { value: 30.2, sigma: 0.2 }
];

test("ranks a closer prediction ahead of a poorer prediction", () => {
  const result = compareModels(observations, [
    { id: "rough", predictions: [9, 21, 28], parameterCount: 1 },
    { id: "close", predictions: [10.1, 19.8, 30.2], parameterCount: 1 }
  ]);
  assert.equal(result.models[0].id, "close");
  assert.equal(result.models[0].chiSquare, 0);
  assert.equal(result.models[0].deltaAic, 0);
  assert.ok(result.models[1].deltaAic > 0);
  assert.match(result.warning, /not proof/i);
});

test("reports residuals and degrees of freedom", () => {
  const result = compareModels(observations, [
    { id: "baseline", predictions: [10, 20, 30], parameterCount: 1 }
  ]);
  assert.equal(result.models[0].residuals.length, 3);
  assert.equal(result.models[0].degreesOfFreedom, 2);
  assert.ok(result.models[0].reducedChiSquare > 0);
});

test("rejects zero or negative uncertainty", () => {
  assert.throws(() => compareModels([{ value: 1, sigma: 0 }, { value: 2, sigma: 1 }], [
    { id: "m", predictions: [1, 2] }
  ]), /greater than zero/);
});

test("rejects mismatched prediction count and duplicate ids", () => {
  assert.throws(() => compareModels(observations, [
    { id: "m", predictions: [10, 20] }
  ]), /exactly one prediction/);
  assert.throws(() => compareModels(observations, [
    { id: "m", predictions: [10, 20, 30] },
    { id: "m", predictions: [10, 20, 30] }
  ]), /unique/);
});

test("rejects non-finite inputs and invalid parameter counts", () => {
  assert.throws(() => compareModels(observations, [
    { id: "m", predictions: [10, Infinity, 30] }
  ]), /finite number/);
  assert.throws(() => compareModels(observations, [
    { id: "m", predictions: [10, 20, 30], parameterCount: -1 }
  ]), /non-negative integer/);
});
