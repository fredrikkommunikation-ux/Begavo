import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from worker_fleet import WorkerFleet


class Clock:
    def __init__(self):
        self.now = 1000.0
    def __call__(self):
        return self.now
    def advance(self, seconds):
        self.now += seconds


class WorkerFleetTests(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.fleet = WorkerFleet(clock=self.clock, lease_seconds=30)
        self.worker, self.token = self.fleet.register(
            enrollment_secret="owner-secret", expected_secret="owner-secret",
            gpu_name="Test NVIDIA GPU", vram_gib=24,
            supported_models=["Wan2.1-T2V-1.3B"],
            supported_tasks=["video_shot"], software_version="0.1", operator_consent=True
        )

    def test_enrollment_requires_secret(self):
        with self.assertRaises(PermissionError):
            self.fleet.register(enrollment_secret="wrong", expected_secret="owner-secret",
                gpu_name="GPU", vram_gib=16, supported_models=["m"],
                supported_tasks=["video_shot"], software_version="1", operator_consent=True)

    def test_worker_receives_only_compatible_task_and_scoped_payload(self):
        self.fleet.enqueue(job_id="job-1", task_type="audio", model="Wan2.1-T2V-1.3B", payload={"prompt":"x"})
        task_id = self.fleet.enqueue(job_id="job-2", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", payload={"prompt":"scene"})
        lease = self.fleet.lease_next(self.worker["workerId"], self.token)
        self.assertEqual(lease["taskId"], task_id)
        self.assertEqual(lease["payload"], {"prompt":"scene"})
        self.assertNotIn("prompt", self.fleet.workers_status()[0])

    def test_wrong_worker_cannot_claim_or_complete(self):
        task = self.fleet.enqueue(job_id="j", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", payload={})
        with self.assertRaises(PermissionError):
            self.fleet.lease_next(self.worker["workerId"], "bad-token")
        self.assertFalse(self.fleet.complete(self.worker["workerId"], "bad-token", task, "a"*64))

    def test_failed_worker_requeues_task(self):
        task_id = self.fleet.enqueue(job_id="j", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", payload={})
        first = self.fleet.lease_next(self.worker["workerId"], self.token)
        self.assertTrue(self.fleet.fail(self.worker["workerId"], self.token, task_id, "GPU lost"))
        second_worker, second_token = self.fleet.register(
            enrollment_secret="owner-secret", expected_secret="owner-secret",
            gpu_name="Second GPU", vram_gib=48, supported_models=["Wan2.1-T2V-1.3B"],
            supported_tasks=["video_shot"], software_version="0.1", operator_consent=True)
        second = self.fleet.lease_next(second_worker["workerId"], second_token)
        self.assertEqual(second["taskId"], first["taskId"])
        self.assertEqual(second["attempt"], 2)

    def test_expired_lease_is_reassigned_and_retry_limit_enforced(self):
        task_id = self.fleet.enqueue(job_id="j", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", payload={})
        self.fleet.lease_next(self.worker["workerId"], self.token)
        self.clock.advance(31)
        self.assertEqual(self.fleet.reap_expired(), 1)
        self.assertEqual(self.fleet.task_status(task_id)["status"], "queued")
        self.clock.advance(91)
        self.assertEqual(self.fleet.lease_next(self.worker["workerId"], self.token), None)

    def test_result_digest_must_be_sha256(self):
        task_id = self.fleet.enqueue(job_id="j", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", payload={})
        self.fleet.lease_next(self.worker["workerId"], self.token)
        with self.assertRaises(ValueError):
            self.fleet.complete(self.worker["workerId"], self.token, task_id, "not-a-hash")

    def test_worker_can_recover_after_temporary_heartbeat_loss(self):
        self.clock.advance(91)
        self.assertEqual(self.fleet.workers_status()[0]["online"], False)
        self.assertTrue(self.fleet.heartbeat(self.worker["workerId"], self.token))
        self.assertEqual(self.fleet.workers_status()[0]["online"], True)

    def test_vram_requirement_filters_workers(self):
        self.fleet.enqueue(job_id="j", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", payload={}, required_vram_gib=32)
        self.assertIsNone(self.fleet.lease_next(self.worker["workerId"], self.token))
        bigger, bigger_token = self.fleet.register(
            enrollment_secret="owner-secret", expected_secret="owner-secret",
            gpu_name="Large GPU", vram_gib=48, supported_models=["Wan2.1-T2V-1.3B"],
            supported_tasks=["video_shot"], software_version="0.1", operator_consent=True)
        self.assertIsNotNone(self.fleet.lease_next(bigger["workerId"], bigger_token))

    def test_invalid_vram_requirement_is_rejected(self):
        with self.assertRaises(ValueError):
            self.fleet.enqueue(job_id="j", task_type="video_shot",
                model="Wan2.1-T2V-1.3B", payload={}, required_vram_gib=-1)


    def test_explicit_operator_consent_is_required(self):
        with self.assertRaises(PermissionError):
            self.fleet.register(
                enrollment_secret="owner-secret", expected_secret="owner-secret",
                gpu_name="Unapproved GPU", vram_gib=24,
                supported_models=["Wan2.1-T2V-1.3B"],
                supported_tasks=["video_shot"], software_version="0.1",
                operator_consent=False)

    def test_orbital_nodes_only_receive_delay_tolerant_tasks(self):
        orbital, orbital_token = self.fleet.register(
            enrollment_secret="owner-secret", expected_secret="owner-secret",
            gpu_name="Orbital GPU", vram_gib=48,
            supported_models=["Wan2.1-T2V-1.3B"],
            supported_tasks=["video_shot"], software_version="0.1",
            network_zone="orbital", link_mode="satellite",
            round_trip_ms=1800, bandwidth_mbps=20, operator_consent=True)
        self.fleet.enqueue(job_id="realtime", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", payload={}, network_policy="low_latency")
        self.assertIsNone(self.fleet.lease_next(orbital["workerId"], orbital_token))
        task = self.fleet.enqueue(job_id="batch", task_type="video_shot",
            model="Wan2.1-T2V-1.3B", payload={"assetRef":"opaque://shot-1"},
            network_policy="delay_tolerant")
        lease = self.fleet.lease_next(orbital["workerId"], orbital_token)
        self.assertEqual(lease["taskId"], task)
        self.assertEqual(lease["networkZone"], "orbital")

    def test_invalid_network_policy_is_rejected(self):
        with self.assertRaises(ValueError):
            self.fleet.enqueue(job_id="j", task_type="video_shot",
                model="Wan2.1-T2V-1.3B", payload={}, network_policy="instant-space")

if __name__ == "__main__":
    unittest.main()
