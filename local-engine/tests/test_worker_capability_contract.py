import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from worker_capability_contract import (
    CapabilityContractError,
    supports_operation,
    validate_capabilities,
)


class WorkerCapabilityContractTests(unittest.TestCase):
    def valid_cuda_gpu(self):
        return {
            "version": 1,
            "deviceKind": "gpu",
            "backend": "cuda",
            "operations": ["video.shot.generate.wan21.t2v.1_3b"],
        }

    def test_accepts_exact_implemented_cuda_operation(self):
        capabilities = validate_capabilities(self.valid_cuda_gpu())
        self.assertTrue(supports_operation(
            capabilities, "video.shot.generate.wan21.t2v.1_3b"))
        self.assertFalse(supports_operation(capabilities, "audio.generate"))

    def test_rejects_unknown_operation_instead_of_overclaiming(self):
        value = self.valid_cuda_gpu()
        value["operations"] = ["video.anything.execute"]
        with self.assertRaises(CapabilityContractError):
            validate_capabilities(value)

    def test_rejects_future_console_claim_until_adapter_exists(self):
        value = {
            "version": 1,
            "deviceKind": "console",
            "backend": "xbox_gdk",
            "operations": ["video.shot.generate.wan21.t2v.1_3b"],
        }
        with self.assertRaises(CapabilityContractError):
            validate_capabilities(value)

    def test_rejects_cpu_claim_for_cuda_only_model(self):
        value = {
            "version": 1,
            "deviceKind": "cpu",
            "backend": "cpu",
            "operations": ["video.shot.generate.wan21.t2v.1_3b"],
        }
        with self.assertRaises(CapabilityContractError):
            validate_capabilities(value)

    def test_rejects_extra_fields_duplicate_operations_and_wrong_version(self):
        value = self.valid_cuda_gpu()
        value["wildcard"] = True
        with self.assertRaises(CapabilityContractError):
            validate_capabilities(value)
        value = self.valid_cuda_gpu()
        value["operations"] *= 2
        with self.assertRaises(CapabilityContractError):
            validate_capabilities(value)
        value = self.valid_cuda_gpu()
        value["version"] = 2
        with self.assertRaises(CapabilityContractError):
            validate_capabilities(value)


if __name__ == "__main__":
    unittest.main()
