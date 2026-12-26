"""Fail-closed tests for the local Wan model adapter."""
from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from worker_model_adapter import AdapterError, LocalWanAdapter, SUPPORTED_MODEL


class LocalWanAdapterTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.repo = root / "wan"
        self.repo.mkdir()
        (self.repo / "generate.py").write_text("# local test stub\n")
        self.model = root / "model"
        self.model.mkdir()
        (self.model / "config.json").write_text("{}")
        self.manifests = root / "inputs"
        self.manifests.mkdir()
        self.outputs = root / "outputs"
        self.raw = json.dumps({"prompt": "A peaceful mountain landscape at sunrise."}).encode()
        (self.manifests / "scene-001.json").write_bytes(self.raw)
        self.task = {
            "taskId": "task-001",
            "type": "video_shot",
            "model": SUPPORTED_MODEL,
            "inputRef": "scene-001",
            "inputSha256": hashlib.sha256(self.raw).hexdigest(),
        }
        self.calls = []
        def runner(command, **kwargs):
            self.calls.append((command, kwargs))
            Path(command[command.index("--save_file") + 1]).write_bytes(
                b"\x00\x00\x00\x18ftypisom" + b"x" * 2048
            )
            class Result:
                returncode = 0
            return Result()
        self.adapter = LocalWanAdapter(
            repo_dir=self.repo, model_dir=self.model, manifest_dir=self.manifests,
            output_dir=self.outputs, ffmpeg_path="ffmpeg",
            python_executable=sys.executable, runner=runner,
            scanner=lambda path, ffmpeg: (True, "test scan passed"),
        )
        self.ffmpeg_patch = patch("worker_model_adapter.shutil.which", return_value="/usr/bin/ffmpeg")
        self.ffmpeg_patch.start()

    def tearDown(self):
        self.ffmpeg_patch.stop()
        self.temp.cleanup()

    def test_runs_only_allowlisted_local_model_and_returns_digest(self):
        result = self.adapter.execute(self.task)
        self.assertEqual(result["status"], "ready_for_authenticated_upload")
        self.assertEqual(result["outputSha256"], hashlib.sha256(Path(result["outputPath"]).read_bytes()).hexdigest())
        command, kwargs = self.calls[0]
        self.assertIn(str(self.repo / "generate.py"), command)
        self.assertIn("--prompt", command)
        self.assertFalse(kwargs["shell"])
        Path(result["outputPath"]).unlink()

    def test_binds_generation_to_coordinator_selected_physical_gpu(self):
        result = self.adapter.execute(dict(self.task, gpuIndex=3))
        _command, kwargs = self.calls[0]
        self.assertEqual(kwargs["env"]["CUDA_VISIBLE_DEVICES"], "3")
        Path(result["outputPath"]).unlink()

    def test_rejects_unallowlisted_task_before_starting_gpu(self):
        task = dict(self.task, type="arbitrary_command")
        with self.assertRaises(AdapterError):
            self.adapter.execute(task)
        self.assertEqual(self.calls, [])

    def test_rejects_manifest_digest_mismatch_before_generation(self):
        task = dict(self.task, inputSha256="0" * 64)
        with self.assertRaises(AdapterError):
            self.adapter.execute(task)
        self.assertEqual(self.calls, [])

    def test_blocks_explicit_sexual_prompt_before_generation(self):
        raw = json.dumps({"prompt": "explicit sex scene"}).encode()
        (self.manifests / "scene-001.json").write_bytes(raw)
        task = dict(self.task, inputSha256=hashlib.sha256(raw).hexdigest())
        with self.assertRaises(AdapterError):
            self.adapter.execute(task)
        self.assertEqual(self.calls, [])

    def test_fails_closed_when_post_generation_scan_fails(self):
        self.adapter.scanner = lambda path, ffmpeg: (False, "blocked")
        with self.assertRaises(AdapterError):
            self.adapter.execute(self.task)
        self.assertEqual(list(self.outputs.glob("*.mp4")), [])

    def test_rejects_path_traversal_and_url_input_references(self):
        for ref in ("../outside", "https://example.com/input", "bad/ref"):
            with self.subTest(ref=ref), self.assertRaises(AdapterError):
                self.adapter.execute(dict(self.task, inputRef=ref))
        self.assertEqual(self.calls, [])

    def test_rejects_wrong_model_before_generation(self):
        with self.assertRaises(AdapterError):
            self.adapter.execute(dict(self.task, model="unapproved-model"))
        self.assertEqual(self.calls, [])


if __name__ == "__main__":
    unittest.main()
