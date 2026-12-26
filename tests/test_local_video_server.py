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


    def _request_remote(self, method, path="/v1/jobs", origin="https://begavo.se", headers=None):
        import http.client
        import threading
        from http.server import ThreadingHTTPServer

        previous_remote = SERVER.REMOTE_BIND
        previous_token = os.environ.get("BEGAVO_SERVER_TOKEN")
        SERVER.REMOTE_BIND = True
        os.environ["BEGAVO_SERVER_TOKEN"] = "t" * 48
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), SERVER.Handler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            connection = http.client.HTTPConnection("127.0.0.1", httpd.server_port, timeout=3)
            request_headers = {"Origin": origin, **(headers or {})}
            connection.request(method, path, body="{}" if method == "POST" else None, headers=request_headers)
            response = connection.getresponse()
            result = (response.status, dict(response.getheaders()))
            response.read()
            connection.close()
            return result
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=2)
            SERVER.REMOTE_BIND = previous_remote
            if previous_token is None:
                os.environ.pop("BEGAVO_SERVER_TOKEN", None)
            else:
                os.environ["BEGAVO_SERVER_TOKEN"] = previous_token

    def test_remote_preflight_allows_authorization_header_without_bearer_token(self):
        status, headers = self._request_remote("OPTIONS")
        self.assertEqual(status, 204)
        self.assertIn("authorization", headers.get("Access-Control-Allow-Headers", "").lower())
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "https://begavo.se")

    def test_remote_preflight_rejects_untrusted_origin(self):
        status, headers = self._request_remote("OPTIONS", origin="https://untrusted.example")
        self.assertEqual(status, 403)
        self.assertNotIn("Access-Control-Allow-Origin", headers)

    def test_remote_post_still_requires_bearer_token_after_preflight(self):
        status, _headers = self._request_remote("POST")
        self.assertEqual(status, 401)

if __name__ == "__main__":
    unittest.main()
