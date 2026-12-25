# BEGAVO Neural Director — preference ranker training

This is the first BEGAVO-owned trainable component: a small pairwise clip-ranking model. It learns which of two candidate clips human editors prefer. It does not recognize objects, transcribe speech, or understand full stories by itself.

## Data format

Use one JSON object per line (JSONL). Each pair needs:
- An opaque unique `pairId`.
- `split`: `train` or `validation` only.
- `sourceVideoSha256`: checksum of the source video. The same source may not cross splits.
- `preferred` and `rejected`: opaque `caseId` values and feature maps with values from 0 to 1.

Supported features:
`visualQuality`, `motion`, `sceneChange`, `audioEnergy`, `audioTransient`, `visualConsistency`, `visualDiversity`, `storyRelevance`, `subjectContinuity`, `speechRelevance`, `beatAlignment`, `exposureQuality`, `imageDetail`.

Only include data with documented consent or a license that permits this training. Do not put media, personal names, face data, contact details, raw transcripts, or source URLs in the JSONL file. Keep the actual media in controlled storage outside Git.

## Train

```sh
node scripts/train-neural-director-ranker.cjs preferences.jsonl neural-director-ranker.json
```

The script trains a deterministic pairwise logistic ranker, reports training loss and validation pairwise accuracy, and writes a new artifact without overwriting an existing file. It refuses held-out-test rows and detects source-video leakage between train and validation.

## Important limits

- No real BEGAVO preference dataset is currently available; do not treat synthetic tests as training data.
- The script is a training pipeline, not evidence that a production model has been trained.
- Validation is not the final test. Keep held-out-test data sealed and evaluate once after model selection.
- The resulting JSON artifact is not connected to Studio and is not qualified for production inference.
- Before enabling it, add reproducible held-out evaluation, artifact hashing, model qualification, device profiling, and human preference review.
