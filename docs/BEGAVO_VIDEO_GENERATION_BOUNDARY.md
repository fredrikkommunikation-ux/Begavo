# BEGAVO Video generation boundary

Status: private development only. No generator is connected or enabled.

## What this adds

- A provider-neutral contract for text-to-video, image-to-video and video-to-video.
- A strict request validator with bounded prompt, duration, aspect ratio and asset references.
- An explicit provider allowlist.
- A hard owner-approval gate before any remote provider can be selected.
- A separate paid-generation gate. Paid adapters remain unavailable unless both owner approval and paid-generation permission are explicitly true.
- Free/local adapters are preferred when an approved adapter supports the requested capability.

## What this does not do

- It does not generate, render, upload or publish video.
- It does not add provider credentials or call an external API.
- It does not activate credits, subscriptions or paid usage.
- It does not expose BEGAVO Video on begavo.se.

## Next integration step

Implement one adapter at a time behind this contract, first evaluating genuinely free/local options. Verify license, privacy, output rights, latency and resource limits before allowing it. Add a provider only through an explicit allowlist and owner-approved configuration. Keep generation unavailable until that work and end-to-end testing are complete.
