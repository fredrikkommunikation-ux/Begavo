# BEGAVO Own Video Engine — free-first architecture

## Goal

Build BEGAVO's own simple, powerful video editor and AI-assisted creation workflow without paid APIs, rented GPUs, or surprise recurring costs.

## Hard cost rules

- No paid video APIs (including xAI/Grok or Vidu).
- No GPU rental, cloud containers, paid inference, paid storage upgrades, or paid subscriptions.
- No automatic plan upgrades or purchases.
- Keep server-side generation disabled unless the owner explicitly approves a separately priced plan.
- If a free quota is exhausted, pause the relevant feature and explain why. Never upgrade automatically.

## What can be built without server-side GPU generation

1. **Mobile-first editor:** trim, split, reorder, crop, rotate, resize, captions, titles, transitions and simple filters using browser/device capabilities.
2. **Audio tools:** volume, fades, voice recording and mixing user-provided or verified rights-cleared audio.
3. **Storyboard assistant:** convert typed or dictated ideas into scenes, shot lists and prompts using local deterministic templates. Do not label this as generated video.
4. **Export:** use browser-native media capabilities where supported. Heavy rendering may be slow or unsupported on some phones; show honest progress and errors.
5. **Local-first media:** keep source files and drafts on the user's device by default; ask before uploading anything.

## Open-weight video generation — future research only

Wan2.2 TI2V-5B is a candidate for a self-hosted model, not an active service. Open model weights can avoid per-second API fees, but generation still requires suitable GPU hardware, electricity, storage, cooling and maintenance. Do not rent a GPU or download large model weights onto a paid service. Confirm the exact model and dependency licences before commercial use.

## Secure architecture gates

- Current API worker is a fail-closed stub and returns 503 for generation.
- Never expose service-role keys, model tokens or provider credentials to browser code.
- Do not accept public generation jobs until authentication, per-user quotas, upload validation, abuse controls, cancellation and retention rules are implemented.
- Preview URLs are public by default unless Cloudflare Access is configured. Do not put secrets or personal data in previews.
- Separate local editing from any future server-side generation so editing remains useful when generation is unavailable.

## Current status

Planning and safe API stub only. No video model is installed or running. No GPU worker or paid provider is configured by this code. A Cloudflare Preview deployment exists, but this code does not generate video.
