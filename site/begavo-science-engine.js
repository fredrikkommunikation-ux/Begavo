/* BEGAVO Science Engine — reproducible model comparison primitives.
 * This module computes statistical fit metrics. It does not establish that a
 * cosmological theory is true; results depend on supplied observations,
 * uncertainties, predictions, and model assumptions.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.BEGAVOScienceEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function finiteNumber(value, label) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new TypeError(label + " must be a finite number");
    }
    return value;
  }

  function validateObservations(observations) {
    if (!Array.isArray(observations) || observations.length < 2) {
      throw new TypeError("At least two observations are required");
    }
    return observations.map((item, index) => {
      if (!item || typeof item !== "object") throw new TypeError("Invalid observation at index " + index);
      const value = finiteNumber(item.value, "observation.value");
      const sigma = finiteNumber(item.sigma, "observation.sigma");
      if (sigma <= 0) throw new RangeError("Observation uncertainty sigma must be greater than zero");
      return { value, sigma };
    });
  }

  function compareModels(observationsInput, modelsInput) {
    const observations = validateObservations(observationsInput);
    if (!Array.isArray(modelsInput) || modelsInput.length === 0) {
      throw new TypeError("At least one model is required");
    }
    const n = observations.length;
    const ids = new Set();
    const results = modelsInput.map((model) => {
      if (!model || typeof model !== "object" || typeof model.id !== "string" || !model.id.trim()) {
        throw new TypeError("Every model must have a non-empty id");
      }
      if (ids.has(model.id)) throw new TypeError("Model ids must be unique");
      ids.add(model.id);
      if (!Array.isArray(model.predictions) || model.predictions.length !== n) {
        throw new RangeError("Each model must provide exactly one prediction per observation");
      }
      const k = model.parameterCount === undefined ? 0 : model.parameterCount;
      if (!Number.isInteger(k) || k < 0) throw new RangeError("parameterCount must be a non-negative integer");
      let chiSquare = 0;
      let logLikelihood = 0;
      const residuals = [];
      observations.forEach((observation, index) => {
        const predicted = finiteNumber(model.predictions[index], "model.predictions[" + index + "]");
        const residual = observation.value - predicted;
        const normalizedResidual = residual / observation.sigma;
        chiSquare += normalizedResidual * normalizedResidual;
        logLikelihood += -0.5 * (
          Math.log(2 * Math.PI * observation.sigma * observation.sigma) +
          normalizedResidual * normalizedResidual
        );
        residuals.push({
          observed: observation.value,
          predicted,
          residual,
          normalizedResidual
        });
      });
      const degreesOfFreedom = n - k;
      const reducedChiSquare = degreesOfFreedom > 0 ? chiSquare / degreesOfFreedom : null;
      const aic = 2 * k - 2 * logLikelihood;
      const bic = Math.log(n) * k - 2 * logLikelihood;
      return {
        id: model.id,
        observationCount: n,
        parameterCount: k,
        degreesOfFreedom,
        chiSquare,
        reducedChiSquare,
        logLikelihood,
        aic,
        bic,
        residuals
      };
    });
    const bestAic = Math.min(...results.map((r) => r.aic));
    const bestBic = Math.min(...results.map((r) => r.bic));
    results.forEach((result) => {
      result.deltaAic = result.aic - bestAic;
      result.deltaBic = result.bic - bestBic;
    });
    results.sort((a, b) => a.aic - b.aic);
    return {
      method: "independent Gaussian errors; maximum-likelihood fit metrics",
      observationCount: n,
      assumptions: [
        "Input uncertainties are one-sigma standard deviations.",
        "Observation errors are independent and Gaussian.",
        "Predictions and uncertainties are supplied by the researcher.",
        "AIC/BIC compare only the candidate models and data supplied."
      ],
      warning: "A lower AIC or BIC is relative support within this candidate set, not proof that a model is true.",
      models: results
    };
  }

  return { compareModels };
});
