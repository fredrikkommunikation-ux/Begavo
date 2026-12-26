import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gpu_signal import GpuSignal


class GpuSignalTests(unittest.TestCase):
    def setUp(self):
        self.now = 1_800_000_000
        self.signal = GpuSignal("x" * 48, clock=lambda: self.now)

    def test_create_and_verify_signed_invite(self):
        invite = self.signal.create_invite(coordinator="https://gpu.begavo.se", ttl_seconds=300)
        body = self.signal.verify_invite(invite.payload, operator_approved=True)
        self.assertEqual(body["coordinator"], "https://gpu.begavo.se")
        self.assertTrue(body["consent_required"])
        self.assertEqual(body["expires"], self.now + 300)

    def test_owner_approval_is_mandatory(self):
        invite = self.signal.create_invite(coordinator="https://gpu.begavo.se")
        with self.assertRaises(PermissionError):
            self.signal.verify_invite(invite.payload, operator_approved=False)

    def test_tampering_is_rejected(self):
        invite = self.signal.create_invite(coordinator="https://gpu.begavo.se")
        envelope = json.loads(invite.payload)
        envelope["body"]["coordinator"] = "https://attacker.example"
        with self.assertRaises(PermissionError):
            self.signal.verify_invite(json.dumps(envelope), operator_approved=True)

    def test_expired_invite_is_rejected(self):
        invite = self.signal.create_invite(coordinator="https://gpu.begavo.se", ttl_seconds=60)
        self.now += 61
        with self.assertRaises(PermissionError):
            self.signal.verify_invite(invite.payload, operator_approved=True)

    def test_non_https_coordinator_is_rejected(self):
        with self.assertRaises(ValueError):
            self.signal.create_invite(coordinator="http://gpu.begavo.se")


if __name__ == "__main__":
    unittest.main()
