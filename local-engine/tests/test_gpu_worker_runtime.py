"""Tests for the opt-in GPU task execution loop."""
from __future__ import annotations

import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gpu_worker import WorkerError
from gpu_worker_runtime import WorkerRuntime, upload_result, sample_nvidia_smi, run_task_loop


TASK_ID = "12345678-1234-4234-8234-123456789abc"


class FakeAdapter:
    def __init__(self, path):
        self.path = Path(path)
    def execute(self, task):
        return {"outputPath": str(self.path), "outputSha256": "a" * 64}


class WorkerRuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.output = Path(self.temp.name) / "clip.mp4"
        self.output.write_bytes(b"test mp4")
        self.credentials = {"workerId": "worker", "workerToken": "secret"}
        self.task = {
            "taskId": TASK_ID, "type": "video_shot",
            "model": "Wan2.1-T2V-1.3B",
            "inputRef": "scene-001", "inputSha256": "b" * 64,
        }
        self.calls = []
        def request(base, path, **kwargs):
            self.calls.append((path, kwargs))
            if path == "/v1/gpu/lease":
                return {"task": self.task}
            return {"ok": True}
        self.request = request

    def tearDown(self):
        self.temp.cleanup()

    def test_leases_executes_and_uploads_only_verified_task_result(self):
        uploaded = []
        def uploader(base, credentials, task_id, path, *, expected_sha256):
            uploaded.append((task_id, Path(path).read_bytes(), expected_sha256))
            return {"status": "complete"}
        runtime = WorkerRuntime(
            coordinator="https://coordinator.example",
            credentials=self.credentials, adapter=FakeAdapter(self.output),
            request=self.request, uploader=uploader,
        )
        self.assertEqual(runtime.execute_one(), "uploaded_and_approved")
        self.assertEqual(uploaded[0][0], TASK_ID)
        self.assertEqual(uploaded[0][1], b"test mp4")
        self.assertEqual(self.calls[0][0], "/v1/gpu/heartbeat")
        self.assertEqual(self.calls[1][0], "/v1/gpu/lease")

    def test_nvidia_smi_sampler_parses_live_gpu_telemetry(self):
        class Result:
            stdout = "0, 42, 8192, 67, 155.5\n"
        def runner(command, **kwargs):
            self.assertIn("nvidia-smi", command[0])
            self.assertEqual(kwargs["timeout"], 3)
            self.assertIn("index,utilization.gpu", command[1])
            return Result()
        self.assertEqual(sample_nvidia_smi(runner=runner), [{
            "gpuIndex": 0, "gpuUtilization": 42.0, "freeVramGiB": 8.0,
            "temperatureC": 67.0, "powerW": 155.5,
        }])

    def test_nvidia_smi_sampler_enumerates_all_visible_gpus(self):
        class Result:
            stdout = "0, 99, 2048, 70, 180\n1, 25, 16384, 62, 210\n2, 20, 12000, 90, 190\n"
        sample = sample_nvidia_smi(runner=lambda *a, **k: Result())
        self.assertEqual(len(sample), 3)
        self.assertEqual(sample[1]["gpuIndex"], 1)
        self.assertEqual(sample[1]["freeVramGiB"], 16.0)

    def test_run_task_loop_uses_parallel_slots_for_visible_gpus(self):
        barrier = threading.Barrier(2)
        stop = threading.Event()
        class Runtime:
            telemetry_sampler = staticmethod(lambda: [{"gpuIndex": 0}, {"gpuIndex": 1}])
            def _send_heartbeat(self, telemetry):
                self.heartbeat_count = getattr(self, "heartbeat_count", 0) + 1
            def execute_one(self, *, telemetry=None, send_heartbeat=True):
                barrier.wait(timeout=2)
                stop.set()
                return "uploaded"
        run_task_loop(Runtime(), stop_event=stop, idle_seconds=2, on_status=lambda _s: None)

    def test_fast_gpu_slot_does_not_wait_for_slow_gpu_slot(self):
        stop = threading.Event()
        release_slow = threading.Event()
        fast_repolled = threading.Event()
        class Runtime:
            telemetry_sampler = staticmethod(lambda: [{"gpuIndex": 0}, {"gpuIndex": 1}])
            def __init__(self):
                self.fast_calls = 0
            def _send_heartbeat(self, telemetry):
                pass
            def execute_one(self, *, telemetry=None, send_heartbeat=True):
                name = threading.current_thread().name
                if name.endswith("_1"):
                    release_slow.wait(timeout=5)
                    return "uploaded"
                self.fast_calls += 1
                if self.fast_calls >= 2:
                    fast_repolled.set()
                    stop.set()
                return "idle"
        runtime = Runtime()
        loop = threading.Thread(
            target=run_task_loop,
            kwargs={"runtime": runtime, "stop_event": stop, "idle_seconds": 2,
                    "on_status": lambda _s: None},
        )
        loop.start()
        self.assertTrue(fast_repolled.wait(timeout=5))
        stop.set()
        release_slow.set()
        loop.join(timeout=5)
        self.assertFalse(loop.is_alive())

    def test_nvidia_smi_sampler_fails_closed_when_tool_is_missing(self):
        def runner(*args, **kwargs):
            raise FileNotFoundError("nvidia-smi")
        self.assertIsNone(sample_nvidia_smi(runner=runner))

    def test_idle_worker_does_not_invoke_adapter_or_uploader(self):
        def idle_request(base, path, **kwargs):
            self.calls.append(path)
            return {"task": None} if path.endswith("/lease") else {"ok": True}
        runtime = WorkerRuntime(
            coordinator="https://coordinator.example",
            credentials=self.credentials, adapter=FakeAdapter(self.output),
            request=idle_request, uploader=lambda *a, **k: self.fail("unexpected upload"),
        )
        self.assertEqual(runtime.execute_one(), "idle")

    def test_rejects_upload_not_accepted_for_moderation_and_reports_failure(self):
        def uploader(*args, **kwargs):
            return {"status": "rejected"}
        runtime = WorkerRuntime(
            coordinator="https://coordinator.example",
            credentials=self.credentials, adapter=FakeAdapter(self.output),
            request=self.request, uploader=uploader,
        )
        with self.assertRaises(WorkerError):
            runtime.execute_one()
        self.assertTrue(any(path.endswith("/fail") for path, _ in self.calls))

    def test_refuses_missing_uploader_and_reports_failure(self):
        runtime = WorkerRuntime(
            coordinator="https://coordinator.example",
            credentials=self.credentials, adapter=FakeAdapter(self.output),
            request=self.request,
        )
        with self.assertRaises(WorkerError):
            runtime.execute_one()
        self.assertTrue(any(path.endswith("/fail") for path, _ in self.calls))


    def test_binary_uploader_checks_digest_and_binds_task_route(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, size): return b'{"status":"awaiting_moderation"}'
        class Opener:
            def __init__(self): self.request = None
            def open(self, request, timeout):
                self.request = request
                return Response()
        import hashlib
        opener = Opener()
        expected = hashlib.sha256(self.output.read_bytes()).hexdigest()
        result = upload_result(
            "https://coordinator.example", self.credentials, TASK_ID,
            self.output, expected_sha256=expected, opener=opener,
        )
        self.assertEqual(result["status"], "awaiting_moderation")
        self.assertTrue(opener.request.full_url.endswith("/v1/gpu/tasks/" + TASK_ID + "/result"))
        self.assertEqual(opener.request.get_header("X-content-sha256"), expected)

    def test_binary_uploader_rejects_changed_artifact_before_network(self):
        class Opener:
            def open(self, request, timeout):
                self.fail("network must not be called for a digest mismatch")
        with self.assertRaises(WorkerError):
            upload_result(
                "https://coordinator.example", self.credentials, TASK_ID,
                self.output, expected_sha256="0" * 64, opener=Opener(),
            )


if __name__ == "__main__":
    unittest.main()
