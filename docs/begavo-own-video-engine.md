# BEGAVO Own Video Engine — open-model plan

## Decision

Build BEGAVO's own orchestration, editing, rendering, storage and user experience around self-hosted open-weight models. Do not train a foundation video model from scratch: that would require a large specialist team, enormous datasets and a very large GPU cluster.

The first candidate is **Wan2.2 TI2V-5B**. The official Wan2.2 repository says this 5B model supports both text-to-video and image-to-video at 720p/24fps and can run on a consumer GPU such as an RTX 4090. The official README documents 24 GB VRAM for its 720p single-GPU example with offloading. Confirm the current model-card and repository licence before every production release; the Wan2.2 repository states Apache 2.0 for its models.

## Cost reality

- Model weights and inference code can be used without paying a per-second commercial video API fee under the applicable open licence.
- Generation is **not free in electricity, hardware, storage, bandwidth or operations**.
- A local GPU already owned by the operator can reduce incremental cash cost, but generation will be slower and capacity limited.
- A rented GPU is not free; meter it and impose strict quotas.
- Do not use Cloudflare Workers as the GPU inference host. Use it only as a lightweight authenticated gateway if needed.
- Do not activate any paid provider, GPU rental or recurring service without the BEGAVO owner's explicit approval.

## Target architecture

1. **Studio client** — very simple prompt box, optional image/video upload, optional microphone dictation, aspect ratio and duration.
2. **BEGAVO API gateway** — authenticate the user, check quotas, validate uploads and prompt length, create a job, and never expose provider secrets.
3. **GPU worker** — a separate Linux machine with NVIDIA CUDA; runs the pinned Wan2.2 weights and inference stack. ComfyUI may be used as an initial workflow runner, behind a small BEGAVO adapter.
4. **Job queue** — queued / processing / completed / failed states, progress polling, cancellation, retry limits and idempotency.
5. **Media storage** — private temporary input/output, signed short-lived download URLs, automatic cleanup and user-owned exports.
6. **Editor pipeline** — FFmpeg for trim, crop, resize, subtitles, audio mix, transitions, thumbnail generation and final MP4 encoding.
7. **Rights-safe audio** — only original audio or music with verified licences and documented provenance; never scrape commercial music.

## First supported capability

- Text-to-video.
- Image-to-video.
- 9:16, 16:9 and 1:1 output presets.
- Short draft generation first; high quality only after the hardware path is benchmarked.
- Prompt helper that turns a Swedish or spoken idea into a structured shot description. This helper may be a small local language model or deterministic templates; it must not pretend to be the video generator.
- Video editing of user-uploaded footage remains a separate FFmpeg/editor pipeline at first. Do not promise generative video-to-video transformation until a model that supports it is integrated and tested.

## Security and privacy

- Keep all GPU/model credentials server-side.
- Require an authenticated BEGAVO user and enforce per-user queue/concurrency limits.
- Validate file type by content, size, duration and codec; scan uploads.
- Do not log prompts, private media URLs, access tokens or user media.
- Use private storage and expiring signed links.
- Add abuse prevention, consent rules for real-person likenesses, and clear AI-generated disclosure where required.
- Do not publish a generated clip automatically; the user must preview and choose to save or publish.

## Release gates

Nothing in this plan enables public generation. Before activation:
1. Confirm available GPU hardware and benchmark a 5-second test clip.
2. Review exact model-weight licence, dependencies, datasets and notices for the chosen version.
3. Verify output quality, latency, thermal stability, storage and cost per clip.
4. Add authenticated API integration with BEGAVO's existing auth.
5. Test Android/mobile upload, playback, export and failure recovery.
6. Obtain owner approval before any paid infrastructure or public exposure.

## Current status

Planning and backend safety foundation only. No model is downloaded, no GPU worker is running, no video has been generated, and no paid service has been activated.
