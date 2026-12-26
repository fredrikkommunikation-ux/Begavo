"""Fail-closed local Wan adapter for explicitly approved BEGAVO GPU tasks.

This module is intentionally offline: it accepts a coordinator task object and
reads a matching, operator-staged manifest from disk. It never fetches URLs,
runs server-provided commands, or downloads models. Network leasing/upload is a
separate integration step and remains disabled in gpu_worker.py.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Any, Callable

from server import safe_prompt, scan_every_frame

SUPPORTED_MODEL = "Wan2.1-T2V-1.3B"
SUPPORTED_TASK = "video_shot"
INPUT_REF_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$")
MAX_MANIFEST_BYTES = 16 * 1024
MIN_OUTPUT_BYTES = 1024
MAX_RUNTIME_SECONDS = 3600


class AdapterError(RuntimeError):
    """Safe, bounded error for a rejected or failed local model task."""


class LocalWanAdapter:
    def __init__(
        self,
        *,
        repo_dir: str | Path,
        model_dir: str | Path,
        manifest_dir: str | Path,
        output_dir: str | Path,
        ffmpeg_path: str = "ffmpeg",
        python_executable: str = sys.executable,
        runner: Callable[..., Any] = subprocess.run,
        scanner: Callable[[Path, str], tuple[bool, str]] = scan_every_frame,
    ):
        self.repo_dir = Path(repo_dir).expanduser().resolve()
        self.model_dir = Path(model_dir).expanduser().resolve()
        self.manifest_dir = Path(manifest_dir).expanduser().resolve()
        self.output_dir = Path(output_dir).expanduser().resolve()
        self.ffmpeg_path = ffmpeg_path
        self.python_executable = str(Path(python_executable).expanduser().resolve())
        self.runner = runner
        self.scanner = scanner

    def _preflight(self) -> Path:
        generate = self.repo_dir / "generate.py"
        if not generate.is_file() or generate.is_symlink():
            raise AdapterError("The configured local Wan repository is missing generate.py.")
        if not self.model_dir.is_dir() or self.model_dir.is_symlink() or not any(self.model_dir.iterdir()):
            raise AdapterError("The configured local Wan model directory is missing or empty.")
        if not self.manifest_dir.is_dir() or self.manifest_dir.is_symlink():
            raise AdapterError("The local approved-input directory is unavailable.")
        if not shutil.which(self.ffmpeg_path) and not Path(self.ffmpeg_path).is_file():
            raise AdapterError("FFmpeg is not installed; refusing to start generation.")
        if not Path(self.python_executable).is_file():
            raise AdapterError("The configured local Python interpreter is unavailable.")
        self.output_dir.mkdir(parents=True, exist_ok=True)
        return generate

    def _read_prompt(self, task: dict[str, Any]) -> str:
        input_ref = task.get("inputRef")
        expected_digest = task.get("inputSha256")
        if not isinstance(input_ref, str) or not INPUT_REF_RE.fullmatch(input_ref):
            raise AdapterError("Task input reference is invalid.")
        if not isinstance(expected_digest, str) or not re.fullmatch(r"[a-f0-9]{64}", expected_digest):
            raise AdapterError("Task input digest is invalid.")
        source = self.manifest_dir / (input_ref + ".json")
        if source.is_symlink() or not source.is_file() or source.resolve().parent != self.manifest_dir:
            raise AdapterError("No operator-staged local input exists for this task.")
        if source.stat().st_size > MAX_MANIFEST_BYTES:
            raise AdapterError("Local task manifest exceeds the size limit.")
        raw = source.read_bytes()
        if not hashlib.sha256(raw).hexdigest() == expected_digest:
            raise AdapterError("Local task manifest digest does not match the coordinator task.")
        try:
            manifest = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise AdapterError("Local task manifest is not valid UTF-8 JSON.") from None
        if not isinstance(manifest, dict) or set(manifest) != {"prompt"}:
            raise AdapterError("Local task manifest must contain only a prompt field.")
        prompt = manifest.get("prompt")
        if not safe_prompt(prompt):
            raise AdapterError("Prompt was rejected by the pre-generation safety filter.")
        return prompt.strip()

    def execute(self, task: dict[str, Any]) -> dict[str, Any]:
        """Run one allowlisted video_shot task with a local, staged prompt."""
        if not isinstance(task, dict):
            raise AdapterError("Task payload must be an object.")
        if task.get("type") != SUPPORTED_TASK or task.get("model") != SUPPORTED_MODEL:
            raise AdapterError("Task type or model is not allowlisted.")
        task_id = task.get("taskId")
        if not isinstance(task_id, str) or not re.fullmatch(r"[A-Za-z0-9-]{1,80}", task_id):
            raise AdapterError("Task identifier is invalid.")

        generate = self._preflight()
        prompt = self._read_prompt(task)
        output_path = self.output_dir / (uuid.uuid4().hex + ".mp4")
        command = [
            self.python_executable, str(generate),
            "--task", "t2v-1.3B",
            "--size", "832*480",
            "--ckpt_dir", str(self.model_dir),
            "--offload_model", "True",
            "--t5_cpu",
            "--sample_shift", "8",
            "--sample_guide_scale", "6",
            "--frame_num", "81",
            "--base_seed", "0",
            "--prompt", prompt,
            "--save_file", str(output_path),
        ]
        try:
            environment = os.environ.copy()
            gpu_index = task.get("gpuIndex")
            if gpu_index is not None:
                if isinstance(gpu_index, bool) or not isinstance(gpu_index, int) or not 0 <= gpu_index <= 255:
                    raise AdapterError("Coordinator GPU index is invalid.")
                environment["CUDA_VISIBLE_DEVICES"] = str(gpu_index)
            completed = self.runner(
                command, cwd=str(self.repo_dir), capture_output=True,
                text=True, timeout=MAX_RUNTIME_SECONDS, check=False,
                shell=False, env=environment,
            )
            if completed.returncode != 0:
                raise AdapterError("Local Wan generation failed; inspect the local model log.")
            if not output_path.is_file() or output_path.stat().st_size < MIN_OUTPUT_BYTES:
                raise AdapterError("Local Wan did not produce a valid-sized video.")
            with output_path.open("rb") as handle:
                if handle.read(64).find(b"ftyp") < 0:
                    raise AdapterError("Generated output is not recognized as an MP4 container.")
            passed, detail = self.scanner(output_path, self.ffmpeg_path)
            if passed is not True:
                raise AdapterError("Post-generation safety scan failed; result was rejected.")
            digest = hashlib.sha256(output_path.read_bytes()).hexdigest()
            return {
                "taskId": task_id,
                "status": "ready_for_authenticated_upload",
                "outputPath": str(output_path),
                "outputSha256": digest,
                "bytes": output_path.stat().st_size,
                "safetyDetail": str(detail)[:200],
            }
        except AdapterError:
            output_path.unlink(missing_ok=True)
            raise
        except subprocess.TimeoutExpired:
            output_path.unlink(missing_ok=True)
            raise AdapterError("Local Wan generation exceeded the one-hour time limit.") from None
        except Exception as exc:
            output_path.unlink(missing_ok=True)
            raise AdapterError("Local model execution or safety scanning failed: " + type(exc).__name__) from None
