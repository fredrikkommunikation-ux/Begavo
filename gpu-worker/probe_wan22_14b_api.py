#!/usr/bin/env python3
"""Read-only API contract probe for the public BEGAVO Wan 2.2 14B test provider.

This script never uploads an image, submits a generation job, or requires a token.
It only reads Gradio's public API metadata so the adapter can be built against the
Space's actual schema instead of guessed parameter names.
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request

SPACE_ID = "AST-1320/Wan-2.2-14B-Image-to-Video-Lightning"
SPACE_HOST = "ast-1320-wan-2-2-14b-image-to-video-lightning.hf.space"
INFO_URLS = (
    f"https://{SPACE_HOST}/gradio_api/info",
    f"https://{SPACE_HOST}/info",
)
TARGET = "/generate_video"


def read_info(url: str) -> dict:
    request = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "BEGAVO-read-only-schema-probe/1.0"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        if response.status != 200:
            raise RuntimeError(f"Metadata endpoint returned HTTP {response.status}")
        payload = json.loads(response.read().decode("utf-8"))
    if not isinstance(payload, dict):
        raise RuntimeError("Gradio metadata was not a JSON object")
    return payload


def main() -> int:
    info = None
    used_url = None
    errors = []
    for url in INFO_URLS:
        try:
            info = read_info(url)
            used_url = url
            break
        except (OSError, urllib.error.URLError, TimeoutError, ValueError, RuntimeError) as exc:
            errors.append(f"{url}: {type(exc).__name__}: {exc}")

    if info is None:
        print("UNAVAILABLE: could not read public Gradio API metadata.", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 2

    endpoints = info.get("named_endpoints")
    if not isinstance(endpoints, dict) or TARGET not in endpoints:
        print(json.dumps({
            "space": SPACE_ID,
            "metadata_url": used_url,
            "status": "endpoint_not_found",
            "available_named_endpoints": sorted(endpoints) if isinstance(endpoints, dict) else [],
        }, indent=2))
        return 3

    print(json.dumps({
        "space": SPACE_ID,
        "metadata_url": used_url,
        "endpoint": TARGET,
        "status": "schema_read_only",
        "schema": endpoints[TARGET],
    }, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
