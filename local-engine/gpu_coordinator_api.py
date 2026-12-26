"""Private, bounded HTTP adapter for BEGAVO's permissioned GPU coordinator.

Bind to loopback and put an authenticated HTTPS reverse proxy with edge rate
limiting in front. Local limits are a second safety layer, not a substitute
for globally shared edge limits.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import threading
import time
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from durable_coordinator import DurableCoordinator

MAX_JSON_BYTES = 64 * 1024
MAX_UPLOAD_BYTES = 512 * 1024 * 1024
TASK_ID_RE = re.compile(r"^[a-f0-9-]{36}$")


class SlidingWindowLimiter:
    """Small process-local limiter. Edge proxy must enforce global limits."""
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.events = defaultdict(deque)
        self.lock = threading.Lock()

    def allow(self, key: str, limit: int, window_seconds: int = 60) -> bool:
        now = self.clock()
        cutoff = now - window_seconds
        with self.lock:
            events = self.events[key]
            while events and events[0] <= cutoff:
                events.popleft()
            if len(events) >= limit:
                return False
            events.append(now)
            if len(self.events) > 4096:
                stale = [item for item, queue in self.events.items()
                         if not queue or queue[-1] <= cutoff]
                for item in stale[:1024]:
                    self.events.pop(item, None)
            return True


class BoundedThreadingHTTPServer(ThreadingHTTPServer):
    """Bound active request threads and the pending socket backlog."""
    daemon_threads = True
    request_queue_size = 32

    def __init__(self, address, handler, max_concurrent=16):
        self._request_slots = threading.BoundedSemaphore(max_concurrent)
        super().__init__(address, handler)

    def process_request(self, request, client_address):
        if not self._request_slots.acquire(blocking=False):
            try:
                request.sendall(
                    b"HTTP/1.1 503 Service Unavailable\\r\\n"
                    b"Retry-After: 5\\r\\nConnection: close\\r\\n"
                    b"Content-Length: 0\\r\\n\\r\\n"
                )
            finally:
                self.close_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self._request_slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self._request_slots.release()


def make_handler(coordinator: DurableCoordinator, limiter=None, admin_token=None, scanner=None):
    limiter = limiter or SlidingWindowLimiter()
    if scanner is None:
        # Reuse the same fail-closed per-frame scanner as the local video engine.
        from server import scan_every_frame
        scanner = scan_every_frame
    upload_slots = threading.BoundedSemaphore(2)

    class Handler(BaseHTTPRequestHandler):
        server_version = "BEGAVO-GPU-Coordinator/0.2"

        def setup(self):
            super().setup()
            # Prevent slow clients from occupying a bounded request thread forever.
            self.connection.settimeout(30)

        def log_message(self, fmt, *args):
            return

        def _send(self, status: int, value, retry_after=None):
            raw = json.dumps(value, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            if retry_after is not None:
                self.send_header("Retry-After", str(retry_after))
            self.end_headers()
            self.wfile.write(raw)

        def _limited(self, key, limit):
            if limiter.allow(key, limit, 60):
                return False
            self._send(429, {"error": "Rate limit reached. Try again shortly."}, retry_after=60)
            return True

        def _json(self):
            try:
                size = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                raise ValueError("Invalid content length.")
            if size < 2 or size > MAX_JSON_BYTES:
                raise ValueError("Invalid request size.")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("JSON object required.")
            return data

        def _identity(self):
            worker_id = self.headers.get("X-BEGAVO-Worker", "")
            authorization = self.headers.get("Authorization", "")
            if not TASK_ID_RE.fullmatch(worker_id) or not authorization.startswith("Bearer "):
                raise PermissionError("Worker authentication required.")
            token = authorization[7:].strip()
            if not token or len(token) > 256:
                raise PermissionError("Worker authentication required.")
            return worker_id, token

        def do_GET(self):
            path = urlparse(self.path).path
            if path in {"/", "/energy-core"}:
                from pathlib import Path
                dashboard = Path(__file__).with_name("energy_core_dashboard.html")
                try:
                    page = dashboard.read_bytes()
                except OSError:
                    self._send(503, {"error": "Energy Core dashboard unavailable."})
                    return
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(page)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
                self.end_headers()
                self.wfile.write(page)
                return
            job_match = re.fullmatch(r"/v1/admin/jobs/([A-Za-z0-9._-]{1,128})", path)
            if job_match and admin_token:
                if self._limited("admin:job-status", 60):
                    return
                authorization = self.headers.get("Authorization", "")
                supplied = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
                if not supplied or not secrets.compare_digest(supplied, admin_token):
                    self._send(403, {"error": "Administrator authentication required."})
                    return
                status = coordinator.job_status(job_match.group(1))
                if status is None:
                    self._send(404, {"error": "Job not found."})
                    return
                self._send(200, status)
                return
            if path != "/v1/admin/gpu/fleet" or not admin_token:
                self._send(404, {"error": "Not found."})
                return
            if self._limited("admin:fleet", 30):
                return
            authorization = self.headers.get("Authorization", "")
            supplied = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
            if not supplied or not secrets.compare_digest(supplied, admin_token):
                self._send(403, {"error": "Administrator authentication required."})
                return
            self._send(200, coordinator.fleet_status())

        def do_OPTIONS(self):
            self._send(405, {"error": "Method not allowed."})

        def do_POST(self):
            path = urlparse(self.path).path
            try:
                if path == "/v1/admin/jobs":
                    if not admin_token:
                        self._send(404, {"error": "Not found."})
                        return
                    if self._limited("admin:jobs", 12):
                        return
                    authorization = self.headers.get("Authorization", "")
                    supplied = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
                    if not supplied or not secrets.compare_digest(supplied, admin_token):
                        self._send(403, {"error": "Administrator authentication required."})
                        return
                    data = self._json()
                    task_ids = coordinator.enqueue_batch(
                        job_id=data.get("jobId"), tasks=data.get("tasks"))
                    self._send(202, {"jobId": data.get("jobId"), "queued": len(task_ids),
                                     "taskIds": task_ids})
                    return

                if path == "/v1/gpu/enroll":
                    # Enrollment secret is required as well; this limits brute-force attempts.
                    if self._limited("enroll:" + self.client_address[0], 5):
                        return
                    data = self._json()
                    result, token = coordinator.enroll(
                        supplied_secret=data.get("enrollmentSecret", ""),
                        operator_consent=data.get("operatorConsent") is True,
                        gpu_name=data.get("gpuName", ""),
                        vram_gib=data.get("vramGiB", 0),
                        models=data.get("models", []),
                        tasks=data.get("tasks", []),
                        zone=data.get("zone", "terrestrial"),
                        latency_ms=data.get("latencyMs", 100),
                        bandwidth_mbps=data.get("bandwidthMbps", 100),
                        capabilities=data.get("capabilities"),
                    )
                    self._send(201, {**result, "workerToken": token})
                    return

                worker_id, token = self._identity()
                if self._limited("worker:" + hashlib.sha256(token.encode("utf-8")).hexdigest(), 90):
                    return

                if path == "/v1/gpu/capabilities":
                    data = self._json()
                    capabilities = coordinator.update_capabilities(worker_id, token, data)
                    self._send(200, {"capabilities": capabilities})
                    return

                if path == "/v1/gpu/heartbeat":
                    data = self._json()
                    coordinator.heartbeat(worker_id, token,
                        latency_ms=data.get("latencyMs"),
                        bandwidth_mbps=data.get("bandwidthMbps"),
                        gpu_utilization=data.get("gpuUtilization"),
                        free_vram_gib=data.get("freeVramGiB"),
                        temperature_c=data.get("temperatureC"),
                        power_w=data.get("powerW"),
                        telemetry_available=data.get("gpuTelemetryAvailable"),
                        gpu_index=data.get("gpuIndex"),
                        gpu_devices=data.get("gpuDevices"))
                    self._send(200, {"ok": True})
                    return

                if path == "/v1/gpu/lease":
                    task = coordinator.lease(worker_id, token)
                    self._send(200, {"task": task})
                    return

                match = re.fullmatch(r"/v1/gpu/tasks/([a-f0-9-]{36})/(renew|fail|result)", path)
                if not match:
                    self._send(404, {"error": "Not found."})
                    return
                task_id, action = match.groups()
                if action == "renew":
                    renewed = coordinator.renew_lease(worker_id, token, task_id)
                    self._send(200 if renewed else 409, {"leaseUntil": renewed})
                    return
                if action == "fail":
                    data = self._json()
                    failed = coordinator.fail(worker_id, token, task_id,
                                              str(data.get("reason", "Worker failed")))
                    self._send(200 if failed else 409, {"accepted": failed})
                    return
                if action == "result":
                    try:
                        size = int(self.headers.get("Content-Length", "0"))
                    except ValueError:
                        raise ValueError("Invalid content length.")
                    if size < 1 or size > MAX_UPLOAD_BYTES:
                        raise ValueError("Invalid result size.")
                    if not upload_slots.acquire(blocking=False):
                        self._send(503, {"error": "Upload capacity is busy. Retry shortly."}, retry_after=10)
                        return
                    try:
                        digest = self.headers.get("X-Content-SHA256", "")
                        content = self.rfile.read(size)
                        if len(content) != size:
                            raise ValueError("Incomplete result upload.")
                        result = coordinator.accept_result(worker_id, token, task_id, digest, content)
                        artifact = coordinator.output_dir / (task_id + ".mp4")
                        try:
                            scanner_passed, detail = scanner(artifact, os.environ.get("FFMPEG_PATH", "ffmpeg"))
                            approved = coordinator.approve_moderated_result(
                                task_id, scanner_passed=(scanner_passed is True)
                            )
                        except Exception:
                            # Scanner errors are never interpreted as approval.
                            coordinator.approve_moderated_result(task_id, scanner_passed=False)
                            approved, detail = False, "Safety scanner failed; artifact rejected."
                        self._send(202, {
                            **result,
                            "status": "complete" if approved else "rejected",
                            "safetyDetail": str(detail)[:200],
                        })
                        return
                    finally:
                        upload_slots.release()
            except PermissionError as exc:
                self._send(403, {"error": str(exc)[:200]})
            except (ValueError, TypeError, KeyError) as exc:
                self._send(400, {"error": str(exc)[:200]})
            except Exception:
                self._send(500, {"error": "Coordinator operation failed."})

    return Handler


def main():
    database = os.environ.get("BEGAVO_GPU_DB", "gpu-coordinator.sqlite3")
    output_dir = os.environ.get("BEGAVO_GPU_OUTPUT_DIR", "gpu-results")
    enrollment_secret = os.environ.get("BEGAVO_GPU_ENROLLMENT_SECRET", "")
    if len(enrollment_secret) < 32:
        raise SystemExit("BEGAVO_GPU_ENROLLMENT_SECRET must contain at least 32 characters.")
    host = os.environ.get("BEGAVO_GPU_BIND_HOST", "127.0.0.1")
    if host not in {"127.0.0.1", "::1", "localhost"}:
        raise SystemExit("Bind to loopback only; expose through a private authenticated HTTPS reverse proxy.")
    port = int(os.environ.get("BEGAVO_GPU_PORT", "8766"))
    coordinator = DurableCoordinator(database, enrollment_secret=enrollment_secret, output_dir=output_dir)
    admin_token = os.environ.get("BEGAVO_GPU_ADMIN_TOKEN", "")
    if admin_token and len(admin_token) < 32:
        raise SystemExit("BEGAVO_GPU_ADMIN_TOKEN must contain at least 32 characters when configured.")
    server = BoundedThreadingHTTPServer((host, port), make_handler(coordinator, admin_token=admin_token), max_concurrent=16)
    print(f"BEGAVO private GPU coordinator listening on {host}:{port} (max 16 concurrent requests)")
    server.serve_forever()


if __name__ == "__main__":
    main()
