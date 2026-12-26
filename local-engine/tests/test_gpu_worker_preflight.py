import tempfile
import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unittest.mock import patch

import gpu_worker_preflight as preflight


class GpuWorkerPreflightTests(unittest.TestCase):
    def test_nvidia_smi_parses_only_bounded_gpu_rows(self):
        class Result:
            stdout = "0, NVIDIA RTX, 24576, 18000, 55\n"

        with patch.object(preflight.shutil, "which", return_value="/usr/bin/nvidia-smi"):
            report = preflight.check_nvidia_smi(
                runner=lambda *args, **kwargs: Result()
            )
        self.assertTrue(report["ok"])
        self.assertEqual(report["devices"][0]["index"], 0)
        self.assertEqual(report["devices"][0]["free_vram_gib"], 17.58)

    def test_nvidia_smi_fails_closed_on_malformed_rows(self):
        class Result:
            stdout = "not,a,gpu,row\n"

        with patch.object(preflight.shutil, "which", return_value="/usr/bin/nvidia-smi"):
            report = preflight.check_nvidia_smi(
                runner=lambda *args, **kwargs: Result()
            )
        self.assertFalse(report["ok"])
        self.assertEqual(report["devices"], [])

    def test_local_paths_require_real_expected_files_and_directories(self):
        with tempfile.TemporaryDirectory() as root:
            base = Path(root)
            wan = base / "wan"
            model = base / "model"
            manifests = base / "manifests"
            wan.mkdir()
            model.mkdir()
            manifests.mkdir()
            (wan / "generate.py").write_text("# local model entry point")
            (model / "weights.index").write_text("staged")
            report = preflight.check_paths(str(wan), str(model), str(manifests))
            self.assertTrue(all(item["ok"] for item in report.values()))

    def test_report_rejects_cuda_gpu_below_wan_minimum_vram(self):
        with patch.object(preflight, "check_nvidia_smi", return_value={
            "ok": True, "devices": [{"total_vram_gib": 8.0}]
        }), patch.object(preflight, "check_torch_cuda", return_value={
            "ok": True, "devices": [{"total_vram_gib": 8.0}]
        }), patch.object(preflight.shutil, "which", return_value="/usr/bin/ffmpeg"):
            report = preflight.build_report()
        self.assertFalse(report["checks"]["wan_minimum_vram"])
        self.assertFalse(report["ready_for_local_cuda_validation"])

    def test_report_is_readiness_only_and_requires_all_checks(self):
        with patch.object(preflight, "check_nvidia_smi", return_value={"ok": True, "devices": []}), \
             patch.object(preflight, "check_torch_cuda", return_value={"ok": False}), \
             patch.object(preflight.shutil, "which", return_value="/usr/bin/ffmpeg"):
            report = preflight.build_report()
        self.assertFalse(report["ready_for_local_cuda_validation"])
        self.assertIn("read-only", report["mode"])
        self.assertFalse(report["checks"]["pytorch_cuda"])


if __name__ == "__main__":
    unittest.main()
