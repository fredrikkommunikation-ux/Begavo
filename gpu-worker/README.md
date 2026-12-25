# BEGAVO GPU Worker — native Wan 2.2 adapter

This API now runs the same DiffSynth-Studio Wan 2.2 TI2V-5B pipeline used by the BEGAVO Colab experiment. It no longer requires ComfyUI, a ComfyUI workflow JSON file, or manually selected node IDs.

## What it does

- `POST /v1/jobs`: accepts an authenticated image-to-video job.
- `GET /v1/jobs/{id}`: reports queued/loading/processing/completed/failed.
- `GET /v1/jobs/{id}/video`: serves an MP4 only after a separate full-video moderation service has accepted the complete frame set.
- `GET /health`: reports GPU/model/moderation readiness without exposing secrets.

The Cloudflare Worker in `worker.js` already speaks this job API using `NEURAL_VIDEO_API_URL` and `NEURAL_VIDEO_API_KEY`.

## Runtime requirements

- Linux with a CUDA-capable NVIDIA GPU and compatible PyTorch/CUDA build.
- Python 3.11+.
- DiffSynth-Studio installed from its official repository.
- Model weights retrieved via ModelScope; this adapter does not use Hugging Face.
- A secure HTTPS endpoint in front of this API. Never expose the API directly without TLS and the bearer token.
- A separate moderation service implementing `POST /v1/video`, returning `status=success`, `summary.action=accept`, no unchecked frames, and a positive integer `scannedFrames`.

Free Google Colab is temporary, quota-limited and interactive. It is suitable for experiments, not a persistent public GPU endpoint. No paid compute is configured or activated by this project.

## Install

On a CUDA GPU runtime, install DiffSynth-Studio and this worker's dependencies:

```bash
git init DiffSynth-Studio
cd DiffSynth-Studio
git remote add origin https://github.com/modelscope/DiffSynth-Studio.git
git fetch --depth 1 origin 7e0e5171c47404a6d1fc26f994253f7bd1adf2f3
git checkout --detach FETCH_HEAD
pip install -e .
cd -
pip install -r gpu-worker/requirements.txt
```

PyTorch must already be installed with a CUDA build compatible with the host. Do not replace it blindly with a CPU-only pip wheel.

## Configuration

Set these as environment variables or protected runtime secrets:

- `BEGAVO_GPU_TOKEN`: long random bearer token shared with Cloudflare Worker secret `NEURAL_VIDEO_API_KEY`.
- `PUBLIC_BASE_URL`: public HTTPS base URL for this worker; used to form the video URL.
- `MODERATION_API_URL` and `MODERATION_API_KEY`: separately provisioned full-video moderation service.
- Optional: `MODELSCOPE_CACHE`, `OUTPUT_DIR`, `MAX_UPLOAD_BYTES`, `JOB_TIMEOUT_SECONDS`, `PORT`.

Start with:

```bash
python gpu-worker/app.py
```

The service listens on port 8000 by default. Keep the bearer token private. Configure the Cloudflare Worker URL and secret only after a trusted HTTPS endpoint and the moderation service have been tested.

## Safety and release status

This adapter does not moderate prompts or input images; BEGAVO's Cloudflare Worker performs those checks before submitting a job. This adapter requires a separate complete-video frame scanner before a video can become completed or downloadable. If the scanner is absent, unavailable, incomplete, or rejects any frame, the job fails closed.

This code change connects the API implementation to Wan 2.2, but does not itself provision a GPU host, HTTPS tunnel, moderation provider, Cloudflare secrets, or production deployment. A successful static code check is not proof of an end-to-end rendered MP4.
