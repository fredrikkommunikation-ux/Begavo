"""Private HTTP adapter for BEGAVO's permissioned GPU coordinator.

Bind to loopback and put an authenticated HTTPS reverse proxy in front.
No CORS, browser access, remote shell, arbitrary URLs, or executable payloads.
"""
from __future__ import annotations

import json
import os
import re
import secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from durable_coordinator import DurableCoordinator

MAX_JSON_BYTES = 64 * 1024
MAX_UPLOAD_BYTES = 512 * 1024 * 1024
TASK_ID_RE = re.compile(r"^[a-f0-9-]{36}$")


def make_handler(coordinator: DurableCoordinator):
    class Handler(BaseHTTPRequestHandler):
        server_version = "BEGAVO-GPU-Coordinator/0.1"

        def log_message(self, fmt, *args):
            return

        def _send(self, status: int, value):
            raw = json.dumps(value, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(raw)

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
            self._send(404, {"error": "Not found."})

        def do_OPTIONS(self):
            self._send(405, {"error": "Method not allowed."})

        def do_POST(self):
            path = urlparse(self.path).path
            try:
                if path == "/v1/gpu/enroll":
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
                    )
                    self._send(201, {**result, "workerToken": token})
                    return

                worker_id, token = self._identity()
                if path == "/v1/gpu/heartbeat":
                    data = self._json()
                    coordinator.heartbeat(worker_id, token,
                        latency_ms=data.get("latencyMs"),
                        bandwidth_mbps=data.get("bandwidthMbps"))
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
                    failed = coordinator.fail(worker_id, token, task_id, str(data.get("reason", "Worker failed")))
                    self._send(200 if failed else 409, {"accepted": failed})
                    return
                if action == "result":
                    try:
                        size = int(self.headers.get("Content-Length", "0"))
                    except ValueError:
                        raise ValueError("Invalid content length.")
                    if size < 1 or size > MAX_UPLOAD_BYTES:
                        raise ValueError("Invalid result size.")
                    digest = self.headers.get("X-Content-SHA256", "")
                    content = self.rfile.read(size)
                    if len(content) != size:
                        raise ValueError("Incomplete result upload.")
                    result = coordinator.accept_result(worker_id, token, task_id, digest, content)
                    self._send(202, result)
                    return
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
    server = ThreadingHTTPServer((host, port), make_handler(coordinator))
    print(f"BEGAVO private GPU coordinator listening on {host}:{port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
