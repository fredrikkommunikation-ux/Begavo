# BEGAVO GPU Worker (free-first)

This is the GPU-side companion for the BEGAVO Neural Director Worker API.

## Important limits

- This package is the inference adapter, not a GPU host.
- It does not create free GPU capacity or guarantee uptime.
- Google Colab's free GPU is temporary, quota-limited and intended for interactive notebook use. It is suitable for experiments only, not a permanent public production endpoint.
- Never expose this service directly to the public internet without authentication and an HTTPS reverse proxy/tunnel.
- No paid provider is configured or used by this package.
- Model weights must be obtained from an official distribution source such as ModelScope after checking the exact checkpoint licence. This package does not use Hugging Face.

## Architecture

BEGAVO browser -> BEGAVO Cloudflare Worker -> authenticated GPU worker -> ComfyUI -> output moderation -> BEGAVO playback.

The worker provides the adapter routes expected by the BEGAVO Worker:
- POST /v1/jobs
- GET /v1/jobs/{id}

It requires a ComfyUI API workflow JSON file and explicit node IDs for the image, positive prompt and output video. Do not guess node IDs: export an API-format workflow from the exact installed ComfyUI workflow and configure the IDs.

## Configuration

- BEGAVO_GPU_TOKEN: long random secret shared with the Cloudflare Worker.
- COMFYUI_URL: internal ComfyUI URL, normally http://127.0.0.1:8188.
- COMFYUI_WORKFLOW: path to API-format workflow JSON.
- IMAGE_NODE_ID: node that accepts the input image filename.
- PROMPT_NODE_ID: node that accepts the positive prompt.
- OUTPUT_NODE_ID: node whose history output contains the rendered video.
- OUTPUT_DIR: local ComfyUI output directory.
- MAX_UPLOAD_BYTES: maximum image upload size (default 4 MiB).

The exact Wan 2.2 workflow and node mapping depend on the pinned ComfyUI nodes/checkpoint. The adapter rejects incomplete configuration rather than silently running a different model.

## Safety

This adapter does not claim to moderate content. A production deployment must connect a separately evaluated prompt, input-image and every-frame output moderation service. The BEGAVO Worker remains fail-closed and will not expose a video without a full-frame moderation attestation.

## Running

Install Python 3.11+, install requirements, start ComfyUI with the pinned Wan workflow, then run:

```bash
pip install -r requirements.txt
BEGAVO_GPU_TOKEN='replace-with-a-long-random-secret' \
COMFYUI_WORKFLOW='./workflow_api.json' \
IMAGE_NODE_ID='...' PROMPT_NODE_ID='...' OUTPUT_NODE_ID='...' \
python app.py
```

This is a development adapter. Do not deploy it as a public endpoint until authentication, HTTPS, isolation, resource limits, cleanup, and full-frame moderation have been independently tested.
