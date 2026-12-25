# BEGAVO Neural Director — benchmark protocol

This protocol prevents a model from being described as better, trained, or world-class based on a demo or self-reported confidence.

## Dataset rules
- Store media outside the Git repository unless BEGAVO has documented rights to redistribute it.
- Every benchmark item must have documented consent or a license that permits the intended evaluation.
- Keep a versioned manifest containing a stable opaque case ID, media checksum, duration, resolution, language/audio flags, source-rights reference, annotation version and split.
- Do not put personal names, faces, contact details or raw media URLs in the manifest.
- Keep training, validation and held-out test splits disjoint by source video and, where possible, creator/session. Never tune on held-out results.
- The initial manifest is intentionally empty. No benchmark performance is claimed.

## Required reference annotations
For each case, qualified reviewers annotate shot boundaries, meaningful event/highlight intervals, subject continuity where applicable, speech transcript and word timestamps when speech is present, music beat timestamps when music is present, and a preferred edit with rationale. Record disagreements; do not silently force subjective labels into a single “truth”.

## Metrics
- Highlight ranking: precision@K, recall@K and pairwise human preference win rate.
- Shot boundaries: precision, recall and F1 using a declared temporal tolerance.
- Tracking: ID switches and IDF1 on cases with permitted track annotations.
- Speech: word error rate (WER), separately by language and noise condition.
- Beat alignment: median absolute timing error in milliseconds on annotated musical beats.
- Editing: blind pairwise preference, story coverage, redundant-shot rate and human-rated continuity.
- Device: p50/p95 analysis time, peak memory, battery/thermal observations, export failure rate and output A/V sync error on named device/browser tiers.

## Release gates
1. Publish dataset and annotation versions, license/provenance audit and reproducible evaluation command.
2. Compare against the current deterministic heuristic baseline on the same held-out cases.
3. Report confidence intervals and per-condition results; never hide low-performing languages/devices behind an overall average.
4. A candidate must improve blind human preference without material regressions in safety, privacy, reliability or accessibility.
5. Verify exact model artifact SHA-256, license, source provenance and runtime compatibility before adding its id/version/hash to the trusted qualification registry.
6. If any gate is missing, keep the model unqualified and use the deterministic fallback.

## Current status
- Benchmark manifest: schema created, zero media cases.
- Held-out evaluation: not run.
- Trained BEGAVO weights: none qualified.
- World-class claim: not established.
