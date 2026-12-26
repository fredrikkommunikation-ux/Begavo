# BEGAVO independent video server

This is BEGAVO-owned infrastructure: the phone is only the control surface; all model inference runs on a server controlled by BEGAVO. The server uses open model weights and does not call a commercial video-generation API.

## Current backend

- Model: official Wan2.1 T2V-1.3B, Apache-2.0 weights.
- Inference: PyTorch/CUDA on an NVIDIA GPU.
- Output: separate 480p clips per story sequence, concatenated to MP4.
- Safety: prompt screening before inference and local OpenNSFW2 scan of every decoded output frame. Any missing frame result or scan error blocks and deletes the export.
- API: authenticated server-to-server calls through the BEGAVO Cloudflare Worker. The server token is never sent to the browser.
- Mobile: Android/iPhone send requests to BEGAVO; they do not run the model locally.

This is the first independent backend, not yet a Hollywood-quality final engine. The initial model produces silent clips; natural dialogue, synchronized music, lip-sync, image conditioning and reliable character identity are still future milestones.

## No-cost boundary

The software and model weights are open source. GPU hosting is not automatically free. Run this only on a server or GPU machine already available to BEGAVO, or on genuinely donated/free compute. Do not rent a GPU, enable paid inference, or configure a paid service. Cloudflare Worker proxying must remain on the existing no-cost plan; do not upgrade or enable paid billing.

## Server setup

1. Provision an Ubuntu 22.04/24.04 host with NVIDIA drivers and a CUDA-compatible GPU. This must be an existing BEGAVO-controlled or genuinely donated/free machine; the repository cannot create free GPU capacity by itself.
2. Clone this BEGAVO branch onto the host. From the repository root, run `sudo bash local-engine/install-server.sh`. The bootstrap checks NVIDIA/CUDA, installs the open Wan2.1 source and safety scanner, downloads the official ModelScope weights, creates a protected systemd service and generates a private server token. It does not open a public port, rent compute, configure billing or deploy the website.
3. Review `systemctl status begavo-video-engine` and `journalctl -u begavo-video-engine`. The token is stored root-only in `/etc/begavo-video-engine.env`; never paste it into chat or commit it.
4. Configure a Cloudflare Tunnel on that same host to forward a private hostname to `http://127.0.0.1:8765`. Keep port 8765 blocked from public ingress.
5. The Cloudflare Worker must be configured with the tunnel HTTPS URL and the matching token as Worker secrets. Only after those secrets are configured will the signed-in mobile Studio be able to reach the engine.

4. Install Python 3.10/3.11, Git and FFmpeg. The Wan2.1 1.3B model needs roughly 8.2 GiB VRAM according to its upstream model card; more headroom is recommended.
2. Install Python 3.10/3.11, Git and FFmpeg.
3. Clone the BEGAVO repository and the official Wan2.1 source. Install the matching PyTorch CUDA build and Wan2.1 requirements.
4. Download the official Wan2.1 T2V-1.3B weights from ModelScope (not Hugging Face):
   `modelscope download --model Wan-AI/Wan2.1-T2V-1.3B --local_dir /srv/models/Wan2.1-T2V-1.3B`
5. Install the local safety scanner from `local-engine/requirements-safety.txt`.
6. Set environment variables in the server's protected service environment:
   - `WAN_REPO_DIR=/srv/Wan2.1`
   - `WAN_MODEL_DIR=/srv/models/Wan2.1-T2V-1.3B`
   - `BEGAVO_ENABLE_LOCAL_VIDEO=true`
   - `BEGAVO_BIND_HOST=0.0.0.0`
   - `BEGAVO_PORT=8765`
   - `BEGAVO_SERVER_TOKEN=` a long random secret (never commit it)
7. Start `python local-engine/server.py` as a dedicated unprivileged service account.
8. Put the server behind HTTPS using a Cloudflare Tunnel or another BEGAVO-controlled TLS reverse proxy. Do not expose port 8765 directly to the public internet. Restrict ingress to the tunnel/proxy. Remote bind mode requires the bearer token for every request.
9. Set Cloudflare Worker secrets:
   - `NEURAL_VIDEO_SERVER_URL`: the HTTPS origin of the private tunnel, without a trailing slash.
   - `NEURAL_VIDEO_SERVER_TOKEN`: exactly the same random secret as `BEGAVO_SERVER_TOKEN`.
   Keep these as secrets, not plain text variables.
10. The Worker gateway authenticates the BEGAVO account, screens prompts, sends the user ID to the server, checks job ownership on status/download, and only proxies an MP4 after the server marks the job complete following its full-frame scan.

## API gateway

The browser must call only the BEGAVO Worker, never the GPU server directly:

- `GET /api/neural-director/remote-engine` — server readiness.
- `POST /api/neural-director/remote-engine/jobs` — create a job using `{ "shots": [{ "label": "Sekvens 1", "prompt": "..." }] }`.
- `GET /api/neural-director/remote-engine/jobs/{job-id}` — progress.
- `GET /api/neural-director/remote-engine/jobs/{job-id}/video` — approved MP4 only.

All routes require a signed-in BEGAVO user. The server-side token is held only by the Worker.

## Operational limitations

- The first version supports one GPU job at a time and stores job state in memory. Restarting the process loses active job metadata; persistent queue/storage is a later hardening step.
- Wan2.1 generates each sequence independently. A shared seed and continuity text are not a guarantee of identical faces, clothes or props.
- Audio is not generated by this backend yet.
- OpenNSFW2 is a classifier, not a perfect safety guarantee. BEGAVO fails closed if scanning is incomplete or fails.
- No production release is authorized by this implementation. Keep it on the development branch until the complete mobile flow, server, moderation, load limits and end-to-end video export have been tested.
