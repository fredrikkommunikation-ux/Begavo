# BEGAVO GPU Worker — native Wan 2.2 adapter

This API now runs the same DiffSynth-Studio Wan 2.2 TI2V-5B pipeline used by the BEGAVO Colab experiment. It no longer requires ComfyUI, a ComfyUI workflow JSON file, or manually selected node IDs.

## What it does

- `POST /v1/video`: accepts an authenticated MP4/WebM upload and checks every decoded frame through BEGAVO moderation; rejects the entire video if any frame is unchecked or rejected. This is the strict adapter expected by the Cloudflare Worker’s `/api/neural-director/moderate-video` route.
- `POST /v1/jobs`: accepts an authenticated image-to-video job.
- `GET /v1/jobs/{id}`: reports queued/loading/processing/completed/failed.
- `GET /v1/jobs/{id}/video`: serves an MP4 only after BEGAVO frame-moderation endpoint has accepted the complete frame set.
- `GET /health`: reports GPU/model/moderation readiness without exposing secrets.

The Cloudflare Worker in `worker.js` already speaks this job API using `NEURAL_VIDEO_API_URL` and `NEURAL_VIDEO_API_KEY`.

## Runtime requirements

- Linux with a CUDA-capable NVIDIA GPU and compatible PyTorch/CUDA build.
- Python 3.11+.
- DiffSynth-Studio installed from its official repository.
- Model weights retrieved via ModelScope; this adapter does not use Hugging Face.
- A secure HTTPS endpoint in front of this API. Never expose the API directly without TLS and the bearer token.
- A BEGAVO moderation endpoint URL, for example `https://begavo.se/api/neural-director/moderate`. The Worker can use its existing Cloudflare Workers AI `AI` binding with Clef 2 to inspect prompt text and each frame. The binding has a daily free allocation of 10,000 Neurons. The Worker requires `NEURAL_AI_FREE_TIER_CONFIRMED=true` before calling it. Set that flag only after confirming the Cloudflare account is on the Free plan; on that plan requests stop when the daily allocation is exhausted. Do not upgrade or enable paid billing for this project.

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

Set these as environment variables or protected runtime secrets. The `/v1/video` moderation endpoint needs only a CPU-capable host, OpenCV, the BEGAVO moderation URL, and a bearer token; it does not need the Wan model or a CUDA GPU. The same app also retains its separate optional GPU generation routes:

- `BEGAVO_GPU_TOKEN`: long random bearer token shared with Cloudflare Worker secret `MODERATION_API_KEY` for video moderation (and `NEURAL_VIDEO_API_KEY` only if this host also runs the generation API).
- `PUBLIC_BASE_URL`: public HTTPS base URL for this worker; used to form the video URL.
- `MODERATION_API_URL`: exact BEGAVO moderation endpoint URL (`https://begavo.se/api/neural-director/moderate`). `MODERATION_API_KEY` is not required for this route. The Cloudflare Worker also requires `NEURAL_AI_FREE_TIER_CONFIRMED=true` to invoke its AI binding.
- Optional: `MODELSCOPE_CACHE`, `OUTPUT_DIR`, `MAX_UPLOAD_BYTES`, `JOB_TIMEOUT_SECONDS`, `PORT`.

Start with:

```bash
python gpu-worker/app.py
```

The service listens on port 8000 by default. Keep the bearer token private. Configure the Cloudflare Worker URL and secret only after a trusted HTTPS endpoint has been tested. The BEGAVO moderation URL is the full `/api/neural-director/moderate` endpoint.

## Safety and release status

This adapter does not moderate prompts or input images; BEGAVO's Cloudflare Worker performs those checks before submitting a job. This adapter sends all 49 decoded frames to BEGAVO's `/api/neural-director/moderate` endpoint. The Cloudflare Worker uses its configured Workers AI binding with Clef 2 for the individual image checks. If the endpoint is absent, unavailable, incomplete, or rejects any frame, the job fails closed.

This code change connects the API implementation to Wan 2.2, but does not itself provision a GPU host, HTTPS tunnel, moderation provider, Cloudflare secrets, or production deployment. A successful static code check is not proof of an end-to-end rendered MP4.
