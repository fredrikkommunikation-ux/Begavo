# BEGAVO cost-safety policy

**Goal:** keep BEGAVO on free tiers and prevent silent paid usage.

## Non-negotiable rules

- Do not enable a paid plan, paid API, metered AI model, rented GPU, larger runner, paid add-on, or paid storage without the owner's explicit approval.
- Do not add automatic upgrades or billing fallback.
- If a free quota is exhausted, fail closed: pause the affected feature and explain why. Never silently switch to a paid provider.
- Keep video planning local/rule-based unless a separately reviewed, explicitly approved free compute path exists.
- Do not treat a provider's warning email as a safety control. Warnings can be delayed, optional, or absent.

## Code-level safeguards currently in the video work

- `supabase/functions/begavo-video-assist/index.ts` creates a local rule-based edit plan. It does not call an external AI provider or video-generation API.
- `tests/begavo-video-cost-gate.test.cjs` checks that the video planner has no OpenAI key/API call or HTTPS provider fetch, and checks that its GitHub Actions workflow uses the standard `ubuntu-latest` runner rather than self-hosted/larger runners.
- The separate Worker video endpoint is a fail-closed stub on its own development branch; it returns disabled and does not call a provider. That branch is not automatically part of this PR or production.

## Account checks — last verified 2026-12-25

| Provider | Verified information | Still not verified |
| --- | --- | --- |
| Supabase | Begavo organization reports plan `free`; project is active and healthy. | Billing payment method, invoices, quota alerts, and any usage-based billing controls. |
| GitHub | Begavo repository is public; the video validation workflow uses `ubuntu-latest`. Public-repository standard hosted runner usage is free under GitHub's published policy. | Account-level billing settings, spending limits, artifact/storage usage, and notification preferences. |
| Cloudflare | Earlier owner-shared dashboard showed Workers Free and the site Free plan, no payment method on file, and no invoices at that time. | Current account billing page, all products' usage, alerts, and spend limits must be rechecked in Cloudflare. |
| Other services | No current billing status established. | Feed providers, email, domains, analytics, media/storage, app distribution, and any other connected service. |

## Required account-level setup

For every provider, check and enable where available:
1. Usage notifications before quota exhaustion (for example 50%, 80%, and 100%).
2. A hard spending limit of zero or the strictest available cap.
3. Disable automatic plan upgrades and paid overages.
4. Remove unused paid resources and payment methods only after checking that doing so will not interrupt an intentionally required service.
5. Keep the owner as the billing contact and ensure billing alerts go to an actively monitored email address.

Some providers do not offer all these controls. If a hard spending cap or reliable alert is unavailable, the service must be treated as **not fully cost-locked**. Do not rely on email warnings as a substitute for a hard cap.

## Release gate

Before merging or deploying any change that introduces a new external service, AI model, storage, queue, worker, or media pipeline:
- identify the provider and exact free quota;
- identify what happens when the quota is reached;
- confirm no automatic paid fallback;
- add a fail-closed test where technically possible;
- verify the provider's account-level billing controls;
- obtain explicit owner approval if any paid use is possible.

This document is a control policy and inventory, not proof that every provider account is currently configured with alerts or a hard spending cap.
