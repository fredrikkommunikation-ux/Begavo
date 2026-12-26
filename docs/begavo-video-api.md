# BEGAVO Video API — cost-safe private development

The API route is currently a **fail-closed stub** in `workers/begavo-video-api.js`.

## Verified safety behavior in this code

- Every generation request returns HTTP 503.
- The request body is not parsed.
- There is no model allow-list, AI binding use, provider credential, GPU call, storage write, queue, or outbound network request.
- No third-party video provider can be invoked by this worker code.
- Unknown routes and methods are rejected.
- Browser origins are restricted to the BEGAVO website; CORS is not authentication.
- Responses are marked no-store and noindex.

## Preview warning

Cloudflare Worker Preview URLs are public by default unless Cloudflare Access is configured. Do not put secrets or private data in preview settings, and do not treat an obscure URL as access control. The preview should remain a harmless disabled stub until access is protected.

## Cost policy

- Keep the Cloudflare account on the Free plan.
- Never switch to Workers Paid, enable paid AI models, buy credits, rent a GPU, create billable resources, or enable recurring services without the owner's explicit approval.
- Cloudflare Workers Free has finite daily request/CPU limits. Reaching a free limit should cause requests to fail, not trigger an upgrade.
- Workers AI has a daily free allocation, but paid usage can apply on paid plans and some models require billing. A free allowance is not a guarantee of unlimited free generation.
- No external text-to-video provider is approved for use.

## Next free-first engineering work

1. Build browser-side editing with native media APIs and FFmpeg only where it can run within the user's device/browser limits.
2. Add local prompt/storyboard helpers that do not call paid inference APIs.
3. Keep uploads, storage and exports local to the device by default.
4. Evaluate open-weight video models only for a machine the owner already controls; do not rent compute.
5. Before any future server-side generation, require a separate security review, verified commercial licence, explicit cost ceiling, quotas, and owner approval.

## Current status

A Cloudflare Preview deployment was reported by the GitHub PR bot. That means a preview URL exists; it does not mean generation is enabled. The worker code in this branch is deliberately non-generative and makes no provider calls.
