# BEGAVO Neural Reality Engine – verified free-first status

## Goal
BEGAVO's creator flow should turn one plain-language idea into a coherent film: direction, characters, objects, simultaneous events, camera, sound and a finished export. The interface stays mobile-first and simple. The story determines the number of sequences; it is not locked to five.

## Verified capabilities in this branch
- Cloudflare Worker plans story-driven sequences and returns structured direction, cast, events and motion tracks.
- Cloudflare Workers AI can create still image keyframes with `@cf/black-forest-labs/flux-1-schnell`, subject to the explicitly enabled free-tier guard and remaining account quota.
- The browser has a local 2.5D compositor for camera movement, atmosphere and transitions.
- Local procedural character and object overlays exist as prototypes. They are stylized overlays, not photorealistic animation or image segmentation.
- A scene timeline can describe concurrent events and cues. Metadata for rain, laughter or dramatic music is not the same as synthesized natural sound.
- User-supplied audio can be added to the local render. The browser-generated score is a simple synthesized prototype, not an orchestral music model.
- The preview renderer can create a local WebM from approved keyframes. This is not native AI video generation.

## Important limitations — do not overstate
- No native text-to-video or image-to-video model is currently enabled.
- Flat generated images are not automatically separated into real people, limbs, hands, fingers or objects. The current character/object drawings are stylized overlays and do not meet the photorealistic movement goal.
- The pose adapter consumes MediaPipe-style landmarks but does not run a pose detector. Automatic markerless capture is not active.
- There is no generated natural dialogue, laughter, facial animation or lip-sync engine.
- Full-video moderation is not implemented. Upload/render/export paths that require every-frame moderation must remain blocked until a server-side scanner can verify every frame.
- Do not label a keyframe animation as an AI-generated video.

## Hard infrastructure and cost boundary
- Cloudflare is the only permitted hosted runtime.
- No Hugging Face, Google Colab, rented GPU, external inference host, third-party inference API, or paid video API.
- No paid Workers plan, prepaid AI Gateway credits, paid model, subscription or automatic charge.
- A Workers AI binding or its daily free allowance does not prove that a particular model is free. Model-specific pricing and billing requirements take precedence.
- Never configure or call `NEURAL_VIDEO_API_URL` or `NEURAL_VIDEO_API_KEY`. These legacy names are inert and must not enable an external job service.
- If a qualifying native video model is not demonstrably included in the no-cost allowance, leave native video disabled and return a clear unavailable response. Never fall back to a paid provider.

## Cloudflare model availability check — 2026-12-26 (catalog rechecked)
The current Cloudflare catalog now lists several genuine third-party video models, including `black-forest-labs/flux-3-video`, `xai/grok-imagine-video`, `alibaba/wan-3.0`, `runwayml/gen-4.5`, and Google's Veo/Gemini video models. These are provider-backed third-party models, not evidence of a free native Cloudflare model. Runway Gen-4.5 publishes a per-second price; other providers also have model-specific pricing/terms. The Workers AI free allowance of 10,000 Neurons/day does not establish that third-party video provider calls are included. None may be activated under BEGAVO's free-only rule without a model-specific written zero-cost entitlement and quota verification.

Cloudflare Workers AI pricing currently documents 10,000 Neurons per day on the Free plan, with paid usage above that requiring Workers Paid. The daily allowance applies to eligible Workers AI usage; it does not make third-party video models free. Check the current model page and pricing again before any future change.

## Delivery sequence
- [x] Story-driven planning with variable sequence count (technical parser limit: 24 sequences per generation request).
- [x] Separate local compositor from native video generation.
- [x] Keep native video status explicitly unavailable when no eligible model is configured.
- [x] Keep video moderation fail-closed; do not approve exports without all-frame coverage.
- [ ] Find a genuinely no-cost, Cloudflare-hosted native video model whose exact inference use is covered by the free allowance. Rechecked 2026-12-26: no qualifying model found; current catalog video models are third-party/provider-priced.
- [ ] Only after verification, implement a Cloudflare-only adapter with strict daily caps and no paid fallback.
- [ ] Implement real human/object motion with coherent identity, anatomy, hands and facial performance; validate against real test clips.
- [ ] Implement real event-driven audio, dialogue, laughter and lip sync.
- [ ] Verify prompt, input-image and every output-frame moderation, timeout handling, quota exhaustion and mobile export before enabling video generation.

## Rollout
This remains isolated development work. No production deployment, merge, paid service, paid inference, or account upgrade is authorized. Keep the preview environment separate until the owner explicitly approves a verified release.


## Native video engine architecture checkpoint — 2026-12-26
- The Studio already has a clip compositor that accepts one genuine video clip per planned sequence and joins them into a single WebM with optional uploaded audio.
- The Worker currently returns approved still-image keyframes only; it does not return generated video clips. Its legacy job route returns 503 and does not call external endpoints.
- The next implementation step is a provider adapter that returns genuine clip URLs/blobs to the existing compositor, with per-sequence prompt continuity, bounded durations, timeout/cancellation, and full-frame moderation before any clip is exposed.
- Do not wire a paid model merely because it appears in the Cloudflare catalog. Until a truly free model is confirmed, the engine must fail clearly rather than silently substitute a keyframe slideshow.
- Real human motion, consistent faces/hands, synchronized natural audio, and all-frame moderation remain acceptance requirements, not completed features.


## Local open-weight video backend — implementation started 2026-12-26
- Added `site/neural-local-video-engine.js`, a browser bridge that talks only to a loopback companion at `127.0.0.1:8765`. It has no hosted inference fallback and blocks explicit-content prompts before sending them to a local model.
- Added `local-engine/server.py`, a loopback-only job service for the official Wan2.1 T2V-1.3B model. It uses the official `generate.py` CLI and local model directory, with no Hugging Face download path and no hosted inference API.
- Added a fail-closed local frame scan using OpenNSFW2. Every extracted output frame must return a score below the configured conservative threshold; missing, malformed or failed scans block and delete the video.
- The companion requires explicit local opt-in, the Wan source checkout, local model weights, a compatible CUDA GPU (upstream reports about 8.19 GB VRAM), FFmpeg and OpenNSFW2. It binds to loopback only.
- Initial backend is desktop CUDA text-to-video only. It is not expected to run on ordinary Android phones. The browser bridge and readiness status are integrated into the separate test studio.
- Not yet verified end-to-end on a physical GPU. No generated clip has been produced by BEGAVO yet. Image-to-video, multi-shot character identity, natural audio and Android-native inference remain future work.
