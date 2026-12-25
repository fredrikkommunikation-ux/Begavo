# BEGAVO Neural Director — model qualification register

Status: research shortlist, not an approved runtime integration.

## Product constraints

- Local inference on the user's device; no upload of source video for model inference.
- No paid API, hosted inference, per-video charge, or mandatory subscription.
- No model weights are silently downloaded. Any future model download must show size, purpose, license, storage location and consent first.
- The model adapter must validate task names, timestamps and confidence; heuristic fallback remains available.
- A model is not described as "trained by BEGAVO" or "world-class" unless BEGAVO has trained/evaluated it and published reproducible results.
- Each model's code, weights, training-data provenance and redistribution terms must be checked separately.

## Candidate register

| Capability | Candidate | License / evidence | Current decision |
|---|---|---|---|
| Object detection | `onnx-community/rfdetr_nano-ONNX` | Model card declares Apache-2.0 and shows a Transformers.js object-detection pipeline. | First browser prototype candidate; verify exact weight files, preprocessing, output schema, size and Android performance before bundling. |
| Speech transcription | `Xenova/whisper-tiny` | Model card declares Apache-2.0 and documents Transformers.js automatic-speech-recognition usage. | Candidate for optional local transcription; benchmark Swedish and multilingual accuracy, memory, latency and model size first. |
| Video action recognition | `litert-community/MoViNet-A0-Stream-LiteRT` | Model card declares Apache-2.0 and describes on-device streaming action recognition; it also identifies the weights as ported from a third-party checkpoint. | Hold: verify upstream checkpoint provenance, dataset terms, exact weight license, Android runtime compatibility and browser fallback before adoption. |

## Qualification gates (must all pass)

1. **Legal:** archive the exact model card, LICENSE, weight-file provenance, upstream project license, dataset terms and redistribution obligations for the exact revision.
2. **Technical:** pin immutable model revisions and hashes; test preprocessing and output decoding against known fixtures; no remote inference.
3. **Device:** test Android Chrome and at least one lower-memory Android device; record cold-start time, download size, peak memory, sustained inference speed, battery impact and failure rate.
4. **Quality:** build a consented, licensed, held-out BEGAVO test set with human labels. Report per-class precision/recall and failure cases; do not tune on the held-out split.
5. **Product:** user can skip, cancel, delete cached weights and continue with the deterministic fallback. Explain that processing is local.
6. **Release:** no model is enabled by default until the above results and user-facing size/consent controls are reviewed.

## Benchmark plan

- Object detection: mAP/precision/recall by class, small-object recall, false detections per minute and temporal stability.
- Speech: word error rate (WER), language identification accuracy, timestamp quality and noisy-audio performance; report Swedish separately.
- Action recognition: top-1/top-5 accuracy, temporal localization quality, class coverage and confusion matrix.
- Director quality: blinded human pairwise preference for selected montage vs source/random baseline; highlight precision/recall; clip boundary quality; repeated-shot rate.
- Runtime: cold start, model download size, peak memory, p50/p95 inference latency, battery and render failure rate.

## Implementation boundary today

The existing `runLocalModel` adapter is plumbing only. It accepts a caller-supplied local adapter and validates its manifest and observations. BEGAVO currently does **not** bundle any of these model weights, load a pretrained model, or train model weights. The current clip analysis still uses deterministic visual/audio heuristics unless an actual adapter is supplied.

## Sources reviewed

- RF-DETR Nano ONNX model card: https://huggingface.co/onnx-community/rfdetr_nano-ONNX
- Whisper Tiny ONNX model card: https://huggingface.co/Xenova/whisper-tiny
- MoViNet A0 Stream LiteRT model card: https://huggingface.co/litert-community/MoViNet-A0-Stream-LiteRT
- RF-DETR licensing notes: https://github.com/roboflow/rf-detr/blob/develop/docs/snippets/license-rfdetr.md

This register is a preliminary engineering assessment, not legal advice or a guarantee of device performance.
