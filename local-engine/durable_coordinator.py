"""Durable, permissioned BEGAVO GPU task coordinator.

This is a control-plane prototype, not an inference runtime. Workers receive only
opaque input references, never prompts, account credentials, or unrestricted URLs.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
import uuid
from pathlib import Path
from typing import Any

from worker_capability_contract import (
    CapabilityContractError, supports_operation, validate_capabilities,
)

TASK_TYPES = {"video_shot", "keyframe", "audio", "moderation"}
ZONES = {"terrestrial", "orbital"}
POLICIES = {"any", "low_latency", "delay_tolerant"}
MAX_WORKERS = 128
MAX_TASKS = 10000
MAX_INPUT_REF = 180
MAX_RESULT_BYTES = 512 * 1024 * 1024
MAX_HEARTBEAT_AGE_SECONDS = 90
GPU_THERMAL_TRIP_C = 85
GPU_THERMAL_RELEASE_C = 75
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")
ID_RE = re.compile(r"^[a-f0-9-]{36}$")


class CoordinatorError(Exception):
    """Base coordinator error."""


class DurableCoordinator:
    def __init__(self, database: str | Path, *, enrollment_secret: str,
                 output_dir: str | Path, clock=time.time, lease_seconds: int = 180):
        if not isinstance(enrollment_secret, str) or len(enrollment_secret) < 32:
            raise ValueError("Enrollment secret must contain at least 32 characters.")
        self.database = str(database)
        self.output_dir = Path(output_dir).resolve()
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self._secret = enrollment_secret.encode("utf-8")
        self._clock = clock
        self.lease_seconds = max(30, min(int(lease_seconds), 3600))
        self._init_db()

    def _connect(self):
        db = sqlite3.connect(self.database, timeout=15)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA busy_timeout=15000")
        return db

    def _init_db(self):
        with self._connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS workers (
                    worker_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL,
                    gpu_name TEXT NOT NULL, vram_gib REAL NOT NULL,
                    models_json TEXT NOT NULL, tasks_json TEXT NOT NULL,
                    zone TEXT NOT NULL, latency_ms REAL NOT NULL,
                    bandwidth_mbps REAL NOT NULL, last_seen REAL NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    gpu_utilization REAL NOT NULL DEFAULT 0,
                    free_vram_gib REAL NOT NULL DEFAULT 0,
                    temperature_c REAL NOT NULL DEFAULT 0,
                    power_w REAL NOT NULL DEFAULT 0,
                    telemetry_seen INTEGER NOT NULL DEFAULT 0,
                    gpu_index INTEGER NOT NULL DEFAULT 0,
                    gpu_devices_json TEXT NOT NULL DEFAULT '[]',
                    gpu_thermal_lockout_json TEXT NOT NULL DEFAULT '[]',
                    capabilities_json TEXT NOT NULL DEFAULT '{}'
                );
                CREATE TABLE IF NOT EXISTS tasks (
                    task_id TEXT PRIMARY KEY, job_id TEXT NOT NULL,
                    task_type TEXT NOT NULL, model TEXT NOT NULL,
                    input_ref TEXT NOT NULL, input_digest TEXT NOT NULL,
                    required_vram REAL NOT NULL, network_policy TEXT NOT NULL,
                    status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
                    worker_id TEXT, lease_until REAL NOT NULL DEFAULT 0,
                    gpu_index INTEGER,
                    result_digest TEXT, result_path TEXT, error TEXT,
                    created_at REAL NOT NULL, updated_at REAL NOT NULL,
                    FOREIGN KEY(worker_id) REFERENCES workers(worker_id)
                );
                CREATE INDEX IF NOT EXISTS task_queue_idx
                    ON tasks(status, created_at);
                CREATE INDEX IF NOT EXISTS task_worker_idx
                    ON tasks(worker_id, status);
            """)
            # Backward-compatible migration for existing volunteer registries.
            columns = {row[1] for row in db.execute("PRAGMA table_info(workers)")}
            for name, declaration in (
                ("gpu_utilization", "REAL NOT NULL DEFAULT 0"),
                ("free_vram_gib", "REAL NOT NULL DEFAULT 0"),
                ("temperature_c", "REAL NOT NULL DEFAULT 0"),
                ("power_w", "REAL NOT NULL DEFAULT 0"),
                ("telemetry_seen", "INTEGER NOT NULL DEFAULT 0"),
                ("gpu_index", "INTEGER NOT NULL DEFAULT 0"),
                ("gpu_devices_json", "TEXT NOT NULL DEFAULT '[]'"),
                ("gpu_thermal_lockout_json", "TEXT NOT NULL DEFAULT '[]'"),
                ("capabilities_json", "TEXT NOT NULL DEFAULT '{}'"),
            ):
                if name not in columns:
                    db.execute(f"ALTER TABLE workers ADD COLUMN {name} {declaration}")
            task_columns = {row[1] for row in db.execute("PRAGMA table_info(tasks)")}
            if "gpu_index" not in task_columns:
                db.execute("ALTER TABLE tasks ADD COLUMN gpu_index INTEGER")

    @staticmethod
    def _hash(value: str) -> str:
        return hashlib.sha256(value.encode("utf-8")).hexdigest()

    def enroll(self, *, supplied_secret: str, operator_consent: bool,
               gpu_name: str, vram_gib: float, models: list[str],
               tasks: list[str], zone: str = "terrestrial",
               latency_ms: float = 100, bandwidth_mbps: float = 100,
               capabilities: dict | None = None):
        if not isinstance(supplied_secret, str) or not hmac.compare_digest(
                self._hash(supplied_secret), self._hash(self._secret.decode())):
            raise PermissionError("Enrollment rejected.")
        if operator_consent is not True:
            raise PermissionError("Explicit operator consent is required.")
        if not isinstance(gpu_name, str) or not gpu_name.strip() or len(gpu_name) > 120:
            raise ValueError("Invalid GPU name.")
        if isinstance(vram_gib, bool) or not isinstance(vram_gib, (int, float)) or not 0 < vram_gib <= 4096:
            raise ValueError("Invalid VRAM.")
        if zone not in ZONES or not isinstance(latency_ms, (int, float)) or not 0 <= latency_ms <= 3_600_000:
            raise ValueError("Invalid network capability.")
        if not isinstance(bandwidth_mbps, (int, float)) or not 0 < bandwidth_mbps <= 10_000_000:
            raise ValueError("Invalid bandwidth.")
        if capabilities is None:
            capability_json = "{}"
        else:
            try:
                capability_json = json.dumps(validate_capabilities(capabilities).as_dict(), separators=(",", ":"))
            except CapabilityContractError as exc:
                raise ValueError(str(exc)) from None
        model_list = sorted({m for m in models if isinstance(m, str) and 0 < len(m) <= 120})
        task_list = sorted(set(tasks) & TASK_TYPES)
        if not model_list or not task_list:
            raise ValueError("At least one supported model and task are required.")
        worker_id, token = str(uuid.uuid4()), secrets.token_urlsafe(40)
        with self._connect() as db:
            count = db.execute("SELECT COUNT(*) FROM workers WHERE enabled=1").fetchone()[0]
            if count >= MAX_WORKERS:
                raise CoordinatorError("Worker capacity reached.")
            db.execute("""INSERT INTO workers
                (worker_id,token_hash,gpu_name,vram_gib,models_json,tasks_json,
                 zone,latency_ms,bandwidth_mbps,last_seen,capabilities_json)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                (worker_id, self._hash(token), gpu_name.strip(), float(vram_gib),
                 json.dumps(model_list), json.dumps(task_list), zone,
                 float(latency_ms), float(bandwidth_mbps), self._clock(), capability_json))
        return {"workerId": worker_id, "gpu": gpu_name.strip(), "zone": zone}, token

    def update_capabilities(self, worker_id: str, token: str, value: dict):
        """Update this enrolled worker with a validated, exact operation contract."""
        try:
            capabilities = validate_capabilities(value)
        except CapabilityContractError as exc:
            raise ValueError(str(exc)) from None
        with self._connect() as db:
            self._worker(db, worker_id, token)
            db.execute("UPDATE workers SET capabilities_json=? WHERE worker_id=? AND enabled=1",
                       (json.dumps(capabilities.as_dict(), separators=(",", ":")), worker_id))
        return capabilities.as_dict()

    def _worker(self, db, worker_id: str, token: str):
        row = db.execute("SELECT * FROM workers WHERE worker_id=? AND enabled=1",
                         (worker_id,)).fetchone()
        if not row or not isinstance(token, str) or not secrets.compare_digest(
                row["token_hash"], self._hash(token)):
            raise PermissionError("Worker authentication failed.")
        return row

    def heartbeat(self, worker_id: str, token: str, *,
                  latency_ms: float | None = None, bandwidth_mbps: float | None = None,
                  gpu_utilization: float | None = None, free_vram_gib: float | None = None,
                  temperature_c: float | None = None, power_w: float | None = None,
                  telemetry_available: bool | None = None,
                  gpu_index: int | None = None,
                  gpu_devices: list[dict] | None = None):
        with self._connect() as db:
            worker = self._worker(db, worker_id, token)
            latency = worker["latency_ms"] if latency_ms is None else latency_ms
            bandwidth = worker["bandwidth_mbps"] if bandwidth_mbps is None else bandwidth_mbps
            if not isinstance(latency, (int, float)) or not 0 <= latency <= 3_600_000:
                raise ValueError("Invalid latency.")
            if not isinstance(bandwidth, (int, float)) or not 0 < bandwidth <= 10_000_000:
                raise ValueError("Invalid bandwidth.")
            if telemetry_available is not None and not isinstance(telemetry_available, bool):
                raise ValueError("Invalid GPU telemetry availability flag.")
            normalized_devices = None
            if telemetry_available is False and gpu_devices is not None:
                raise ValueError("GPU device data cannot be supplied when telemetry is unavailable.")
            if gpu_devices is not None:
                if not isinstance(gpu_devices, list) or not 1 <= len(gpu_devices) <= 16:
                    raise ValueError("GPU device telemetry must contain between one and sixteen devices.")
                normalized_devices, indexes = [], set()
                for device in gpu_devices:
                    expected = {"gpuIndex", "gpuUtilization", "freeVramGiB", "temperatureC", "powerW"}
                    if not isinstance(device, dict) or set(device) != expected:
                        raise ValueError("Invalid GPU device telemetry shape.")
                    index = device["gpuIndex"]
                    if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index <= 255 or index in indexes:
                        raise ValueError("Invalid or duplicate GPU device index.")
                    indexes.add(index)
                    normalized = {"gpuIndex": index}
                    for key, low, high in (
                        ("gpuUtilization", 0, 100), ("freeVramGiB", 0, 4096),
                        ("temperatureC", 0, 120), ("powerW", 0, 10000)):
                        value = device[key]
                        if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
                            raise ValueError("Invalid GPU device telemetry: " + key)
                        normalized[key] = float(value)
                    normalized_devices.append(normalized)
                safe = [d for d in normalized_devices if d["gpuUtilization"] < 95 and d["temperatureC"] < 85]
                if safe:
                    best = max(safe, key=lambda d: (d["freeVramGiB"], -d["gpuUtilization"], -d["temperatureC"]))
                    gpu_index, gpu_utilization = best["gpuIndex"], best["gpuUtilization"]
                    free_vram_gib, temperature_c, power_w = best["freeVramGiB"], best["temperatureC"], best["powerW"]
                else:
                    gpu_utilization, free_vram_gib, temperature_c, power_w = 100, 0, 85, 0
                telemetry_available = True
            if telemetry_available is True and any(value is None for value in
                    (gpu_utilization, free_vram_gib, temperature_c, power_w)):
                raise ValueError("Complete GPU telemetry is required when available.")
            if telemetry_available is False:
                gpu_utilization, free_vram_gib, temperature_c, power_w = 100, 0, 85, 0
            if gpu_index is not None and (isinstance(gpu_index, bool) or not isinstance(gpu_index, int) or not 0 <= gpu_index <= 255):
                raise ValueError("Invalid GPU index.")
            telemetry = {
                "gpu_utilization": (gpu_utilization, 0, 100),
                "free_vram_gib": (free_vram_gib, 0, 4096),
                "temperature_c": (temperature_c, 0, 120),
                "power_w": (power_w, 0, 10000),
            }
            current = {}
            for name, (value, minimum, maximum) in telemetry.items():
                if value is None:
                    current[name] = worker[name]
                    continue
                if isinstance(value, bool) or not isinstance(value, (int, float)) or not minimum <= value <= maximum:
                    raise ValueError("Invalid GPU telemetry: " + name)
                current[name] = float(value)
            # A heartbeat without an explicit fresh telemetry sample must not
            # keep old GPU measurements eligible for new work.
            seen = int(telemetry_available is True)
            selected_gpu = worker["gpu_index"] if gpu_index is None else gpu_index
            device_payload = [] if telemetry_available is not True else (
                normalized_devices if normalized_devices is not None else (
                    [{"gpuIndex": selected_gpu, "gpuUtilization": current["gpu_utilization"],
                      "freeVramGiB": current["free_vram_gib"], "temperatureC": current["temperature_c"],
                      "powerW": current["power_w"]}]))
            # Thermal hysteresis prevents repeated stop/start cycling near the limit.
            try:
                thermal_lockouts = set(json.loads(worker["gpu_thermal_lockout_json"] or "[]"))
            except (TypeError, json.JSONDecodeError):
                thermal_lockouts = set()
            if telemetry_available is False:
                thermal_lockouts.clear()
            else:
                for device in device_payload:
                    index, temperature = device["gpuIndex"], device["temperatureC"]
                    if temperature >= GPU_THERMAL_TRIP_C:
                        thermal_lockouts.add(index)
                    elif temperature <= GPU_THERMAL_RELEASE_C:
                        thermal_lockouts.discard(index)
            db.execute("""UPDATE workers SET last_seen=?,latency_ms=?,bandwidth_mbps=?,
                gpu_utilization=?,free_vram_gib=?,temperature_c=?,power_w=?,telemetry_seen=?,gpu_index=?,
                gpu_devices_json=?,gpu_thermal_lockout_json=? WHERE worker_id=?""",
                (self._clock(), float(latency), float(bandwidth), current["gpu_utilization"],
                 current["free_vram_gib"], current["temperature_c"], current["power_w"], seen,
                 selected_gpu, json.dumps(device_payload), json.dumps(sorted(thermal_lockouts)), worker_id))
        return True

    def fleet_status(self):
        """Return a sanitized, read-only snapshot for the authenticated operator."""
        now = self._clock()
        with self._connect() as db:
            workers = db.execute("SELECT * FROM workers WHERE enabled=1 ORDER BY gpu_name, worker_id").fetchall()
            active_rows = db.execute("SELECT worker_id, gpu_index, COUNT(*) AS jobs FROM tasks WHERE status='leased' AND lease_until>? GROUP BY worker_id, gpu_index", (now,)).fetchall()
        active = {}
        for row in active_rows:
            active.setdefault(row["worker_id"], {})[row["gpu_index"]] = row["jobs"]
        items = []
        counts = {"online": 0, "ready": 0, "busy": 0, "waiting_for_telemetry": 0, "offline": 0}
        for worker in workers:
            age = max(0, int(now - worker["last_seen"]))
            online = age <= MAX_HEARTBEAT_AGE_SECONDS
            try:
                devices = json.loads(worker["gpu_devices_json"] or "[]")
            except (TypeError, json.JSONDecodeError):
                devices = []
            if not devices and worker["telemetry_seen"]:
                devices = [{"gpuIndex": worker["gpu_index"], "gpuUtilization": worker["gpu_utilization"], "freeVramGiB": worker["free_vram_gib"], "temperatureC": worker["temperature_c"], "powerW": worker["power_w"]}]
            try:
                lockouts = set(json.loads(worker["gpu_thermal_lockout_json"] or "[]"))
            except (TypeError, json.JSONDecodeError):
                lockouts = set()
            gpu_items = []
            for device in devices:
                index = device.get("gpuIndex")
                if not online:
                    state = "offline"
                elif not worker["telemetry_seen"]:
                    state = "waiting_for_telemetry"
                elif index in active.get(worker["worker_id"], {}):
                    state = "busy"
                elif index in lockouts or device.get("temperatureC", 120) >= GPU_THERMAL_TRIP_C:
                    state = "cooling"
                elif device.get("gpuUtilization", 100) < 95 and device.get("temperatureC", 120) < GPU_THERMAL_TRIP_C and device.get("freeVramGiB", 0) > 0:
                    state = "ready"
                else:
                    state = "busy"
                if state == "ready": counts["ready"] += 1
                elif state == "busy": counts["busy"] += 1
                gpu_items.append({"index": index, "state": state, "utilizationPercent": device.get("gpuUtilization"), "freeVramGiB": device.get("freeVramGiB"), "temperatureC": device.get("temperatureC"), "powerW": device.get("powerW"), "activeJobs": active.get(worker["worker_id"], {}).get(index, 0)})
            if online: counts["online"] += 1
            else: counts["offline"] += 1
            if online and not worker["telemetry_seen"]: counts["waiting_for_telemetry"] += 1
            items.append({"workerId": worker["worker_id"], "gpuName": worker["gpu_name"], "zone": worker["zone"], "state": "offline" if not online else "waiting_for_telemetry" if not worker["telemetry_seen"] else "online", "lastSeenSecondsAgo": age, "latencyMs": worker["latency_ms"], "bandwidthMbps": worker["bandwidth_mbps"], "models": json.loads(worker["models_json"]), "tasks": json.loads(worker["tasks_json"]), "gpus": gpu_items})
        # Energy Core is a live compute-capacity snapshot, not an electrical
        # energy source. Only fresh, authenticated GPU telemetry contributes.
        gpu_rows = [gpu for worker in items if worker["state"] != "offline"
                    for gpu in worker["gpus"]]
        online_gpu_rows = [gpu for worker in items if worker["state"] == "online"
                           for gpu in worker["gpus"]]
        zones = {"terrestrial": 0, "orbital": 0}
        for worker in items:
            if worker["state"] == "online":
                zones[worker["zone"]] = zones.get(worker["zone"], 0) + 1
        energy_core = {
            "mode": ("offline" if not items else
                     "generating" if counts["busy"] else
                     "ready" if counts["ready"] else
                     "standby"),
            "onlineNodes": counts["online"],
            "totalNodes": len(items),
            "gpuUnits": len(gpu_rows),
            "readyUnits": counts["ready"],
            "busyUnits": counts["busy"],
            "coolingUnits": sum(1 for gpu in gpu_rows if gpu["state"] == "cooling"),
            "offlineUnits": sum(1 for gpu in gpu_rows if gpu["state"] == "offline"),
            "waitingTelemetryNodes": counts["waiting_for_telemetry"],
            "activeJobs": sum(gpu["activeJobs"] for gpu in gpu_rows),
            "freeVramGiB": round(sum((gpu["freeVramGiB"] or 0) for gpu in online_gpu_rows), 2),
            "measuredPowerW": round(sum((gpu["powerW"] or 0) for gpu in online_gpu_rows), 1),
            "zones": zones,
            "telemetryFresh": bool(online_gpu_rows),
        }
        return {"generatedAt": now, "counts": counts, "energyCore": energy_core, "workers": items}
    def enqueue_batch(self, *, job_id: str, tasks: list[dict]):
        """Atomically fan out one project into bounded, independently schedulable tasks."""
        if not isinstance(job_id, str) or not 1 <= len(job_id) <= 128:
            raise ValueError("Invalid job id.")
        if not isinstance(tasks, list) or not 1 <= len(tasks) <= 24:
            raise ValueError("A batch must contain between 1 and 24 tasks.")
        prepared = []
        now = self._clock()
        for item in tasks:
            if not isinstance(item, dict) or set(item) - {
                "taskType", "model", "inputRef", "inputDigest",
                "requiredVramGiB", "networkPolicy",
            }:
                raise ValueError("Invalid batch task shape.")
            task_type = item.get("taskType")
            model = item.get("model")
            input_ref = item.get("inputRef")
            input_digest = item.get("inputDigest")
            required_vram = item.get("requiredVramGiB", 0)
            network_policy = item.get("networkPolicy", "any")
            if task_type not in TASK_TYPES or not isinstance(model, str) or not 1 <= len(model) <= 120:
                raise ValueError("Unsupported task or model.")
            if not isinstance(input_ref, str) or not 1 <= len(input_ref) <= MAX_INPUT_REF or "://" in input_ref:
                raise ValueError("Input must be an opaque object reference, not a URL.")
            if not isinstance(input_digest, str) or not SHA256_RE.fullmatch(input_digest):
                raise ValueError("Input SHA-256 digest required.")
            if isinstance(required_vram, bool) or not isinstance(required_vram, (int, float)) or not 0 <= required_vram <= 4096:
                raise ValueError("Invalid VRAM requirement.")
            if network_policy not in POLICIES:
                raise ValueError("Invalid network policy.")
            prepared.append((str(uuid.uuid4()), job_id, task_type, model, input_ref,
                             input_digest, float(required_vram), network_policy, now, now))
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            pending = db.execute(
                "SELECT COUNT(*) FROM tasks WHERE status IN ('queued','leased')"
            ).fetchone()[0]
            if pending + len(prepared) > MAX_TASKS:
                raise CoordinatorError("Task queue capacity reached.")
            db.executemany("""INSERT INTO tasks
                (task_id,job_id,task_type,model,input_ref,input_digest,required_vram,
                 network_policy,status,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?, 'queued',?,?)""", prepared)
        return [row[0] for row in prepared]

    def enqueue(self, *, job_id: str, task_type: str, model: str,
                input_ref: str, input_digest: str, required_vram_gib: float = 0,
                network_policy: str = "any"):
        if not isinstance(job_id, str) or not 1 <= len(job_id) <= 128:
            raise ValueError("Invalid job id.")
        if task_type not in TASK_TYPES or not isinstance(model, str) or not 1 <= len(model) <= 120:
            raise ValueError("Unsupported task or model.")
        if not isinstance(input_ref, str) or not 1 <= len(input_ref) <= MAX_INPUT_REF or "://" in input_ref:
            raise ValueError("Input must be an opaque object reference, not a URL.")
        if not isinstance(input_digest, str) or not SHA256_RE.fullmatch(input_digest):
            raise ValueError("Input SHA-256 digest required.")
        if isinstance(required_vram_gib, bool) or not isinstance(required_vram_gib, (int, float)) or not 0 <= required_vram_gib <= 4096:
            raise ValueError("Invalid VRAM requirement.")
        if network_policy not in POLICIES:
            raise ValueError("Invalid network policy.")
        task_id, now = str(uuid.uuid4()), self._clock()
        with self._connect() as db:
            if db.execute("SELECT COUNT(*) FROM tasks WHERE status IN ('queued','leased')").fetchone()[0] >= MAX_TASKS:
                raise CoordinatorError("Task queue capacity reached.")
            db.execute("""INSERT INTO tasks
                (task_id,job_id,task_type,model,input_ref,input_digest,required_vram,
                 network_policy,status,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?, 'queued',?,?)""",
                (task_id, job_id, task_type, model, input_ref, input_digest,
                 float(required_vram_gib), network_policy, now, now))
        return task_id

    def lease(self, worker_id: str, token: str):
        now = self._clock()
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            worker = self._worker(db, worker_id, token)
            self._reap_expired_leases(db, now)
            if now - worker["last_seen"] > MAX_HEARTBEAT_AGE_SECONDS:
                return None
            # Never schedule a node until a fresh, valid local GPU sample exists.
            if not worker["telemetry_seen"]:
                return None
            models, tasks = set(json.loads(worker["models_json"])), set(json.loads(worker["tasks_json"]))
            try:
                devices = json.loads(worker["gpu_devices_json"] or "[]")
            except (TypeError, json.JSONDecodeError):
                devices = []
            if not devices and worker["telemetry_seen"]:
                devices = [{"gpuIndex": worker["gpu_index"], "gpuUtilization": worker["gpu_utilization"],
                            "freeVramGiB": worker["free_vram_gib"], "temperatureC": worker["temperature_c"],
                            "powerW": worker["power_w"]}]
            active = db.execute("""SELECT gpu_index FROM tasks
                WHERE worker_id=? AND status='leased' AND lease_until>?""", (worker_id, now)).fetchall()
            reserved = {row["gpu_index"] for row in active}
            if None in reserved:
                return None  # Legacy active leases without a device index reserve the whole worker.
            try:
                thermal_lockouts = set(json.loads(worker["gpu_thermal_lockout_json"] or "[]"))
            except (TypeError, json.JSONDecodeError):
                thermal_lockouts = set()
            available_devices = [d for d in devices if d.get("gpuIndex") not in reserved
                and d.get("gpuIndex") not in thermal_lockouts
                and d.get("gpuUtilization", 100) < 95 and d.get("temperatureC", 120) < 85
                and d.get("freeVramGiB", 0) > 0]
            if not available_devices:
                return None
            # Scan the bounded queue for work this worker can actually execute.
            # A fixed LIMIT before capability filtering can starve a compatible
            # task behind many older tasks for other models or task types.
            model_marks = ",".join("?" for _ in models)
            task_marks = ",".join("?" for _ in tasks)
            rows = db.execute(
                "SELECT * FROM tasks WHERE status='queued' "
                "AND model IN (" + model_marks + ") "
                "AND task_type IN (" + task_marks + ") ORDER BY created_at",
                tuple(sorted(models)) + tuple(sorted(tasks)),
            ).fetchall()
            for task in rows:
                if task["model"] not in models or task["task_type"] not in tasks:
                    continue
                # The real Wan video operation requires an exact, validated
                # capability declaration. Legacy workers remain compatible for
                # generic tasks but cannot overclaim the CUDA-only model.
                if task["model"] == "Wan2.1-T2V-1.3B" and task["task_type"] == "video_shot":
                    try:
                        capability = validate_capabilities(json.loads(worker["capabilities_json"] or "{}"))
                    except (CapabilityContractError, TypeError, json.JSONDecodeError):
                        continue
                    if not supports_operation(capability, "video.shot.generate.wan21.t2v.1_3b"):
                        continue
                suitable = [d for d in available_devices if d.get("freeVramGiB", 0) >= task["required_vram"]]
                if not suitable:
                    continue
                # Best-fit placement preserves high-memory GPUs for larger jobs.
                suitable.sort(key=lambda d: (
                    d["freeVramGiB"] - task["required_vram"],
                    d["gpuUtilization"],
                    d["temperatureC"],
                ))
                # Orbital links are reserved for delay-tolerant work. Terrestrial
                # workers may also execute delay-tolerant tasks when they are idle.
                if worker["zone"] == "orbital" and task["network_policy"] != "delay_tolerant":
                    continue
                if task["network_policy"] == "low_latency" and worker["latency_ms"] > 150:
                    continue
                if task["attempts"] >= 3:
                    db.execute("UPDATE tasks SET status='failed',error='Retry limit reached',updated_at=? WHERE task_id=?",
                               (now, task["task_id"]))
                    continue
                selected = suitable[0]
                selected_index = selected["gpuIndex"]
                db.execute("""UPDATE tasks SET status='leased',worker_id=?,gpu_index=?,attempts=attempts+1,
                    lease_until=?,updated_at=? WHERE task_id=? AND status='queued'""",
                    (worker_id, selected_index, now + self.lease_seconds, now, task["task_id"]))
                return {"taskId": task["task_id"], "jobId": task["job_id"],
                        "type": task["task_type"], "model": task["model"],
                        "inputRef": task["input_ref"], "inputSha256": task["input_digest"],
                        "attempt": task["attempts"] + 1, "leaseUntil": now + self.lease_seconds,
                        "gpuIndex": selected_index}
        return None

    @staticmethod
    def _reap_expired_leases(db, now: float):
        """Return expired work to the queue, or fail it after the retry limit."""
        db.execute("""UPDATE tasks
            SET status=CASE WHEN attempts < 3 THEN 'queued' ELSE 'failed' END,
                worker_id=NULL, gpu_index=NULL, lease_until=0,
                error=CASE WHEN attempts < 3 THEN 'Worker lease expired' ELSE 'Lease expired; retry limit reached' END,
                updated_at=?
            WHERE status='leased' AND lease_until<=?""", (now, now))

    def reap_expired_leases(self):
        """Public maintenance hook; safe to call periodically from the coordinator."""
        now = self._clock()
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            before = db.total_changes
            self._reap_expired_leases(db, now)
            return db.total_changes - before

    def renew_lease(self, worker_id: str, token: str, task_id: str):
        """Extend only this authenticated worker's still-live lease."""
        now = self._clock()
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self._worker(db, worker_id, token)
            row = db.execute("""SELECT lease_until FROM tasks
                WHERE task_id=? AND worker_id=? AND status='leased'""",
                (task_id, worker_id)).fetchone()
            if not row or row["lease_until"] <= now:
                return None
            new_expiry = now + self.lease_seconds
            db.execute("""UPDATE tasks SET lease_until=?,updated_at=?
                WHERE task_id=? AND worker_id=? AND status='leased'""",
                (new_expiry, now, task_id, worker_id))
            return new_expiry

    def fail(self, worker_id: str, token: str, task_id: str, reason: str):
        with self._connect() as db:
            self._worker(db, worker_id, token)
            row = db.execute("SELECT * FROM tasks WHERE task_id=? AND worker_id=? AND status='leased'",
                             (task_id, worker_id)).fetchone()
            if not row:
                return False
            status = "queued" if row["attempts"] < 3 else "failed"
            db.execute("""UPDATE tasks SET status=?,worker_id=NULL,gpu_index=NULL,lease_until=0,error=?,updated_at=?
                          WHERE task_id=?""",
                       (status, str(reason)[:300], self._clock(), task_id))
        return True

    def accept_result(self, worker_id: str, token: str, task_id: str,
                      claimed_digest: str, content: bytes):
        if not isinstance(content, bytes) or not 0 < len(content) <= MAX_RESULT_BYTES:
            raise ValueError("Result size is invalid.")
        actual = hashlib.sha256(content).hexdigest()
        if not isinstance(claimed_digest, str) or not secrets.compare_digest(actual, claimed_digest):
            raise ValueError("Result digest does not match uploaded bytes.")
        if not content.startswith(b"\\x00\\x00\\x00") and b"ftyp" not in content[:32]:
            raise ValueError("Result is not a recognizable MP4 container.")
        with self._connect() as db:
            self._worker(db, worker_id, token)
            task = db.execute("SELECT * FROM tasks WHERE task_id=? AND worker_id=? AND status='leased'",
                              (task_id, worker_id)).fetchone()
            if not task or task["lease_until"] < self._clock():
                raise PermissionError("Task lease is missing or expired.")
            filename = f"{task_id}.mp4"
            destination = (self.output_dir / filename).resolve()
            if destination.parent != self.output_dir:
                raise ValueError("Invalid output path.")
            temporary = self.output_dir / f".{task_id}.{secrets.token_hex(8)}.tmp"
            try:
                with open(temporary, "xb") as handle:
                    handle.write(content)
                    handle.flush()
                    os.fsync(handle.fileno())
                os.replace(temporary, destination)
            finally:
                temporary.unlink(missing_ok=True)
            db.execute("""UPDATE tasks SET status='awaiting_moderation',result_digest=?,
                result_path=?,updated_at=? WHERE task_id=?""",
                (actual, str(destination), self._clock(), task_id))
        return {"taskId": task_id, "status": "awaiting_moderation",
                "sha256": actual, "bytes": len(content)}

    def approve_moderated_result(self, task_id: str, *, scanner_passed: bool):
        """Only a trusted server-side media scanner may call this method."""
        with self._connect() as db:
            task = db.execute("SELECT * FROM tasks WHERE task_id=? AND status='awaiting_moderation'",
                              (task_id,)).fetchone()
            if not task:
                raise CoordinatorError("No result is awaiting moderation.")
            path = Path(task["result_path"]).resolve()
            if path.parent != self.output_dir or not path.is_file():
                raise CoordinatorError("Result artifact is missing or outside output storage.")
            data_digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if not secrets.compare_digest(data_digest, task["result_digest"]):
                path.unlink(missing_ok=True)
                db.execute("UPDATE tasks SET status='rejected',result_path=NULL,error='Artifact integrity check failed',updated_at=? WHERE task_id=?",
                           (self._clock(), task_id))
                raise CoordinatorError("Artifact integrity check failed.")
            if scanner_passed is not True:
                path.unlink(missing_ok=True)
                db.execute("UPDATE tasks SET status='rejected',result_path=NULL,error='Safety scan failed',updated_at=? WHERE task_id=?",
                           (self._clock(), task_id))
                return False
            db.execute("UPDATE tasks SET status='complete',updated_at=? WHERE task_id=?",
                       (self._clock(), task_id))
        return True

    def job_status(self, job_id: str):
        """Return a sanitized roll-up for one fan-out project; never expose local paths."""
        if not isinstance(job_id, str) or not 1 <= len(job_id) <= 128:
            raise ValueError("Invalid job id.")
        with self._connect() as db:
            rows = db.execute(
                """SELECT task_id,task_type,model,status,attempts,result_digest,error,created_at,updated_at
                   FROM tasks WHERE job_id=? ORDER BY created_at,task_id""",
                (job_id,),
            ).fetchall()
        if not rows:
            return None
        counts = {}
        for row in rows:
            counts[row["status"]] = counts.get(row["status"], 0) + 1
        total = len(rows)
        complete = counts.get("complete", 0)
        failed = counts.get("failed", 0) + counts.get("rejected", 0)
        active = counts.get("leased", 0) + counts.get("awaiting_moderation", 0)
        queued = counts.get("queued", 0)
        status = ("complete" if complete == total else
                  "failed" if failed and complete + failed == total else
                  "running" if active or complete else "queued")
        return {
            "jobId": job_id, "status": status, "totalTasks": total,
            "completedTasks": complete, "failedTasks": failed,
            "activeTasks": active, "queuedTasks": queued,
            "progressPercent": int((complete / total) * 100),
            "tasks": [{
                "taskId": row["task_id"], "taskType": row["task_type"],
                "model": row["model"], "status": row["status"],
                "attempts": row["attempts"], "resultSha256": row["result_digest"],
                "error": row["error"], "updatedAt": row["updated_at"],
            } for row in rows],
        }

    def task_status(self, task_id: str):
        with self._connect() as db:
            row = db.execute("""SELECT task_id,job_id,status,attempts,result_digest,error
                                FROM tasks WHERE task_id=?""", (task_id,)).fetchone()
            return dict(row) if row else None

    def revoke_worker(self, worker_id: str):
        with self._connect() as db:
            changed = db.execute("UPDATE workers SET enabled=0 WHERE worker_id=?",
                                 (worker_id,)).rowcount
            db.execute("""UPDATE tasks SET status='queued',worker_id=NULL,gpu_index=NULL,lease_until=0,updated_at=?
                          WHERE worker_id=? AND status='leased'""", (self._clock(), worker_id))
        return bool(changed)
