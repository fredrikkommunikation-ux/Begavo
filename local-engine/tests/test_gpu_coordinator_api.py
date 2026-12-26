import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gpu_coordinator_api import SlidingWindowLimiter


class SlidingWindowLimiterTests(unittest.TestCase):
    def test_enforces_limit_until_window_expires(self):
        now = [100.0]
        limiter = SlidingWindowLimiter(clock=lambda: now[0])
        self.assertTrue(limiter.allow("worker-a", 2, 60))
        self.assertTrue(limiter.allow("worker-a", 2, 60))
        self.assertFalse(limiter.allow("worker-a", 2, 60))
        now[0] = 161.0
        self.assertTrue(limiter.allow("worker-a", 2, 60))

    def test_limits_are_independent_per_worker(self):
        limiter = SlidingWindowLimiter(clock=lambda: 100.0)
        self.assertTrue(limiter.allow("worker-a", 1, 60))
        self.assertTrue(limiter.allow("worker-b", 1, 60))
        self.assertFalse(limiter.allow("worker-a", 1, 60))

    def test_zero_limit_rejects_all_requests(self):
        limiter = SlidingWindowLimiter(clock=lambda: 100.0)
        self.assertFalse(limiter.allow("enroll:127.0.0.1", 0, 60))


if __name__ == "__main__":
    unittest.main()
