"""Read-only local readiness check for a volunteer BEGAVO CUDA worker.

This diagnostic never enrolls a worker, contacts a coordinator, downloads files,
installs packages, starts inference, or changes the machine.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any


def check_nvidia_smi(runner=subprocess.run) -> dict[str, Any]:
    executable = shutil.which("nvidia-smi")
    if not executable:
        return {"ok": False, "devices": [], "reason": "nvidia-smi not found"}
    try:
        result = runner(
            [executable, "--query-gpu=index,name,memory.total,memory.free,temperature.gpu",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, check=True,
        )
        devices = []
        for line in result.stdout.splitlines():
            fields = [part.strip() for part in line.split(",")]
            if len(fields) != 5:
                continue
            index = int(fields[0])
            total_mib = float(fields[2])
            free_mib = float(fields[3])
            temp_c = float(fields[4])
            if not (0 <= index <= 255 and 0 < total_mib <= 4_194_304
                    and 0 <= free_mib <= total_mib and 0 <= temp_c <= 120):
                continue
            devices.append({
                "index": index, "name": fields[1],
                "total_vram_gib": round(total_mib / 1024, 2),
                "free_vram_gib": round(free_mib / 1024, 2),
                "temperature_c": temp_c,
            })
        return {"ok": bool(devices), "devices": devices,
                "reason": None if devices else "No valid NVIDIA GPU rows returned"}
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        return {"ok": False, "devices": [], "reason": type(exc).__name__}


def check_torch_cuda() -> dict[str, Any]:
    try:
        import torch
        available = bool(torch.cuda.is_available())
        count = int(torch.cuda.device_count()) if available else 0
        devices = []
        for index in range(count):
            props = torch.cuda.get_device_properties(index)
            devices.append({
                "index": index,
                "name": str(props.name),
                "total_vram_gib": round(props.total_memory / (1024 ** 3), 2),
            })
        return {"ok": available and count > 0, "torch_version": str(torch.__version__),
                "cuda_available": available, "devices": devices,
                "reason": None if available and count else "PyTorch cannot access a CUDA GPU"}
    except Exception as exc:
        return {"ok": False, "reason": type(exc).__name__}


def check_paths(wan_repo: str | None, model_dir: str | None,
                manifest_dir: str | None) -> dict[str, Any]:
    checks: dict[str, Any] = {}
    if wan_repo:
        path = Path(wan_repo).expanduser()
        checks["wan_generate_py"] = {"ok": (path / "generate.py").is_file()}
    if model_dir:
        path = Path(model_dir).expanduser()
        checks["model_directory"] = {
            "ok": path.is_dir() and not path.is_symlink()
                  and any(path.iterdir()) if path.is_dir() else False
        }
    if manifest_dir:
        path = Path(manifest_dir).expanduser()
        checks["manifest_directory"] = {
            "ok": path.is_dir() and not path.is_symlink()
        }
    return checks


MIN_WAN_VRAM_GIB = 8.2


def build_report(wan_repo=None, model_dir=None, manifest_dir=None) -> dict[str, Any]:
    nvidia = check_nvidia_smi()
    torch_cuda = check_torch_cuda()
    ffmpeg = shutil.which("ffmpeg")
    # Require the minimum total VRAM expected by this specific Wan2.1 1.3B
    # worker path. Do not mark an under-sized GPU as ready merely because CUDA
    # is visible; future lighter task types may use a different profile.
    reported_vram = [
        float(device.get("total_vram_gib", 0))
        for device in (nvidia.get("devices", []) + torch_cuda.get("devices", []))
        if isinstance(device, dict)
    ]
    wan_vram_ok = any(value >= MIN_WAN_VRAM_GIB for value in reported_vram)
    paths = check_paths(wan_repo, model_dir, manifest_dir)
    checks = {
        "nvidia_smi": nvidia["ok"],
        "pytorch_cuda": torch_cuda["ok"],
        "wan_minimum_vram": wan_vram_ok,
        "ffmpeg": bool(ffmpeg),
        **{name: value["ok"] for name, value in paths.items()},
    }
    return {
        "program": "BEGAVO Cooperative Compute preflight",
        "mode": "read-only; no enrollment, network calls, installs or inference",
        "ready_for_local_cuda_validation": bool(checks) and all(checks.values()),
        "checks": checks,
        "nvidia": nvidia,
        "pytorch": torch_cuda,
        "ffmpeg_path": ffmpeg,
        "paths": paths,
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Read-only BEGAVO volunteer GPU readiness report.")
    parser.add_argument("--wan-repo-dir")
    parser.add_argument("--model-dir")
    parser.add_argument("--manifest-dir")
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON.")
    args = parser.parse_args(argv)
    report = build_report(args.wan_repo_dir, args.model_dir, args.manifest_dir)
    if args.json:
        print(json.dumps(report, indent=2, sort_keys=True))
    else:
        print(report["program"])
        print(report["mode"])
        for name, ok in report["checks"].items():
            print(("[OK] " if ok else "[MISSING] ") + name)
        for device in report["nvidia"].get("devices", []):
            print("GPU {index}: {name}, {free_vram_gib} GiB free / "
                  "{total_vram_gib} GiB, {temperature_c} C".format(**device))
        print("READY:", "YES" if report["ready_for_local_cuda_validation"] else "NO")
    return 0 if report["ready_for_local_cuda_validation"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
