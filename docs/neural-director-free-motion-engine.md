# BEGAVO Neural Director — free motion engine

## What this phase adds
- `site/neural-motion-engine.js` is a dependency-free browser compositor.
- It adds scene-aware camera drift, push-in, restrained action shake, atmospheric particles (dust, rain, snow, smoke and sparks), vignette and film grain.
- The five approved Cloudflare FLUX keyframes are rendered through this engine and encoded locally as WebM.
- The existing one-button mobile flow, five-scene structure, moderation gates, optional soundtrack and karaoke overlay remain in place.

## Honest capability boundary
This is a free local 2.5D motion compositor, not a trained diffusion video model. It moves the virtual camera and atmospheric effects around still AI keyframes; it does not yet synthesize new photorealistic frames or independently animate a person's body, a running seller, or a moving car. Do not market the output as native AI text-to-video.

## Next engineering milestones
1. Add depth/subject masks so foreground and background can move independently without visible cutout artifacts.
2. Add temporal keyframe generation and motion interpolation, with identity/continuity checks.
3. Evaluate a truly free, permitted inference runtime only if it can run without paid APIs, hidden billing, Hugging Face or Colab.
4. Keep every generated frame behind server-side moderation before preview, export or publication.
5. Export MP4 only after a verified local/server-side encoder is available; current browser export is WebM.

## Release rules
- Keep all work on the isolated preview branch.
- Do not merge or deploy to production without explicit approval.
- Never silently use paid compute.
- Block pornographic and sexually explicit requests before any AI call; fail closed if moderation is unavailable.
