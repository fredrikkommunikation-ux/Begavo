# BEGAVO Universal GPU Network

Status: prototype scheduler capability in PR #91. This is not a deployed global network and no remote or orbital GPU is currently connected.

## Goal

Run independent BEGAVO render tasks on explicitly approved compute nodes across terrestrial networks and, in a later phase, orbital/space-connected systems. The network is task-oriented: each node renders an independent shot, keyframe, audio segment, or moderation task. It does not split one model across arbitrary internet links.

## Node classes

- Terrestrial: owner-operated, volunteer-operated, or donated GPU hosts with explicit operator consent.
- Orbital: future space-qualified compute nodes reached over satellite or intermittent links. They are eligible only for delay-tolerant batch tasks.
- Low-latency tasks: require measured round-trip latency at or below 150 ms. Orbital nodes are excluded.
- Delay-tolerant tasks: may be queued, checkpointed, retried, and returned asynchronously over satellite/intermittent links.

## Current scheduler support

`local-engine/worker_fleet.py` records a node's network zone, link mode, round-trip latency, bandwidth, VRAM, supported model/task types, and consent gate. The scheduler filters tasks by VRAM and network policy. A node cannot enroll unless `operator_consent=True` and the private enrollment secret matches.

## Non-negotiable safety and ownership

- Never discover, scan, or use machines without the owner's explicit permission.
- No automatic GPU rentals, paid cloud accounts, billing activation, or credit-card use.
- Worker tokens are secret and must never be exposed to browsers or logs.
- Treat worker output as untrusted. Verify actual uploaded bytes against a digest, inspect media, and run BEGAVO moderation before publishing.
- Use opaque, short-lived, task-scoped asset references instead of sending account credentials or unrestricted storage URLs to workers.
- Keep production disabled until persistence, authenticated APIs, signed result manifests, revocation, rate limits, and security tests are complete.

## Delay-tolerant orbital protocol (planned)

1. Coordinator creates a task manifest with model/version, input asset reference, output requirements, expiry, and integrity digest.
2. A consenting orbital node receives a lease when contact is available.
3. Node downloads only the scoped input object, renders locally, and stores the result while disconnected.
4. On next contact window, node submits a signed completion manifest and output digest.
5. Coordinator verifies the signature and actual bytes, runs media safety checks, then marks the result approved.
6. Expired or interrupted tasks are retried on another eligible node.

The current prototype does not yet implement satellite transport, delay-tolerant networking, signed result manifests, durable queues, node revocation/rotation, or real GPU inference. Those are explicit future engineering tasks, not claimed capabilities.

## Validation

CI workflow: BEGAVO Neural Director Cloudflare checks. The scheduler tests cover consent, VRAM matching, recoverable heartbeat loss, and orbital-only delay-tolerant routing. A passing CI run validates code/tests only; it does not prove a physical GPU or satellite node is connected.
