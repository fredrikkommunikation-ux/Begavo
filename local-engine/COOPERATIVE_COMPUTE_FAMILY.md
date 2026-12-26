# BEGAVO Cooperative Compute Family

Status: architecture specification. This document describes the target design; it does not claim that external devices, agents, or consoles are connected.

## Mission

Build one coordinated, resilient compute family for BEGAVO Neural Director. Different approved devices contribute only the work they can safely and measurably perform. The coordinator is the scheduler and source of truth; workers remain independently permissioned and replaceable.

## Family model

Every participant is an explicitly enrolled worker with a narrow capability profile:

- **PC GPU workers:** first practical execution target for local AI inference (current Wan adapter is NVIDIA/Python-specific).
- **CPU workers:** orchestration, metadata, validation, lightweight image/audio preparation and other CPU-suitable tasks.
- **Xbox compute workers:** future GDK/D3D12.x compute-shader adapter; no CUDA/Wan compatibility assumed.
- **PlayStation workers:** future platform-approved adapter only after supported developer access and a proven compute path.
- **Other donated devices:** accepted only through a reviewed adapter and explicit opt-in; no device discovery or silent installation.

A worker reports capabilities, resource telemetry, software/adapter version, heartbeat age and opt-in state. The coordinator never infers capabilities from a marketing spec or device name.

## Task graph and cooperation

A video job is a directed acyclic graph of small, independently verifiable tasks:

1. Validate request and apply pre-generation safety checks.
2. Plan scenes, shots, assets and model requirements.
3. Generate or retrieve approved assets.
4. Execute compatible image, video, audio or enhancement tasks on eligible workers.
5. Verify each result's schema, digest, media container and provenance.
6. Apply automatic post-generation safety checks; reject unsafe or unverifiable outputs.
7. Assemble the final video and publish only after all required gates pass.

Tasks declare operation, model/runtime, minimum memory, estimated duration, required inputs, output schema, safety class and network policy. A scheduler assigns a task only when a worker's declared and freshly measured capabilities satisfy all constraints. Unsupported workers remain idle rather than receiving an incompatible task.

## Intelligence without pretending every node is an AI agent

The system has distinct roles:
- **Director/orchestrator:** decomposes the creative request into a task graph and tracks dependencies.
- **Scheduler:** selects workers based on capability, free resources, latency, temperature, queue age and recent reliability.
- **Specialist workers:** execute only locally allowlisted operations.
- **Verifier:** validates output integrity, task completion and safety results.
- **Fleet monitor:** reports online/ready, busy, stale telemetry, cooling, offline and disabled states.

A GPU is compute capacity, not automatically an autonomous intelligent agent. Reasoning/planning belongs in approved software services; GPU workers accelerate only the kernels and models they can actually run.

## Reliability and fairness

- Durable task state, leases, bounded retries and idempotent result acceptance.
- Per-device concurrency and memory reservations; never overcommit based on advertised VRAM.
- Thermal and power limits; pause/yield on device-owner demand.
- Fair queueing so a large worker or one source cannot starve smaller participants.
- Retry or reassign work after lease expiry; never publish partial/unverified output.
- Measure throughput and energy per completed task; retain a device only when it provides a real benefit.
- Keep a CPU/local fallback for control-plane work; do not make a video job depend on an optional console being online.

## Security and consent

- Enrollment requires a long secret, explicit operator consent and authenticated transport.
- Workers receive opaque, scoped input references, never arbitrary shell commands or unrestricted URLs.
- No public IP scanning, exploitation, credential harvesting, hidden installation, botnet behavior or console security bypass.
- Owners can pause, revoke or remove their device at any time; revocation stops new leases and requeues active work.
- Secrets are never shown in fleet status, logs or task metadata.
- No paid compute, paid APIs, developer fees, automatic charges or future payment commitments without explicit owner approval.

## Safety policy

- Pornographic and sexually explicit content is prohibited.
- Run automatic pre-generation checks before any AI call; if checks fail or are unavailable, do not generate.
- Run automatic post-generation checks before publication; if checks fail, reject and do not publish.
- No manual moderation queue. Rejected outputs are excluded automatically.
- Never send unsafe prompts to volunteer workers or external model services.

## Phased delivery and acceptance gates

### Phase A — stable heterogeneous capability contract
Define versioned worker capabilities and task requirements. Add schema validation and tests for unknown capabilities, stale telemetry, unsupported operations and safe revocation.

### Phase B — proven PC GPU execution
Verify the existing local Wan adapter on real supported NVIDIA hardware, including output correctness, memory use, safety checks and end-to-end result acceptance. Until then, report it as prototype code, not verified production inference.

### Phase C — CPU specialist tasks
Add only measured CPU-suitable operations and benchmark against the PC GPU path.

### Phase D — console feasibility
For Xbox, first obtain approved GDK access and build a synthetic compute conformance app. For PlayStation, wait for an approved supported developer path. Do not schedule production AI tasks until a useful AI kernel is proven on-device.

### Phase E — cooperative scale
Run multi-worker integration tests with different capabilities, simulate node loss and network partitions, measure queue fairness and end-to-end video throughput, and expose a sanitized fleet dashboard.

## Honest fleet status

A device counts as **online** only with an authenticated heartbeat inside the configured freshness window. It counts as **ready** only when telemetry is fresh, the adapter is healthy, thermal/resource checks pass and it advertises the exact required capability. A device described in documentation or theoretically capable by specification is never counted as connected or ready.

## Current baseline

The current BEGAVO code contains a permissioned durable coordinator prototype, a local NVIDIA telemetry sampler and a local Wan adapter. Console support is design-only. No Xbox or PlayStation is enrolled; no physical multi-device inference or global GPU fleet has been verified. This specification is a target architecture, not a completion claim.
