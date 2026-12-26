# BEGAVO GPU worker network — development contract

## What has been added

`local-engine/worker_fleet.py` is the first BEGAVO-owned scheduler core. It supports:
- Explicit owner-secret enrollment; every worker receives a unique random token.
- Capability declarations (GPU, VRAM, supported models/tasks and software version).
- Heartbeats and expiry for offline workers.
- Capability-matched task leases with timeouts, retries and reassignment.
- Worker-scoped task payload delivery; prompts are not stored in the worker registry.
- SHA-256 digest validation on task completion.
- A strict task allowlist and a maximum of three attempts.

Workers are independent GPU nodes. This is the safe default for ordinary internet connections: a film can be split into shots or other independent tasks and scheduled across available GPUs. The scheduler does not pretend that unrelated internet GPUs form one fast shared-memory machine.

## BEGAVO Energy Core

The authenticated `GET /v1/admin/gpu/fleet` snapshot now includes an
`energyCore` summary for the reactor-style control-room view. It aggregates
only authenticated, recently reported GPU telemetry: online volunteer nodes,
GPU units by ready/busy/cooling state, active jobs, free VRAM, measured board
power, and terrestrial/orbital node counts. It is a compute-capacity dashboard,
not a claim that electrical energy is collected or transmitted over the network.

The core fails closed on stale telemetry: stale workers do not contribute free
VRAM or measured power and cannot receive new tasks. The fleet endpoint remains
admin-token protected and returns no worker credentials or prompts.

## Not yet connected to production inference

This is a tested scheduler core, not a deployed public worker API. It is not yet wired into `server.py`'s Wan2.1 render path, does not persist its queue across restarts, and does not distribute model weights. A future integration must add authenticated private worker endpoints, durable queue state, per-task sandboxing, signed artifact transfer and a full output moderation pass before any result is composited or released.

## Multi-GPU single-model inference

Tensor/pipeline/context parallelism across machines is a separate advanced mode. Enable it only after measuring network bandwidth/latency and confirming runtime/model compatibility. Never enable it across arbitrary volunteer internet nodes.

## Free and permission boundaries

Only BEGAVO-owned, explicitly volunteered, or donated GPU hosts may enroll. No scanning for open GPUs, no unauthorized compute, no GPU rentals, no paid inference, no card, no billing or automatic upgrade. Open weights and software do not make compute free. If no eligible GPU is online, tasks remain queued and the Studio must report that honestly.

## Security and moderation requirements for integration

- Enrollment secret stays server-side; never expose it to the browser.
- Worker tokens are unique, revocable and scoped to one worker.
- Use private HTTPS transport only; never expose raw GPU worker ports publicly.
- Send only the task payload needed by that worker.
- Treat worker output as untrusted. Verify artifact digest, decode safely, scan every frame/audio track and fail closed on any scan error.
- Keep prompt moderation before inference and final-output checks before publishing.
- No manual review queue: failed automatic checks exclude the output.
