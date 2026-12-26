# BEGAVO dataset manifest

The native video model must only train on media with documented reuse rights, clear provenance, and a completed safety review. Do not scrape listings or download third-party videos without permission. Do not include sexual or pornographic material. A missing or uncertain safety result is a rejection.

## JSONL format

One JSON object per line:

```json
{"id":"clip-0001","path":"clips/clip-0001.mp4","sha256":"<64-char-sha256>","license":"CC-BY-4.0","source":"https://example.org/source-record","consent":true,"moderation":"passed","contains_people":false,"split_group":"creator-session-01"}
```

Allowed license identifiers are deliberately limited to CC0-1.0, CC-BY-4.0, CC-BY-SA-4.0, CC-BY-3.0, CC-BY-SA-3.0, and CUSTOM_WRITTEN_PERMISSION. For custom permission, retain the signed permission record outside the public repository and reference its internal record in the source field.

The consent field must be the boolean true. The moderation field must be exactly passed, meaning the complete clip has been reviewed under BEGAVO's safety policy. The manifest validator does not perform moderation; it only enforces that a separate review has already completed. All generated output frames still need their own inspection before export.

The split_group should identify the creator/session/source sequence, not an individual frame. This keeps related clips together and reduces train/validation leakage.

## Validate

Run from the dataset root:

```sh
python ml/prepare_dataset.py manifest.jsonl --root . --output validated_manifest.jsonl
```

The script verifies file existence, path containment, SHA-256 integrity, rights metadata, and the moderation marker. Rejected rows are excluded. The split assignment is deterministic. No media is uploaded by this script.

## Important limits

This is a data-quality gate, not a trained model or a video generator. Do not put private, sensitive, or unlicensed media in the repository. Keep source files and permission records in access-controlled storage. Review local law and each license before training.
