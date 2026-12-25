# BEGAVO Neural Video Engine – free-first build plan

## Goal
Build a BEGAVO-owned image-to-video workflow: the user describes an action (or dictates it), Neural Director plans the shots, a video model generates motion, BEGAVO adds sound and finishing, and the user can preview/export. Keep the creator flow simple and mobile-first.

## What is already in this branch
- Natural-language scene planning through the existing Cloudflare Workers AI binding.
- A local browser prototype that animates a still image, synthesizes simple Foley, previews it, and exports WebM.
- This is a prototype, not generative image-to-video. It does not create new photorealistic frames.

## Free-first stack
1. **Director and orchestration:** retain the existing Cloudflare Worker + Workers AI model for scene planning. Enforce a hard free-tier budget: do not switch to a paid Workers plan or paid model; stop requests gracefully when the documented free daily allowance is exhausted.
2. **Open video model candidate:** evaluate Alibaba Wan 2.2 TI2V-5B first for image-to-video and text-to-video. The upstream model card identifies Apache-2.0. Before production use, pin the exact checkpoint, verify its own model-card/license and all dependency licenses, and retain required notices. Do not assume every Wan-family checkpoint has identical terms.
3. **Inference runtime:** use ComfyUI or a minimal dedicated inference service as an adapter behind a BEGAVO-owned API. Keep the model endpoint configurable; do not bind the browser directly to a third-party provider. No Hugging Face dependency is required by the BEGAVO application; use the upstream ModelScope distribution route if it meets the exact checkpoint's terms.
4. **Sound and finishing:** keep BEGAVO's Web Audio Foley prototype as a fallback; add generated or layered sound only when its source and license are verified. Mux audio/video and encode the final output server-side when a GPU worker is available.
5. **Safety gate:** prompt moderation before model inference; input-image moderation before image conditioning; generated-frame moderation before preview, export, or publication. Fail closed if moderation errors, times out, or returns an uncertain result. Do not treat keyword filters or client-side heuristics as image moderation.
6. **Resource limits:** queue jobs, cap duration/resolution/frame count, set per-user concurrency limits, and automatically reject jobs when the free compute quota is exhausted. Never silently incur paid GPU/API costs.

## Honest infrastructure constraint
A genuine diffusion-based video model cannot be hosted for free by a static website or run reliably on an ordinary phone browser. The official Wan 2.2 TI2V-5B instructions describe a 5-second 720p render in under 9 minutes on a consumer GPU and give a single-GPU example requiring at least 24 GB VRAM. Model weights and supporting encoders also require a large download. Until BEGAVO has access to a permitted GPU worker, the current local 2.5D animation remains the only runnable no-hosted-GPU fallback. Do not label it as AI-generated video.

## Delivery sequence
- [ ] Keep the existing local prototype isolated and clearly labelled.
- [x] Add fail-closed client gates for image use, director image/prompt requests, and sampled video export; server moderation endpoint remains to be implemented and verified.
- [ ] Build a provider-neutral job API and ComfyUI adapter, disabled until a GPU endpoint is configured.
- [ ] Verify Wan 2.2 TI2V-5B checkpoint and dependency licenses; record exact hashes and notices.
- [ ] Add automated tests for prompt/image moderation failures, timeouts, quota exhaustion, and output moderation.
- [ ] Enable real generation only after a free, permitted GPU worker is available and the full safety/test suite passes.

## Rollout rules
This is a draft development plan only. No production deployment, paid subscription, paid inference, or merge is authorized by this document.
