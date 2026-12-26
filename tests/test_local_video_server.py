import importlib.util
import os
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[1] / "local-engine" / "server.py"
SPEC = importlib.util.spec_from_file_location("begavo_local_video_server", MODULE_PATH)
SERVER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SERVER)

class LocalVideoServerTests(unittest.TestCase):
    def test_explicit_content_is_blocked_before_generation(self):
        self.assertFalse(SERVER.safe_prompt("Skapa pornografi"))
        self.assertFalse(SERVER.safe_prompt("A nude person in a sexual scene"))
        self.assertTrue(SERVER.safe_prompt("Ett flygplan landar i regn"))

    def test_prompt_length_is_bounded(self):
        self.assertFalse(SERVER.safe_prompt("a" * (SERVER.MAX_PROMPT + 1)))
        self.assertTrue(SERVER.safe_prompt("a short film idea"))

    def test_normalizes_multiple_director_shots(self):
        shots = SERVER.normalize_shots({"shots": [
            {"label": "Landning", "prompt": "Ett flygplan landar i regn."},
            {"label": "Passagerare", "prompt": "Passagerarna skrattar inne i kabinen."},
        ]})
        self.assertEqual(len(shots), 2)
        self.assertEqual(shots[0]["label"], "Landning")

    def test_rejects_empty_unsafe_or_oversized_shot_lists(self):
        with self.assertRaises(ValueError):
            SERVER.normalize_shots({"shots": []})
        with self.assertRaises(ValueError):
            SERVER.normalize_shots({"shots": [{"prompt": "Skapa pornografi"}]})
        with self.assertRaises(ValueError):
            SERVER.normalize_shots({"shots": [{"prompt": "Ett flygplan landar."}] * (SERVER.MAX_SHOTS + 1)})

    def test_runtime_never_claims_ready_without_explicit_opt_in(self):
        previous = os.environ.pop("BEGAVO_ENABLE_LOCAL_VIDEO", None)
        try:
            status = SERVER.runtime_status()
            self.assertFalse(status["canGenerate"])
            self.assertFalse(status["hostedInference"])
            self.assertEqual(status["inferenceLocation"], "local-device")
        finally:
            if previous is not None:
                os.environ["BEGAVO_ENABLE_LOCAL_VIDEO"] = previous

if __name__ == "__main__":
    unittest.main()
