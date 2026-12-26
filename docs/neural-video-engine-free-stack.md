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

## Strict infrastructure boundary: Cloudflare only

The active BEGAVO requirements are:
- Cloudflare is the only hosted runtime.
- No Hugging Face, Google Colab, rented GPU, external inference host, or paid video API.
- No model may be activated unless its actual inference price and free allowance are verified and the owner explicitly approves any cost.
- The Worker must fail closed when no qualifying free video model is available. It must never fall back to a paid provider.

The earlier Colab notebook and standalone GPU-worker experiment are not part of the approved deployment path. They must not be deployed, linked from the Studio, or treated as an available service. They are retained only as historical research artifacts until removed in a separate cleanup.

## Current model availability finding (2026-12-26)

Cloudflare's model catalog currently lists xAI Grok Imagine Video, which can generate video from text and image inputs with synchronized dialogue, sound effects, and music. However, Cloudflare lists it as a third-party xAI model priced at $0.05 per second by default and $0.07 per second at 720p. This does not satisfy BEGAVO's no-cost requirement, so it must not be enabled or called.

Cloudflare Workers AI has a daily free Neurons allocation, but that does not make every third-party model free. Model-specific pricing and billing requirements take precedence. The existence of a Workers AI binding is not proof that a video request is free.

## Delivery sequence
- [x] Keep story-driven planning independent of a fixed scene count.
- [x] Keep the local film compositor separate from video generation; it may join genuine clips but must never label still-image motion as AI video.
- [x] Keep full-frame output moderation fail-closed.
- [x] Keep the video-generation status explicitly unavailable while no qualifying model is configured.
- [ ] Find and verify a genuinely free, Cloudflare-hosted native video model whose license and daily quota permit BEGAVO use.
- [ ] Only after verification, implement and test the model adapter with strict per-day usage caps and no paid fallback.
- [ ] Verify prompt moderation, reference-image moderation, every generated video frame, timeout handling, and quota exhaustion before enabling preview or export.

## Rollout rules
This is a draft development plan only. No production deployment, paid subscription, paid inference, or merge is authorized by this document.

## BEGAVO image-to-video job adapter contract
The Worker exposes:
- `POST /api/neural-director/generate`: accepts `{prompt,imageDataUrl}`, re-runs server moderation, then submits a five-second 720p `wan2.2-ti2v-5b` image-to-video job to the configured endpoint.
- `GET /api/neural-director/jobs/{id}`: reports queued/processing/completed/failed. A completed job is only reported as completed when the adapter attests that every generated frame was scanned and approved.
- `GET /api/neural-director/jobs/{id}/video`: proxies the output only after full-frame approval and only from the configured endpoint's own HTTPS origin.

Configuration is deliberately opt-in through Worker secrets `NEURAL_VIDEO_API_URL` and `NEURAL_VIDEO_API_KEY`. The adapter must implement `POST /v1/jobs` and `GET /v1/jobs/{id}`, accept the request fields shown in the Worker, and return a completed job with `moderation: {approved:true, coverage:"all_frames", scannedFrames:<positive integer>}` and a video URL on the same origin. No endpoint is configured, no GPU is provisioned, and the route returns 503 rather than switching to a paid provider. The browser has a real job/poll/playback flow but it cannot produce a clip until this free GPU service exists.
