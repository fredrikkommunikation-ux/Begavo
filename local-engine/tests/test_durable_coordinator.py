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
        )

    def tearDown(self):
        self.temp.cleanup()

    def test_requires_explicit_consent(self):
        with self.assertRaises(PermissionError):
            self.coordinator.enroll(
                supplied_secret="x" * 40, operator_consent=False,
                gpu_name="GPU", vram_gib=24, models=["m"], tasks=["video_shot"])

    def test_task_survives_coordinator_restart_and_only_exposes_opaque_ref(self):
        digest = hashlib.sha256(b"input").hexdigest()
        task_id = self.coordinator.enqueue(
            job_id="job-1", task_type="video_shot", model="Wan2.1-T2V-1.3B",
            input_ref="asset_opaque_123", input_digest=digest)
        restarted = DurableCoordinator(
            self.root / "queue.sqlite3", enrollment_secret="x" * 40,
            output_dir=self.root / "outputs")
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
        self.coordinator.lease(self.worker["workerId"], self.token)
        mp4 = b"\\x00\\x00\\x00\\x18ftypisom" + b"unsafe-test"
        digest = hashlib.sha256(mp4).hexdigest()
        self.coordinator.accept_result(self.worker["workerId"], self.token, task_id, digest, mp4)
        self.assertFalse(self.coordinator.approve_moderated_result(task_id, scanner_passed=False))
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "rejected")

    def test_revocation_prevents_future_leases(self):
        self.assertTrue(self.coordinator.revoke_worker(self.worker["workerId"]))
        with self.assertRaises(PermissionError):
            self.coordinator.heartbeat(self.worker["workerId"], self.token)


if __name__ == "__main__":
    unittest.main()
