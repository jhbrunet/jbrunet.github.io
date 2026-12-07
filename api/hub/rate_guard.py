"""Rate-limit protection, singleflight coalescing, and adaptive circuit breaker for upstream hosts."""

from __future__ import annotations

import email.utils
import math
import os
import threading
import time
import urllib.parse
from typing import Any, Callable, Dict, Optional, Tuple, TypeVar


T = TypeVar("T")


class RateLimitBlockedError(RuntimeError):
    """Raised when an upstream host is in cooldown or its request budget is exhausted."""

    def __init__(
        self,
        message: str,
        host: str = "",
        retry_after: float = 15.0,
        from_upstream_429: bool = False,
    ) -> None:
        super().__init__(message)
        self.host = host
        self.retry_after = max(1.0, float(retry_after))
        self.from_upstream_429 = from_upstream_429


# Conservative per-host defaults calibrated to never trigger upstream rate limits
DEFAULT_HOST_LIMITS: Dict[str, Tuple[float, float]] = {
    # (refill_tokens_per_second, max_burst_tokens)
    "www.live-timing.com": (2.0, 8.0),
    "live-timing.com": (2.0, 8.0),
    "www.fis-ski.com": (3.5, 16.0),
    "fis-ski.com": (3.5, 16.0),
    "live.fis-ski.com": (4.0, 16.0),
    "apisci.ficr.it": (3.0, 12.0),
}
FALLBACK_HOST_LIMIT: Tuple[float, float] = (2.0, 6.0)


def extract_host(url: str) -> str:
    try:
        parsed = urllib.parse.urlparse(url)
        return (parsed.hostname or "").strip().lower() or "unknown"
    except Exception:
        return "unknown"


def parse_retry_after(header_val: Optional[str], now: Optional[float] = None) -> Optional[float]:
    """Parse HTTP Retry-After header (delta-seconds or HTTP-date) into positive seconds."""
    if not header_val:
        return None
    raw = str(header_val).strip()
    if not raw:
        return None
    try:
        secs = float(raw)
        if math.isfinite(secs) and secs > 0:
            return min(secs, 300.0)
    except ValueError:
        pass
    try:
        dt_val = email.utils.parsedate_to_datetime(raw)
        if dt_val is not None:
            ref_now = time.time() if now is None else now
            delta = dt_val.timestamp() - ref_now
            if delta > 0:
                return min(delta, 300.0)
    except Exception:
        pass
    return None


class _HostState:
    __slots__ = (
        "rate",
        "burst",
        "tokens",
        "last_refill",
        "cooldown_until",
        "consecutive_errors",
        "total_requests",
        "blocked_requests",
        "last_request_at",
    )

    def __init__(self, rate: float, burst: float, now: float) -> None:
        self.rate = rate
        self.burst = burst
        self.tokens = burst
        self.last_refill = now
        self.cooldown_until = 0.0
        self.consecutive_errors = 0
        self.total_requests = 0
        self.blocked_requests = 0
        self.last_request_at = 0.0


class _InflightCall:
    __slots__ = ("event", "result", "error", "waiters")

    def __init__(self) -> None:
        self.event = threading.Event()
        self.result: Any = None
        self.error: Optional[BaseException] = None
        self.waiters = 0


class SingleflightGroup:
    """Coalesce concurrent calls sharing the same logical key into a single execution."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._inflight: Dict[str, _InflightCall] = {}
        self.coalesced_count = 0

    def do(self, key: str, fn: Callable[[], T]) -> Tuple[T, bool]:
        """
        Execute fn() once per concurrent key group.
        Returns (result, was_coalesced).
        """
        with self._lock:
            existing = self._inflight.get(key)
            if existing is not None:
                existing.waiters += 1
                self.coalesced_count += 1
                call = existing
                leader = False
            else:
                call = _InflightCall()
                self._inflight[key] = call
                leader = True

        if not leader:
            call.event.wait(timeout=25.0)
            if call.error is not None:
                raise call.error
            return call.result, True

        try:
            call.result = fn()
            return call.result, False
        except BaseException as exc:
            call.error = exc
            raise
        finally:
            with self._lock:
                self._inflight.pop(key, None)
                call.event.set()


class UpstreamRateGuard:
    """
    Thread-safe per-host token bucket + exponential backoff circuit breaker
    + singleflight coalescer protecting upstream timing providers from rate limits.
    """

    def __init__(
        self,
        clock: Callable[[], float] = time.time,
        sleeper: Callable[[float], None] = time.sleep,
    ) -> None:
        self._clock = clock
        self._sleeper = sleeper
        self._lock = threading.RLock()
        self._hosts: Dict[str, _HostState] = {}
        self.singleflight = SingleflightGroup()
        self._remote_cooldown_reader: Optional[Callable[[str], float]] = None
        self._remote_cooldown_writer: Optional[Callable[[str, float, int], None]] = None
        self._db_routed_hits = 0

    def configure_persistence(
        self,
        reader: Optional[Callable[[str], float]] = None,
        writer: Optional[Callable[[str, float, int], None]] = None,
    ) -> None:
        with self._lock:
            self._remote_cooldown_reader = reader
            self._remote_cooldown_writer = writer

    def _get_host_state(self, host: str, now: float) -> _HostState:
        st = self._hosts.get(host)
        if st is None:
            rate, burst = DEFAULT_HOST_LIMITS.get(host, FALLBACK_HOST_LIMIT)
            # Optional env overrides for deployment tuning
            if host.endswith("live-timing.com"):
                env_rate = os.environ.get("HUB_LT_RATE_PER_SEC")
                if env_rate:
                    try:
                        rate = max(0.2, float(env_rate))
                    except ValueError:
                        pass
            st = _HostState(rate=rate, burst=burst, now=now)
            self._hosts[host] = st
        return st

    def is_in_cooldown(self, host: str) -> Tuple[bool, float]:
        now = self._clock()
        with self._lock:
            st = self._get_host_state(host, now)
            until = st.cooldown_until
            if until <= now and self._remote_cooldown_reader is not None:
                try:
                    remote_until = float(self._remote_cooldown_reader(host) or 0.0)
                    if remote_until > until:
                        st.cooldown_until = remote_until
                        until = remote_until
                except Exception:
                    pass
            if until > now:
                return True, max(1.0, until - now)
            return False, 0.0

    def acquire(self, host: str, max_wait_seconds: float = 0.8) -> None:
        """
        Acquire 1 upstream request permit for `host`.
        Waits briefly (<= max_wait_seconds) if bucket is momentarily empty;
        raises RateLimitBlockedError if host is in cooldown or budget is saturated.
        """
        if os.environ.get("HUB_DISABLE_RATE_GUARD") == "1":
            return

        now = self._clock()
        sleep_needed = 0.0

        with self._lock:
            st = self._get_host_state(host, now)
            # Sync external cooldown if configured
            if st.cooldown_until <= now and self._remote_cooldown_reader is not None:
                try:
                    remote_until = float(self._remote_cooldown_reader(host) or 0.0)
                    if remote_until > st.cooldown_until:
                        st.cooldown_until = remote_until
                except Exception:
                    pass

            if st.cooldown_until > now:
                st.blocked_requests += 1
                remaining = max(1.0, st.cooldown_until - now)
                raise RateLimitBlockedError(
                    f"Host {host} is in rate-limit cooldown for {remaining:.1f}s",
                    host=host,
                    retry_after=remaining,
                    from_upstream_429=True,
                )

            elapsed = max(0.0, now - st.last_refill)
            if elapsed > 0:
                st.tokens = min(st.burst, st.tokens + elapsed * st.rate)
                st.last_refill = now

            if st.tokens >= 1.0:
                st.tokens -= 1.0
                st.total_requests += 1
                st.last_request_at = now
                return

            needed = (1.0 - st.tokens) / st.rate
            if needed <= max_wait_seconds:
                st.tokens -= 1.0
                st.total_requests += 1
                st.last_request_at = now + needed
                sleep_needed = needed
            else:
                st.blocked_requests += 1
                raise RateLimitBlockedError(
                    f"Local rate budget saturated for {host}; retry in {needed:.1f}s",
                    host=host,
                    retry_after=max(2.0, needed),
                    from_upstream_429=False,
                )

        if sleep_needed > 0:
            self._sleeper(sleep_needed)

    def record_success(self, host: str) -> None:
        now = self._clock()
        with self._lock:
            st = self._get_host_state(host, now)
            st.consecutive_errors = 0
            if st.cooldown_until <= now:
                st.cooldown_until = 0.0

    def record_rate_limit(
        self,
        host: str,
        retry_after_header: Optional[str] = None,
        status_code: int = 429,
    ) -> float:
        """Record an upstream 429/503 rate limit and engage adaptive exponential cooldown."""
        now = self._clock()
        parsed_ra = parse_retry_after(retry_after_header, now=now)
        with self._lock:
            st = self._get_host_state(host, now)
            st.consecutive_errors += 1
            base = 10.0 if status_code == 429 else 4.0
            exp_backoff = min(180.0, base * (2 ** min(st.consecutive_errors - 1, 5)))
            cooldown = max(parsed_ra or 0.0, exp_backoff)
            st.cooldown_until = max(st.cooldown_until, now + cooldown)
            st.tokens = 0.0
            st.last_refill = now
            err_count = st.consecutive_errors
            until = st.cooldown_until
            writer = self._remote_cooldown_writer

        if writer is not None:
            try:
                writer(host, until, err_count)
            except Exception:
                pass
        return cooldown

    def record_db_routed_hit(self) -> None:
        with self._lock:
            self._db_routed_hits += 1

    def snapshot_stats(self) -> Dict[str, Any]:
        now = self._clock()
        with self._lock:
            total_reqs = sum(st.total_requests for st in self._hosts.values())
            blocked = sum(st.blocked_requests for st in self._hosts.values())
            hosts_out = {}
            for h, st in self._hosts.items():
                hosts_out[h] = {
                    "total_requests": st.total_requests,
                    "blocked_requests": st.blocked_requests,
                    "cooldown_remaining_s": round(max(0.0, st.cooldown_until - now), 1),
                    "consecutive_errors": st.consecutive_errors,
                }
            return {
                "upstream_requests": total_reqs,
                "blocked_requests": blocked,
                "coalesced_requests": self.singleflight.coalesced_count,
                "db_routed_hits": self._db_routed_hits,
                "hosts": hosts_out,
            }

    def reset(self) -> None:
        with self._lock:
            self._hosts.clear()
            self.singleflight.coalesced_count = 0
            self._db_routed_hits = 0


rate_guard = UpstreamRateGuard()
