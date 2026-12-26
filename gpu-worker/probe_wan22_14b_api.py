#!/usr/bin/env python3
"""Read-only API contract probe for BEGAVO's public Wan 2.2 14B provider.

Never uploads an image or starts generation. Reads Gradio metadata only.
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
TARGETS = ("/generate_video", "/extract_frame", "/sync_download_path")


def read_info(url: str) -> dict:
    request = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "BEGAVO-read-only-schema-probe/1.1"},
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
    if not isinstance(endpoints, dict):
        print(json.dumps({"space": SPACE_ID, "status": "invalid_endpoint_metadata"}, indent=2))
        return 3

    missing = [name for name in TARGETS if name not in endpoints]
    selected = {name: endpoints[name] for name in TARGETS if name in endpoints}
    print(json.dumps({
        "space": SPACE_ID,
        "metadata_url": used_url,
        "status": "schema_read_only",
        "required_endpoints": list(TARGETS),
        "missing_endpoints": missing,
        "schemas": selected,
        "note": "Metadata only: no image upload, generation, or GPU job was submitted.",
    }, indent=2, ensure_ascii=False))
    return 0 if "/generate_video" in selected else 3


if __name__ == "__main__":
    raise SystemExit(main())
