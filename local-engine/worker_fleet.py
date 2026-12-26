"""Permissioned BEGAVO GPU worker scheduler.

Workers are independent execution nodes by default. This module deliberately does
not implement cross-node model parallelism: that requires measured low-latency,
high-bandwidth interconnects and a compatible model runtime.
"""
from __future__ import annotations

import hashlib
import secrets
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

MAX_WORKERS = 128
MAX_TASK_ATTEMPTS = 3
DEFAULT_LEASE_SECONDS = 180
HEARTBEAT_TTL_SECONDS = 90
SUPPORTED_TASKS = {"video_shot", "keyframe", "audio", "moderation"}


@dataclass
class Worker:
    worker_id: str
    token_hash: str
    gpu_name: str
    vram_gib: float
    supported_models: tuple[str, ...]
    supported_tasks: tuple[str, ...]
    software_version: str
    last_seen: float
    active_task: str | None = None
    enabled: bool = True


@dataclass
class Task:
    task_id: str
    job_id: str
    task_type: str
    model: str
    payload: dict[str, Any]
    required_vram_gib: float = 0.0
    status: str = "queued"
    attempts: int = 0
    worker_id: str | None = None
    lease_until: float = 0.0
    result_digest: str | None = None
    error: str | None = None
    created_at: float = field(default_factory=time.time)


class WorkerFleet:
    """Thread-safe, in-memory lease scheduler; durable queue is a later layer."""

    def __init__(self, *, clock=time.time, lease_seconds=DEFAULT_LEASE_SECONDS):
        self._clock = clock
        self._lease_seconds = lease_seconds
        self._lock = threading.RLock()
        self._workers: dict[str, Worker] = {}
        self._tasks: dict[str, Task] = {}

    @staticmethod
    def _token_hash(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def register(self, *, enrollment_secret: str, expected_secret: str,
                 gpu_name: str, vram_gib: float, supported_models: list[str],
                 supported_tasks: list[str], software_version: str) -> tuple[dict, str]:
        if not expected_secret or not secrets.compare_digest(enrollment_secret, expected_secret):
            raise PermissionError("Worker enrollment rejected.")
        if not gpu_name or len(gpu_name) > 120 or not isinstance(vram_gib, (int, float)) or isinstance(vram_gib, bool) or not 0 < vram_gib <= 4096:
            raise ValueError("Invalid GPU capability report.")
        tasks = tuple(sorted(set(supported_tasks) & SUPPORTED_TASKS))
        models = tuple(sorted({m for m in supported_models if isinstance(m, str) and 0 < len(m) <= 120}))
        if not tasks or not models or not software_version or len(software_version) > 80:
            raise ValueError("Worker must declare supported models, tasks and version.")
        with self._lock:
            self._expire_workers_locked()
            if len(self._workers) >= MAX_WORKERS:
                raise RuntimeError("Worker capacity reached.")
            worker_id = str(uuid.uuid4())
            token = secrets.token_urlsafe(32)
            worker = Worker(worker_id, self._token_hash(token), gpu_name, float(vram_gib),
                            models, tasks, software_version, self._clock())
            self._workers[worker_id] = worker
            return self._public_worker(worker), token

    def authenticate(self, worker_id: str, token: str) -> bool:
        with self._lock:
            worker = self._workers.get(worker_id)
            return bool(worker and worker.enabled and secrets.compare_digest(
                worker.token_hash, self._token_hash(token)))

    def heartbeat(self, worker_id: str, token: str) -> bool:
        with self._lock:
            worker = self._workers.get(worker_id)
            if not worker or not worker.enabled or not secrets.compare_digest(worker.token_hash, self._token_hash(token)):
                return False
            worker.last_seen = self._clock()
            return True

    def enqueue(self, *, job_id: str, task_type: str, model: str, payload: dict,
                required_vram_gib: float = 0.0) -> str:
        if task_type not in SUPPORTED_TASKS or not isinstance(payload, dict):
            raise ValueError("Unsupported task.")
        if not job_id or len(job_id) > 128 or not model or len(model) > 120:
            raise ValueError("Invalid job or model.")
        if (not isinstance(required_vram_gib, (int, float)) or isinstance(required_vram_gib, bool)
                or not 0 <= required_vram_gib <= 4096):
            raise ValueError("Invalid minimum VRAM requirement.")
        with self._lock:
            task_id = str(uuid.uuid4())
            # Payload is held only with the task, never copied into worker registry.
            self._tasks[task_id] = Task(task_id, job_id, task_type, model, dict(payload), float(required_vram_gib))
            return task_id

    def lease_next(self, worker_id: str, token: str) -> dict | None:
        with self._lock:
            worker = self._workers.get(worker_id)
            if not worker or not worker.enabled or not secrets.compare_digest(worker.token_hash, self._token_hash(token)):
                raise PermissionError("Worker authentication failed.")
            now = self._clock()
            if now - worker.last_seen > HEARTBEAT_TTL_SECONDS or worker.active_task:
                return None
            for task in self._tasks.values():
                if task.status != "queued":
                    continue
                if (task.task_type not in worker.supported_tasks
                        or task.model not in worker.supported_models
                        or worker.vram_gib < task.required_vram_gib):
                    continue
                task.status = "leased"
                task.attempts += 1
                task.worker_id = worker_id
                task.lease_until = now + self._lease_seconds
                worker.active_task = task.task_id
                return {
                    "taskId": task.task_id, "jobId": task.job_id,
                    "taskType": task.task_type, "model": task.model,
                    "payload": dict(task.payload), "attempt": task.attempts,
                    "leaseUntil": task.lease_until,
                }
            return None

    def complete(self, worker_id: str, token: str, task_id: str, result_digest: str) -> bool:
        if not isinstance(result_digest, str) or len(result_digest) != 64 or any(c not in "0123456789abcdef" for c in result_digest.lower()):
            raise ValueError("A SHA-256 result digest is required.")
        with self._lock:
            worker = self._workers.get(worker_id)
            task = self._tasks.get(task_id)
            if not worker or not task or not secrets.compare_digest(worker.token_hash, self._token_hash(token)):
                return False
            if task.status != "leased" or task.worker_id != worker_id or task.lease_until < self._clock():
                return False
            task.status = "complete"
            task.result_digest = result_digest.lower()
            worker.active_task = None
            worker.last_seen = self._clock()
            return True

    def fail(self, worker_id: str, token: str, task_id: str, reason: str = "Worker failed.") -> bool:
        with self._lock:
            worker = self._workers.get(worker_id)
            task = self._tasks.get(task_id)
            if not worker or not task or not secrets.compare_digest(worker.token_hash, self._token_hash(token)):
                return False
            if task.status != "leased" or task.worker_id != worker_id:
                return False
            task.error = str(reason)[:240]
            task.worker_id = None
            task.lease_until = 0
            task.status = "queued" if task.attempts < MAX_TASK_ATTEMPTS else "failed"
            worker.active_task = None
            worker.last_seen = self._clock()
            return True

    def reap_expired(self) -> int:
        with self._lock:
            now = self._clock()
            count = 0
            for task in self._tasks.values():
                if task.status == "leased" and task.lease_until <= now:
                    old_worker = self._workers.get(task.worker_id or "")
                    if old_worker and old_worker.active_task == task.task_id:
                        old_worker.active_task = None
                    task.worker_id = None
                    task.lease_until = 0
                    task.status = "queued" if task.attempts < MAX_TASK_ATTEMPTS else "failed"
                    task.error = "Worker lease expired."
                    count += 1
            self._expire_workers_locked()
            return count

    def task_status(self, task_id: str) -> dict | None:
        with self._lock:
            task = self._tasks.get(task_id)
            if not task:
                return None
            return {k: getattr(task, k) for k in (
                "task_id", "job_id", "task_type", "model", "status",
                "attempts", "worker_id", "result_digest", "error")}

    def workers_status(self) -> list[dict]:
        with self._lock:
            self._expire_workers_locked()
            return [self._public_worker(w) for w in self._workers.values()]

    def _expire_workers_locked(self):
        # Liveness is derived from last_seen; temporary network loss must not
        # permanently revoke a valid worker token. Explicit disable/revocation
        # remains a separate administrative operation.
        return None

    def _public_worker(self, worker: Worker) -> dict:
        return {
            "workerId": worker.worker_id, "gpu": worker.gpu_name,
            "vramGiB": worker.vram_gib, "models": list(worker.supported_models),
            "tasks": list(worker.supported_tasks), "version": worker.software_version,
            "online": worker.enabled and (time_since := (self._clock() - worker.last_seen)) <= HEARTBEAT_TTL_SECONDS, "busy": bool(worker.active_task),
        }
