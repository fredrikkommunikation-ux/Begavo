# BEGAVO Video API — private development

The first server-side API foundation lives in `workers/begavo-video-api.js`.

## Safety defaults

- Generation is OFF unless `BEGAVO_VIDEO_ENABLED=true`.
- A server-side `BEGAVO_VIDEO_TOKEN` is required. Never put this token in browser JavaScript.
- The model must be explicitly configured and allow-listed.
- Prompts are validated and are not written to logs.
- The endpoint is not deployed or connected to the public Studio.

## Provider and cost decision

Do not enable a video model until the owner has approved the provider and cost model. Cloudflare's current model catalogue includes third-party video models, but these are not free: its published examples list xAI Grok Imagine Video at $0.05/second for 480p and $0.07/second for 720p, and Vidu Q3 Turbo at $0.04/second for 540p and $0.06/second for 720p. Cloudflare Workers AI has a free daily allocation for some inference, but that does not make third-party video generation free.

The API therefore has a hard off-switch and makes no generation calls by default.

## Next engineering steps

1. Decide on a genuinely free, commercially usable generation route or explicitly approve a per-second provider budget.
2. Add an authenticated server-to-server bridge from BEGAVO's existing Supabase auth; never expose the API token or service-role credentials to the browser.
3. Add image-to-video and video-edit/extend operations after the first text-to-video path is tested.
4. Integrate the text/voice prompt UI in Studio only after the backend path is secure and cost-approved.
5. Test generation, output retrieval, mobile playback, export and failure recovery before any public launch.

## Current scope

This is backend groundwork only. It does not yet generate videos, it is not deployed, and the public BEGAVO Video entry points remain hidden during development.
