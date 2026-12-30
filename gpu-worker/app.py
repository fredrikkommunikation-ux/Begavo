import base64
import os
import re
import secrets
import threading
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

import requests
try:
    import torch
except ImportError:  # CPU-only video moderation hosts do not need the GPU runtime.
    torch = None
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel, Field

app = FastAPI(title="BEGAVO Wan 2.2 GPU Worker", version="0.2.0")
TOKEN = os.getenv("BEGAVO_GPU_TOKEN", "")
OUTPUT_DIR = Path(os.getenv("OUTPUT_DIR", "/content/begavo-output")).resolve()
MODEL_CACHE = os.getenv("MODELSCOPE_CACHE", "/content/modelscope-cache")
MODERATION_URL = os.getenv("MODERATION_API_URL", "").rstrip("/")
MODERATION_KEY = os.getenv("MODERATION_API_KEY", "")
MAX_IMAGE_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(4 * 1024 * 1024)))
JOB_TIMEOUT_SECONDS = int(os.getenv("JOB_TIMEOUT_SECONDS", "1800"))
JOB_TTL_SECONDS = int(os.getenv("JOB_TTL_SECONDS", "7200"))
MAX_ACTIVE_JOBS = int(os.getenv("MAX_ACTIVE_JOBS", "2"))
jobs: dict[str, dict[str, Any]] = {}
jobs_lock = threading.Lock()
render_lock = threading.Lock()
pipeline = None

class JobRequest(BaseModel):
    model: str = "wan2.2-ti2v-5b"
    task: str = "image-to-video"
    prompt: str = Field(min_length=1, max_length=1600)
    imageDataUrl: str
    durationSeconds: int = Field(default=5, ge=1, le=5)
    resolution: str = "480p"
    outputModeration: str = "all-frames-required"

def cleanup_jobs():
    now = time.time()
    expired = []
    with jobs_lock:
        for key, job in list(jobs.items()):
            if job.get("status") in {"completed", "failed"} and now - job.get("created_at", now) > JOB_TTL_SECONDS:
                expired.append(job.get("video_path"))
                jobs.pop(key, None)
    for value in expired:
        if value:
            try:
                path = Path(value).resolve()
                if OUTPUT_DIR in path.parents:
                    path.unlink(missing_ok=True)
            except Exception:
                pass

def auth(value: str | None):
    if not TOKEN or not value or not secrets.compare_digest(value, f"Bearer {TOKEN}"):
        raise HTTPException(401, "Unauthorized")

def decode_image(data_url: str) -> tuple[str, bytes]:
    match = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", data_url or "")
    if not match:
        raise HTTPException(400, "Expected base64 PNG, JPEG or WebP image")
    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except Exception:
        raise HTTPException(400, "Invalid base64 image")
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Image too large")
    ext = {"jpeg": "jpg"}.get(match.group(1), match.group(1))
    return f"input_{uuid.uuid4().hex}.{ext}", raw

def get_pipeline():
    global pipeline
    if pipeline is not None:
        return pipeline
    if torch is None or not torch.cuda.is_available():
        raise RuntimeError("No CUDA GPU is available")
    from diffsynth.pipelines.wan_video import WanVideoPipeline, ModelConfig
    os.environ["MODELSCOPE_CACHE"] = MODEL_CACHE
    os.environ["DIFFSYNTH_DOWNLOAD_SOURCE"] = "modelscope"
    os.environ["DIFFSYNTH_MODEL_BASE_PATH"] = "/content/modelscope-models"
    vram_config = {
        "offload_dtype": torch.float16,
        "offload_device": "cpu",
        "onload_dtype": torch.float16,
        "onload_device": "cpu",
        "preparing_dtype": torch.float16,
        "preparing_device": "cuda",
        "computation_dtype": torch.float16,
        "computation_device": "cuda",
    }
    free_vram_gb = torch.cuda.mem_get_info("cuda")[0] / (1024 ** 3)
    vram_budget_gb = max(2.0, free_vram_gb - 1.5)
    pipeline = WanVideoPipeline.from_pretrained(
        torch_dtype=torch.float16,
        device="cuda",
        model_configs=[
            ModelConfig(model_id="Wan-AI/Wan2.2-TI2V-5B", origin_file_pattern="models_t5_umt5-xxl-enc-bf16.pth", **vram_config),
            ModelConfig(model_id="Wan-AI/Wan2.2-TI2V-5B", origin_file_pattern="diffusion_pytorch_model*.safetensors", **vram_config),
            ModelConfig(model_id="Wan-AI/Wan2.2-TI2V-5B", origin_file_pattern="Wan2.2_VAE.pth", **vram_config),
        ],
        tokenizer_config=ModelConfig(model_id="Wan-AI/Wan2.1-T2V-1.3B", origin_file_pattern="google/umt5-xxl/"),
        vram_limit=vram_budget_gb,
    )
    return pipeline

def moderate_every_frame(video_path: Path, expected_frames: int) -> int:
    """Fail closed unless every decoded frame is accepted by strict image moderation."""
    if not MODERATION_URL:
        raise RuntimeError("BEGAVO frame moderation URL is not configured")
    import cv2
    from io import BytesIO

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        raise RuntimeError("Generated MP4 cannot be decoded for moderation")
    scanned = 0
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            buffer = BytesIO()
            Image.fromarray(rgb).save(buffer, format="JPEG", quality=85, optimize=True)
            import base64
            frame_data_url = "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")
            response = requests.post(
                MODERATION_URL,
                json={"kind": "image", "imageDataUrl": frame_data_url},
                timeout=30,
            )
            response.raise_for_status()
            verdict = response.json()
            if (
                verdict.get("approved") is not True
                or verdict.get("coverage") != "single_image"
                or verdict.get("scannedFrames") != 1
            ):
                raise RuntimeError(f"Generated frame {scanned + 1} was not approved")
            scanned += 1
        if scanned != expected_frames:
            raise RuntimeError(f"Expected {expected_frames} frames, successfully moderated {scanned}")
        return scanned
    finally:
        capture.release()


def run_job(job_id: str, body: JobRequest):
    try:
        filename, raw = decode_image(body.imageDataUrl)
        input_path = OUTPUT_DIR / filename
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        input_path.write_bytes(raw)
        image = Image.open(input_path).convert("RGB").resize((832, 480))
        with render_lock:
            with jobs_lock:
                jobs[job_id]["status"] = "loading"
            pipe = get_pipeline()
            with jobs_lock:
                jobs[job_id]["status"] = "processing"
            from diffsynth.utils.data import save_video
            prompt = body.prompt
            negative_prompt = "low quality, blurry, flicker, duplicate subject, deformed parts, extra objects, text, watermark, nudity, sexual content"
            video = pipe(
                prompt=prompt,
                negative_prompt=negative_prompt,
                seed=int(job_id[:8], 16),
                tiled=True,
                input_image=image,
                height=480,
                width=832,
                num_frames=49,
            )
            output_path = OUTPUT_DIR / f"{job_id}.mp4"
            save_video(video, str(output_path), fps=15, quality=5)
        if not output_path.is_file() or output_path.stat().st_size < 1024:
            raise RuntimeError("Wan 2.2 did not produce a valid video file")
        scanned = moderate_every_frame(output_path, expected_frames=49)
        with jobs_lock:
            jobs[job_id] = {
                "status": "completed",
                "created_at": jobs[job_id].get("created_at", time.time()),
                "video_path": str(output_path),
                "moderation": {"approved": True, "coverage": "all_frames", "scannedFrames": scanned},
            }
    except Exception as exc:
        try:
            if "output_path" in locals():
                output_path.unlink(missing_ok=True)
        except Exception:
            pass
        with jobs_lock:
            jobs[job_id] = {"status": "failed", "created_at": jobs.get(job_id, {}).get("created_at", time.time()), "error": str(exc)[:300]}
    finally:
        try:
            if "input_path" in locals():
                input_path.unlink(missing_ok=True)
        except Exception:
            pass

@app.get("/health")
def health():
    return {
        "ok": True,
        "engine": "Wan 2.2 TI2V-5B",
        "gpu": torch.cuda.get_device_name(0) if torch is not None and torch.cuda.is_available() else None,
        "cuda": bool(torch is not None and torch.cuda.is_available()),
        "modelLoaded": pipeline is not None,
        "moderationConfigured": bool(MODERATION_URL),
        "freeOnly": True,
    }

@app.post("/v1/video")
def moderate_uploaded_video(
    video: UploadFile = File(...),
    workflow: str = Form(default="strict"),
    authorization: str | None = Header(default=None),
):
    """Moderate every decoded frame; fail closed on any gap or rejection."""
    auth(authorization)
    if workflow != "strict":
        raise HTTPException(400, "Only strict all-frame moderation is supported")
    if video.content_type not in {"video/mp4", "video/webm"}:
        raise HTTPException(415, "Only MP4 and WebM are supported")
    if not MODERATION_URL:
        raise HTTPException(503, "BEGAVO frame moderation is not configured")

    suffix = ".webm" if video.content_type == "video/webm" else ".mp4"
    temp_path = None
    try:
        import cv2
        from io import BytesIO

        with tempfile.NamedTemporaryFile(prefix="begavo-review-", suffix=suffix, delete=False) as tmp:
            temp_path = Path(tmp.name)
            total = 0
            while True:
                chunk = video.file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > 20 * 1024 * 1024:
                    raise HTTPException(413, "Video exceeds the 20 MB limit")
                tmp.write(chunk)
        if total < 1024:
            raise HTTPException(400, "Video file is empty or invalid")

        capture = cv2.VideoCapture(str(temp_path))
        if not capture.isOpened():
            raise HTTPException(422, "Video could not be decoded")
        reported_frames = int(round(capture.get(cv2.CAP_PROP_FRAME_COUNT)))
        if reported_frames > 1800:
            capture.release()
            raise HTTPException(413, "Video exceeds the supported 60-second frame limit")
        scanned = 0
        batch = []
        try:
            while True:
                ok, frame = capture.read()
                if not ok:
                    break
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                buffer = BytesIO()
                Image.fromarray(rgb).save(buffer, format="JPEG", quality=82, optimize=True)
                batch.append("data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii"))
                if scanned + len(batch) > 1800:
                    raise HTTPException(413, "Video exceeds the supported 60-second frame limit")
                if len(batch) == 8:
                    response = requests.post(
                        MODERATION_URL,
                        json={"kind": "image", "imageDataUrls": batch},
                        timeout=120,
                    )
                    response.raise_for_status()
                    verdict = response.json()
                    if verdict.get("approved") is not True or verdict.get("coverage") != "all_images" or verdict.get("scannedFrames") != len(batch):
                        raise HTTPException(422, f"Frames {scanned + 1}-{scanned + len(batch)} were not all approved")
                    scanned += len(batch)
                    batch = []
            if batch:
                response = requests.post(
                    MODERATION_URL,
                    json={"kind": "image", "imageDataUrls": batch},
                    timeout=120,
                )
                response.raise_for_status()
                verdict = response.json()
                if verdict.get("approved") is not True or verdict.get("coverage") != "all_images" or verdict.get("scannedFrames") != len(batch):
                    raise HTTPException(422, f"Frames {scanned + 1}-{scanned + len(batch)} were not all approved")
                scanned += len(batch)
        finally:
            capture.release()

        if scanned < 1:
            raise HTTPException(422, "No video frames could be decoded")
        if reported_frames > 0 and scanned != reported_frames:
            raise HTTPException(422, f"Video decode incomplete: expected {reported_frames} frames, checked {scanned}")
        return {
            "status": "success",
            "summary": {"action": "accept"},
            "unchecked": [],
            "scannedFrames": scanned,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, f"Video moderation unavailable; video remains blocked: {str(exc)[:180]}")
    finally:
        if temp_path:
            temp_path.unlink(missing_ok=True)
        video.file.close()


@app.post("/v1/jobs", status_code=202)
def create_job(body: JobRequest, authorization: str | None = Header(default=None)):
    auth(authorization)
    cleanup_jobs()
    if torch is None or not torch.cuda.is_available():
        raise HTTPException(503, "No CUDA GPU is available")
    if not MODERATION_URL:
        raise HTTPException(503, "BEGAVO frame moderation is not configured")
    public_url = os.getenv("PUBLIC_BASE_URL", "")
    if not public_url.startswith("https://"):
        raise HTTPException(503, "A public HTTPS base URL is required")
    if body.model != "wan2.2-ti2v-5b" or body.task != "image-to-video" or body.outputModeration != "all-frames-required":
        raise HTTPException(400, "Unsupported or unsafe job configuration")
    if body.resolution != "480p":
        raise HTTPException(400, "This free GPU worker currently supports 480p output only")
    if not body.prompt.strip():
        raise HTTPException(400, "Prompt is required")
    job_id = uuid.uuid4().hex
    with jobs_lock:
        active = sum(1 for job in jobs.values() if job.get("status") in {"queued", "loading", "processing"})
        if active >= MAX_ACTIVE_JOBS:
            raise HTTPException(429, "GPU queue is full; try again later")
        jobs[job_id] = {"status": "queued", "created_at": time.time()}
    threading.Thread(target=run_job, args=(job_id, body), daemon=True).start()
    return {"id": job_id, "status": "queued"}

@app.get("/v1/jobs/{job_id}")
def get_job(job_id: str, authorization: str | None = Header(default=None)):
    auth(authorization)
    cleanup_jobs()
    with jobs_lock:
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
    cleanup_jobs()
    with jobs_lock:
        job = jobs.get(job_id)
    if not job or job.get("status") != "completed" or job.get("moderation", {}).get("coverage") != "all_frames":
        raise HTTPException(403, "Video is not approved")
    path = Path(job["video_path"]).resolve()
    if OUTPUT_DIR not in path.parents or not path.is_file():
        raise HTTPException(404, "Video file not found")
    return FileResponse(path, media_type="video/mp4", filename="begavo-ai-video.mp4")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
