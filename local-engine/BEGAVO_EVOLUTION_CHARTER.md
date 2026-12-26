# BEGAVO Evolution — product and engineering charter

Status: north-star specification for the BEGAVO platform. This is a build plan, not a claim that the listed products or services are already live.

## Purpose

Make it radically easier for people to create, learn, trade, collaborate and find opportunities across borders. Technology should expand human agency and reduce friction. The platform is designed to be useful to an individual on a basic phone, while remaining capable of scaling to professional creative production and a global marketplace.

## Five connected worlds

### 1. BEGAVO Marketplace — opportunity
A simple, multilingual marketplace for vehicles, goods, homes, stays, boats, aircraft, jobs and businesses. Listings should be discoverable globally by default, with country and other filters chosen by the visitor. Keep posting requirements proportionate: missing optional media must not block a legitimate listing. Automatically exclude unsafe, deceptive, broken or unverifiable listings; do not create a manual review backlog. Preserve source attribution and clear links for partner listings. Sellers remain responsible for their own transactions and fulfilment.

### 2. BEGAVO Studio — creation
A mobile-first creative workspace where a beginner can make a video with very few steps, while advanced creators can direct scenes, camera language, sound, pacing and visual style. Support vertical and cinematic formats, preview before publishing, and make publication to the BEGAVO video feed voluntary. Clearly label generated, edited and user-supplied media. Never describe still-image motion or a slideshow as fully generated video.

### 3. BEGAVO Neural Director — orchestration
Turn a creative brief into a verifiable task graph: safety preflight, scene plan, asset preparation, model execution, result verification, safety postflight and final assembly. Each operation has a versioned contract, bounded inputs/outputs, measurable resource needs and an explicit adapter. The Director coordinates; workers do not receive arbitrary code or unrestricted prompts.

### 4. BEGAVO Cooperative Compute — shared capacity
Allow people and organisations to donate compute voluntarily, with clear opt-in, transparent resource use, owner-controlled pause/revoke, and no hidden installation or device scanning. Begin with verified local PC GPU execution, then add measured CPU operations and only later approved console/device adapters. Schedule work only to a worker that has the exact tested capability, fresh telemetry and available resources. Show real fleet status; never count theoretical devices as connected capacity.

### 5. BEGAVO Learning and Community — human growth
Make it easy to share practical knowledge, teach skills, collaborate on projects and discover work. Design for accessibility, plain language, translation and low-bandwidth mobile use. Keep identity, reputation and safety controls proportionate and understandable. People remain in control of their content and participation.

## Non-negotiable principles

- **Human agency:** clear consent, understandable choices, easy exit and owner-controlled devices.
- **Simple by default:** few steps, plain language, accessible mobile layouts and no clutter.
- **Safety before generation:** prohibit pornographic and sexually explicit output; run automatic checks before any AI call and after generation. Fail closed if checks are unavailable. Unsafe or unverifiable output is excluded automatically; no manual moderation queue.
- **Privacy and security:** least privilege, scoped opaque references, authenticated transport, secret redaction, data minimisation and revocation.
- **Truthful capability:** distinguish prototype, tested, deployed and live. Never claim a connected GPU, model, partner feed or feature without evidence.
- **Free-first:** use free/open/local infrastructure where feasible. No paid compute, APIs, subscriptions, credits, fees, automatic charges or future payment commitments without explicit owner approval.
- **Open cooperation, not exploitation:** only owned or explicitly volunteered devices; no public scanning, malware, botnet behaviour, hidden installation or security bypass.
- **Resilience:** bounded queues, retries, rate limits, monitoring, backups and safe degradation. Optional workers must never become single points of failure.

## System shape

The platform is divided into independently deployable but interoperable services:

- **Experience layer:** marketplace, Studio, video feed, account and accessibility.
- **Identity and policy layer:** authentication, owner/admin permissions, consent, safety policy and audit events.
- **Director layer:** creative plan, task DAG, dependencies and workflow state.
- **Compute control plane:** enrollment, capability registry, scheduler, leases, telemetry, revocation and fleet status.
- **Worker adapters:** local model runners and narrow CPU/GPU/device-specific operations.
- **Verification layer:** schema validation, hashes, media checks, provenance and automated safety gates.
- **Data layer:** durable job state, object references, metadata and user-controlled retention.

Services communicate through versioned contracts. A worker only receives the minimum task payload it needs. Large assets travel through scoped object references, not embedded secrets or arbitrary URLs.

## Delivery sequence

### Gate 1 — contract and safety foundation
- Version the worker capability contract and task operation IDs.
- Enforce exact operation matching at enrollment and lease time.
- Add contract conformance tests and explicit adapter health.
- Wire fail-closed pre-generation safety checks into every AI entry point.

**Acceptance:** a worker cannot lease a task unless its tested adapter supports the exact operation, its telemetry is fresh and resources fit. Unsafe prompts are blocked before model invocation.

### Gate 2 — one real end-to-end local video
- Run the local Wan adapter on supported physical hardware.
- Measure GPU model, VRAM, temperature, runtime and output integrity.
- Verify authenticated result upload, moderation and final assembly.
- Record reproducible test evidence.

**Acceptance:** one short generated video completes end-to-end on real hardware, with safety and integrity gates passing. Until then, the adapter remains prototype code.

### Gate 3 — small cooperative fleet
- Enrol a second explicitly approved PC worker.
- Test simultaneous leasing, worker loss, retries, revocation and fairness.
- Display online, ready, busy, cooling, stale and offline states.

**Acceptance:** multi-worker tests prove no duplicate task execution and no unsupported assignments; real hardware status is visible without exposing credentials.

### Gate 4 — more specialist operations
- Add CPU tasks only when benchmarks show they are appropriate.
- Add image, audio and enhancement operations one by one, each with a tested adapter and output contract.
- Keep optional model runtimes isolated and locally staged.

**Acceptance:** each operation has tests, resource limits, safety gates and measurable performance.

### Gate 5 — wider ecosystem
- Add approved partner feeds and more marketplace categories with source attribution.
- Expand languages and accessibility.
- Evaluate console adapters only through official developer access and supported APIs.
- Scale only after reliability, privacy, safety and cost are measured.

**Acceptance:** no device or partner is treated as active until consent, integration and health checks are verified.

## Measures of real progress

Track outcomes, not hype:
- time and number of steps to publish a listing or create a first video;
- successful task completion rate and end-to-end video time;
- cost per completed task, including energy and storage;
- GPU/CPU utilisation, queue wait and worker reliability;
- percentage of tasks assigned to exact-capability workers;
- rejected unsafe outputs and fail-closed events;
- accessibility and mobile performance;
- broken listing links, stale partner feeds and user-reported issues.

## First implementation priorities

1. Connect the versioned capability contract to worker registration and lease eligibility.
2. Connect pre-generation safety to every model invocation, not only one adapter.
3. Prove one real local GPU video end-to-end.
4. Add an authenticated, simple fleet status view.
5. Keep the marketplace, Studio and compute control plane modular so one can improve without destabilising the others.

## Current reality

This charter defines the destination. It does not mean all five worlds are already implemented. The current Neural Director branch contains a prototype durable coordinator, a local Wan adapter, GPU telemetry/worker code and a versioned capability-contract foundation. The contract still needs enforcement in registration and scheduling. No global volunteer fleet, console worker or verified physical multi-GPU inference is claimed by this document.
