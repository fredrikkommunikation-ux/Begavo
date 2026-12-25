# BEGAVO Neural Director — trained-model roadmap

## Product target
Build a genuinely model-driven, locally runnable video director with a simple one-action workflow. The quality target is world-class; this document is a measurable engineering target, not a claim that the current prototype has reached it.

## Honest current baseline
The current browser engine uses deterministic visual/audio heuristics and optional native browser face-box detection. It is not a trained BEGAVO model. It does not understand scenes semantically, transcribe speech, recognize actions, identify music, or infer emotions.

## Non-negotiable constraints
- Free-first: no paid inference APIs, subscriptions, or paid model endpoints.
- Local-first inference: user video and audio stay on-device by default.
- No silent upload of media or training data.
- Model weights, dataset provenance, licenses, and third-party notices must be documented before shipping.
- Small, accessible UI: one clear primary action, plain-language explanations, manual override and undo.
- Never claim a model capability unless its benchmark and device support are verified.

## Target architecture
1. **Perception**
   - Shot boundary and temporal scene representation.
   - Person/object detection and multi-object tracking with stable track IDs.
   - Optional pose/landmark signals for framing and subject continuity.
   - Speech-to-text with timestamps, speaker diarization only if accuracy and privacy permit.
   - Audio event, music-beat and speech/music separation signals.
2. **Understanding**
   - Video-text embeddings for scene/topic summaries.
   - Action/event classification and highlight-worthiness.
   - Speech-aware story segmentation; distinguish meaningful speech from silence and noise.
   - Confidence estimates and abstention when uncertain.
3. **Director**
   - Rank candidate moments using story relevance, subject continuity, audio, image quality and diversity.
   - Plan pacing, shot order, crop/reframe, transitions, captions and sound mix.
   - Optimize an edit decision list (EDL), not just isolated clip scores.
4. **Renderer**
   - Deterministic local rendering with cancellation, progress, audio-safe fallbacks and export validation.
5. **Evaluation and improvement**
   - Human-rated reference edits, pairwise preference tests and task-specific benchmarks.
   - Regression suite across low-end Android, mid-range Android, desktop and browser capability tiers.
   - Measure highlight precision/recall, shot-boundary F1, tracking ID switches, caption word error rate, beat alignment error, render failures, latency, memory and battery.
   - Keep a held-out test set; never tune against it.

## Training plan
### Stage A — data and evaluation before training
- Define consented, licensed, diverse source-video collection rules.
- Create annotation schema: shots, people/tracks, actions/events, speech segments, music beats, highlight spans, preferred edits and rationale.
- Build a small expert-reviewed gold set plus a separate held-out set.
- Record demographic and environment coverage only where lawful, necessary and responsibly consented; do not infer sensitive traits.

### Stage B — start from permissively licensed pretrained models
- Evaluate small on-device vision, tracking, speech and audio models.
- Verify model-card claims, commercial-use license, redistribution terms, model size, quantization support and Android/Web runtime compatibility.
- Benchmark candidate models on the gold set and target phones before selection.
- Do not bundle weights or third-party runtime until license and size review is complete.

### Stage C — BEGAVO-specific training
- Fine-tune task heads or adapters on licensed, consented annotations.
- Train highlight ranking from human preference pairs and expert edit decisions.
- Train temporal director policy on full edit sequences, not only single-frame scores.
- Use hard negatives and domain diversity; track dataset leakage and label disagreement.
- Keep a baseline and compare every model revision against it.

### Stage D — release gates
- No model is called production-ready without published internal benchmark results, reproducible evaluation, license review, device profiling and privacy review.
- Require safe abstention when confidence is low and preserve manual editing.
- Ship model packs optionally and transparently; allow deletion and disable AI features.
- Keep a deterministic fallback when model download, inference or device acceleration is unavailable.

## First engineering milestones
1. Add a model-adapter interface so heuristic signals and trained models can be compared without rewriting the editor.
2. Define a versioned inference result schema with timestamps, confidence, provenance and capability flags.
3. Add benchmark fixtures and a gold-set manifest (metadata only; no copyrighted media committed).
4. Build a model qualification report for local vision, tracking, speech and audio candidates.
5. Only then select and integrate model weights.

## Definition of “world-class”
The system must outperform or match strong reference editors on blinded human preference tests for representative tasks, while meeting documented on-device latency, memory, battery, privacy and reliability targets. “World-class” is a goal to prove with evidence, not a marketing label.
