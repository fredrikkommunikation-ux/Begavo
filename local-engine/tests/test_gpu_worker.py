"""Safety and local credential tests for the opt-in GPU worker client."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gpu_worker import WorkerError, load_credentials, save_credentials, validate_base_url


class GPUWorkerClientTests(unittest.TestCase):
    def test_requires_https_for_remote_coordinator(self):
        with self.assertRaises(WorkerError):
            validate_base_url("http://gpu.example.net")
        self.assertEqual(validate_base_url("https://gpu.example.net/"), "https://gpu.example.net")

    def test_allows_http_only_for_loopback_development(self):
        self.assertEqual(validate_base_url("http://127.0.0.1:8766"), "http://127.0.0.1:8766")
        with self.assertRaises(WorkerError):
            validate_base_url("http://192.0.2.10:8766")

    def test_rejects_url_credentials_and_paths(self):
        for value in ("https://user:pass@gpu.example.net", "https://gpu.example.net/path",
                      "https://gpu.example.net/?token=secret"):
            with self.subTest(value=value), self.assertRaises(WorkerError):
                validate_base_url(value)

    def test_credentials_are_created_once_and_can_be_read(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "worker.json"
            save_credentials(path, {"workerId": "worker-1", "workerToken": "secret-token"})
            self.assertEqual(load_credentials(path)["workerId"], "worker-1")
            with self.assertRaises(WorkerError):
                save_credentials(path, {"workerId": "other", "workerToken": "other-token"})
            if os.name == "posix":
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_rejects_symlink_credentials(self):
        if not hasattr(os, "symlink"):
            self.skipTest("symlinks unavailable")
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "source.json"
            source.write_text('{"workerId":"id","workerToken":"token"}')
            link = Path(directory) / "link.json"
            try:
                link.symlink_to(source)
            except OSError:
                self.skipTest("symlink creation unavailable")
            with self.assertRaises(WorkerError):
                load_credentials(link)


if __name__ == "__main__":
    unittest.main()
