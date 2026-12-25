# BEGAVO Cosmos Research — first scientific module

This private research foundation compares numerical model predictions against supplied observations with uncertainty estimates.

## What it computes

- Residuals and uncertainty-normalized residuals
- Chi-square and reduced chi-square
- Gaussian log-likelihood
- Akaike information criterion (AIC) and Bayesian information criterion (BIC)
- Delta AIC/BIC for relative comparison within the candidate set

## What it does not claim

This is not a cosmology solver and does not prove the universe, the Big Bang, dark matter, dark energy, or any competing theory. It only computes transparent statistical diagnostics for data and predictions supplied by a researcher. A lower AIC/BIC is not proof of truth.

## Input format

```js
const observations = [
  { value: 10.1, sigma: 0.2 },
  { value: 19.8, sigma: 0.3 }
];
const models = [
  { id: "model-a", predictions: [10.0, 20.0], parameterCount: 1 },
  { id: "model-b", predictions: [10.2, 19.7], parameterCount: 2 }
];
const report = BEGAVOScienceEngine.compareModels(observations, models);
```

Assumptions: independent Gaussian errors; each sigma is a one-standard-deviation uncertainty; model predictions and parameter counts are supplied externally. Correlated observations require a covariance-matrix likelihood and are not supported by this first module.
