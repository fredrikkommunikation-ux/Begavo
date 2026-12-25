import os, io, time, uuid, base64, threading, subprocess, shutil, re, hmac
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from PIL import Image, ImageOps
import requests
import torch
from diffsynth.utils.data import save_video

# BEGAVO temporary free-Colab adapter. It is intentionally single-worker and fail-closed.
APP = FastAPI(title="BEGAVO Neural GPU Adapter")
JOBS = {}
LOCK = threading.Lock()
POOL = ThreadPoolExecutor(max_workers=1)
API_TOKEN = os.environ["BEGAVO_GPU_API_TOKEN"]
MAX_PROMPT_CHARS = 1600
BLOCKED_PROMPT_PATTERNS = [
    r"porn|pornografi|pornografisk|xxx|hardcore|explicit sex|sexuellt explicit",
    r"nakenhet|naken|nudity|nude|erotisk|erotik|sexscen|sexuell[a]? handlingar",
    r"blowjob|oral sex|genital|penis|vagina|masturbat|orgasm|fetish|fetisch",
    r"prostitution|incest|bestiality|rape fantasy|sexuell exploatering",
]


def blocked_prompt(value):
    text = str(value or "")
    return any(re.search(pattern, text, re.IGNORECASE) for pattern in BLOCKED_PROMPT_PATTERNS)


PUBLIC_BASE = os.environ.get("BEGAVO_GPU_PUBLIC_BASE", "")
WORKER_BASE = os.environ["BEGAVO_WORKER_BASE"].rstrip("/")
OUT_DIR = Path("/content/begavo-api-jobs")
OUT_DIR.mkdir(parents=True, exist_ok=True)


@APP.get("/health")
def health():
    ready = globals().get("WAN_PIPE_READY") is True and globals().get("pipe") is not None
    return {"status": "ok" if ready else "starting", "modelReady": ready}

class JobRequest(BaseModel):
    model: str
    task: str
    prompt: str
    imageDataUrl: str
    durationSeconds: int = 5
    resolution: str = "480p"
    outputModeration: str = "all-frames-required"

def auth(value):
    expected = "Bearer " + API_TOKEN
    if not isinstance(value, str) or not hmac.compare_digest(value, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")

def moderate(payload):
    response = requests.post(WORKER_BASE + "/api/neural-director/moderate", json=payload, timeout=90)
    if not response.ok:
        raise RuntimeError("BEGAVO moderation did not approve the material")
    verdict = response.json()
    if verdict.get("approved") is not True:
        raise RuntimeError("BEGAVO moderation rejected the material")
    return verdict

def run_job(job_id, request_data):
    path = OUT_DIR / (job_id + ".mp4")
    try:
        prompt = request_data["prompt"].strip()
        data_url = request_data["imageDataUrl"]
        if not prompt or len(prompt) > MAX_PROMPT_CHARS or len(data_url) > 5_600_000:
            raise RuntimeError("Invalid prompt or image size")
        if blocked_prompt(prompt):
            raise RuntimeError("BEGAVO does not generate pornographic or sexually explicit content")
        moderate({"kind":"director-input","prompt":prompt})
        moderate({"kind":"image","imageDataUrl":data_url})
        head, encoded = data_url.split(",", 1)
        image = Image.open(io.BytesIO(base64.b64decode(encoded))).convert("RGB")
        image = ImageOps.pad(image, (832,480), method=Image.Resampling.LANCZOS, color=(16,18,22))
        with LOCK:
            JOBS[job_id]["status"] = "processing"
        frames = pipe(prompt=prompt, negative_prompt="low quality, flicker, distorted anatomy, nudity, sexual content",
                      seed=int(time.time()) % 2147483647, tiled=True, input_image=image,
                      height=480, width=832, num_frames=49)
        expected_frames = len(frames)
        if expected_frames < 1:
            raise RuntimeError("The video model returned no frames")
        requested_duration = int(request_data.get("durationSeconds", 5))
        if requested_duration < 3 or requested_duration > 10:
            raise RuntimeError("Requested duration must be between 3 and 10 seconds")
        # Preserve Wan's generated frame count and set playback FPS so the MP4 duration
        # matches the requested duration instead of silently turning 49 frames into ~3.3s.
        output_fps = expected_frames / float(requested_duration)
        save_video(frames, str(path), fps=output_fps, quality=5)
        del frames
        torch.cuda.empty_cache()
        import cv2
        capture = cv2.VideoCapture(str(path))
        if not capture.isOpened():
            raise RuntimeError("Generated MP4 could not be decoded")
        encoded_fps = float(capture.get(cv2.CAP_PROP_FPS))
        encoded_frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        if encoded_fps <= 0 or encoded_frame_count != expected_frames:
            capture.release()
            raise RuntimeError("Encoded MP4 frame count or frame rate is invalid")
        encoded_duration = encoded_frame_count / encoded_fps
        if abs(encoded_duration - requested_duration) > 0.25:
            capture.release()
            raise RuntimeError("Encoded MP4 duration does not match the requested duration")
        scanned = 0
        try:
            while True:
                ok, frame = capture.read()
                if not ok:
                    break
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                buffer = io.BytesIO()
                Image.fromarray(rgb).save(buffer, format="JPEG", quality=82, optimize=True)
                frame_data = "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")
                verdict = moderate({"kind":"image","imageDataUrl":frame_data})
                if verdict.get("coverage") != "single_image" or verdict.get("scannedFrames") != 1:
                    raise RuntimeError("Frame moderation response was incomplete")
                scanned += 1
        finally:
            capture.release()
        if scanned != expected_frames:
            raise RuntimeError("Not every generated frame was moderated")

        # Copy to the mounted Google Drive only after every output frame passes moderation.
        drive_path = None
        drive_save_error = None
        drive_target = globals().get("OUTPUT_VIDEO")
        if drive_target is not None:
            try:
                drive_target = Path(drive_target)
                drive_target.parent.mkdir(parents=True, exist_ok=True)
                temporary_drive_file = drive_target.with_name(drive_target.stem + ".pending" + drive_target.suffix)
                shutil.copy2(path, temporary_drive_file)
                temporary_drive_file.replace(drive_target)
                drive_path = str(drive_target)
                save_state = globals().get("save_job_state")
                if callable(save_state):
                    save_state("completed", video_path=drive_path, scanned_frames=scanned,
                               moderation="approved_all_frames")
            except Exception as drive_exc:
                drive_save_error = str(drive_exc)[:200]

        with LOCK:
            JOBS[job_id].update(status="completed", moderation={"approved":True,"coverage":"all_frames","scannedFrames":scanned},
                                durationSeconds=round(encoded_duration, 3), outputFps=round(encoded_fps, 3),
                                videoUrl=PUBLIC_BASE + "/v1/jobs/" + job_id + "/video",
                                drivePath=drive_path, driveSaveError=drive_save_error)
    except Exception as exc:
        path.unlink(missing_ok=True)
        with LOCK:
            JOBS[job_id].update(status="failed", error=str(exc)[:300],
                                moderation={"approved":False,"coverage":"incomplete","scannedFrames":0})

@APP.post("/v1/jobs")
def create_job(body: JobRequest, authorization: str = Header(default="")):
    auth(authorization)
    if not body.prompt or len(body.prompt) > MAX_PROMPT_CHARS:
        raise HTTPException(status_code=400, detail="Prompt must contain 1 to 1600 characters")
    if blocked_prompt(body.prompt):
        raise HTTPException(status_code=422, detail="BEGAVO does not generate pornographic or sexually explicit content")
    if body.durationSeconds < 3 or body.durationSeconds > 10:
        raise HTTPException(status_code=400, detail="Requested duration must be between 3 and 10 seconds")
    if not re.fullmatch(r"data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+", body.imageDataUrl or "") or len(body.imageDataUrl) > 5_600_000:
        raise HTTPException(status_code=413, detail="A valid PNG, JPEG or WebP image up to 4 MB is required")
    if body.model != "wan2.2-ti2v-5b" or body.task != "image-to-video" or body.outputModeration != "all-frames-required":
        raise HTTPException(status_code=400, detail="Unsupported job contract")
    job_id = uuid.uuid4().hex
    with LOCK:
        JOBS[job_id] = {"id":job_id,"status":"queued","moderation":{"approved":False,"coverage":"pending","scannedFrames":0}}
    POOL.submit(run_job, job_id, body.model_dump() if hasattr(body, 'model_dump') else body.dict())
    return JOBS[job_id]

@APP.get("/v1/jobs/{job_id}")
def get_job(job_id: str, authorization: str = Header(default="")):
    auth(authorization)
    with LOCK:
        job = JOBS.get(job_id)
        if not job: raise HTTPException(status_code=404, detail="Job not found")
        return dict(job)

@APP.get("/v1/jobs/{job_id}/video")
def get_video(job_id: str, authorization: str = Header(default="")):
    auth(authorization)
    with LOCK:
        job = JOBS.get(job_id)
    path = OUT_DIR / (job_id + ".mp4")
    if not job or job.get("status") != "completed" or job.get("moderation",{}).get("coverage") != "all_frames" or not path.is_file():
        raise HTTPException(status_code=403, detail="Video is not approved")
    return FileResponse(path, media_type="video/mp4", filename="begavo-ai-video.mp4")
