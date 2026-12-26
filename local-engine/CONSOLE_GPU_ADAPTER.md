# BEGAVO Console GPU Adapter — engineering plan

Status: design specification only. No Xbox or PlayStation worker is implemented or connected.

## Goal

Evaluate explicitly enrolled consoles as optional compute nodes for BEGAVO Neural Director. A console must never be treated as available capacity until a real, approved worker reports fresh telemetry and passes a model-execution conformance test.

## Xbox Series X feasibility

The supported route is a native Xbox title built with the Microsoft Game Development Kit (GDK) and Xbox Direct3D 12.x. Compute shaders can run through the supported graphics/compute command interfaces. This is not a general-purpose process that can be installed on a retail console from the BEGAVO website.

Required prerequisites:
- Approved Xbox developer onboarding and a compatible development kit / Developer Mode setup.
- A GDK-native application and its own D3D12.x compute implementation.
- A documented, user-visible opt-in and explicit device enrollment.
- A safe foreground/background policy that yields immediately to gameplay, thermal limits, and system resource constraints.
- A signed, narrow protocol to the existing BEGAVO coordinator.

The GDK documentation also states that Xbox does not expose the described video-encode support. Therefore the first useful target is bounded compute-shader work (for example image transforms or selected tensor kernels), not video encoding.

## Worker protocol boundary

The console adapter must not accept shell commands, arbitrary URLs, executable/model downloads, or prompts from the coordinator. It may receive only:
- A task ID and allowlisted operation identifier.
- An opaque input artifact reference and expected SHA-256 digest.
- A bounded parameter object validated against a locally compiled schema.
- A lease deadline and cancellation signal.

The worker returns:
- Task ID, operation ID, output digest, output byte count, measured duration.
- GPU capability and resource telemetry explicitly exposed by the GDK application.
- A result artifact accepted by the coordinator only after digest validation and the existing automatic safety pipeline.

No bearer token, enrollment secret, prompt, or private input data may appear in telemetry or logs.

## Coordinator integration

Keep console workers disabled by default. Add a distinct capability identifier such as `xbox_d3d12x_compute`; do not advertise CUDA or claim compatibility with Wan/PyTorch. The current Python worker's `nvidia-smi` telemetry and `LocalWanAdapter` are PC/NVIDIA-specific and must not be reused as if they worked on Xbox.

Initially permit only a harmless conformance workload with synthetic input. Do not lease real video-generation tasks until all of these gates pass:
1. Approved GDK development access and a real target device.
2. Successful compute-shader correctness test against a CPU reference.
3. Measured memory use, thermal behavior, cancellation, and gameplay-yield behavior.
4. Authenticated enrollment, heartbeat freshness, lease renewal, and result integrity.
5. Demonstrated execution of a useful AI/video kernel on the console. A graphics demo or shader benchmark alone does not count as AI inference.
6. Automatic pre-generation and post-generation safety checks remain fail-closed.

## Staged implementation

1. **Capability probe:** GDK-native test app reports supported compute features and safe resource limits. No production jobs.
2. **Conformance worker:** execute a deterministic synthetic compute task; compare output hash with expected result.
3. **Coordinator adapter:** map the probe's narrow capability report to an opt-in worker profile. Reject all unsupported task/model combinations.
4. **AI kernel experiment:** port one small, legally distributable image/tensor operation and benchmark it against the existing PC path.
5. **Production decision:** enable only workloads with measured benefit and reliable cancellation. Keep Xbox optional; never make the video pipeline depend on a console being online.

## Safety and cost rules

- Only owner-operated or explicitly volunteered devices; no scanning, exploitation, hidden installation, or bypassing console security.
- No paid developer services, commercial compute, API billing, or automatic charges without explicit owner approval.
- Never interfere with gameplay or bypass platform thermal/resource controls.
- No pornographic or sexually explicit generation. Safety checks run before any AI call and fail closed.
- A console that has not completed the conformance gates is **not** counted as a connected GPU worker.

## Current reality

The existing BEGAVO coordinator is a permissioned control-plane prototype. Its current local model adapter targets Wan on a local Python/NVIDIA environment. There is no Xbox adapter, no PS5 adapter, no enrolled console, and no verified console AI inference. This document records the safe engineering path; it does not claim those capabilities exist.
