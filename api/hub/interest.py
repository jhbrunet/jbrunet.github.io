"""Privacy-first anonymous count-only interest gauge telemetry for /shop (Alpine Lab).

Zero PII is collected, accepted, logged, or stored:
- Only integer counters per fixed topic_id are persisted.
- Automatically persists globally via Upstash Redis / Vercel KV REST API when
  UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL +
  KV_REST_API_TOKEN) environment variables are configured.
- Falls back cleanly to atomic /tmp JSON + in-memory counters locally or when
  external KV env vars are unset.
"""

from __future__ import annotations

from collections import deque
import hashlib
import json
import os
from pathlib import Path
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Deque, Dict, Optional, Tuple


VALID_INTEREST_TOPICS: Tuple[str, ...] = (
    "private-on-snow",
    "video-line-review",
    "fis-points-strategy",
    "alpine-lab-projects",
)

_REDIS_HASH_KEY = "jbrunet:interest:counts:v1"
_TMP_COUNTS_PATH = Path(
    os.environ.get("JBRUNET_INTEREST_FILE", "/tmp/jbrunet_interest_counts_v1.json")
)
_LOCK = threading.Lock()
_MEMORY_COUNTS: Dict[str, int] = {topic: 0 for topic in VALID_INTEREST_TOPICS}

# Ephemeral process-local salt so raw client IPs are never stored or logged
_RL_SALT = secrets.token_bytes(16)
_RL_WINDOW_SECONDS = 60.0
_RL_MAX_VOTES_PER_WINDOW = 20
_RL_BUCKETS: Dict[str, Deque[float]] = {}


class InterestRateLimitError(RuntimeError):
    """Raised when a client exceeds the per-window vote rate limit."""

    def __init__(self, retry_after: float = 60.0) -> None:
        super().__init__("Too many interest vote requests; please retry shortly.")
        self.retry_after = max(1.0, float(retry_after))


def check_interest_rate_limit(client_key: str, now: Optional[float] = None) -> None:
    """Enforce a zero-PII sliding-window vote rate limit using an ephemeral salted digest."""
    if os.environ.get("HUB_DISABLE_INTEREST_RATE_LIMIT") == "1":
        return
    ts = time.monotonic() if now is None else float(now)
    digest = hashlib.sha256(_RL_SALT + (client_key or "anon").encode("utf-8")).hexdigest()[:24]
    with _LOCK:
        bucket = _RL_BUCKETS.get(digest)
        if bucket is None:
            bucket = deque()
            _RL_BUCKETS[digest] = bucket
        cutoff = ts - _RL_WINDOW_SECONDS
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= _RL_MAX_VOTES_PER_WINDOW:
            retry_after = max(1.0, _RL_WINDOW_SECONDS - (ts - bucket[0]))
            raise InterestRateLimitError(retry_after=retry_after)
        bucket.append(ts)
        # Bound memory footprint under high unique-client churn
        if len(_RL_BUCKETS) > 4096:
            stale_keys = [
                k for k, dq in _RL_BUCKETS.items() if not dq or dq[-1] <= cutoff
            ]
            for k in stale_keys:
                _RL_BUCKETS.pop(k, None)


def reset_interest_rate_limits() -> None:
    """Clear ephemeral rate-limit buckets (used by unit tests)."""
    with _LOCK:
        _RL_BUCKETS.clear()


def _zero_counts() -> Dict[str, int]:
    return {topic: 0 for topic in VALID_INTEREST_TOPICS}


def _get_kv_credentials() -> Optional[Tuple[str, str]]:
    url = (
        os.environ.get("UPSTASH_REDIS_REST_URL")
        or os.environ.get("KV_REST_API_URL")
        or ""
    ).strip().rstrip("/")
    token = (
        os.environ.get("UPSTASH_REDIS_REST_TOKEN")
        or os.environ.get("KV_REST_API_TOKEN")
        or ""
    ).strip()
    if url and token:
        return (url, token)
    return None


def _kv_command(creds: Tuple[str, str], command: list[str]) -> object:
    url, token = creds
    payload = json.dumps(command).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=3.0) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
        return raw.get("result")


def _kv_get_counts(creds: Tuple[str, str]) -> Optional[Dict[str, int]]:
    try:
        res = _kv_command(creds, ["HGETALL", _REDIS_HASH_KEY])
        counts = _zero_counts()
        if isinstance(res, list):
            for i in range(0, len(res) - 1, 2):
                k = str(res[i])
                if k in counts:
                    try:
                        counts[k] = max(0, int(res[i + 1]))
                    except (TypeError, ValueError):
                        counts[k] = 0
        elif isinstance(res, dict):
            for k, v in res.items():
                if k in counts:
                    try:
                        counts[k] = max(0, int(v))
                    except (TypeError, ValueError):
                        counts[k] = 0
        return counts
    except Exception:
        return None


def _kv_mutate_count(
    creds: Tuple[str, str], topic_id: str, delta: int
) -> Optional[Dict[str, int]]:
    try:
        new_val = _kv_command(creds, ["HINCRBY", _REDIS_HASH_KEY, topic_id, str(delta)])
        if isinstance(new_val, int) and new_val < 0:
            _kv_command(creds, ["HSET", _REDIS_HASH_KEY, topic_id, "0"])
        return _kv_get_counts(creds)
    except Exception:
        return None


def _read_tmp_counts() -> Dict[str, int]:
    counts = _zero_counts()
    counts.update(_MEMORY_COUNTS)
    try:
        if _TMP_COUNTS_PATH.exists():
            data = json.loads(_TMP_COUNTS_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                for topic in VALID_INTEREST_TOPICS:
                    raw_val = data.get(topic, counts[topic])
                    try:
                        counts[topic] = max(0, int(raw_val))
                    except (TypeError, ValueError):
                        counts[topic] = 0
    except Exception:
        pass
    return counts


def _write_tmp_counts(counts: Dict[str, int]) -> None:
    for topic in VALID_INTEREST_TOPICS:
        _MEMORY_COUNTS[topic] = max(0, int(counts.get(topic, 0)))
    try:
        _TMP_COUNTS_PATH.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = _TMP_COUNTS_PATH.with_suffix(".tmp")
        tmp_path.write_text(
            json.dumps({t: _MEMORY_COUNTS[t] for t in VALID_INTEREST_TOPICS}),
            encoding="utf-8",
        )
        tmp_path.replace(_TMP_COUNTS_PATH)
    except Exception:
        pass


def get_interest_counts() -> Dict[str, object]:
    """Return anonymous click counts for all concepts without storing any PII."""
    creds = _get_kv_credentials()
    if creds is not None:
        kv_counts = _kv_get_counts(creds)
        if kv_counts is not None:
            return {
                "ok": True,
                "counts": kv_counts,
                "storage": "kv_redis",
                "privacy": "counts_only_no_pii",
            }

    with _LOCK:
        counts = _read_tmp_counts()
        _MEMORY_COUNTS.update(counts)
    return {
        "ok": True,
        "counts": counts,
        "storage": "memory+tmp",
        "privacy": "counts_only_no_pii",
    }


def record_interest_vote(topic_id: str, action: str) -> Dict[str, object]:
    """Increment or decrement a single anonymous integer topic counter."""
    clean_topic = (topic_id or "").strip()
    clean_action = (action or "").strip().lower()
    if clean_topic not in VALID_INTEREST_TOPICS:
        raise ValueError(
            f"Unknown topic_id '{clean_topic}'. Allowed: {', '.join(VALID_INTEREST_TOPICS)}"
        )
    if clean_action not in ("vote", "unvote"):
        raise ValueError("action must be 'vote' or 'unvote'")

    delta = 1 if clean_action == "vote" else -1

    creds = _get_kv_credentials()
    if creds is not None:
        kv_counts = _kv_mutate_count(creds, clean_topic, delta)
        if kv_counts is not None:
            return {
                "ok": True,
                "counts": kv_counts,
                "storage": "kv_redis",
                "privacy": "counts_only_no_pii",
            }

    with _LOCK:
        counts = _read_tmp_counts()
        counts[clean_topic] = max(0, counts.get(clean_topic, 0) + delta)
        _write_tmp_counts(counts)

    return {
        "ok": True,
        "counts": counts,
        "storage": "memory+tmp",
        "privacy": "counts_only_no_pii",
    }
