import hashlib
import tempfile
import unittest
from pathlib import Path
import sys

# Make the sibling local-engine module importable under unittest discovery.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from durable_coordinator import DurableCoordinator


class DurableCoordinatorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.coordinator = DurableCoordinator(
            self.root / "queue.sqlite3",
            enrollment_secret="x" * 40,
            output_dir=self.root / "outputs",
            lease_seconds=60,
        )
        self.worker, self.token = self.coordinator.enroll(
            supplied_secret="x" * 40, operator_consent=True,
            gpu_name="Test GPU", vram_gib=24,
            models=["Wan2.1-T2V-1.3B"], tasks=["video_shot"],
            capabilities={
                "version": 1, "deviceKind": "gpu", "backend": "cuda",
                "operations": ["video.shot.generate.wan21.t2v.1_3b"],
            },
        )

    def tearDown(self):
        self.temp.cleanup()

    def test_energy_core_reports_only_fresh_authenticated_compute_capacity(self):
        worker_id = self.worker["workerId"]
        self.coordinator.heartbeat(
            worker_id, self.token, gpu_utilization=32, free_vram_gib=18,
            temperature_c=61, power_w=145, telemetry_available=True)
        snapshot = self.coordinator.fleet_status()
        core = snapshot["energyCore"]
        self.assertEqual(core["mode"], "ready")
        self.assertEqual(core["onlineNodes"], 1)
        self.assertEqual(core["gpuUnits"], 1)
        self.assertEqual(core["readyUnits"], 1)
        self.assertEqual(core["freeVramGiB"], 18)
        self.assertEqual(core["measuredPowerW"], 145)
        self.assertTrue(core["telemetryFresh"])
        self.assertEqual(core["zones"]["terrestrial"], 1)
        self.assertEqual(core["zones"]["orbital"], 0)

        self.coordinator.heartbeat(worker_id, self.token, latency_ms=24)
        stale = self.coordinator.fleet_status()["energyCore"]
        self.assertFalse(stale["telemetryFresh"])
        self.assertEqual(stale["readyUnits"], 0)
        self.assertEqual(stale["freeVramGiB"], 0)

    def test_requires_explicit_consent(self):
        with self.assertRaises(PermissionError):
            self.coordinator.enroll(
                supplied_secret="x" * 40, operator_consent=False,
                gpu_name="GPU", vram_gib=24, models=["m"], tasks=["video_shot"])

    def test_gpu_capacity_gate_blocks_saturated_hot_or_memory_starved_nodes(self):
        task_id = self.coordinator.enqueue(
            job_id="capacity", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_capacity", input_digest="c" * 64, required_vram_gib=8)
        worker_id = self.worker["workerId"]
        self.coordinator.heartbeat(worker_id, self.token, gpu_utilization=96,
            free_vram_gib=20, temperature_c=65, power_w=180, telemetry_available=True)
        self.assertIsNone(self.coordinator.lease(worker_id, self.token))
        self.coordinator.heartbeat(worker_id, self.token, gpu_utilization=40,
            free_vram_gib=4, temperature_c=65, power_w=180, telemetry_available=True)
        self.assertIsNone(self.coordinator.lease(worker_id, self.token))
        self.coordinator.heartbeat(worker_id, self.token, gpu_utilization=40,
            free_vram_gib=12, temperature_c=86, power_w=180, telemetry_available=True)
        self.assertIsNone(self.coordinator.lease(worker_id, self.token))
        self.coordinator.heartbeat(worker_id, self.token, gpu_utilization=40,
            free_vram_gib=12, temperature_c=65, power_w=180, telemetry_available=True)
        lease = self.coordinator.lease(worker_id, self.token)
        self.assertEqual(lease["taskId"], task_id)
        self.assertEqual(lease["gpuIndex"], 0)

    def test_compatible_task_is_not_starved_behind_older_unsupported_tasks(self):
        for index in range(105):
            self.coordinator.enqueue(
                job_id="other-model-" + str(index), task_type="audio",
                model="Wan2.1-T2V-1.3B", input_ref="opaque_audio_" + str(index),
                input_digest="a" * 64)
        wanted = self.coordinator.enqueue(
            job_id="wanted", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_wanted", input_digest="b" * 64)
        self.coordinator.heartbeat(
            self.worker["workerId"], self.token, gpu_utilization=20,
            free_vram_gib=20, temperature_c=60, power_w=100,
            telemetry_available=True)
        lease = self.coordinator.lease(self.worker["workerId"], self.token)
        self.assertEqual(lease["taskId"], wanted)

    def test_worker_can_reserve_each_gpu_once_for_parallel_tasks(self):
        first_id = self.coordinator.enqueue(
            job_id="multi", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_multi_1", input_digest="1" * 64, required_vram_gib=6)
        second_id = self.coordinator.enqueue(
            job_id="multi", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_multi_2", input_digest="2" * 64, required_vram_gib=6)
        devices = [
            {"gpuIndex": 0, "gpuUtilization": 25, "freeVramGiB": 10, "temperatureC": 62, "powerW": 150},
            {"gpuIndex": 1, "gpuUtilization": 15, "freeVramGiB": 16, "temperatureC": 58, "powerW": 170},
        ]
        self.coordinator.heartbeat(self.worker["workerId"], self.token,
            gpu_utilization=15, free_vram_gib=16, temperature_c=58, power_w=170,
            telemetry_available=True, gpu_devices=devices)
        first = self.coordinator.lease(self.worker["workerId"], self.token)
        second = self.coordinator.lease(self.worker["workerId"], self.token)
        self.assertEqual({first["taskId"], second["taskId"]}, {first_id, second_id})
        self.assertEqual({first["gpuIndex"], second["gpuIndex"]}, {0, 1})
        self.assertIsNone(self.coordinator.lease(self.worker["workerId"], self.token))

    def test_scheduler_uses_smallest_gpu_that_fits_to_preserve_large_vram(self):
        task_id = self.coordinator.enqueue(
            job_id="best-fit", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_best_fit", input_digest="9" * 64, required_vram_gib=8)
        devices = [
            {"gpuIndex": 0, "gpuUtilization": 20, "freeVramGiB": 10, "temperatureC": 60, "powerW": 120},
            {"gpuIndex": 1, "gpuUtilization": 10, "freeVramGiB": 24, "temperatureC": 55, "powerW": 180},
        ]
        self.coordinator.heartbeat(self.worker["workerId"], self.token,
            gpu_utilization=10, free_vram_gib=24, temperature_c=55, power_w=180,
            telemetry_available=True, gpu_devices=devices)
        lease = self.coordinator.lease(self.worker["workerId"], self.token)
        self.assertEqual(lease["taskId"], task_id)
        self.assertEqual(lease["gpuIndex"], 0)

    def test_scheduler_skips_busy_gpu_and_uses_idle_device(self):
        task_id = self.coordinator.enqueue(
            job_id="mixed", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_mixed", input_digest="3" * 64, required_vram_gib=6)
        devices = [
            {"gpuIndex": 0, "gpuUtilization": 97, "freeVramGiB": 20, "temperatureC": 65, "powerW": 150},
            {"gpuIndex": 1, "gpuUtilization": 30, "freeVramGiB": 12, "temperatureC": 60, "powerW": 140},
        ]
        self.coordinator.heartbeat(self.worker["workerId"], self.token,
            gpu_utilization=30, free_vram_gib=12, temperature_c=60, power_w=140,
            telemetry_available=True, gpu_devices=devices)
        lease = self.coordinator.lease(self.worker["workerId"], self.token)
        self.assertEqual(lease["taskId"], task_id)
        self.assertEqual(lease["gpuIndex"], 1)

    def test_thermal_lockout_requires_cooling_to_reset_threshold(self):
        task_id = self.coordinator.enqueue(
            job_id="thermal", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_thermal", input_digest="e" * 64, required_vram_gib=6)
        worker_id = self.worker["workerId"]
        def sample(temp):
            self.coordinator.heartbeat(worker_id, self.token,
                gpu_utilization=20, free_vram_gib=20, temperature_c=temp,
                power_w=100, telemetry_available=True)
        sample(86)
        self.assertIsNone(self.coordinator.lease(worker_id, self.token))
        sample(80)
        self.assertIsNone(self.coordinator.lease(worker_id, self.token))
        sample(75)
        lease = self.coordinator.lease(worker_id, self.token)
        self.assertEqual(lease["taskId"], task_id)

    def test_thermal_lockout_is_per_gpu_device(self):
        task_id = self.coordinator.enqueue(
            job_id="thermal-multi", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_thermal_multi", input_digest="f" * 64, required_vram_gib=6)
        devices = [
            {"gpuIndex": 0, "gpuUtilization": 20, "freeVramGiB": 20, "temperatureC": 88, "powerW": 150},
            {"gpuIndex": 1, "gpuUtilization": 25, "freeVramGiB": 12, "temperatureC": 65, "powerW": 140},
        ]
        self.coordinator.heartbeat(self.worker["workerId"], self.token,
            gpu_utilization=25, free_vram_gib=12, temperature_c=65, power_w=140,
            telemetry_available=True, gpu_devices=devices)
        lease = self.coordinator.lease(self.worker["workerId"], self.token)
        self.assertEqual(lease["taskId"], task_id)
        self.assertEqual(lease["gpuIndex"], 1)

    def test_terrestrial_worker_can_run_delay_tolerant_tasks(self):
        task_id = self.coordinator.enqueue(
            job_id="delay-terrestrial", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_delay_terrestrial", input_digest="6" * 64,
            network_policy="delay_tolerant")
        self.coordinator.heartbeat(self.worker["workerId"], self.token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        lease = self.coordinator.lease(self.worker["workerId"], self.token)
        self.assertEqual(lease["taskId"], task_id)

    def test_orbital_worker_only_receives_delay_tolerant_tasks(self):
        orbital, orbital_token = self.coordinator.enroll(
            supplied_secret="x" * 40, operator_consent=True, gpu_name="Orbital GPU",
            vram_gib=24, models=["Wan2.1-T2V-1.3B"], tasks=["video_shot"],
            zone="orbital", latency_ms=900,
            capabilities={
                "version": 1, "deviceKind": "gpu", "backend": "cuda",
                "operations": ["video.shot.generate.wan21.t2v.1_3b"],
            })
        self.coordinator.enqueue(
            job_id="any-policy", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_orbital_any", input_digest="7" * 64,
            network_policy="any")
        delayed = self.coordinator.enqueue(
            job_id="delayed-policy", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_orbital_delayed", input_digest="8" * 64,
            network_policy="delay_tolerant")
        self.coordinator.heartbeat(orbital["workerId"], orbital_token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        lease = self.coordinator.lease(orbital["workerId"], orbital_token)
        self.assertEqual(lease["taskId"], delayed)

    def test_missing_gpu_telemetry_fails_closed(self):
        task_id = self.coordinator.enqueue(
            job_id="no-telemetry", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_no_telemetry", input_digest="d" * 64)
        self.assertIsNone(self.coordinator.lease(self.worker["workerId"], self.token))
        self.coordinator.heartbeat(self.worker["workerId"], self.token,
                                   telemetry_available=False)
        self.assertIsNone(self.coordinator.lease(self.worker["workerId"], self.token))
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "queued")

    def test_heartbeat_without_fresh_telemetry_invalidates_old_gpu_sample(self):
        task_id = self.coordinator.enqueue(
            job_id="stale-telemetry", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_stale_telemetry", input_digest="8" * 64)
        worker_id = self.worker["workerId"]
        self.coordinator.heartbeat(worker_id, self.token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        self.coordinator.heartbeat(worker_id, self.token, latency_ms=25)
        self.assertIsNone(self.coordinator.lease(worker_id, self.token))
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "queued")
        self.coordinator.heartbeat(worker_id, self.token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        self.assertEqual(self.coordinator.lease(worker_id, self.token)["taskId"], task_id)

    def test_task_survives_coordinator_restart_and_only_exposes_opaque_ref(self):
        digest = hashlib.sha256(b"input").hexdigest()
        task_id = self.coordinator.enqueue(
            job_id="job-1", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="asset_opaque_123", input_digest=digest)
        restarted = DurableCoordinator(
            self.root / "queue.sqlite3", enrollment_secret="x" * 40,
            output_dir=self.root / "outputs")
        restarted.heartbeat(self.worker["workerId"], self.token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True, gpu_index=0)
        lease = restarted.lease(self.worker["workerId"], self.token)
        self.assertEqual(lease["taskId"], task_id)
        self.assertEqual(lease["inputRef"], "asset_opaque_123")
        self.assertNotIn("prompt", lease)

    def test_rejects_url_as_input_reference(self):
        with self.assertRaises(ValueError):
            self.coordinator.enqueue(
                job_id="job", task_type="video_shot", model="m",
                input_ref="https://example.com/prompt", input_digest="a" * 64)

    def test_result_bytes_are_hashed_and_await_moderation(self):
        task_id = self.coordinator.enqueue(
            job_id="job", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_asset", input_digest="a" * 64)
        self.coordinator.heartbeat(self.worker["workerId"], self.token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        self.coordinator.lease(self.worker["workerId"], self.token)
        mp4 = b"\\x00\\x00\\x00\\x18ftypisom" + b"test-video-data"
        digest = hashlib.sha256(mp4).hexdigest()
        with self.assertRaises(ValueError):
            self.coordinator.accept_result(self.worker["workerId"], self.token,
                                           task_id, "0" * 64, mp4)
        result = self.coordinator.accept_result(
            self.worker["workerId"], self.token, task_id, digest, mp4)
        self.assertEqual(result["status"], "awaiting_moderation")
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "awaiting_moderation")
        self.assertTrue(self.coordinator.approve_moderated_result(task_id, scanner_passed=True))
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "complete")

    def test_failed_moderation_deletes_artifact(self):
        task_id = self.coordinator.enqueue(
            job_id="job", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="opaque_asset", input_digest="a" * 64)
        self.coordinator.heartbeat(self.worker["workerId"], self.token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        self.coordinator.lease(self.worker["workerId"], self.token)
        mp4 = b"\\x00\\x00\\x00\\x18ftypisom" + b"unsafe-test"
        digest = hashlib.sha256(mp4).hexdigest()
        self.coordinator.accept_result(self.worker["workerId"], self.token, task_id, digest, mp4)
        self.assertFalse(self.coordinator.approve_moderated_result(task_id, scanner_passed=False))
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "rejected")

    def test_expired_lease_is_requeued_for_another_worker(self):
        now = [1000.0]
        coordinator = DurableCoordinator(
            self.root / "expiry.sqlite3", enrollment_secret="z" * 40,
            output_dir=self.root / "expiry-output", clock=lambda: now[0],
            lease_seconds=30,
        )
        worker1, token1 = coordinator.enroll(
            supplied_secret="z" * 40, operator_consent=True, gpu_name="GPU 1",
            vram_gib=24, models=["m"], tasks=["video_shot"])
        worker2, token2 = coordinator.enroll(
            supplied_secret="z" * 40, operator_consent=True, gpu_name="GPU 2",
            vram_gib=24, models=["m"], tasks=["video_shot"])
        task_id = coordinator.enqueue(
            job_id="job", task_type="video_shot", model="m",
            input_ref="opaque", input_digest="a" * 64)
        for worker, token in ((worker1, token1), (worker2, token2)):
            coordinator.heartbeat(worker["workerId"], token,
                gpu_utilization=20, free_vram_gib=20, temperature_c=60,
                power_w=100, telemetry_available=True)
        first = coordinator.lease(worker1["workerId"], token1)
        self.assertEqual(first["taskId"], task_id)
        now[0] += 31
        second = coordinator.lease(worker2["workerId"], token2)
        self.assertEqual(second["taskId"], task_id)
        self.assertEqual(second["attempt"], 2)

    def test_worker_can_renew_only_its_active_lease(self):
        now = [2000.0]
        coordinator = DurableCoordinator(
            self.root / "renew.sqlite3", enrollment_secret="y" * 40,
            output_dir=self.root / "renew-output", clock=lambda: now[0],
            lease_seconds=30,
        )
        worker, token = coordinator.enroll(
            supplied_secret="y" * 40, operator_consent=True, gpu_name="GPU",
            vram_gib=24, models=["m"], tasks=["video_shot"])
        task_id = coordinator.enqueue(
            job_id="job", task_type="video_shot", model="m",
            input_ref="opaque", input_digest="b" * 64)
        coordinator.heartbeat(worker["workerId"], token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        lease = coordinator.lease(worker["workerId"], token)
        self.assertEqual(lease["taskId"], task_id)
        now[0] += 20
        renewed = coordinator.renew_lease(worker["workerId"], token, task_id)
        self.assertEqual(renewed, now[0] + 30)
        self.assertIsNone(coordinator.renew_lease(worker["workerId"], token, "0" * 36))

    def test_stale_worker_heartbeat_cannot_receive_new_work(self):
        now = [3000.0]
        coordinator = DurableCoordinator(
            self.root / "stale.sqlite3", enrollment_secret="s" * 40,
            output_dir=self.root / "stale-output", clock=lambda: now[0],
            lease_seconds=30,
        )
        worker, token = coordinator.enroll(
            supplied_secret="s" * 40, operator_consent=True, gpu_name="GPU",
            vram_gib=24, models=["m"], tasks=["video_shot"])
        task_id = coordinator.enqueue(
            job_id="stale", task_type="video_shot", model="m",
            input_ref="opaque_stale", input_digest="c" * 64)
        coordinator.heartbeat(worker["workerId"], token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        now[0] += 91
        self.assertIsNone(coordinator.lease(worker["workerId"], token))
        self.assertEqual(coordinator.task_status(task_id)["status"], "queued")

    def test_task_fails_after_three_expired_worker_leases(self):
        now = [4000.0]
        coordinator = DurableCoordinator(
            self.root / "retry-limit.sqlite3", enrollment_secret="r" * 40,
            output_dir=self.root / "retry-limit-output", clock=lambda: now[0],
            lease_seconds=30,
        )
        worker, token = coordinator.enroll(
            supplied_secret="r" * 40, operator_consent=True, gpu_name="GPU",
            vram_gib=24, models=["m"], tasks=["video_shot"])
        task_id = coordinator.enqueue(
            job_id="retry-limit", task_type="video_shot", model="m",
            input_ref="opaque_retry", input_digest="d" * 64)
        for expected_attempt in (1, 2, 3):
            coordinator.heartbeat(worker["workerId"], token,
                gpu_utilization=20, free_vram_gib=20, temperature_c=60,
                power_w=100, telemetry_available=True)
            lease = coordinator.lease(worker["workerId"], token)
            self.assertEqual(lease["taskId"], task_id)
            self.assertEqual(lease["attempt"], expected_attempt)
            now[0] += 31
        coordinator.heartbeat(worker["workerId"], token,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60,
            power_w=100, telemetry_available=True)
        self.assertIsNone(coordinator.lease(worker["workerId"], token))
        status = coordinator.task_status(task_id)
        self.assertEqual(status["status"], "failed")
        self.assertEqual(status["attempts"], 3)
        self.assertEqual(status["error"], "Lease expired; retry limit reached")



    def test_job_status_rolls_up_parallel_task_progress_without_local_paths(self):
        ids = self.coordinator.enqueue_batch(job_id="status-project", tasks=[
            {"taskType": "video_shot", "model": "test-model",
             "inputRef": "shot_1", "inputDigest": "1" * 64},
            {"taskType": "video_shot", "model": "test-model",
             "inputRef": "shot_2", "inputDigest": "2" * 64},
            {"taskType": "video_shot", "model": "test-model",
             "inputRef": "shot_3", "inputDigest": "3" * 64},
        ])
        status = self.coordinator.job_status("status-project")
        self.assertEqual(status["status"], "queued")
        self.assertEqual(status["totalTasks"], 3)
        self.assertEqual(status["queuedTasks"], 3)
        self.assertEqual(status["progressPercent"], 0)
        self.assertEqual({task["taskId"] for task in status["tasks"]}, set(ids))
        self.assertNotIn("result_path", str(status))
        self.assertIsNone(self.coordinator.job_status("missing-project"))

    def test_batch_enqueue_is_atomic_and_creates_parallel_shot_tasks(self):
        tasks = [
            {"taskType": "video_shot", "model": "Wan2.1-T2V-1.3B",
             "inputRef": f"shot_{index}", "inputDigest": f"{index:064x}",
             "requiredVramGiB": 4}
            for index in range(1, 5)
        ]
        ids = self.coordinator.enqueue_batch(job_id="film-project-01", tasks=tasks)
        self.assertEqual(len(ids), 4)
        self.assertEqual(len(set(ids)), 4)
        self.assertTrue(all(self.coordinator.task_status(task_id)["status"] == "queued" for task_id in ids))
        self.assertTrue(all(self.coordinator.task_status(task_id)["job_id"] == "film-project-01" for task_id in ids))

    def test_batch_enqueue_rejects_bad_task_without_partial_queueing(self):
        tasks = [
            {"taskType": "video_shot", "model": "Wan2.1-T2V-1.3B",
             "inputRef": "shot_good", "inputDigest": "a" * 64},
            {"taskType": "video_shot", "model": "Wan2.1-T2V-1.3B",
             "inputRef": "https://not-allowed", "inputDigest": "b" * 64},
        ]
        with self.assertRaises(ValueError):
            self.coordinator.enqueue_batch(job_id="atomic-film", tasks=tasks)
        with self.coordinator._connect() as db:
            count = db.execute("SELECT COUNT(*) FROM tasks WHERE job_id='atomic-film'").fetchone()[0]
        self.assertEqual(count, 0)

    def test_wan_video_requires_exact_validated_worker_capability(self):
        task_id = self.coordinator.enqueue(
            job_id="wan-capability-gate", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", input_ref="opaque_wan_capability",
            input_digest="f" * 64, required_vram_gib=4)
        legacy, legacy_token = self.coordinator.enroll(
            supplied_secret="x" * 40, operator_consent=True, gpu_name="Legacy GPU",
            vram_gib=24, models=["Wan2.1-T2V-1.3B"], tasks=["video_shot"])
        self.coordinator.heartbeat(
            legacy["workerId"], legacy_token, telemetry_available=True,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60, power_w=100)
        self.assertIsNone(self.coordinator.lease(legacy["workerId"], legacy_token))
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "queued")

        capable, capable_token = self.coordinator.enroll(
            supplied_secret="x" * 40,
            operator_consent=True, gpu_name="Validated CUDA GPU", vram_gib=24,
            models=["Wan2.1-T2V-1.3B"], tasks=["video_shot"],
            capabilities={
                "version": 1, "deviceKind": "gpu", "backend": "cuda",
                "operations": ["video.shot.generate.wan21.t2v.1_3b"],
            })
        self.coordinator.heartbeat(
            capable["workerId"], capable_token, telemetry_available=True,
            gpu_utilization=20, free_vram_gib=20, temperature_c=60, power_w=100)
        lease = self.coordinator.lease(capable["workerId"], capable_token)
        self.assertEqual(lease["taskId"], task_id)

    def test_invalid_capability_is_rejected_during_enrollment(self):
        with self.assertRaises(ValueError):
            self.coordinator.enroll(
                supplied_secret="x" * 40,
                operator_consent=True, gpu_name="Fake Console", vram_gib=16,
                models=["Wan2.1-T2V-1.3B"], tasks=["video_shot"],
                capabilities={
                    "version": 1, "deviceKind": "console", "backend": "xbox_gdk",
                    "operations": ["video.shot.generate.wan21.t2v.1_3b"],
                })

    def test_revocation_prevents_future_leases(self):
        self.assertTrue(self.coordinator.revoke_worker(self.worker["workerId"]))
        with self.assertRaises(PermissionError):
            self.coordinator.heartbeat(self.worker["workerId"], self.token)


    def test_thermal_lockout_uses_hysteresis_until_gpu_cools_to_release_threshold(self):
        task_id = self.coordinator.enqueue(
            job_id="thermal-hysteresis", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", input_ref="opaque_thermal",
            input_digest="e" * 64, required_vram_gib=4)
        worker_id = self.worker["workerId"]

        def report_temperature(temp):
            self.coordinator.heartbeat(
                worker_id, self.token, telemetry_available=True,
                gpu_devices=[{
                    "gpuIndex": 0, "gpuUtilization": 30,
                    "freeVramGiB": 16, "temperatureC": temp, "powerW": 140,
                }],
            )

        report_temperature(86)
        self.assertIsNone(self.coordinator.lease(worker_id, self.token))
        report_temperature(80)
        self.assertIsNone(self.coordinator.lease(worker_id, self.token))
        report_temperature(74)
        lease = self.coordinator.lease(worker_id, self.token)
        self.assertEqual(lease["taskId"], task_id)


if __name__ == "__main__":
    unittest.main()
