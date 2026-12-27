#!/usr/bin/env python3
"""Synthetic-only Wan 2.2 14B smoke test including server-side frame extraction."""
from __future__ import annotations
import json
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw
from gradio_client import Client, handle_file

SPACE = "AST-1320/Wan-2.2-14B-Image-to-Video-Lightning"

def make_image(path: Path) -> None:
    im = Image.new("RGB", (768, 512), (135, 185, 220))
    d = ImageDraw.Draw(im)
    d.rectangle((0, 330, 768, 512), fill=(65, 125, 80))
    d.polygon([(0,330),(180,160),(350,330)], fill=(105,125,135))
    d.polygon([(240,330),(470,115),(700,330)], fill=(90,110,125))
    d.ellipse((585,55,675,145), fill=(255,220,125))
    im.save(path, "PNG")

def find_file(value, exts):
    if isinstance(value, dict):
        for key in ("path", "name"):
            v=value.get(key)
            if v and str(v).lower().split("?")[0].endswith(exts): return str(v)
        for v in value.values():
            found=find_file(v, exts)
            if found: return found
    elif isinstance(value,(list,tuple)):
        for v in value:
            found=find_file(v, exts)
            if found: return found
    elif isinstance(value,str) and value.lower().split("?")[0].endswith(exts):
        return value
    return None

def main():
    with tempfile.TemporaryDirectory(prefix="begavo-wan14b-frames-") as tmp:
        root=Path(tmp); source=root/"synthetic-safe-test.png"; make_image(source)
        client=Client(SPACE, verbose=True)
        generated=client.predict(
            handle_file(str(source)), None,
            "Gentle cinematic camera push-in over a peaceful stylized mountain landscape, subtle clouds drifting.",
            6,
            "low quality, blur, flicker, distorted geometry, text, watermark, nudity, sexual content",
            5.1, 1, 1, 0, True, 6, "UniPCMultistep", 3.0, 16, True, False, True,
            api_name="/generate_video")
        print("GENERATION_RESULT="+json.dumps(generated,default=str,ensure_ascii=False),flush=True)
        video=find_file(generated,(".mp4",".webm",".mov"))
        if not video: raise RuntimeError("No generated video file returned")
        print("VIDEO_FILE_RETURNED="+video,flush=True)
        extracted=[]
        for timestamp in (0.5, 2.5, 4.5):
            frame=client.predict(handle_file(video), timestamp, api_name="/extract_frame")
            image=find_file(frame,(".png",".jpg",".jpeg",".webp"))
            if not image: raise RuntimeError(f"No extracted frame at {timestamp}s: {frame!r}")
            with Image.open(image) as im:
                im.verify()
            extracted.append({"timestamp":timestamp,"image":image})
            print(f"FRAME_EXTRACTED={timestamp}s",flush=True)
        print("WAN14B_FRAME_EXTRACTION=PASS count="+str(len(extracted)),flush=True)

if __name__=="__main__": main()
