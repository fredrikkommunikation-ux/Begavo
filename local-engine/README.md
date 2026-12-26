# BEGAVO Local Video Engine

First native-video backend: official Wan2.1 T2V-1.3B running on the user's own CUDA GPU. BEGAVO's director supplies the prompt; Wan generates actual video frames. The companion returns a clip only after every decoded frame passes a configured safety scanner.

## Hardware
Wan2.1 T2V-1.3B is the smallest official Wan2.1 text-to-video model. Its upstream project reports approximately 8.19 GB VRAM as the minimum and uses an RTX 4090 example for a 5-second 480p clip in about four minutes. Other GPUs may be slower or unsupported. This is a desktop-GPU backend, not an Android-phone model. The first backend is text-to-video only; image-to-video, identity continuity, audio and Android-native inference remain later stages.

## No hosted inference
The companion binds to 127.0.0.1 only. It never calls a hosted inference API. Model weights are downloaded locally from the official ModelScope distribution; no Hugging Face account or download is used.

## Install on a compatible Windows/Linux CUDA computer
1. Install NVIDIA drivers, Python 3.10/3.11, Git and FFmpeg.
2. Clone official source: \`git clone https://github.com/Wan-Video/Wan2.1.git\`
3. In the cloned folder install its documented requirements: \`pip install -r requirements.txt\`
4. Download weights: \`modelscope download --model Wan-AI/Wan2.1-T2V-1.3B --local_dir ./Wan2.1-T2V-1.3B\`
5. Set environment variables:
   - \`WAN_REPO_DIR\`: absolute path to the Wan2.1 source folder.
   - \`WAN_MODEL_DIR\`: absolute path to the downloaded model folder.
   - \`BEGAVO_FRAME_SCANNER\`: path to an executable scanner. It receives one image path and prints JSON \`{"safe": true}\` only when approved. Any error or invalid response blocks and deletes the video.
   - \`BEGAVO_ENABLE_LOCAL_VIDEO=true\`: explicit local opt-in.
6. Start with \`python local-engine/server.py\`.

Generation is intentionally disabled until the model, compatible GPU, FFmpeg and local OpenNSFW2 frame classifier are configured. This prevents output from bypassing BEGAVO's no-explicit-content rule.

## Local API
- \`GET http://127.0.0.1:8765/health\`
- \`POST /v1/jobs\` JSON: \`{"prompt":"...","seed":-1}\`
- \`GET /v1/jobs/{job-id}\`
- \`GET /v1/jobs/{job-id}/video\` only after successful full-frame moderation.

Only BEGAVO and local development origins are allowed by CORS. Keep the companion on loopback; never bind to \`0.0.0.0\`.

## Upstream
Wan2.1 source: https://github.com/Wan-Video/Wan2.1
Official ModelScope model: \`Wan-AI/Wan2.1-T2V-1.3B\`
