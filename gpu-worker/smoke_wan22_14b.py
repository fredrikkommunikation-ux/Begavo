#!/usr/bin/env python3
"""One-shot, synthetic-only smoke test of the public Wan 2.2 14B Space.

Uses a locally generated abstract landscape image, never a user's photo.
The output is checked for a returned video file but is not published.
"""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw
from gradio_client import Client, handle_file

SPACE = "AST-1320/Wan-2.2-14B-Image-to-Video-Lightning"


def make_test_image(path: Path) -> None:
    image = Image.new("RGB", (768, 512), (135, 185, 220))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 330, 768, 512), fill=(65, 125, 80))
    draw.polygon([(0, 330), (180, 160), (350, 330)], fill=(105, 125, 135))
    draw.polygon([(240, 330), (470, 115), (700, 330)], fill=(90, 110, 125))
    draw.ellipse((585, 55, 675, 145), fill=(255, 220, 125))
    draw.rectangle((0, 390, 768, 512), fill=(45, 105, 65))
    image.save(path, format="PNG")


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="begavo-wan14b-smoke-") as tmp:
        image_path = Path(tmp) / "synthetic-safe-test.png"
        make_test_image(image_path)
        client = Client(SPACE, verbose=True)
        result = client.predict(
            handle_file(str(image_path)),  # input_image
            None,                          # last_image
            "A gentle cinematic camera push-in over a peaceful stylized mountain landscape, subtle clouds drifting slowly.",
            6,                             # steps
            "low quality, blur, flicker, distorted geometry, text, watermark, nudity, sexual content",
            5.1,                           # duration_seconds
            1,                             # guidance_scale
            1,                             # guidance_scale_2
            0,                             # seed
            True,                          # randomize_seed
            6,                             # quality
            "UniPCMultistep",               # scheduler
            3.0,                           # flow_shift
            16,                            # frame_multiplier
            True,                          # safe_mode
            False,                         # auto_lora_enabled: always off
            True,                          # video_component
            api_name="/generate_video",
        )
        print("WAN14B_SMOKE_RESULT=" + json.dumps(result, default=str, ensure_ascii=False))
        # Gradio may return a filepath object or a tuple/list containing it.
        def find_video(value):
            if isinstance(value, dict):
                candidate = value.get("path") or value.get("name")
                if candidate and str(candidate).lower().endswith((".mp4", ".webm", ".mov")):
                    return str(candidate)
                for child in value.values():
                    found = find_video(child)
                    if found:
                        return found
            elif isinstance(value, (list, tuple)):
                for child in value:
                    found = find_video(child)
                    if found:
                        return found
            elif isinstance(value, str) and value.lower().endswith((".mp4", ".webm", ".mov")):
                return value
            return None
        video = find_video(result)
        if not video:
            raise RuntimeError("Generation returned no recognizable video file")
        print("WAN14B_SMOKE_VIDEO_RETURNED=" + video)
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
