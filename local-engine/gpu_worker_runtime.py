"""Opt-in task execution loop for the BEGAVO volunteer GPU worker.

The loop executes only locally allowlisted adapter tasks. Inputs must already
exist in the operator-managed manifest directory. The coordinator cannot send
commands, prompts, URLs, model paths, or shell arguments to this runtime.
"""
from __future__ import annotations

import hashlib
import re
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Callable

from gpu_worker import NoRedirect, WorkerError, _request, validate_base_url
from worker_model_adapter import AdapterError, LocalWanAdapter

MAX_UPLOAD_BYTES = 512 * 1024 * 1024


def sample_nvidia_smi(*, runner=subprocess.run) -> list[dict] | None:
    """Read all visible local NVIDIA GPUs; never probe remote machines."""
    command = [
        "nvidia-smi",
        "--query-gpu=index,utilization.gpu,memory.free,temperature.gpu,power.draw",
        "--format=csv,noheader,nounits",
    ]
    try:
        result = runner(command, capture_output=True, text=True, timeout=3, check=True)
        devices = []
        for line in result.stdout.splitlines():
            if not line.strip():
                continue
            fields = [part.strip() for part in line.split(",")]
            if len(fields) != 5:
                continue
            index = int(fields[0])
            utilization, free_mib, temperature, power = map(float, fields[1:])
            if not (0 <= index <= 255 and 0 <= utilization <= 100
                    and 0 <= free_mib <= 4_194_304 and 0 <= temperature <= 120
                    and 0 <= power <= 10000):
                continue
            devices.append({"gpuIndex": index, "gpuUtilization": utilization,
                "freeVramGiB": round(free_mib / 1024, 3),
                "temperatureC": temperature, "powerW": power})
        return devices or None
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


def upload_result(base_url: str, credentials: dict[str, str], task_id: str,
                  path: str | Path, *, expected_sha256: str,
                  opener=None) -> dict:
    """Upload a bounded local artifact with a verified SHA-256 header."""
    import json
    import re
    import urllib.error
    import urllib.request

    base_url = validate_base_url(base_url)
    if not isinstance(task_id, str) or not re.fullmatch(r"[a-f0-9-]{36}", task_id):
        raise WorkerError("Task identifier is invalid.")
    file_path = Path(path)
    if file_path.is_symlink() or not file_path.is_file():
        raise WorkerError("Result path must be a regular local file.")
    size = file_path.stat().st_size
    if not 0 < size <= MAX_UPLOAD_BYTES:
        raise WorkerError("Result file exceeds the upload size limit.")
    body = file_path.read_bytes()
    actual_digest = hashlib.sha256(body).hexdigest()
    if not isinstance(expected_sha256, str) or actual_digest != expected_sha256:
        raise WorkerError("Local result changed after the model adapter verified it.")
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/octet-stream",
        "Content-Length": str(len(body)),
        "X-Content-SHA256": actual_digest,
        "X-BEGAVO-Worker": credentials["workerId"],
        "Authorization": "Bearer " + credentials["workerToken"],
        "User-Agent": "BEGAVO-GPU-Worker/0.2.0",
    }
    request = urllib.request.Request(
        base_url.rstrip("/") + "/v1/gpu/tasks/" + task_id + "/result",
        data=body, headers=headers, method="POST",
    )
    opener = opener or urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(request, timeout=60) as response:
            value = json.loads(response.read(64 * 1024 + 1).decode("utf-8"))
            if not isinstance(value, dict):
                raise WorkerError("Coordinator returned an invalid upload response.")
            return value
    except urllib.error.HTTPError as exc:
        raise WorkerError("Coordinator rejected result upload (HTTP %d)." % exc.code) from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise WorkerError("Result upload failed; the local artifact was retained.") from None


class WorkerRuntime:
    def __init__(
        self,
        *,
        coordinator: str,
        credentials: dict[str, str],
        adapter: LocalWanAdapter,
        request: Callable = _request,
        uploader: Callable | None = None,
        renew_interval: int = 45,
        sleep: Callable = time.sleep,
        telemetry_sampler: Callable = sample_nvidia_smi,
    ):
        self.coordinator = coordinator.rstrip("/")
        self.credentials = credentials
        self.adapter = adapter
        self.request = request
        self.uploader = uploader
        self.renew_interval = max(10, min(int(renew_interval), 60))
        self.sleep = sleep
        self.telemetry_sampler = telemetry_sampler

    def _post(self, path: str, payload=None):
        return self.request(
            self.coordinator, path, payload=payload,
            worker_id=self.credentials["workerId"],
            token=self.credentials["workerToken"],
        )

    def register_capabilities(self):
        """Advertise Wan support only from this explicitly started local runner."""
        self.adapter._preflight()
        telemetry = self.telemetry_sampler()
        if not telemetry:
            raise WorkerError("No live local NVIDIA GPU telemetry; Wan capability was not advertised.")
        declaration = {
            "version": 1,
            "deviceKind": "gpu",
            "backend": "cuda",
            "operations": ["video.shot.generate.wan21.t2v.1_3b"],
        }
        self._post("/v1/gpu/capabilities", declaration)
        return declaration

    def _send_heartbeat(self, telemetry):
        heartbeat = {"gpuTelemetryAvailable": telemetry is not None}
        if telemetry is not None:
            heartbeat["gpuDevices"] = telemetry
            best = max(telemetry, key=lambda d: (d["freeVramGiB"], -d["gpuUtilization"], -d["temperatureC"]))
            heartbeat.update(best)
        self._post("/v1/gpu/heartbeat", heartbeat)

    def execute_one(self, *, telemetry=None, send_heartbeat=True) -> str:
        if telemetry is None:
            telemetry = self.telemetry_sampler()
        if send_heartbeat:
            self._send_heartbeat(telemetry)
        leased = self._post("/v1/gpu/lease", {})
        task = leased.get("task")
        if task is None:
            return "idle"
        if not isinstance(task, dict) or not isinstance(task.get("taskId"), str) or not re.fullmatch(r"[a-f0-9-]{36}", task["taskId"]):
            raise WorkerError("Coordinator returned an invalid task lease.")
        task_id = task["taskId"]
        stop_renewal = threading.Event()
        renewal_errors: list[Exception] = []

        def renew():
            while not stop_renewal.wait(self.renew_interval):
                try:
                    self._post("/v1/gpu/tasks/" + task_id + "/renew", {})
                except Exception as exc:
                    renewal_errors.append(exc)
                    stop_renewal.set()
                    return

        thread = threading.Thread(target=renew, name="begavo-lease-renewal", daemon=True)
        thread.start()
        result_path = None
        try:
            result = self.adapter.execute(task)
            result_path = Path(result["outputPath"])
            if renewal_errors:
                raise WorkerError("Task lease renewal failed; result will not be uploaded.")
            if self.uploader is None:
                raise WorkerError("No authenticated result uploader is configured.")
            uploaded = self.uploader(
                self.coordinator, self.credentials, task_id, result_path,
                expected_sha256=result["outputSha256"],
            )
            if uploaded.get("status") != "awaiting_moderation":
                raise WorkerError("Coordinator did not accept the result for safety review.")
            return "uploaded"
        except Exception as exc:
            try:
                self._post("/v1/gpu/tasks/" + task_id + "/fail", {
                    "reason": type(exc).__name__ + ": " + str(exc)[:180]
                })
            except Exception:
                pass
            if isinstance(exc, WorkerError):
                raise
            if isinstance(exc, AdapterError):
                raise WorkerError(str(exc)) from None
            raise WorkerError("Task execution failed: " + type(exc).__name__) from None
        finally:
            stop_renewal.set()
            thread.join(timeout=2)
            # Do not delete the result on upload/network failure. The operator
            # may inspect it locally; failed/incomplete output is adapter-cleaned.


def run_task_loop(runtime: WorkerRuntime, *, stop_event: threading.Event,
                  idle_seconds: int = 2, on_status: Callable[[str], None] = print):
    """Keep each approved GPU slot independently fed with work.

    A slow GPU no longer makes faster GPUs wait at a fleet-wide barrier.
    Lease requests share a process-wide gate (one every 1.1 seconds), leaving
    request budget for periodic heartbeats and per-task lease renewals.
    """
    devices = runtime.telemetry_sampler()
    slots = max(1, min(len(devices or []), 16))
    runtime._send_heartbeat(devices)

    gate_lock = threading.Lock()
    next_lease_at = [time.monotonic()]
    poll_spacing = 1.1

    def wait_for_lease_turn():
        while not stop_event.is_set():
            with gate_lock:
                now = time.monotonic()
                delay = max(0.0, next_lease_at[0] - now)
                if delay <= 0:
                    next_lease_at[0] = now + poll_spacing
                    return True
            if stop_event.wait(delay):
                return False
        return False

    def heartbeat_loop():
        while not stop_event.wait(30):
            try:
                runtime._send_heartbeat(runtime.telemetry_sampler())
            except WorkerError as exc:
                on_status("GPU heartbeat paused: " + str(exc))

    def gpu_slot(slot_number: int):
        while not stop_event.is_set():
            if not wait_for_lease_turn():
                return
            try:
                state = runtime.execute_one(telemetry=devices, send_heartbeat=False)
                on_status("GPU slot %d: %s" % (slot_number, state))
            except WorkerError as exc:
                on_status("GPU slot %d paused: %s" % (slot_number, str(exc)))
                if stop_event.wait(max(2, min(int(idle_seconds), 10))):
                    return

    heartbeat = threading.Thread(target=heartbeat_loop, name="begavo-gpu-heartbeat", daemon=True)
    heartbeat.start()
    try:
        with ThreadPoolExecutor(max_workers=slots, thread_name_prefix="begavo-gpu-slot") as pool:
            futures = [pool.submit(gpu_slot, index) for index in range(slots)]
            for future in as_completed(futures):
                try:
                    future.result()
                except Exception as exc:
                    on_status("GPU slot stopped safely: " + type(exc).__name__)
    finally:
        stop_event.set()
        heartbeat.join(timeout=2)
