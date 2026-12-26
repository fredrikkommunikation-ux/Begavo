# BEGAVO Neural Director — mobile and cloud video architecture

## Mobile target

The Neural Director studio is a Progressive Web App (PWA). The same HTTPS URL serves Android Chrome and iPhone Safari:
- Android: install from the browser's install prompt or browser menu.
- iPhone: Safari → Share → Add to Home Screen.
- The studio is portrait-first, uses the native file picker and microphone permission, and does not require a separate native app package to test.
- The service worker caches only the studio shell. Generation APIs are deliberately never cached; a network connection is required to create or retrieve a film.

## Rendering boundary

Phones are clients, not render nodes. They submit a film plan and reference material to a server-side renderer, poll a job, and stream/download the resulting MP4. No CUDA, desktop companion, or local model installation should be required for the mobile path.

## Current verified state

- PWA manifest, install affordance, app icon and service worker are present.
- The existing local Wan2.1 companion is a desktop-only development path and is not the mobile renderer.
- The Worker currently supports story planning and still-image keyframes; it does not yet expose a cloud text-to-video renderer.
- The mobile PWA shell does not make video inference available by itself.

## Cost and provider gate — do not bypass

Cloudflare's current model catalogue includes `xai/grok-imagine-video`, which can generate video with synchronized audio. Cloudflare's published provider pricing is **$0.05/second at default or 480p and $0.07/second at 720p**. This is a paid third-party inference service, not a free tier. A 10-second 720p clip would therefore cost $0.70 before any other charges.

BEGAVO's free-first rule means this provider must NOT be called, enabled, or used as a fallback. Do not add a secret, binding, or runtime flag that silently turns on paid generation. A future cloud provider may be connected only after its genuinely free allowance and terms are verified, or after the owner explicitly changes the no-paid-services rule.

Official provider documentation: https://developers.cloudflare.com/ai/models/xai/grok-imagine-video/

## Required cloud renderer contract

When a verified free provider becomes available, implement the renderer behind a server-side job interface:
1. Authenticate the BEGAVO account and apply per-user abuse limits.
2. Run text and reference-image safety checks before provider invocation.
3. Persist job state and progress; never keep a mobile HTTP request open for the full render.
4. Submit each director sequence with continuity and reference assets.
5. Poll/callback until all sequences complete; compose clips, audio and captions into MP4.
6. Scan every generated frame and audio track before publishing or download.
7. Store approved output in private object storage and issue short-lived, authenticated download access.
8. Expose create/status/result/cancel endpoints to both mobile clients.
9. Fail closed: provider errors, moderation uncertainty, or incomplete output must never be shown as a finished film.

## Release boundary

All work stays on the isolated feature branch and preview. Do not merge or deploy to the production BEGAVO site until the owner explicitly approves.
