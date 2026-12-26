"""Versioned, fail-closed capability contracts for cooperative BEGAVO workers.

This module defines the shared vocabulary for GPU, CPU and future console
adapters. It does not grant device access or claim that an adapter exists.
Only explicitly implemented operation IDs may be advertised by a worker.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

CONTRACT_VERSION = 1

# Stable operation IDs are intentionally narrower than broad task categories.
# Add an ID only after its local adapter and conformance tests exist.
IMPLEMENTED_OPERATIONS = frozenset({
    "video.shot.generate.wan21.t2v.1_3b",
})

DEVICE_KINDS = frozenset({"gpu", "cpu", "console"})
BACKENDS = frozenset({"cuda", "cpu", "directx12", "xbox_gdk", "playstation_sdk"})
MAX_OPERATIONS = 32


class CapabilityContractError(ValueError):
    """Raised when a worker capability claim is malformed or unsupported."""


@dataclass(frozen=True)
class WorkerCapabilities:
    version: int
    device_kind: str
    backend: str
    operations: tuple[str, ...]

    def as_dict(self) -> dict:
        return {
            "version": self.version,
            "deviceKind": self.device_kind,
            "backend": self.backend,
            "operations": list(self.operations),
        }


def validate_capabilities(value: object) -> WorkerCapabilities:
    """Validate a versioned capability declaration; reject unknown claims."""
    if not isinstance(value, dict) or set(value) != {
        "version", "deviceKind", "backend", "operations"
    }:
        raise CapabilityContractError("Capability contract has an invalid shape.")
    version = value["version"]
    if isinstance(version, bool) or version != CONTRACT_VERSION:
        raise CapabilityContractError("Unsupported capability contract version.")
    kind, backend, operations = (
        value["deviceKind"], value["backend"], value["operations"]
    )
    if kind not in DEVICE_KINDS or backend not in BACKENDS:
        raise CapabilityContractError("Unknown device kind or execution backend.")
    if not isinstance(operations, list) or not 1 <= len(operations) <= MAX_OPERATIONS:
        raise CapabilityContractError("A bounded, non-empty operation list is required.")
    if any(not isinstance(op, str) or op not in IMPLEMENTED_OPERATIONS
           for op in operations):
        raise CapabilityContractError("Worker advertised an unimplemented operation.")
    if len(set(operations)) != len(operations):
        raise CapabilityContractError("Duplicate operation identifiers are not allowed.")
    if kind == "console" and backend not in {"directx12", "xbox_gdk", "playstation_sdk"}:
        raise CapabilityContractError("Console workers require an explicit console backend.")
    if kind == "cpu" and backend != "cpu":
        raise CapabilityContractError("CPU workers must use the CPU backend.")
    if kind == "gpu" and backend not in {"cuda", "directx12"}:
        raise CapabilityContractError("GPU workers require a supported GPU backend.")
    # Current Wan adapter is CUDA-only. Do not let a future console/CPU node
    # claim it until a tested adapter exists for that execution environment.
    if "video.shot.generate.wan21.t2v.1_3b" in operations and backend != "cuda":
        raise CapabilityContractError("Wan 1.3B operation currently requires CUDA.")
    return WorkerCapabilities(version, kind, backend, tuple(sorted(operations)))


def supports_operation(capabilities: WorkerCapabilities, operation_id: str) -> bool:
    """Exact-match dispatch; no wildcard or category-level capability matching."""
    return operation_id in capabilities.operations
