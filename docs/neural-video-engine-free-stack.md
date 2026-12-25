# BEGAVO Neural Video Engine – free-first build plan

## Goal
Build a BEGAVO-owned image-to-video workflow: the user describes an action (or dictates it), Neural Director plans the shots, a video model generates motion, BEGAVO adds sound and finishing, and the user can preview/export. Keep the creator flow simple and mobile-first.

## What is already in this branch
- Natural-language scene planning through the existing Cloudflare Workers AI binding.
- A local browser prototype that animates a still image, synthesizes simple Foley, previews it, and exports WebM.
- This is a prototype, not generative image-to-video. It does not create new photorealistic frames.

## Free-first stack
1. **Director and orchestration:** retain the existing Cloudflare Worker + Workers AI model for scene planning. Enforce a hard free-tier budget: do not switch to a paid Workers plan or paid model; stop requests gracefully when the documented free daily allowance is exhausted.
2. **Open video model candidate:** evaluate Alibaba Wan 2.2 TI2V-5B first for image-to-video and text-to-video. Before production use, pin the exact checkpoint, verify its own model-card/license and all dependency licenses, and retain required notices. Do not assume every Wan-family checkpoint has identical terms.
3. **Inference runtime:** use DiffSynth-Studio's VRAM management/offload or ComfyUI behind a BEGAVO-owned API. Keep the model endpoint configurable; do not bind the browser directly to a third-party provider. Use the ModelScope distribution route, not Hugging Face.
4. **Sound and finishing:** keep BEGAVO's Web Audio Foley prototype as a fallback; add generated or layered sound only when its source and license are verified. Mux audio/video and encode the final output server-side when a GPU worker is available.
5. **Safety gate:** prompt moderation before model inference; input-image moderation before image conditioning; generated-frame moderation before preview, export, or publication. Fail closed if moderation errors, times out, or returns an uncertain result. Do not treat keyword filters or client-side heuristics as image moderation.
6. **Resource limits:** queue jobs, cap duration/resolution/frame count, set per-user concurrency limits, and automatically reject jobs when the free compute quota is exhausted. Never silently incur paid GPU/API costs.

## Mobile-first free GPU test
A Colab notebook has been added at `notebooks/begavo-free-gpu-engine.ipynb`. It is designed to open in a phone browser and run in Colab's temporary free GPU runtime. It installs DiffSynth-Studio, obtains Wan 2.2 TI2V-5B through ModelScope, accepts a test image, and attempts a short 832×480 render. It uses a safe fixed moped prompt and downloads the MP4 to the phone. The notebook is an experimental bootstrap, not a deployed BEGAVO service; it has not yet been executed end-to-end in a live Colab GPU session.

Colab explicitly states that free GPU availability and limits fluctuate and are not guaranteed. The notebook must never select a paid plan or purchase compute. A session can end and the user may need to start again. See the [Colab resource limits](https://research.google.com/colaboratory/faq.html).

The Wan 2.2 TI2V-5B reference implementation supports image-to-video and 720p/24 fps, while the notebook deliberately starts at a smaller resolution and frame count. DiffSynth-Studio provides disk/CPU/GPU offload and quantization options for limited VRAM. A free T4/P100 may still fail because of VRAM, disk, RAM, package compatibility, or runtime quota; treat the notebook as a hardware experiment rather than a promise of successful rendering.

## Honest infrastructure constraint
A genuine diffusion-based video model cannot be hosted for free by a static website or run reliably on an ordinary phone browser. The official Wan 2.2 TI2V-5B example describes a single-GPU 720p run requiring at least 24 GB VRAM. Until BEGAVO has access to a permitted GPU worker, a Colab notebook is only a temporary test route; it is not a permanent server. The current local 2.5D animation remains the only browser-only fallback. Do not label it as AI-generated video.

## Delivery sequence
- [x] Keep the existing local prototype isolated and clearly labelled.
- [x] Add fail-closed client gates for image use, director image/prompt requests, and full-video export; server moderation endpoint remains to be implemented and verified.
- [x] Add a provider-neutral Worker job API for image-to-video generation and polling. It remains disabled until a free, trusted GPU adapter is configured.
- [x] Add a mobile-oriented Colab notebook for a free-GPU feasibility test (not yet run end-to-end).
- [ ] Execute the notebook on an actually assigned free GPU; record GPU model, VRAM, disk use, model download result, render result and elapsed time.
- [ ] Verify Wan 2.2 TI2V-5B checkpoint and dependency licenses; record exact hashes and notices.
- [ ] Add automated tests for prompt/image moderation failures, timeouts, quota exhaustion, and output moderation.
- [ ] Enable real generation only after a free, permitted GPU worker is available and the full safety/test suite passes.

## Rollout rules
This is a draft development plan only. No production deployment, paid subscription, paid inference, or merge is authorized by this document.

## BEGAVO image-to-video job adapter contract
The Worker exposes:
- `POST /api/neural-director/generate`: accepts `{prompt,imageDataUrl}`, re-runs server moderation, then submits a five-second 720p `wan2.2-ti2v-5b` image-to-video job to the configured endpoint.
- `GET /api/neural-director/jobs/{id}`: reports queued/processing/completed/failed. A completed job is only reported as completed when the adapter attests that every generated frame was scanned and approved.
- `GET /api/neural-director/jobs/{id}/video`: proxies the output only after full-frame approval and only from the configured endpoint's own HTTPS origin.

Configuration is deliberately opt-in through Worker secrets `NEURAL_VIDEO_API_URL` and `NEURAL_VIDEO_API_KEY`. The adapter must implement `POST /v1/jobs` and `GET /v1/jobs/{id}`, accept the request fields shown in the Worker, and return a completed job with `moderation: {approved:true, coverage:"all_frames", scannedFrames:<positive integer>}` and a video URL on the same origin. No endpoint is configured, no GPU is provisioned, and the route returns 503 rather than switching to a paid provider. The browser has a real job/poll/playback flow but it cannot produce a clip until this free GPU service exists.
