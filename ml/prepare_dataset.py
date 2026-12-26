#!/usr/bin/env python3
"""Validate a BEGAVO video-training manifest without downloading or inspecting media.

Each JSONL row describes one consented/licensed clip. This tool deliberately
fails closed: missing rights, provenance, moderation, or file-integrity fields
exclude the clip. It never treats unreviewed media as training-ready.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any

REQUIRED = {
    "id", "path", "sha256", "license", "source", "consent",
    "moderation", "contains_people", "split_group",
}
ALLOWED_MODERATION = {"passed"}
ALLOWED_LICENSES = {
    "CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0",
    "CC-BY-3.0", "CC-BY-SA-3.0", "CUSTOM_WRITTEN_PERMISSION",
}


def digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def validate(row: dict[str, Any], root: Path) -> list[str]:
    errors: list[str] = []
    missing = REQUIRED - row.keys()
    if missing:
        return [f"missing fields: {', '.join(sorted(missing))}"]
    if row["license"] not in ALLOWED_LICENSES:
        errors.append("license is not on the approved allowlist")
    if row["consent"] is not True:
        errors.append("documented consent/rights confirmation is required")
    if row["moderation"] not in ALLOWED_MODERATION:
        errors.append("moderation must be explicitly marked passed")
    if not isinstance(row["source"], str) or not row["source"].strip():
        errors.append("source/provenance is required")
    if not isinstance(row["split_group"], str) or not row["split_group"].strip():
        errors.append("split_group is required to prevent clip leakage")
    candidate = (root / str(row["path"])).resolve()
    try:
        candidate.relative_to(root.resolve())
    except ValueError:
        errors.append("media path escapes dataset root")
        return errors
    if not candidate.is_file():
        errors.append("media file does not exist")
    elif digest(candidate).lower() != str(row["sha256"]).lower():
        errors.append("SHA-256 mismatch")
    return errors


def stable_split(group: str, validation_percent: int) -> str:
    value = int(hashlib.sha256(group.encode("utf-8")).hexdigest()[:8], 16) % 100
    return "validation" if value < validation_percent else "train"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="JSONL manifest")
    parser.add_argument("--root", type=Path, default=Path("."),
                        help="dataset root (default: current directory)")
    parser.add_argument("--validation-percent", type=int, default=10)
    parser.add_argument("--output", type=Path, default=Path("validated_manifest.jsonl"))
    args = parser.parse_args()
    if not 1 <= args.validation_percent <= 40:
        parser.error("--validation-percent must be between 1 and 40")

    accepted: list[dict[str, Any]] = []
    rejected = 0
    with args.manifest.open("r", encoding="utf-8") as source:
        for line_no, line in enumerate(source, 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
                if not isinstance(row, dict):
                    raise ValueError("row must be a JSON object")
                issues = validate(row, args.root)
            except (json.JSONDecodeError, ValueError) as exc:
                issues = [str(exc)]
                row = {}
            if issues:
                rejected += 1
                print(f"REJECT line {line_no}: {'; '.join(issues)}")
                continue
            item = dict(row)
            item["split"] = stable_split(str(row["split_group"]), args.validation_percent)
            accepted.append(item)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8") as target:
        for item in accepted:
            target.write(json.dumps(item, ensure_ascii=False) + "\n")
    print(f"Accepted: {len(accepted)} | Rejected: {rejected} | Output: {args.output}")
    return 0 if accepted else 2


if __name__ == "__main__":
    raise SystemExit(main())
