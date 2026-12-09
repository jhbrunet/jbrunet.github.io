"""ASGI unit tests for zero-PII anonymous count-only interest telemetry (zero httpx)."""

from __future__ import annotations

import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

from api.hub import interest as interest_mod
from tests.backend.test_api_endpoints import call_asgi


class TestInterestTelemetry(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self._orig_path = interest_mod._TMP_COUNTS_PATH
        interest_mod._TMP_COUNTS_PATH = Path(self._tmpdir.name) / "interest_test.json"
        for k in interest_mod.VALID_INTEREST_TOPICS:
            interest_mod._MEMORY_COUNTS[k] = 0
        interest_mod.reset_interest_rate_limits()
        self._env_patch = mock.patch.dict(
            os.environ,
            {
                "UPSTASH_REDIS_REST_URL": "",
                "UPSTASH_REDIS_REST_TOKEN": "",
                "KV_REST_API_URL": "",
                "KV_REST_API_TOKEN": "",
            },
        )
        self._env_patch.start()

    def tearDown(self) -> None:
        self._env_patch.stop()
        interest_mod._TMP_COUNTS_PATH = self._orig_path
        self._tmpdir.cleanup()

    def test_get_and_vote_unvote_counts_only(self) -> None:
        status, headers, body = call_asgi("GET", "/api/hub/interest")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("cache-control"), "no-store")
        self.assertTrue(body["ok"])
        self.assertEqual(body["privacy"], "counts_only_no_pii")
        self.assertEqual(body["counts"]["private-on-snow"], 0)

        s1, _, body1 = call_asgi(
            "POST",
            "/api/hub/interest",
            body=json.dumps({"topic_id": "private-on-snow", "action": "vote"}).encode("utf-8"),
            headers=[(b"content-type", b"application/json")],
        )
        self.assertEqual(s1, 200)
        self.assertEqual(body1["counts"]["private-on-snow"], 1)

        s2, _, body2 = call_asgi(
            "POST",
            "/api/hub/interest",
            body=json.dumps({"topic_id": "private-on-snow", "action": "unvote"}).encode("utf-8"),
            headers=[(b"content-type", b"application/json")],
        )
        self.assertEqual(s2, 200)
        self.assertEqual(body2["counts"]["private-on-snow"], 0)

        # Clamped at >= 0
        s3, _, body3 = call_asgi(
            "POST",
            "/api/hub/interest",
            body=json.dumps({"topic_id": "private-on-snow", "action": "unvote"}).encode("utf-8"),
            headers=[(b"content-type", b"application/json")],
        )
        self.assertEqual(s3, 200)
        self.assertEqual(body3["counts"]["private-on-snow"], 0)

    def test_rejects_pii_and_unknown_topics(self) -> None:
        s_pii, _, _ = call_asgi(
            "POST",
            "/api/hub/interest",
            body=json.dumps(
                {
                    "topic_id": "private-on-snow",
                    "action": "vote",
                    "email": "user@example.com",
                    "name": "Test User",
                }
            ).encode("utf-8"),
            headers=[(b"content-type", b"application/json")],
        )
        self.assertEqual(s_pii, 422)

        s_bad, _, _ = call_asgi(
            "POST",
            "/api/hub/interest",
            body=json.dumps({"topic_id": "fake-product", "action": "vote"}).encode("utf-8"),
            headers=[(b"content-type", b"application/json")],
        )
        self.assertEqual(s_bad, 422)

    def test_rate_limits_excessive_votes(self) -> None:
        headers = [
            (b"content-type", b"application/json"),
            (b"x-forwarded-for", b"203.0.113.42"),
        ]
        payload = json.dumps({"topic_id": "private-on-snow", "action": "vote"}).encode("utf-8")
        for _ in range(interest_mod._RL_MAX_VOTES_PER_WINDOW):
            status, _, _ = call_asgi("POST", "/api/hub/interest", body=payload, headers=headers)
            self.assertEqual(status, 200)
        status_blocked, resp_headers, body_blocked = call_asgi(
            "POST", "/api/hub/interest", body=payload, headers=headers
        )
        self.assertEqual(status_blocked, 429)
        self.assertEqual(body_blocked["error"], "rate_limited")
        self.assertIn("retry-after", resp_headers)

    def test_latest_scored_date_endpoint(self) -> None:
        status, _, body = call_asgi("GET", "/api/hub/races/latest-date")
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])
        self.assertRegex(body["date"], r"^\d{4}-\d{2}-\d{2}$")


if __name__ == "__main__":
    unittest.main()
