#!/usr/bin/env python3
"""Verify uploaded-file Gradio REST flow with synthetic media only."""
from __future__ import annotations
import json
import mimetypes
import time
import urllib.request
import uuid
from io import BytesIO
from PIL import Image, ImageDraw

HOST = "https://ast-1320-wan-2-2-14b-image-to-video-lightning.hf.space"
UA = "BEGAVO-Wan14B-upload-smoke/1.0"

def http(url, data=None, headers=None, timeout=180):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return response.status, response.read(), dict(response.headers)

def multipart_file(field, filename, content, mime):
    boundary = "----Begavo" + uuid.uuid4().hex
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{field}"; filename="{filename}"\r\n'
        f"Content-Type: {mime}\r\n\r\n"
    ).encode() + content + f"\r\n--{boundary}--\r\n".encode()
    return body, "multipart/form-data; boundary=" + boundary

def post_json(path, value):
    status, raw, _ = http(HOST + path, json.dumps(value).encode(), {"Content-Type":"application/json","Accept":"application/json"})
    return json.loads(raw)

def main():
    image = Image.new("RGB", (640, 384), (42, 75, 96))
    draw = ImageDraw.Draw(image)
    draw.ellipse((360, 65, 560, 265), fill=(240, 190, 90))
    draw.rectangle((0, 280, 640, 384), fill=(36, 110, 82))
    draw.text((24, 24), "BEGAVO SYNTHETIC TEST", fill="white")
    buf = BytesIO()
    image.save(buf, format="PNG")
    payload, content_type = multipart_file("files", "begavo-synthetic.png", buf.getvalue(), "image/png")
    status, raw, _ = http(HOST + "/gradio_api/upload", payload, {"Content-Type":content_type,"Accept":"application/json"})
    uploaded = json.loads(raw)
    if status != 200 or not isinstance(uploaded, list) or not uploaded:
        raise RuntimeError("Upload endpoint returned unexpected response: " + raw[:1000].decode(errors="replace"))
    image_path = uploaded[0]
    image_file = {"path": image_path, "url": HOST + "/gradio_api/file=" + image_path, "orig_name":"begavo-synthetic.png", "mime_type":"image/png", "meta":{"_type":"gradio.FileData"}}
    print("IMAGE_UPLOAD=PASS path=" + str(image_path), flush=True)

    data = [
        image_file, None,
        "A calm cinematic shot of a small sailboat moving gently across a quiet lake, slow camera push-in.",
        6,
        "low quality, blur, flicker, distorted geometry, text, watermark, nudity, sexual content",
        5.1, 1, 1, 0, True, 6, "UniPCMultistep", 3.0, 16, True, False, True
    ]
    submitted = post_json("/gradio_api/call/generate_video", {"data":data})
    event_id = submitted.get("event_id")
    if not event_id:
        raise RuntimeError("No generation event id: " + json.dumps(submitted)[:1000])
    req = urllib.request.Request(HOST + "/gradio_api/call/generate_video/" + event_id, headers={"Accept":"text/event-stream","User-Agent":UA})
    with urllib.request.urlopen(req, timeout=900) as response:
        sse = response.read().decode("utf-8", errors="replace")
    if "event: complete" not in sse:
        raise RuntimeError("No completion event: " + sse[-2000:])
    complete_line = next((line[6:] for line in sse.splitlines() if line.startswith("data: [")), None)
    if not complete_line:
        raise RuntimeError("Completion data missing: " + sse[-2000:])
    output = json.loads(complete_line)
    video = output[0] if isinstance(output, list) and output else None
    if not isinstance(video, dict) or not video.get("path") or not video.get("url"):
        raise RuntimeError("Unexpected video FileData: " + repr(output)[:1000])
    print("VIDEO_GENERATION=PASS path=" + video["path"], flush=True)

    # Verify the generated video is retrievable as bytes before attempting extraction.
    status, video_bytes, _ = http(video["url"], timeout=180)
    if status != 200 or len(video_bytes) < 2048:
        raise RuntimeError("Video download failed or was unexpectedly small")
    print("VIDEO_DOWNLOAD=PASS bytes=" + str(len(video_bytes)), flush=True)

    extracted = post_json("/gradio_api/call/extract_frame", {"data":[video, 2.5]})
    frame_event = extracted.get("event_id")
    if not frame_event:
        raise RuntimeError("No frame extraction event id: " + json.dumps(extracted)[:1000])
    req = urllib.request.Request(HOST + "/gradio_api/call/extract_frame/" + frame_event, headers={"Accept":"text/event-stream","User-Agent":UA})
    with urllib.request.urlopen(req, timeout=180) as response:
        frame_sse = response.read().decode("utf-8", errors="replace")
    if "event: complete" not in frame_sse:
        raise RuntimeError("Frame extraction did not complete: " + frame_sse[-2000:])
    frame_data_line = next((line[6:] for line in frame_sse.splitlines() if line.startswith("data: [")), None)
    if not frame_data_line:
        raise RuntimeError("Frame result data missing: " + frame_sse[-2000:])
    frame_result = json.loads(frame_data_line)
    frame = frame_result[0] if isinstance(frame_result, list) and frame_result else None
    if not isinstance(frame, dict) or not frame.get("url"):
        raise RuntimeError("Unexpected frame result: " + repr(frame_result)[:1000])
    status, frame_bytes, _ = http(frame["url"], timeout=60)
    if status != 200 or len(frame_bytes) < 128:
        raise RuntimeError("Extracted frame download failed")
    with Image.open(BytesIO(frame_bytes)) as check:
        check.verify()
    print("FRAME_UPLOAD_EXTRACT_DOWNLOAD=PASS bytes=" + str(len(frame_bytes)), flush=True)
    print("WAN14B_UPLOAD_REST_END_TO_END=PASS", flush=True)

if __name__ == "__main__":
    main()
