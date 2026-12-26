#!/usr/bin/env python3
"""Verify the Gradio HTTP call protocol using a public synthetic test image only."""
from __future__ import annotations
import json
import time
import urllib.request
import urllib.error

HOST = "https://ast-1320-wan-2-2-14b-image-to-video-lightning.hf.space"
IMAGE = "https://raw.githubusercontent.com/gradio-app/gradio/main/test/test_files/bus.png"

def request(url, payload=None, timeout=30):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers={
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
        "User-Agent": "BEGAVO-Wan14B-REST-smoke/1.0",
    })
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return response.status, response.read()

def main():
    status, raw = request(HOST + "/gradio_api/info")
    info = json.loads(raw)
    endpoints = info.get("named_endpoints") or {}
    if "/generate_video" not in endpoints:
        raise RuntimeError("The live Space no longer exposes /generate_video")
    # Gradio's public REST endpoint accepts positional data matching the live schema.
    data = [
        {"path": IMAGE, "url": IMAGE, "orig_name": "bus.png",
         "mime_type": "image/png", "meta": {"_type": "gradio.FileData"}},
        None,
        "A calm cinematic shot of a city bus moving slowly along a quiet street, gentle camera tracking.",
        6,
        "low quality, blur, flicker, distorted geometry, text, watermark, nudity, sexual content",
        5.1, 1, 1, 0, True, 6, "UniPCMultistep", 3.0, 16, True, False, True
    ]
    status, raw = request(HOST + "/gradio_api/call/generate_video", {"data": data})
    submitted = json.loads(raw)
    event_id = submitted.get("event_id")
    if not event_id:
        raise RuntimeError("REST submission returned no event_id: " + raw.decode(errors="replace")[:1000])
    print("REST_EVENT_ID=" + event_id, flush=True)
    req = urllib.request.Request(
        HOST + "/gradio_api/call/generate_video/" + event_id,
        headers={"Accept": "text/event-stream", "User-Agent": "BEGAVO-Wan14B-REST-smoke/1.0"},
    )
    with urllib.request.urlopen(req, timeout=900) as response:
        body = response.read().decode("utf-8", errors="replace")
    print("REST_SSE_TAIL=" + body[-5000:], flush=True)
    if "event: complete" not in body and '"is_generating":false' not in body:
        raise RuntimeError("No Gradio completion event was received")
    # Require a returned file-like video path or URL in the completion payload.
    if not any(ext in body.lower() for ext in (".mp4", ".webm", ".mov")):
        raise RuntimeError("Completed REST call did not expose a recognizable video file")
    print("WAN14B_REST_PROTOCOL=PASS", flush=True)

if __name__ == "__main__":
    main()
