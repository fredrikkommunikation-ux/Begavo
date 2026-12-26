import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from durable_coordinator import DurableCoordinator
from gpu_coordinator_api import make_handler


class EnergyCoreDashboardTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.coordinator = DurableCoordinator(
            self.root / "fleet.sqlite3",
            enrollment_secret="e" * 40,
            output_dir=self.root / "outputs",
        )
        self.admin_token = "a" * 40
        self.server = ThreadingHTTPServer(
            ("127.0.0.1", 0),
            make_handler(self.coordinator, admin_token=self.admin_token,
                         scanner=lambda path, ffmpeg: (True, "test")),
        )
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = "http://127.0.0.1:" + str(self.server.server_address[1])

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.temp.cleanup()

    def test_dashboard_is_served_same_origin_without_secrets(self):
        with urlopen(self.base + "/energy-core") as response:
            page = response.read().decode("utf-8")
            self.assertEqual(response.status, 200)
            self.assertIn("<title>BEGAVO Energy Core</title>", page)
            self.assertIn("/v1/admin/gpu/fleet", page)
            self.assertIn("Nyckeln hålls endast i sidans minne", page)
            self.assertIn("Content-Security-Policy", str(response.headers))

    def test_fleet_api_requires_admin_token(self):
        with self.assertRaises(HTTPError) as caught:
            urlopen(self.base + "/v1/admin/gpu/fleet")
        self.assertEqual(caught.exception.code, 403)

    def test_authenticated_fleet_returns_energy_core_snapshot(self):
        request = Request(
            self.base + "/v1/admin/gpu/fleet",
            headers={"Authorization": "Bearer " + self.admin_token},
        )
        with urlopen(request) as response:
            data = json.loads(response.read().decode("utf-8"))
        self.assertIn("energyCore", data)
        self.assertEqual(data["energyCore"]["mode"], "offline")
        self.assertFalse(data["energyCore"]["telemetryFresh"])


if __name__ == "__main__":
    unittest.main()
