"""Explicitly opt-in launcher for a BEGAVO local Wan GPU worker."""
from __future__ import annotations

import argparse
import signal
import sys
import threading

from gpu_worker import WorkerError, load_credentials, validate_base_url
from gpu_worker_runtime import WorkerRuntime, run_task_loop, upload_result
from worker_model_adapter import LocalWanAdapter


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Run approved BEGAVO Wan tasks on this machine's own GPU."
    )
    parser.add_argument("--coordinator", required=True)
    parser.add_argument("--token-file", default="~/.begavo-gpu/worker.json")
    parser.add_argument("--wan-repo-dir", required=True)
    parser.add_argument("--model-dir", required=True)
    parser.add_argument("--manifest-dir", required=True,
                        help="Directory containing operator-staged <inputRef>.json files.")
    parser.add_argument("--output-dir", default="begavo-gpu-output")
    parser.add_argument("--idle-seconds", type=int, default=10)
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args(argv)
    stop = threading.Event()
    try:
        coordinator = validate_base_url(args.coordinator)
        credentials = load_credentials(args.token_file)
        adapter = LocalWanAdapter(
            repo_dir=args.wan_repo_dir,
            model_dir=args.model_dir,
            manifest_dir=args.manifest_dir,
            output_dir=args.output_dir,
        )
        runtime = WorkerRuntime(
            coordinator=coordinator,
            credentials=credentials,
            adapter=adapter,
            uploader=upload_result,
        )
        runtime.register_capabilities()
        print("BEGAVO worker capability verified locally: Wan2.1 CUDA 1.3B.")
        for sig in (signal.SIGINT, signal.SIGTERM):
            signal.signal(sig, lambda _s, _f: stop.set())
        if args.once:
            print("BEGAVO GPU task:", runtime.execute_one())
        else:
            run_task_loop(runtime, stop_event=stop, idle_seconds=args.idle_seconds)
        return 0
    except WorkerError as exc:
        print("BEGAVO GPU task runner:", str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
