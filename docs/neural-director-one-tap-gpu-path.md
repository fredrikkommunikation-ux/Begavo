# BEGAVO Neural Director — one-tap GPU path

## Product requirement
The creator must be able to use BEGAVO from a phone without opening Colab, running notebook cells, entering server URLs, or handling model setup. The flow is: choose an image, describe the action (or use voice), tap **Skapa video**, then preview/download the result.

## Current verified state
- The Colab notebook is an experimental manual test, not a hosted engine.
- The notebook's moderation step requires a working `POST /api/neural-director/moderate` endpoint and stops when either image or prompt is not explicitly approved.
- The existing browser animation is a local 2.5D prototype and must never be labelled generative AI video.
- No permanent GPU worker endpoint is configured. A Colab GPU session is temporary and cannot serve BEGAVO users.
- The current notebook asks the user to type a Worker URL. This is not an acceptable end-user workflow and must be removed before the notebook is presented as a supported test.

## Required implementation sequence
1. **Moderation service first:** deploy and configure the BEGAVO moderation endpoint. It must reject on timeout, malformed response, unavailable provider, or any result other than explicit approval. It must check both prompt and source image before generation.
2. **Generation adapter:** implement a server-side adapter for a verified image-to-video provider/model. Keep provider credentials server-side. Do not expose keys in browser code or notebooks. Do not claim ModelScope support until the exact model files and DiffSynth loading path have been verified end-to-end.
3. **Whole-video moderation:** before preview, download, or publication, scan every generated frame. Require a complete scan attestation; fail closed if any frame is unscanned or rejected.
4. **Job API:** add authenticated create/status/result endpoints, upload limits, job expiry, cancellation, rate limits, and cleanup. Return clear status messages to the mobile UI.
5. **One-screen mobile UI:** one image picker, one description field, one primary button, one progress state, one preview, one download/share action. Hide provider, GPU, model, and moderation configuration from users.
6. **Free-tier reality:** use only genuinely free compute where available; show queue/availability and duration limits. Never silently enable paid compute. Do not promise unlimited free video generation or storage.
7. **Release gates:** automated tests for prompt/image moderation, unavailable moderation, incomplete frame scans, provider failures, oversized uploads, unauthorized jobs, and successful MP4 delivery. Keep this work in a draft PR until all gates pass.

## Mobile prototype added
A compact one-screen prototype now exists at `site/neural-director-mobile.html`. It provides image upload, a short prompt, optional speech input, one create button, progress polling, preview, and download. It calls the existing same-origin job API and intentionally displays the server's real blocker when moderation or GPU credentials are missing. It is not production-deployed and cannot generate until the server-side services are configured.

## Immediate blocker
The moderation endpoint and GPU generation endpoint are not confirmed deployed/configured. Therefore real video generation must remain disabled. Do not bypass moderation or point users at an assumed URL such as the public website origin.


Notebook update: the Colab safety step now sends a supported combined `director-input` request, checks Worker readiness, and uses an FP16/CPU-offload profile intended for T4-class GPUs. This remains unverified until a complete render is run with moderation configured.


## Frame-by-frame moderation gate
The Colab test and native GPU worker now decode the generated MP4 and submit every frame individually to the existing strict image-moderation endpoint (`/v1/image?workflow=strict`). The run is accepted only when all 49 expected frames decode and each receives `status=success`, `summary.action=accept`, and `unchecked=[]`. A rejected frame, missing frame, decode failure, provider error, or incomplete scan deletes the generated MP4 and marks the job failed. Preview and download remain blocked until the complete frame count is approved. This avoids requiring a separate `/v1/video` moderation product, but it still requires the existing image-moderation service and credentials to be configured and live-tested. The older Worker `/moderate-video` endpoint remains fail-closed and is not used by this frame-by-frame test path.

## Built-in Cloudflare AI moderation option
The Wrangler configuration declares the `AI` binding. Clef 2 is enabled only when `NEURAL_AI_FREE_TIER_CONFIRMED=true` is explicitly configured after confirming the account is on Workers Free. The free daily allowance is finite; when exhausted, moderation must fail closed rather than use paid billing. The GPU adapter submits the prompt, source image, and every decoded output frame to BEGAVO moderation. It only marks a job complete after every frame has an explicit approval. This still requires a live Cloudflare deployment and real-world moderation evaluation.

## Current PR #87 implementation status
- The draft PR adds a temporary FastAPI adapter for Wan 2.2 TI2V-5B and authenticated job creation/status/video routes.
- The Worker checks source prompt and image before submitting a job; the adapter repeats those checks and moderates every decoded output frame before making the MP4 available.
- Static CI checks have passed for the current PR head, but no live GPU render has yet been verified.
- The adapter currently renders one Wan prompt from the submitted text. The storyboard's multi-scene voiceover/dialogue fields are planning data; end-to-end scene stitching, speech synthesis, and rendered audio are not yet verified.
- The free Colab runtime is temporary. It is not a permanent public GPU service. Worker secrets `NEURAL_VIDEO_API_URL` and `NEURAL_VIDEO_API_KEY` still need secure configuration before the Worker can reach the adapter.
- The two-videos-per-user-per-day limit and authenticated per-user identity enforcement must be implemented and tested before public release.
- Keep the PR in draft. Do not merge or claim production readiness until a real MP4, moderation, access control, quota, and audio/video checks pass.


## ModelScope xGPU investigation (25 Dec 2026)
ModelScope's own free-resources announcement describes xGPU hosting as free, but explicitly says access requires an application and approval to join its organization. It also describes a separate ModelScope Notebook GPU allowance of 36 hours; that is an interactive notebook allowance, not a permanent public inference endpoint. Its separate Inference API allowance is up to 2,000 calls per account per day with dynamic per-model quotas; this must not be assumed to include Wan video generation or sufficient video throughput. Civision's browser video generation is a separate product and its credit/API terms must be verified before any BEGAVO integration.

Official references checked:
- https://modelscope.ai/posts/434366 — free resources and xGPU approval condition.
- https://modelscope.ai/posts/434362 — inference API quotas and dynamic per-model limits.
- https://modelscope.ai/aigc — Civision image/video generation entry point.

Decision: keep ModelScope xGPU as a candidate only. Do not configure it as BEGAVO's production GPU until personal-account eligibility, approval, persistent endpoint availability, Wan 2.2 TI2V-5B support, commercial/public-service terms, concurrency, storage, and restart behavior are confirmed in writing and a real MP4 passes BEGAVO's all-frame moderation. No credentials or paid billing should be requested or enabled for this investigation.


## Cloudflare Free cost lock (26 Dec 2026)
- The checked-in Wrangler default sets `NEURAL_AI_FREE_TIER_CONFIRMED=false`. This intentionally disables all Workers AI calls until the account owner has verified in the Cloudflare dashboard that the account is on the Free plan and explicitly changes the flag.
- Both storyboard planning and AI edit-plan generation return 503 while the flag is not explicitly true. Clef 2 moderation also remains fail-closed while disabled.
- Do not enable this flag on a paid Workers plan or enable paid AI billing. On the Free plan, the documented daily allocation is finite; when exhausted, requests must fail closed.
- This is a code-side cost lock, not a deployment. No Cloudflare settings, billing, secrets, or Worker deployments were changed by this commit.
