"""HTTP integration tests for the private BEGAVO GPU coordinator API."""
from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from durable_coordinator import DurableCoordinator
from gpu_coordinator_api import BoundedThreadingHTTPServer, SlidingWindowLimiter, make_handler


class CoordinatorApiIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.coordinator = DurableCoordinator(
            root / "coordinator.sqlite3",
            enrollment_secret="test-enrollment-secret-" + "x" * 24,
            output_dir=root / "results",
        )
        self.scanner_result = (True, "test scanner approved")
        self.server = BoundedThreadingHTTPServer(
            ("127.0.0.1", 0),
            make_handler(self.coordinator, limiter=SlidingWindowLimiter(), admin_token="test-admin-token-" + "z" * 24,
                         scanner=lambda _path, _ffmpeg: self.scanner_result),
            max_concurrent=4,
        )
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = "http://127.0.0.1:%d" % self.server.server_address[1]
        self.worker_id = None
        self.token = None

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.temp.cleanup()

    def get(self, path, *, headers=None):
        request = urllib.request.Request(self.base + path, headers=dict(headers or {}), method="GET")
        try:
            response = urllib.request.urlopen(request, timeout=3)
        except urllib.error.HTTPError as error:
            return error.code, error.read()
        return response.status, response.read()
    def request(self, path, *, body=None, headers=None, method="POST"):
        data = body
        request_headers = dict(headers or {})
        if isinstance(body, dict):
            data = json.dumps(body).encode("utf-8")
            request_headers["Content-Type"] = "application/json"
        request = urllib.request.Request(
            self.base + path, data=data, headers=request_headers, method=method
        )
        try:
            response = urllib.request.urlopen(request, timeout=3)
        except urllib.error.HTTPError as error:
            return error.code, error.read()
        return response.status, response.read()

    def enroll(self):
        status, raw = self.request("/v1/gpu/enroll", body={
            "enrollmentSecret": "test-enrollment-secret-" + "x" * 24,
            "operatorConsent": True,
            "gpuName": "Test GPU",
            "vramGiB": 24,
            "models": ["test-model"],
            "tasks": ["video_shot"],
            "capabilities": {
                "version": 1, "deviceKind": "gpu", "backend": "cuda",
                "operations": ["video.shot.generate.wan21.t2v.1_3b"],
            },
        })
        self.assertEqual(status, 201, raw)
        result = json.loads(raw)
        self.worker_id, self.token = result["workerId"], result["workerToken"]

    def worker_headers(self, token=None):
        return {
            "X-BEGAVO-Worker": self.worker_id,
            "Authorization": "Bearer " + (token if token is not None else self.token),
        }

    def enqueue_task(self):
        return self.coordinator.enqueue(
            job_id="integration-test",
            task_type="video_shot",
            model="test-model",
            input_ref="objects/test-input",
            input_digest="a" * 64,
        )

    def test_enrollment_requires_explicit_consent(self):
        status, _ = self.request("/v1/gpu/enroll", body={
            "enrollmentSecret": "test-enrollment-secret-" + "x" * 24,
            "operatorConsent": False,
            "gpuName": "Test GPU",
            "vramGiB": 24,
            "models": ["test-model"],
            "tasks": ["video_shot"],
        })
        self.assertEqual(status, 403)

    def test_worker_lifecycle_and_result_upload(self):
        self.enroll()
        headers = self.worker_headers()

        status, _ = self.request("/v1/gpu/heartbeat", body={
            "gpuTelemetryAvailable": True, "gpuIndex": 0,
            "gpuUtilization": 20, "freeVramGiB": 20, "temperatureC": 60, "powerW": 100,
            "gpuDevices": [
                {"gpuIndex": 0, "gpuUtilization": 20, "freeVramGiB": 20, "temperatureC": 60, "powerW": 100},
                {"gpuIndex": 1, "gpuUtilization": 25, "freeVramGiB": 18, "temperatureC": 61, "powerW": 110},
            ],
        }, headers=headers)
        self.assertEqual(status, 200)

        task_id = self.enqueue_task()
        status, raw = self.request("/v1/gpu/lease", body=b"{}", headers=headers)
        self.assertEqual(status, 200, raw)
        lease = json.loads(raw)["task"]
        self.assertEqual(lease["taskId"], task_id)

        status, raw = self.request(
            "/v1/gpu/tasks/" + task_id + "/renew", body=b"{}", headers=headers
        )
        self.assertEqual(status, 200, raw)
        self.assertIsNotNone(json.loads(raw)["leaseUntil"])

        status, raw = self.request(
            "/v1/gpu/tasks/" + task_id + "/fail",
            body={"reason": "integration retry"},
            headers=headers,
        )
        self.assertEqual(status, 200, raw)
        self.assertTrue(json.loads(raw)["accepted"])

        status, raw = self.request("/v1/gpu/lease", body=b"{}", headers=headers)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw)["task"]["taskId"], task_id)

        mp4 = b"\x00\x00\x00\x18ftypisom" + b"test-video-payload"
        digest = hashlib.sha256(mp4).hexdigest()
        status, _ = self.request(
            "/v1/gpu/tasks/" + task_id + "/result",
            body=mp4,
            headers={**headers, "X-Content-SHA256": "0" * 64},
        )
        self.assertEqual(status, 400)

        status, raw = self.request(
            "/v1/gpu/tasks/" + task_id + "/result",
            body=mp4,
            headers={**headers, "X-Content-SHA256": digest},
        )
        self.assertEqual(status, 202, raw)
        self.assertEqual(json.loads(raw)["status"], "complete")
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "complete")

    def test_failed_safety_scan_rejects_and_deletes_uploaded_artifact(self):
        self.enroll()
        headers = self.worker_headers()
        status, _ = self.request("/v1/gpu/heartbeat", body={
            "gpuTelemetryAvailable": True, "gpuIndex": 0,
            "gpuUtilization": 10, "freeVramGiB": 20, "temperatureC": 55, "powerW": 90,
        }, headers=headers)
        self.assertEqual(status, 200)
        task_id = self.enqueue_task()
        status, raw = self.request("/v1/gpu/lease", body=b"{}", headers=headers)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw)["task"]["taskId"], task_id)
        mp4 = b"\\x00\\x00\\x00\\x18ftypisom" + b"test-video-payload"
        digest = hashlib.sha256(mp4).hexdigest()
        self.scanner_result = (False, "unsafe frame")
        status, raw = self.request(
            "/v1/gpu/tasks/" + task_id + "/result",
            body=mp4,
            headers={**headers, "X-Content-SHA256": digest},
        )
        self.assertEqual(status, 202, raw)
        self.assertEqual(json.loads(raw)["status"], "rejected")
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "rejected")
        self.assertFalse((self.coordinator.output_dir / (task_id + ".mp4")).exists())

    def test_two_approved_workers_cannot_claim_the_same_task(self):
        self.enroll()
        # Enroll a second independently approved node.
        status, raw = self.request("/v1/gpu/enroll", body={
            "enrollmentSecret": "test-enrollment-secret-" + "x" * 24,
            "operatorConsent": True,
            "gpuName": "Second Test GPU",
            "vramGiB": 24,
            "models": ["test-model"],
            "tasks": ["video_shot"],
        })
        self.assertEqual(status, 201, raw)
        second = json.loads(raw)
        second_headers = {
            "X-BEGAVO-Worker": second["workerId"],
            "Authorization": "Bearer " + second["workerToken"],
        }

        # Both nodes report fresh, usable GPU telemetry before competing.
        telemetry = {
            "gpuTelemetryAvailable": True, "gpuIndex": 0,
            "gpuUtilization": 10, "freeVramGiB": 20,
            "temperatureC": 55, "powerW": 90,
        }
        status, _ = self.request("/v1/gpu/heartbeat", body=telemetry,
                                 headers=self.worker_headers())
        self.assertEqual(status, 200)
        status, _ = self.request("/v1/gpu/heartbeat", body=telemetry,
                                 headers=second_headers)
        self.assertEqual(status, 200)

        task_id = self.enqueue_task()
        barrier = threading.Barrier(2)
        results = []
        failures = []

        def claim(headers):
            try:
                barrier.wait(timeout=3)
                status, raw_result = self.request("/v1/gpu/lease", body=b"{}", headers=headers)
                results.append((status, json.loads(raw_result)))
            except Exception as exc:
                failures.append(exc)

        threads = [
            threading.Thread(target=claim, args=(self.worker_headers(),)),
            threading.Thread(target=claim, args=(second_headers,)),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=5)

        self.assertFalse(any(thread.is_alive() for thread in threads))
        self.assertEqual(failures, [])
        self.assertEqual([status for status, _ in results], [200, 200])
        claimed = [body["task"] for _, body in results if body["task"] is not None]
        self.assertEqual(len(claimed), 1)
        self.assertEqual(claimed[0]["taskId"], task_id)
        self.assertEqual(self.coordinator.task_status(task_id)["status"], "leased")


    def test_worker_can_update_capabilities_only_with_valid_contract(self):
        self.enroll()
        headers = self.worker_headers()
        declaration = {
            "version": 1, "deviceKind": "gpu", "backend": "cuda",
            "operations": ["video.shot.generate.wan21.t2v.1_3b"],
        }
        status, raw = self.request("/v1/gpu/capabilities", body=declaration, headers=headers)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw)["capabilities"], declaration)
        invalid = {
            "version": 1, "deviceKind": "console", "backend": "xbox_gdk",
            "operations": ["video.shot.generate.wan21.t2v.1_3b"],
        }
        status, _ = self.request("/v1/gpu/capabilities", body=invalid, headers=headers)
        self.assertEqual(status, 400)
        status, _ = self.request("/v1/gpu/capabilities", body=declaration,
                                 headers=self.worker_headers("invalid-token"))
        self.assertEqual(status, 403)


    def test_admin_can_read_job_rollup_but_worker_or_guest_cannot(self):
        payload = {
            "jobId": "status-api-project",
            "tasks": [
                {"taskType": "video_shot", "model": "test-model",
                 "inputRef": "shot_a", "inputDigest": "a" * 64},
                {"taskType": "video_shot", "model": "test-model",
                 "inputRef": "shot_b", "inputDigest": "b" * 64},
            ],
        }
        created, raw = self.request(
            "/v1/admin/jobs", body=payload,
            headers={"Authorization": "Bearer " + "test-admin-token-" + "z" * 24},
        )
        self.assertEqual(created, 202, raw)
        denied, _ = self.request("/v1/admin/jobs/status-api-project", method="GET")
        self.assertEqual(denied, 403)
        status, raw = self.request(
            "/v1/admin/jobs/status-api-project", method="GET",
            headers={"Authorization": "Bearer " + "test-admin-token-" + "z" * 24},
        )
        self.assertEqual(status, 200, raw)
        result = json.loads(raw)
        self.assertEqual(result["jobId"], "status-api-project")
        self.assertEqual(result["totalTasks"], 2)
        self.assertEqual(result["queuedTasks"], 2)
        self.assertNotIn("resultPath", result)

    def test_admin_can_atomically_fan_out_a_bounded_shot_batch(self):
        self.enroll()
        payload = {
            "jobId": "film-project-integration",
            "tasks": [
                {"taskType": "video_shot", "model": "test-model",
                 "inputRef": "shot_a", "inputDigest": "a" * 64},
                {"taskType": "video_shot", "model": "test-model",
                 "inputRef": "shot_b", "inputDigest": "b" * 64},
            ],
        }
        denied, _ = self.request("/v1/admin/jobs", body=payload)
        self.assertEqual(denied, 403)
        status, raw = self.request(
            "/v1/admin/jobs", body=payload,
            headers={"Authorization": "Bearer " + "test-admin-token-" + "z" * 24},
        )
        self.assertEqual(status, 202, raw)
        result = json.loads(raw)
        self.assertEqual(result["queued"], 2)
        self.assertEqual(len(result["taskIds"]), 2)
        self.assertEqual(
            [self.coordinator.task_status(task_id)["status"] for task_id in result["taskIds"]],
            ["queued", "queued"],
        )

    def test_admin_fleet_requires_admin_token_and_reports_gpu_readiness(self):
        self.enroll()
        denied, _ = self.get("/v1/admin/gpu/fleet")
        self.assertEqual(denied, 403)
        status, _ = self.request("/v1/gpu/heartbeat", body={"gpuTelemetryAvailable": True, "gpuIndex": 0, "gpuUtilization": 15, "freeVramGiB": 18, "temperatureC": 58, "powerW": 95}, headers=self.worker_headers())
        self.assertEqual(status, 200)
        status, raw = self.get("/v1/admin/gpu/fleet", headers={"Authorization": "Bearer " + "test-admin-token-" + "z" * 24})
        self.assertEqual(status, 200, raw)
        fleet = json.loads(raw)
        self.assertEqual(fleet["counts"]["online"], 1)
        self.assertEqual(fleet["counts"]["ready"], 1)
        self.assertEqual(fleet["workers"][0]["gpus"][0]["state"], "ready")
        self.assertEqual(fleet["workers"][0]["gpus"][0]["freeVramGiB"], 18)
        self.assertNotIn("token", raw.decode("utf-8").lower())
    def test_all_approved_nodes_communicate_through_shared_coordinator(self):
        self.enroll()
        workers = [(self.worker_id, self.token, "First GPU")]

        # Add two separately enrolled volunteer nodes; each must opt in.
        for gpu_name in ("Second GPU", "Third GPU"):
            status, raw = self.request("/v1/gpu/enroll", body={
                "enrollmentSecret": "test-enrollment-secret-" + "x" * 24,
                "operatorConsent": True,
                "gpuName": gpu_name,
                "vramGiB": 24,
                "models": ["test-model"],
                "tasks": ["video_shot"],
            })
            self.assertEqual(status, 201, raw)
            enrolled = json.loads(raw)
            workers.append((enrolled["workerId"], enrolled["workerToken"], gpu_name))

        # All three nodes independently authenticate and publish fresh telemetry.
        for worker_id, token, _gpu_name in workers:
            headers = {
                "X-BEGAVO-Worker": worker_id,
                "Authorization": "Bearer " + token,
            }
            status, raw = self.request("/v1/gpu/heartbeat", body={
                "gpuTelemetryAvailable": True,
                "gpuIndex": 0,
                "gpuUtilization": 12,
                "freeVramGiB": 20,
                "temperatureC": 56,
                "powerW": 95,
            }, headers=headers)
            self.assertEqual(status, 200, raw)

        # The authenticated fleet view must show every node as online and ready.
        status, raw = self.get(
            "/v1/admin/gpu/fleet",
            headers={"Authorization": "Bearer " + "test-admin-token-" + "z" * 24},
        )
        self.assertEqual(status, 200, raw)
        fleet = json.loads(raw)
        self.assertEqual(fleet["counts"]["online"], 3)
        self.assertEqual(fleet["counts"]["ready"], 3)
        reported_names = {worker["gpuName"] for worker in fleet["workers"]}
        self.assertEqual(reported_names, {"Test GPU", "Second GPU", "Third GPU"})
        self.assertNotIn("workerToken", raw.decode("utf-8"))

    def test_three_independent_nodes_share_work_over_authenticated_http(self):
        self.enroll()
        workers = [self.worker_headers()]
        for gpu_name in ("Second HTTP GPU", "Third HTTP GPU"):
            status, raw = self.request("/v1/gpu/enroll", body={
                "enrollmentSecret": "test-enrollment-secret-" + "x" * 24,
                "operatorConsent": True,
                "gpuName": gpu_name,
                "vramGiB": 24,
                "models": ["test-model"],
                "tasks": ["video_shot"],
            })
            self.assertEqual(status, 201, raw)
            enrolled = json.loads(raw)
            workers.append({
                "X-BEGAVO-Worker": enrolled["workerId"],
                "Authorization": "Bearer " + enrolled["workerToken"],
            })

        telemetry = {
            "gpuTelemetryAvailable": True, "gpuIndex": 0,
            "gpuUtilization": 8, "freeVramGiB": 20,
            "temperatureC": 54, "powerW": 88,
        }
        for headers in workers:
            status, raw = self.request("/v1/gpu/heartbeat", body=telemetry, headers=headers)
            self.assertEqual(status, 200, raw)

        job = {
            "jobId": "three-node-http-fanout",
            "tasks": [
                {"taskType": "video_shot", "model": "test-model",
                 "inputRef": "shot_" + str(index), "inputDigest": str(index) * 64}
                for index in (1, 2, 3)
            ],
        }
        status, raw = self.request(
            "/v1/admin/jobs", body=job,
            headers={"Authorization": "Bearer " + "test-admin-token-" + "z" * 24},
        )
        self.assertEqual(status, 202, raw)
        created = json.loads(raw)
        self.assertEqual(created["queued"], 3)

        barrier = threading.Barrier(3)
        results, failures = [], []

        def claim(headers):
            try:
                barrier.wait(timeout=3)
                code, response = self.request("/v1/gpu/lease", body=b"{}", headers=headers)
                results.append((code, json.loads(response)))
            except Exception as exc:
                failures.append(exc)

        threads = [threading.Thread(target=claim, args=(headers,)) for headers in workers]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=5)

        self.assertFalse(any(thread.is_alive() for thread in threads))
        self.assertEqual(failures, [])
        self.assertEqual([code for code, _ in results], [200, 200, 200])
        leases = [body["task"] for _, body in results]
        self.assertTrue(all(task is not None for task in leases))
        self.assertEqual(len({task["taskId"] for task in leases}), 3)
        self.assertEqual(
            {self.coordinator.task_status(task["taskId"])["status"] for task in leases},
            {"leased"},
        )
        self.assertEqual(
            {self.coordinator.task_status(task["taskId"])["job_id"] for task in leases},
            {"three-node-http-fanout"},
        )

    def test_invalid_worker_token_is_rejected(self):
        self.enroll()
        status, _ = self.request(
            "/v1/gpu/heartbeat", body=b"{}", headers=self.worker_headers("wrong-token")
        )
        self.assertEqual(status, 403)

    def test_unknown_authenticated_route_is_not_found(self):
        self.enroll()
        status, _ = self.request(
            "/v1/gpu/not-a-route", body=b"{}", headers=self.worker_headers()
        )
        self.assertEqual(status, 404)


if __name__ == "__main__":
    unittest.main()
