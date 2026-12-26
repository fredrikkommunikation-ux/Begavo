"""Opt-in BEGAVO GPU worker connection client.

This first client enrolls a volunteer machine and sends authenticated heartbeats.
It deliberately does NOT lease tasks or execute server-provided code. A local,
reviewed model adapter and scoped input delivery must exist before execution is
enabled in a later version.
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import signal
import stat
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

CLIENT_VERSION = "0.1.0"
DEFAULT_TIMEOUT = 15


class WorkerError(RuntimeError):
    """Safe, user-displayable worker error."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise WorkerError("Coordinator redirected the request; refusing to follow it.")


def validate_base_url(value: str) -> str:
    parsed = urllib.parse.urlsplit(value)
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise WorkerError("Coordinator URL must not contain credentials, query, or fragment.")
    if parsed.scheme != "https":
        if not (parsed.scheme == "http" and parsed.hostname in {"127.0.0.1", "::1", "localhost"}):
            raise WorkerError("Coordinator must use HTTPS. HTTP is allowed only for loopback testing.")
    if not parsed.hostname:
        raise WorkerError("Coordinator URL is missing a hostname.")
    if parsed.path not in {"", "/"}:
        raise WorkerError("Coordinator URL must be an origin, without a path.")
    return value.rstrip("/")


def _request(base_url: str, path: str, *, payload: dict[str, Any] | None = None,
             worker_id: str | None = None, token: str | None = None,
             timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    base = validate_base_url(base_url)
    body = None if payload is None else json.dumps(payload, separators=(",", ":")).encode("utf-8")
    headers = {"Accept": "application/json", "User-Agent": f"BEGAVO-GPU-Worker/{CLIENT_VERSION}"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if worker_id and token:
        headers["X-BEGAVO-Worker"] = worker_id
        headers["Authorization"] = "Bearer " + token
    request = urllib.request.Request(base + path, data=body, headers=headers, method="POST")
    opener = urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(request, timeout=timeout) as response:
            raw = response.read(64 * 1024 + 1)
            if len(raw) > 64 * 1024:
                raise WorkerError("Coordinator response exceeded the size limit.")
            result = json.loads(raw.decode("utf-8"))
            if not isinstance(result, dict):
                raise WorkerError("Coordinator returned an invalid response.")
            return result
    except urllib.error.HTTPError as exc:
        # Never include response headers or request credentials in error output.
        try:
            detail = json.loads(exc.read(4096).decode("utf-8"))
            message = detail.get("error", "Coordinator rejected the request.") if isinstance(detail, dict) else "Coordinator rejected the request."
        except Exception:
            message = "Coordinator rejected the request (HTTP %d)." % exc.code
        raise WorkerError(str(message)[:200]) from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise WorkerError("Could not reach the coordinator: " + type(exc).__name__) from None
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise WorkerError("Coordinator returned invalid JSON.") from None


def save_credentials(path: str | Path, credentials: dict[str, str]) -> Path:
    target = Path(path).expanduser()
    target.parent.mkdir(parents=True, exist_ok=True)
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
    if hasattr(os, "O_NOFOLLOW"):
        flags |= os.O_NOFOLLOW
    try:
        fd = os.open(str(target), flags, 0o600)
    except FileExistsError:
        raise WorkerError("Credential file already exists; refusing to overwrite it.") from None
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(credentials, handle)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        try:
            os.chmod(target, 0o600)
        except OSError:
            pass
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return target


def load_credentials(path: str | Path) -> dict[str, str]:
    target = Path(path).expanduser()
    try:
        if target.is_symlink() or not target.is_file():
            raise WorkerError("Credential path must be a regular, non-symlink file.")
        mode = stat.S_IMODE(target.stat().st_mode)
        if os.name == "posix" and mode & 0o077:
            raise WorkerError("Credential file is readable by other users; set permissions to 600.")
        value = json.loads(target.read_text(encoding="utf-8"))
    except WorkerError:
        raise
    except (OSError, json.JSONDecodeError):
        raise WorkerError("Could not read the worker credential file.") from None
    if not isinstance(value, dict) or not all(
        isinstance(value.get(key), str) and value[key] for key in ("workerId", "workerToken")
    ):
        raise WorkerError("Credential file is incomplete.")
    return {"workerId": value["workerId"], "workerToken": value["workerToken"]}


def enroll(args: argparse.Namespace) -> Path:
    secret = os.environ.get(args.enrollment_secret_env, "")
    if len(secret) < 32:
        raise WorkerError(f"Set {args.enrollment_secret_env} to the coordinator enrollment secret (at least 32 characters).")
    result = _request(args.coordinator, "/v1/gpu/enroll", payload={
        "enrollmentSecret": secret,
        "operatorConsent": True,
        "gpuName": args.gpu_name,
        "vramGiB": args.vram_gib,
        "models": args.model,
        "tasks": args.task,
        "zone": "terrestrial",
    })
    if not result.get("workerId") or not result.get("workerToken"):
        raise WorkerError("Coordinator enrollment response is incomplete.")
    path = save_credentials(args.token_file, {
        "workerId": result["workerId"],
        "workerToken": result["workerToken"],
    })
    print("BEGAVO GPU worker enrolled. Credentials saved locally with restricted permissions.")
    print("Worker ID:", result["workerId"])
    print("Credential file:", path)
    print("No tasks are executed by this client version.")
    return path


def heartbeat_once(base_url: str, credentials: dict[str, str]) -> None:
    _request(base_url, "/v1/gpu/heartbeat", payload={}, worker_id=credentials["workerId"],
             token=credentials["workerToken"])
    print("BEGAVO coordinator connection: OK")


def run_worker(args: argparse.Namespace) -> None:
    credentials = load_credentials(args.token_file)
    stop = False

    def request_stop(_signum, _frame):
        nonlocal stop
        stop = True

    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, request_stop)

    while not stop:
        try:
            heartbeat_once(args.coordinator, credentials)
        except WorkerError as exc:
            print("Worker connection:", str(exc), file=sys.stderr)
        if args.once or stop:
            break
        # Sleep in short increments so Ctrl+C/Stop is responsive.
        for _ in range(args.interval):
            if stop:
                break
            time.sleep(1)
    print("BEGAVO GPU worker stopped.")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Voluntary BEGAVO GPU connection client (no task execution yet).")
    commands = parser.add_subparsers(dest="command", required=True)

    join = commands.add_parser("enroll", help="Register this machine after explicit owner consent.")
    join.add_argument("--coordinator", required=True)
    join.add_argument("--gpu-name", required=True)
    join.add_argument("--vram-gib", required=True, type=float)
    join.add_argument("--model", action="append", required=True, help="Locally installed model identifier; repeatable.")
    join.add_argument("--task", action="append", choices=("video_shot", "keyframe", "audio", "moderation"), required=True)
    join.add_argument("--consent", action="store_true", required=True, help="Confirm that you own/control this machine and agree to enroll it.")
    join.add_argument("--enrollment-secret-env", default="BEGAVO_GPU_ENROLLMENT_SECRET")
    join.add_argument("--token-file", default="~/.begavo-gpu/worker.json")

    run = commands.add_parser("run", help="Send authenticated heartbeats; this version does not execute jobs.")
    run.add_argument("--coordinator", required=True)
    run.add_argument("--token-file", default="~/.begavo-gpu/worker.json")
    run.add_argument("--interval", type=int, default=25)
    run.add_argument("--once", action="store_true", help="Send one heartbeat and exit.")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        validate_base_url(args.coordinator)
        if args.command == "enroll":
            enroll(args)
        else:
            if not 5 <= args.interval <= 60:
                raise WorkerError("Heartbeat interval must be between 5 and 60 seconds.")
            run_worker(args)
        return 0
    except WorkerError as exc:
        print("BEGAVO GPU worker:", str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
