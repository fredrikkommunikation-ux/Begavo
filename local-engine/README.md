# BEGAVO Local Video Engine

BEGAVO's first native-video backend runs the open Wan2.1 T2V-1.3B model on a compatible NVIDIA CUDA computer. It does not call a hosted video-generation API.

## What it does now
- Turns each director sequence into a separate 480p AI-generated video clip.
- Uses one shared seed and shared cast/continuity description across clips.
- Joins clips into one MP4 with FFmpeg.
- Scans every decoded frame locally with OpenNSFW2 before the finished MP4 can be downloaded.
- Keeps the companion bound to \`127.0.0.1\`; one GPU job at a time.
- Blocks explicit sexual prompts before model inference and fails closed if frame moderation fails.

The shared seed and continuity text are consistency aids, not a guarantee that a person's face or clothing will remain identical between independently generated clips. Audio, image-to-video and Android-native inference are not implemented in this first backend.

## Hardware and model
Wan2.1 T2V-1.3B is the smaller official text-to-video model and targets 480p. The upstream project documents an RTX 4090 example using CPU offload and T5-on-CPU options. BEGAVO's readiness gate requires an NVIDIA CUDA GPU reporting at least approximately 8.2 GiB VRAM; that threshold is a conservative local gate, not a promise that every card above it will work. See the [official Wan2.1 instructions](https://github.com/Wan-Video/Wan2.1).

This is a desktop GPU backend. It is not expected to run on an ordinary Android phone.

## Install on Ubuntu/Linux with NVIDIA CUDA

1. Install a supported NVIDIA driver, Python 3.10 or 3.11, Git and FFmpeg.
2. Clone Wan2.1:
   \`\`\`bash
   git clone https://github.com/Wan-Video/Wan2.1.git
   \`\`\`
3. Create and activate a virtual environment in the BEGAVO repository, then install a PyTorch build compatible with the installed CUDA driver. Wan2.1 requires PyTorch 2.4 or newer. Follow the [official PyTorch selector](https://pytorch.org/get-started/locally/) rather than installing a random CPU-only wheel.
4. Install Wan2.1's dependencies from its cloned folder:
   \`\`\`bash
   cd Wan2.1
   pip install -r requirements.txt
   \`\`\`
5. Install ModelScope and the local frame-safety model:
   \`\`\`bash
   pip install modelscope
   pip install -r /path/to/Begavo/local-engine/requirements-safety.txt
   \`\`\`
6. Download the official model using ModelScope (no Hugging Face account or download):
   \`\`\`bash
   modelscope download --model Wan-AI/Wan2.1-T2V-1.3B --local_dir ./Wan2.1-T2V-1.3B
   \`\`\`
7. Set these environment variables to absolute paths:
   - \`WAN_REPO_DIR\`: path to the cloned Wan2.1 source directory.
   - \`WAN_MODEL_DIR\`: path to the downloaded \`Wan2.1-T2V-1.3B\` model directory.
   - \`BEGAVO_ENABLE_LOCAL_VIDEO=true\`: explicit local opt-in.
   - Optional \`BEGAVO_MAX_NSFW_PROBABILITY=0.01\`: local per-frame NSFW probability threshold. Invalid values revert to 0.01.
8. Start the companion from the BEGAVO repository:
   \`\`\`bash
   python local-engine/server.py
   \`\`\`

Open the BEGAVO Neural Director test studio in the same browser. The local status line should say that the local engine is ready before generation is enabled.

## Volunteer GPU readiness check (read-only)

Before enrolling a computer or starting a worker, run the preflight diagnostic:

```bash
python local-engine/gpu_worker_preflight.py \
  --wan-repo-dir /absolute/path/to/Wan2.1 \
  --model-dir /absolute/path/to/Wan2.1-T2V-1.3B \
  --manifest-dir /absolute/path/to/approved-manifests
```

The report checks NVIDIA driver visibility, PyTorch CUDA access, FFmpeg and the
operator-supplied local paths. Add `--json` for a machine-readable report.
It is read-only: it does not enroll, contact a coordinator, install packages,
download models, execute inference or change machine settings. A passing report
is a readiness signal only; it is not proof that a complete video generation
will succeed. Actual task execution still requires explicit owner consent,
coordinator credentials and a separately started worker runtime.

## Local API
- \`GET http://127.0.0.1:8765/health\`
- \`POST /v1/jobs\` with \`{"shots":[{"label":"Shot 1","prompt":"..."},{"label":"Shot 2","prompt":"..."}],"seed":-1}\`
- \`GET /v1/jobs/{job-id}\` for progress
- \`GET /v1/jobs/{job-id}/video\` only after successful full-video frame moderation

The API accepts 1–24 shots per job. Each shot is generated independently at 832×480 / 81 frames and then concatenated. Any failed generation, failed merge or failed moderation deletes the final output. No partially moderated video is released.

## Important limits
- A local CUDA computer is required; the browser is only the control surface.
- One prompt per shot; no identity-lock or reference-image conditioning yet.
- The model generates silent clips. Music, speech and lip-sync are not part of this backend yet.
- OpenNSFW2 is an automated classifier, not a mathematical guarantee. BEGAVO blocks when the model errors, omits a frame score or crosses the configured threshold.
- Do not expose the companion to the public internet or bind it to \`0.0.0.0\`.

## Upstream projects
- Wan2.1: https://github.com/Wan-Video/Wan2.1
- Official ModelScope model: \`Wan-AI/Wan2.1-T2V-1.3B\`
- OpenNSFW2: https://github.com/bhky/opennsfw2
