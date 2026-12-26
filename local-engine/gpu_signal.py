"""BEGAVO opt-in GPU invitation signals.

Signals are shareable invitations, not executable payloads. They never scan,
install, propagate, or connect to a machine without its operator's approval.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class GpuInvite:
    payload: str
    expires_at: int


class GpuSignal:
    VERSION = 1
    MAX_TTL_SECONDS = 7 * 24 * 60 * 60

    def __init__(self, signing_secret: str, *, clock=time.time):
        if not isinstance(signing_secret, str) or len(signing_secret) < 32:
            raise ValueError("Signal secret must contain at least 32 characters.")
        self._secret = signing_secret.encode("utf-8")
        self._clock = clock

    def create_invite(self, *, coordinator: str, ttl_seconds: int = 86400) -> GpuInvite:
        """Create a short-lived invitation link payload for voluntary sharing."""
        if not isinstance(coordinator, str) or not coordinator.startswith("https://") or len(coordinator) > 500:
            raise ValueError("Coordinator must be an HTTPS address.")
        if isinstance(ttl_seconds, bool) or not isinstance(ttl_seconds, int) or not 60 <= ttl_seconds <= self.MAX_TTL_SECONDS:
            raise ValueError("Invite lifetime must be between 60 seconds and 7 days.")
        now = int(self._clock())
        body = {
            "v": self.VERSION,
            "kind": "begavo-gpu-opt-in",
            "coordinator": coordinator.rstrip("/"),
            "invite": secrets.token_urlsafe(24),
            "issued": now,
            "expires": now + ttl_seconds,
            "consent_required": True,
        }
        encoded = json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
        signature = hmac.new(self._secret, encoded, hashlib.sha256).hexdigest()
        payload = json.dumps({"body": body, "signature": signature}, sort_keys=True, separators=(",", ":"))
        return GpuInvite(payload=payload, expires_at=body["expires"])

    def verify_invite(self, payload: str, *, operator_approved: bool) -> dict[str, Any]:
        """Verify an invitation; approval is mandatory before any connection."""
        if operator_approved is not True:
            raise PermissionError("The GPU owner must explicitly approve this connection.")
        if not isinstance(payload, str) or len(payload) > 4096:
            raise ValueError("Invalid invitation payload.")
        try:
            envelope = json.loads(payload)
            body = envelope["body"]
            signature = envelope["signature"]
            encoded = json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
        except (ValueError, KeyError, TypeError):
            raise ValueError("Malformed invitation.") from None
        expected = hmac.new(self._secret, encoded, hashlib.sha256).hexdigest()
        if not isinstance(signature, str) or not hmac.compare_digest(expected, signature):
            raise PermissionError("Invitation signature is invalid.")
        now = int(self._clock())
        if body.get("v") != self.VERSION or body.get("kind") != "begavo-gpu-opt-in":
            raise ValueError("Unsupported invitation.")
        if body.get("consent_required") is not True:
            raise PermissionError("Invitation does not enforce operator consent.")
        if not isinstance(body.get("expires"), int) or body["expires"] < now:
            raise PermissionError("Invitation has expired.")
        if not isinstance(body.get("issued"), int) or body["issued"] > now + 60:
            raise ValueError("Invalid invitation issue time.")
        coordinator = body.get("coordinator")
        if not isinstance(coordinator, str) or not coordinator.startswith("https://"):
            raise ValueError("Invitation coordinator must use HTTPS.")
        return dict(body)
