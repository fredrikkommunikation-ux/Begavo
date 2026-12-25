import base64
import copy
import json
import os
import re
import secrets
import threading
import time
import uuid
from pathlib import Path
from typing import Any

import requests
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

app = FastAPI(title="BEGAVO GPU Worker", version="0.1.0")
COMFY = os.getenv("COMFYUI_URL", "http://127.0.0.1:8188").rstrip("/")
TOKEN = os.getenv("BEGAVO_GPU_TOKEN", "")
WORKFLOW_PATH = Path(os.getenv("COMFYUI_WORKFLOW", "workflow_api.json"))
IMAGE_NODE = os.getenv("IMAGE_NODE_ID", "")
PROMPT_NODE = os.getenv("PROMPT_NODE_ID", "")
OUTPUT_NODE = os.getenv("OUTPUT_NODE_ID", "")
OUTPUT_DIR = Path(os.getenv("OUTPUT_DIR", "ComfyUI/output")).resolve()
MODERATION_URL = os.getenv("MODERATION_API_URL", "").rstrip("/")
MODERATION_KEY = os.getenv("MODERATION_API_KEY", "")
MAX_IMAGE_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(4 * 1024 * 1024)))
jobs: dict[str, dict[str, Any]] = {}
lock = threading.Lock()


class JobRequest(BaseModel):
    model: str = "wan2.2-ti2v-5b"
    task: str = "image-to-video"
    prompt: str = Field(min_length=1, max_length=1600)
    imageDataUrl: str
    durationSeconds: int = Field(default=5, ge=1, le=5)
    resolution: str = "720p"
    outputModeration: str = "all-frames-required"


def auth(value: str | None):
    if not TOKEN or not value or not secrets.compare_digest(value, f"Bearer {TOKEN}"):
        raise HTTPException(401, "Unauthorized")


def decode_image(data_url: str) -> tuple[str, bytes]:
    match = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", data_url or "")
    if not match:
        raise HTTPException(400, "Expected base64 PNG, JPEG or WebP image")
    raw = base64.b64decode(match.group(2), validate=True)
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Image too large")
    ext = {"jpeg": "jpg"}.get(match.group(1), match.group(1))
    return f"input_{uuid.uuid4().hex}.{ext}", raw


def comfy_json(path: str, **kwargs):
    response = requests.request(kwargs.pop("method", "GET"), COMFY + path, timeout=60, **kwargs)
    response.raise_for_status()
    return response.json() if response.content else {}


def run_job(job_id: str, request_data: JobRequest):
    try:
        filename, raw = decode_image(request_data.imageDataUrl)
        uploaded = requests.post(
            COMFY + "/upload/image",
            files={"image": (filename, raw, "application/octet-stream")},
            data={"type": "input", "overwrite": "true"},
            timeout=120,
        )
        uploaded.raise_for_status()
        uploaded_name = uploaded.json().get("name")
        if not uploaded_name:
            raise RuntimeError("ComfyUI did not return uploaded image name")

        workflow = json.loads(WORKFLOW_PATH.read_text(encoding="utf-8"))
        if not all((IMAGE_NODE, PROMPT_NODE, OUTPUT_NODE)):
            raise RuntimeError("Workflow node IDs are not configured")
        if IMAGE_NODE not in workflow or PROMPT_NODE not in workflow or OUTPUT_NODE not in workflow:
            raise RuntimeError("Configured node ID is missing from workflow")
        workflow = copy.deepcopy(workflow)
        image_inputs = workflow[IMAGE_NODE].setdefault("inputs", {})
        prompt_inputs = workflow[PROMPT_NODE].setdefault("inputs", {})
        image_key = os.getenv("IMAGE_INPUT_KEY", "image")
        prompt_key = os.getenv("PROMPT_INPUT_KEY", "text")
        image_inputs[image_key] = uploaded_name
        prompt_inputs[prompt_key] = request_data.prompt

        queued = comfy_json("/prompt", method="POST", json={"prompt": workflow})
        prompt_id = queued.get("prompt_id")
        if not prompt_id:
            raise RuntimeError("ComfyUI did not return prompt_id")

        deadline = time.time() + int(os.getenv("JOB_TIMEOUT_SECONDS", "900"))
        history = None
        while time.time() < deadline:
            time.sleep(3)
            history = comfy_json(f"/history/{prompt_id}").get(prompt_id)
            if history and history.get("outputs"):
                break
            queue = comfy_json("/queue")
            running = queue.get("queue_running", []) + queue.get("queue_pending", [])
            if not any(item[1] == prompt_id for item in running):
                raise RuntimeError("ComfyUI job left queue without output")
        if not history or not history.get("outputs"):
            raise TimeoutError("GPU render timed out")

        output = history["outputs"].get(OUTPUT_NODE, {})
        candidates = []
        for key in ("videos", "gifs", "files"):
            candidates.extend(output.get(key, []) or [])
        video = next((item for item in candidates if str(item.get("filename", "")).lower().endswith((".mp4", ".webm"))), None)
        if not video:
            raise RuntimeError("Configured output node did not return MP4/WebM")
        subfolder = video.get("subfolder", "")
        filename = video["filename"]
        video_path = (OUTPUT_DIR / subfolder / filename).resolve()
        if OUTPUT_DIR not in video_path.parents or not video_path.is_file():
            raise RuntimeError("Rendered video path is invalid or missing")

        # Fail closed: the adapter never asserts all-frame approval unless a
        # separate scanner returns a successful, complete-video verdict.
        if not MODERATION_URL or not MODERATION_KEY:
            raise RuntimeError("Full-video moderation service is not configured")
        with video_path.open("rb") as stream:
            scan = requests.post(
                MODERATION_URL + "/v1/video",
                headers={"Authorization": f"Bearer {MODERATION_KEY}"},
                files={"video": (video_path.name, stream, "application/octet-stream")},
                data={"workflow": "strict"},
                timeout=300,
            )
        scan.raise_for_status()
        verdict = scan.json()
        summary = verdict.get("summary", {})
        scanned = verdict.get("scannedFrames")
        if verdict.get("status") != "success" or summary.get("action") != "accept" or verdict.get("unchecked") or not isinstance(scanned, int) or scanned <= 0:
            raise RuntimeError("Video did not pass complete-frame moderation")

        with lock:
            jobs[job_id] = {
                "status": "completed",
                "video_path": str(video_path),
                "moderation": {"approved": True, "coverage": "all_frames", "scannedFrames": scanned},
            }
    except Exception as exc:
        with lock:
            jobs[job_id] = {"status": "failed", "error": str(exc)[:300]}


@app.get("/health")
def health():
    return {"ok": True, "gpu_worker": "ready"}


@app.post("/v1/jobs", status_code=202)
def create_job(body: JobRequest, authorization: str | None = Header(default=None)):
    auth(authorization)
    if body.model != "wan2.2-ti2v-5b" or body.task != "image-to-video" or body.outputModeration != "all-frames-required":
        raise HTTPException(400, "Unsupported or unsafe job configuration")
    if not WORKFLOW_PATH.is_file():
        raise HTTPException(503, "ComfyUI API workflow is not installed")
    job_id = uuid.uuid4().hex
    with lock:
        jobs[job_id] = {"status": "queued"}
    thread = threading.Thread(target=run_job, args=(job_id, body), daemon=True)
    thread.start()
    return {"id": job_id, "status": "queued"}


@app.get("/v1/jobs/{job_id}")
def get_job(job_id: str, authorization: str | None = Header(default=None)):
    auth(authorization)
    with lock:
        job = jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    result = {"id": job_id, "status": job["status"]}
    if job["status"] == "completed":
        result["moderation"] = job["moderation"]
        result["videoUrl"] = f"{os.getenv('PUBLIC_BASE_URL', '').rstrip('/')}/v1/jobs/{job_id}/video"
    if job["status"] == "failed":
        result["error"] = job.get("error", "Generation failed")
    return result


@app.get("/v1/jobs/{job_id}/video")
def get_video(job_id: str, authorization: str | None = Header(default=None)):
    auth(authorization)
    with lock:
        job = jobs.get(job_id)
    if not job or job.get("status") != "completed" or job.get("moderation", {}).get("coverage") != "all_frames":
        raise HTTPException(403, "Video is not approved")
    path = Path(job["video_path"])
    if not path.is_file():
        raise HTTPException(404, "Video file not found")
    media = "video/mp4" if path.suffix.lower() == ".mp4" else "video/webm"
    return FileResponse(path, media_type=media, filename="begavo-ai-video" + path.suffix)
