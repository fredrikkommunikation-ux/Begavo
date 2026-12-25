# BEGAVO AI Platform — architecture

Status: private development proposal. This document does not enable public UI, paid providers, or production deployment.

## Product principle

One calm, harmless-looking interface; a capable, auditable intelligence layer behind it. People can type, speak, upload a file, or choose a simple action. BEGAVO turns the intent into a plan, asks only essential questions, executes permitted steps, and presents a clear result with undo/retry where possible.

## Platform shape

BEGAVO Web / Android -> authenticated BEGAVO AI Gateway -> Intent & Context Router -> Planner -> Policy / Permission Gate -> typed Tool Orchestrator -> Result verifier.

Provider adapters sit behind the gateway for text/reasoning, image, speech-to-text, text-to-speech and video generation. Marketplace, video/media, research and user-authorized connected services are separate tool domains. Usage, latency, quality and cost telemetry cover every capability.

## Non-negotiable boundaries

- Never expose provider keys or privileged Supabase keys to the browser.
- Authenticate every private operation and authorize each resource against the signed-in user.
- Treat uploaded files, web pages, prompts, and model output as untrusted data.
- The planner proposes actions; a separate policy gate decides whether they are allowed.
- Ask for explicit confirmation before publishing, sending messages, spending money, deleting data, or changing production.
- No paid generation, credits, subscriptions, or provider activation without owner approval.
- Default to local/on-device editing and free capabilities when quality is acceptable.
- Do not silently upload private media. Explain what is sent and require opt-in for media analysis.
- Validate every tool argument against a strict schema; apply timeouts, quotas, idempotency and audit events.
- Verify outputs before claiming success. Never describe a plan as a completed artifact.

## Core request contract

A request carries a task ID, authenticated user ID, intent, input mode (text, voice, file, image, video), user prompt, optional consented asset references, requested output, and an idempotency key.

The planner returns a versioned, typed plan: goal, steps, required tools, required permissions, expected outputs, risk level, estimated provider/cost class, and verification checks. The gateway rejects unknown tools and unsupported permissions.

## Provider strategy

Use adapters behind a stable internal interface. Select providers by capability, quality, latency, region, license, privacy, availability and approved cost ceiling—not by brand. Keep a local/free route where practical. A provider outage must not break the rest of BEGAVO. Never hard-code a model name as a permanent product dependency.

Video generation is separate from video planning and local editing. Until an approved provider is configured and tested, report generation as unavailable. Do not promise unlimited free cloud rendering.

## First implementation milestones

1. Harden the existing video-assist gateway: request-size limits, strict input validation, origin policy, timeout handling, and safe error reporting.
2. Extract a reusable provider adapter and model/capability registry.
3. Add a versioned task-plan contract and deterministic policy gate.
4. Add durable per-user quotas and usage accounting before public exposure.
5. Add tool orchestration with a tiny allowlist and explicit confirmation for consequential actions.
6. Add evaluation fixtures for accuracy, safety, Swedish UX, latency and cost.
7. Only then connect optional image, speech and video providers, each behind owner-approved configuration.

## Success criteria

- A first-time user can explain a goal in ordinary Swedish and get a useful next step without learning AI terminology.
- The interface stays simple while advanced controls remain optional.
- No action is taken outside the user's permissions.
- Every generated artifact has a truthful status and can be previewed before publication.
- Quality, failure rate, latency and cost can be measured per capability.
- The system can switch model providers without redesigning the product.