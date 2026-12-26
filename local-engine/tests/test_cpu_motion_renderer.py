import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from cpu_motion_renderer import CpuMotionError, render_still_motion


class CpuMotionRendererTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.image = self.root / "source.jpg"
        self.image.write_bytes(b"image-data")

    def tearDown(self):
        self.temp.cleanup()

    def fake_runner(self, command, **kwargs):
        self.command = command
        Path(command[-1]).write_bytes(b"\x00\x00\x00\x18ftypisom" + b"x" * 2048)
        return type("Result", (), {"returncode": 0})()

    def test_creates_cpu_only_render_and_scans_before_release(self):
        scanned = []
        def scanner(path, ffmpeg):
            scanned.append(path)
            return True, "safe"
        with patch("cpu_motion_renderer.shutil.which", return_value="/usr/bin/ffmpeg"):
            result = render_still_motion(
                self.image, self.root / "out", runner=self.fake_runner,
                scanner=scanner, motion="pan_left", duration_seconds=4)
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["renderMode"], "cpu_still_motion")
        self.assertEqual(result["fps"], 24)
        self.assertEqual(len(scanned), 1)
        self.assertIn("-loop", self.command)
        self.assertIn("libx264", self.command)
        self.assertFalse(any("CUDA" in str(arg) or "nvidia" in str(arg).lower() for arg in self.command))
        self.assertTrue(Path(result["outputPath"]).is_file())

    def test_rejects_unapproved_motion_and_symlink_input(self):
        with patch("cpu_motion_renderer.shutil.which", return_value="/usr/bin/ffmpeg"):
            with self.assertRaises(CpuMotionError):
                render_still_motion(self.image, self.root / "out", motion="run arbitrary command", scanner=lambda *_: (True, "safe"))
            link = self.root / "linked.jpg"
            link.symlink_to(self.image)
            with self.assertRaises(CpuMotionError):
                render_still_motion(link, self.root / "out", scanner=lambda *_: (True, "safe"))

    def test_failed_safety_scan_discards_render(self):
        with patch("cpu_motion_renderer.shutil.which", return_value="/usr/bin/ffmpeg"):
            with self.assertRaises(CpuMotionError):
                render_still_motion(self.image, self.root / "out", runner=self.fake_runner,
                    scanner=lambda *_: (False, "blocked"))
        self.assertEqual(list((self.root / "out").glob("*.mp4")), [])

    def test_duration_is_bounded(self):
        with patch("cpu_motion_renderer.shutil.which", return_value="/usr/bin/ffmpeg"):
            with self.assertRaises(CpuMotionError):
                render_still_motion(self.image, self.root / "out", duration_seconds=99,
                    scanner=lambda *_: (True, "safe"))


if __name__ == "__main__":
    unittest.main()
