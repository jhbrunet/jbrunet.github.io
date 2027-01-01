"""3-tier persistent Timing Hub database (Memory L1 + SQLite WAL L2 + Upstash KV / Turso L3).

Provides:
- Normalized relational persistence for live & finished races, per-athlete terminal routing,
  change/derived revision tracking, finalized FIS race archives, archived daily race boards,
  and per-host rate-limit cooldown state.
- Intelligent race lifecycle classification (PRE_RACE -> LIVE_ACTIVE <-> LIVE_IDLE ->
  INTERMISSION -> POST_RACE_SETTLING -> FINALIZED).
- Zero extra pip dependencies: stdlib sqlite3 (WAL mode) + urllib.request REST/pipeline
  adapters for Upstash Redis / Vercel KV and Turso / libSQL.
"""

from __future__ import annotations

import base64
import copy
import datetime as dt
import gzip
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import threading
import time
import urllib.error
import urllib.request
import uuid
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple

from api.hub.cache import shared_cache
from api.hub.fis_math import is_hub_race


LIFECYCLE_PRE_RACE = "PRE_RACE"
LIFECYCLE_LIVE_ACTIVE = "LIVE_ACTIVE"
LIFECYCLE_LIVE_IDLE = "LIVE_IDLE"
LIFECYCLE_INTERMISSION = "INTERMISSION"
LIFECYCLE_POST_RACE_SETTLING = "POST_RACE_SETTLING"
LIFECYCLE_FINALIZED = "FINALIZED"

TERMINAL_STATUSES = frozenset(
    {
        "QLF",
        "DNF",
        "DNF1",
        "DNF2",
        "DNF3",
        "DNS",
        "DNS1",
        "DNS2",
        "DNS3",
        "DSQ",
        "DSQ1",
        "DSQ2",
        "DSQ3",
        "DNQ",
        "DNQ2",
        "NPS",
        "NO_TIME",
    }
)

BETWEEN_RUNS_STATUSES = frozenset({"RUN1_FINISHED", "PENDING_R2", "PENDING_R3"})

_GZIP_PREFIX = "gz:"
_KV_PREFIX = "jbrunet:hub:v3"
_SQLITE_CACHE_VERSION = 4
_SWEEP_KEY = "sweep:covered-races"
_SWEEP_STAGES = ("race", "fis", "done")


def is_terminal_status(status: str) -> bool:
    return (status or "").strip().upper() in TERMINAL_STATUSES


def compute_athlete_content_hash(raw_fields: Dict[str, Any]) -> str:
    """Stable SHA-1 digest of an athlete's raw timing/profile fields for correction detection."""
    canonical = json.dumps(raw_fields, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha1(canonical.encode("utf-8")).hexdigest()[:16]


def _has_official_results_pdf(pdf_reports: Sequence[Dict[str, Any]]) -> bool:
    for rep in pdf_reports or ():
        lbl = str(rep.get("label") or "").lower()
        if any(
            inter in lbl
            for inter in (
                "run 1",
                "1st run",
                "manche 1",
                "start list",
                "liste départ",
                "liste depart",
                "condensed st",
                "intermediate",
            )
        ):
            continue
        if any(
            tok in lbl
            for tok in (
                "race result",
                "official result",
                "unofficial result",
                "final result",
                "penalty calc",
                "calcul pénalit",
                "calcul penalit",
                "résultats finaux",
                "resultats finaux",
                "résultats officiels",
                "resultats officiels",
            )
        ):
            return True
    return False


def _min_live_poll_seconds() -> float:
    raw = os.environ.get("HUB_LIVE_MIN_POLL_SECONDS")
    if raw is not None and raw.strip() != "":
        try:
            return max(0.0, float(raw))
        except ValueError:
            pass
    return 2.5


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is not None and raw.strip() != "":
        try:
            return max(0.0, float(raw))
        except ValueError:
            pass
    return default


def classify_race_lifecycle(
    *,
    online: bool,
    race_date_iso: Optional[str],
    athletes: Sequence[Dict[str, Any]],
    hide_times_mode: int,
    pdf_reports: Sequence[Dict[str, Any]],
    refresh_seconds: int,
    last_data_change_at: float,
    now: float,
    today: Optional[dt.date] = None,
    has_official_fis_results: bool = False,
    previously_finalized: bool = False,
    previous_finalize_reason: Optional[str] = None,
) -> Tuple[str, bool, Optional[str], Optional[float], Optional[int]]:
    """
    Intelligently classify race lifecycle and optimal upstream/client poll cadence.

    Returns:
      (lifecycle, is_finalized, finalize_reason, upstream_recheck_interval_s, client_poll_ms)
    When finalized, upstream_recheck_interval_s and client_poll_ms are None (zero live polling).
    """
    if previously_finalized:
        return (
            LIFECYCLE_FINALIZED,
            True,
            previous_finalize_reason or "finalized_locked",
            None,
            None,
        )

    if today is not None:
        ref_today = today
    elif now >= 946684800.0:
        ref_today = dt.datetime.fromtimestamp(now).date()
    else:
        ref_today = dt.date.today()
    min_live = _min_live_poll_seconds()
    ref_sec = max(2.0, float(refresh_seconds or 10))

    if online:
        any_on_course = any(bool(a.get("is_on_course")) for a in athletes)
        recently_changed = (now - last_data_change_at) <= 45.0
        if any_on_course or recently_changed:
            upstream_gap = 0.0 if min_live == 0.0 else max(min_live, min(ref_sec, 3.0))
            client_ms = int(max(3000, min(5000, upstream_gap * 1000 + 350)))
            return (LIFECYCLE_LIVE_ACTIVE, False, None, upstream_gap, client_ms)
        upstream_gap = 0.0 if min_live == 0.0 else max(min_live * 2.5, min(ref_sec, 8.0))
        client_ms = int(max(7500, min(12000, upstream_gap * 1000 + 500)))
        return (LIFECYCLE_LIVE_IDLE, False, None, upstream_gap, client_ms)

    # Race is offline (online == False)
    days_old: Optional[int] = None
    if race_date_iso:
        try:
            days_old = (ref_today - dt.date.fromisoformat(race_date_iso)).days
        except ValueError:
            days_old = None

    total = len(athletes)
    finishers = 0
    on_course = 0
    between_runs = 0
    not_started = 0
    terminal = 0
    for a in athletes:
        st = str(a.get("status") or "").upper()
        if a.get("is_on_course") or st == "ON_COURSE":
            on_course += 1
        elif st == "QLF":
            finishers += 1
            terminal += 1
        elif st in TERMINAL_STATUSES:
            terminal += 1
        elif st in BETWEEN_RUNS_STATUSES:
            between_runs += 1
        elif st == "NOT_STARTED":
            not_started += 1

    has_results_pdf = _has_official_results_pdf(pdf_reports)

    # 1. Historical race (>= 2 calendar days in the past across all global timezones):
    #    permanently done — lock immediately so it NEVER touches live-timing.com again.
    if days_old is not None and days_old >= 2:
        return (LIFECYCLE_FINALIZED, True, "historical_race_completed", None, None)

    # 2. Official FIS race results already published & archived
    if has_official_fis_results and finishers > 0 and hide_times_mode == 0:
        return (LIFECYCLE_FINALIZED, True, "official_fis_results_published", None, None)

    # 3. Yesterday's race with finishers and no mid-race unfinished runs
    if (
        days_old is not None
        and days_old == 1
        and finishers > 0
        and on_course == 0
        and between_runs == 0
        and hide_times_mode != 2
        and (not_started == 0 or has_results_pdf)
    ):
        return (LIFECYCLE_FINALIZED, True, "completed_previous_day", None, None)

    # 4. Today/recent hHT=2 hidden race — wait until unhidden or historical cutoff
    if hide_times_mode == 2:
        gap = 0.0 if min_live == 0.0 else 45.0
        return (LIFECYCLE_INTERMISSION, False, None, gap, 45000)

    # 5. Start list / pre-race (nobody started yet)
    if total == 0 or (finishers == 0 and between_runs == 0 and on_course == 0 and terminal == 0):
        gap = 0.0 if min_live == 0.0 else 30.0
        return (LIFECYCLE_PRE_RACE, False, None, gap, 30000)

    # 6. Active intermission between runs (Run 1 finished, Run 2 not started yet)
    if on_course > 0 or between_runs > 0 or (finishers == 0 and not_started > 0):
        gap = 0.0 if min_live == 0.0 else 30.0
        return (LIFECYCLE_INTERMISSION, False, None, gap, 30000)

    quiet_seconds = max(0.0, now - last_data_change_at)
    pdf_settle = _env_float("HUB_FINALIZE_PDF_SETTLE_SECONDS", 1200.0)
    plain_settle = _env_float("HUB_FINALIZE_SETTLE_SECONDS", 5400.0)

    # 7. All racers have terminal status (QLF/DNF/DNS/DSQ/DNQ)
    if finishers > 0 and not_started == 0:
        window = pdf_settle if has_results_pdf else plain_settle
        if quiet_seconds >= window:
            return (LIFECYCLE_FINALIZED, True, "all_finishers_settled", None, None)
        gap = 0.0 if min_live == 0.0 else 120.0
        return (LIFECYCLE_POST_RACE_SETTLING, False, None, gap, 60000)

    # 8. Finishers exist + remaining unused start-list bibs (common for late scratches or C2/N)
    if finishers > 0 and not_started > 0:
        window = (pdf_settle * 1.5) if has_results_pdf else max(plain_settle, 7200.0)
        if quiet_seconds >= window:
            reason = "official_pdf_settled" if has_results_pdf else "inactive_race_settled"
            return (LIFECYCLE_FINALIZED, True, reason, None, None)
        if has_results_pdf:
            gap = 0.0 if min_live == 0.0 else 90.0
            return (LIFECYCLE_POST_RACE_SETTLING, False, None, gap, 60000)
        gap = 0.0 if min_live == 0.0 else 45.0
        return (LIFECYCLE_INTERMISSION, False, None, gap, 45000)

    # 9. Edge case: all athletes terminal with 0 QLF finishers (e.g. cancelled/all DNF)
    if terminal == total and total > 0:
        if (days_old is not None and days_old >= 1) or quiet_seconds >= plain_settle:
            return (LIFECYCLE_FINALIZED, True, "all_terminal_settled", None, None)
        gap = 0.0 if min_live == 0.0 else 120.0
        return (LIFECYCLE_POST_RACE_SETTLING, False, None, gap, 60000)

    gap = 0.0 if min_live == 0.0 else 45.0
    return (LIFECYCLE_INTERMISSION, False, None, gap, 45000)


# ---------------------------------------------------------------------------
# Compact JSON/Gzip helpers for remote L3 stores
# ---------------------------------------------------------------------------

def _encode_blob(obj: Any) -> str:
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    if len(raw) > 8192:
        compressed = gzip.compress(raw.encode("utf-8"), compresslevel=6)
        return _GZIP_PREFIX + base64.b64encode(compressed).decode("ascii")
    return raw


def _decode_blob(raw: Optional[str]) -> Optional[Any]:
    if not raw or not isinstance(raw, str):
        return None
    try:
        if raw.startswith(_GZIP_PREFIX):
            buf = base64.b64decode(raw[len(_GZIP_PREFIX):].encode("ascii"))
            return json.loads(gzip.decompress(buf).decode("utf-8"))
        return json.loads(raw)
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Remote L3 Adapter 1: Upstash Redis / Vercel KV REST API (zero extra deps)
# ---------------------------------------------------------------------------

class _UpstashKvAdapter:
    """Zero-dependency Upstash Redis / Vercel KV REST adapter with /pipeline batching."""

    def __init__(self, url: str, token: str, timeout: float = 3.5) -> None:
        self.url = url.strip().rstrip("/")
        self.token = token.strip()
        self.timeout = timeout
        self.name = "kv_redis"

    def _pipeline(self, commands: List[List[str]]) -> Optional[List[Any]]:
        if not commands:
            return []
        body = json.dumps(commands, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            f"{self.url}/pipeline",
            data=body,
            method="POST",
            headers={
                "Authorization": f"Bearer {self.token}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                parsed = json.loads(resp.read().decode("utf-8"))
            if isinstance(parsed, list):
                return [item.get("result") if isinstance(item, dict) else None for item in parsed]
            return None
        except Exception:
            return None

    def _meta_key(self, source_type: str, lt_id: int) -> str:
        return f"{_KV_PREFIX}:race:{source_type}:{lt_id}:meta"

    def _athletes_key(self, source_type: str, lt_id: int) -> str:
        return f"{_KV_PREFIX}:race:{source_type}:{lt_id}:athletes"

    def _lock_key(self, source_type: str, lt_id: int) -> str:
        return f"{_KV_PREFIX}:lock:{source_type}:{lt_id}"

    def acquire_lock(self, source_type: str, lt_id: int, ttl_ms: int = 8000) -> Optional[str]:
        token = uuid.uuid4().hex[:12]
        res = self._pipeline([["SET", self._lock_key(source_type, lt_id), token, "NX", "PX", str(ttl_ms)]])
        if res and res[0] == "OK":
            return token
        return None

    def release_lock(self, source_type: str, lt_id: int, token: Optional[str]) -> None:
        if not token:
            return
        self._pipeline([["DEL", self._lock_key(source_type, lt_id)]])

    def load_race(self, source_type: str, lt_id: int) -> Optional[Tuple[Dict[str, Any], Dict[str, Dict[str, Any]]]]:
        res = self._pipeline(
            [
                ["GET", self._meta_key(source_type, lt_id)],
                ["HGETALL", self._athletes_key(source_type, lt_id)],
            ]
        )
        if not res or not res[0]:
            return None
        meta = _decode_blob(res[0])
        if not isinstance(meta, dict):
            return None
        athletes_raw = res[1]
        athletes: Dict[str, Dict[str, Any]] = {}
        if isinstance(athletes_raw, list):
            for i in range(0, len(athletes_raw) - 1, 2):
                k = str(athletes_raw[i])
                v = _decode_blob(athletes_raw[i + 1])
                if isinstance(v, dict):
                    athletes[k] = v
        elif isinstance(athletes_raw, dict):
            for k, raw_v in athletes_raw.items():
                v = _decode_blob(raw_v)
                if isinstance(v, dict):
                    athletes[str(k)] = v
        return meta, athletes

    def save_race_delta(
        self,
        source_type: str,
        lt_id: int,
        meta: Dict[str, Any],
        upserted_athletes: Dict[str, Dict[str, Any]],
        deleted_keys: Sequence[str],
        full_replace: bool,
        is_finalized: bool,
    ) -> None:
        mkey = self._meta_key(source_type, lt_id)
        akey = self._athletes_key(source_type, lt_id)
        cmds: List[List[str]] = []
        if full_replace:
            cmds.append(["DEL", akey])
        if deleted_keys and not full_replace:
            cmds.append(["HDEL", akey, *[str(k) for k in deleted_keys]])
        if upserted_athletes:
            # Chunk HSET commands cleanly to avoid oversized payloads
            items = list(upserted_athletes.items())
            for i in range(0, len(items), 50):
                batch: List[str] = ["HSET", akey]
                for ak, adict in items[i : i + 50]:
                    batch.append(str(ak))
                    batch.append(_encode_blob(adict))
                cmds.append(batch)
        meta_blob = _encode_blob(meta)
        if is_finalized:
            # Finalized races persist permanently without TTL (never expire!)
            cmds.append(["SET", mkey, meta_blob])
            cmds.append(["PERSIST", akey])
        else:
            ttl = str(48 * 3600)
            cmds.append(["SET", mkey, meta_blob, "EX", ttl])
            cmds.append(["EXPIRE", akey, ttl])
        self._pipeline(cmds)

    def delete_race(self, source_type: str, lt_id: int) -> bool:
        res = self._pipeline(
            [["DEL", self._meta_key(source_type, lt_id), self._athletes_key(source_type, lt_id)]]
        )
        return bool(res) and res[0] is not None

    def get_json(self, key: str) -> Optional[Any]:
        res = self._pipeline([["GET", f"{_KV_PREFIX}:{key}"]])
        if res and isinstance(res[0], str):
            return _decode_blob(res[0])
        return None

    def set_json(self, key: str, value: Any, ttl_seconds: Optional[int] = None) -> None:
        full_key = f"{_KV_PREFIX}:{key}"
        blob = _encode_blob(value)
        if ttl_seconds is None:
            self._pipeline([["SET", full_key, blob]])
        else:
            self._pipeline([["SET", full_key, blob, "EX", str(max(1, int(ttl_seconds)))]])

    def delete_json(self, key: str) -> bool:
        res = self._pipeline([["DEL", f"{_KV_PREFIX}:{key}"]])
        return bool(res) and res[0] is not None

    def scan_page(self, stage: str, cursor: str) -> Optional[Tuple[str, List[Any]]]:
        """One page of stored race metas ("race") or official result sheets ("fis"); cursor "0" ends."""
        pattern = f"{_KV_PREFIX}:race:*:meta" if stage == "race" else f"{_KV_PREFIX}:fis:v3:race:*"
        res = self._pipeline([["SCAN", cursor, "MATCH", pattern, "COUNT", "200"]])
        if not res or not isinstance(res[0], list) or len(res[0]) != 2:
            return None
        next_cursor, keys = str(res[0][0]), res[0][1] or []
        if not keys:
            return next_cursor, []
        blobs = self._pipeline([["MGET", *keys[i : i + 25]] for i in range(0, len(keys), 25)])
        if blobs is None or any(not isinstance(b, list) for b in blobs):
            return None
        return next_cursor, [_decode_blob(b) for chunk in blobs for b in chunk if b]


# ---------------------------------------------------------------------------
# Remote L3 Adapter 2: Turso / libSQL HTTP Pipeline API (zero extra deps)
# ---------------------------------------------------------------------------

class _TursoHttpAdapter:
    """Zero-dependency Turso / libSQL Hrana v2 HTTP pipeline adapter."""

    def __init__(self, url: str, token: str, timeout: float = 4.0) -> None:
        clean = url.strip().rstrip("/")
        if clean.startswith("libsql://"):
            clean = "https://" + clean[len("libsql://"):]
        self.pipeline_url = f"{clean}/v2/pipeline"
        self.token = token.strip()
        self.timeout = timeout
        self.name = "turso"
        self._schema_ready = False
        self._lock = threading.Lock()

    @staticmethod
    def _arg(val: Any) -> Dict[str, Any]:
        if val is None:
            return {"type": "null"}
        if isinstance(val, bool):
            return {"type": "integer", "value": "1" if val else "0"}
        if isinstance(val, int):
            return {"type": "integer", "value": str(val)}
        if isinstance(val, float):
            return {"type": "float", "value": val}
        return {"type": "text", "value": str(val)}

    @staticmethod
    def _decode_cell(cell: Dict[str, Any]) -> Any:
        ctype = cell.get("type")
        if ctype == "null":
            return None
        if ctype == "integer":
            return int(cell["value"])
        if ctype == "float":
            return float(cell["value"])
        return cell.get("value")

    def _exec_batch(self, stmts: List[Tuple[str, Sequence[Any]]]) -> Optional[List[List[Dict[str, Any]]]]:
        reqs: List[Dict[str, Any]] = []
        for sql, params in stmts:
            reqs.append(
                {
                    "type": "execute",
                    "stmt": {"sql": sql, "args": [self._arg(p) for p in params]},
                }
            )
        reqs.append({"type": "close"})
        body = json.dumps({"requests": reqs}).encode("utf-8")
        req = urllib.request.Request(
            self.pipeline_url,
            data=body,
            method="POST",
            headers={
                "Authorization": f"Bearer {self.token}",
                "Content-Type": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                parsed = json.loads(resp.read().decode("utf-8"))
            results = parsed.get("results") or []
            out: List[List[Dict[str, Any]]] = []
            for item in results:
                if item.get("type") != "ok":
                    continue
                response = item.get("response") or {}
                if response.get("type") != "execute":
                    continue
                res = response.get("result") or {}
                cols = [c.get("name", f"c{i}") for i, c in enumerate(res.get("cols") or [])]
                rows_out: List[Dict[str, Any]] = []
                for row in res.get("rows") or []:
                    rows_out.append(
                        {cols[i]: self._decode_cell(cell) for i, cell in enumerate(row) if i < len(cols)}
                    )
                out.append(rows_out)
            return out
        except Exception:
            return None

    def _ensure_schema(self) -> None:
        if self._schema_ready:
            return
        with self._lock:
            if self._schema_ready:
                return
            res = self._exec_batch(
                [
                    (
                        "CREATE TABLE IF NOT EXISTS hub_races ("
                        "source_type TEXT NOT NULL, lt_id INTEGER NOT NULL, "
                        "meta_blob TEXT NOT NULL, is_finalized INTEGER NOT NULL DEFAULT 0, "
                        "updated_at REAL NOT NULL, PRIMARY KEY (source_type, lt_id))",
                        (),
                    ),
                    (
                        "CREATE TABLE IF NOT EXISTS hub_race_athletes ("
                        "source_type TEXT NOT NULL, lt_id INTEGER NOT NULL, "
                        "athlete_key TEXT NOT NULL, data_blob TEXT NOT NULL, "
                        "PRIMARY KEY (source_type, lt_id, athlete_key))",
                        (),
                    ),
                    (
                        "CREATE TABLE IF NOT EXISTS hub_kv ("
                        "k TEXT PRIMARY KEY, v TEXT NOT NULL, expires_at REAL)",
                        (),
                    ),
                ]
            )
            if res is not None:
                self._schema_ready = True

    def acquire_lock(self, _source_type: str, _lt_id: int, _ttl_ms: int = 8000) -> Optional[str]:
        return "local"

    def release_lock(self, _source_type: str, _lt_id: int, _token: Optional[str]) -> None:
        return None

    def load_race(self, source_type: str, lt_id: int) -> Optional[Tuple[Dict[str, Any], Dict[str, Dict[str, Any]]]]:
        self._ensure_schema()
        res = self._exec_batch(
            [
                ("SELECT meta_blob FROM hub_races WHERE source_type = ? AND lt_id = ?", (source_type, lt_id)),
                (
                    "SELECT athlete_key, data_blob FROM hub_race_athletes WHERE source_type = ? AND lt_id = ?",
                    (source_type, lt_id),
                ),
            ]
        )
        if not res or len(res) < 2 or not res[0]:
            return None
        meta = _decode_blob(res[0][0].get("meta_blob"))
        if not isinstance(meta, dict):
            return None
        athletes: Dict[str, Dict[str, Any]] = {}
        for row in res[1]:
            adict = _decode_blob(row.get("data_blob"))
            if isinstance(adict, dict):
                athletes[str(row["athlete_key"])] = adict
        return meta, athletes

    def save_race_delta(
        self,
        source_type: str,
        lt_id: int,
        meta: Dict[str, Any],
        upserted_athletes: Dict[str, Dict[str, Any]],
        deleted_keys: Sequence[str],
        full_replace: bool,
        is_finalized: bool,
    ) -> None:
        self._ensure_schema()
        stmts: List[Tuple[str, Sequence[Any]]] = []
        if full_replace:
            stmts.append(
                ("DELETE FROM hub_race_athletes WHERE source_type = ? AND lt_id = ?", (source_type, lt_id))
            )
        elif deleted_keys:
            for dk in deleted_keys:
                stmts.append(
                    (
                        "DELETE FROM hub_race_athletes WHERE source_type = ? AND lt_id = ? AND athlete_key = ?",
                        (source_type, lt_id, str(dk)),
                    )
                )
        for ak, adict in upserted_athletes.items():
            stmts.append(
                (
                    "INSERT INTO hub_race_athletes (source_type, lt_id, athlete_key, data_blob) "
                    "VALUES (?, ?, ?, ?) "
                    "ON CONFLICT(source_type, lt_id, athlete_key) DO UPDATE SET data_blob = excluded.data_blob",
                    (source_type, lt_id, str(ak), _encode_blob(adict)),
                )
            )
        stmts.append(
            (
                "INSERT INTO hub_races (source_type, lt_id, meta_blob, is_finalized, updated_at) "
                "VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(source_type, lt_id) DO UPDATE SET "
                "meta_blob = excluded.meta_blob, is_finalized = excluded.is_finalized, updated_at = excluded.updated_at",
                (source_type, lt_id, _encode_blob(meta), 1 if is_finalized else 0, time.time()),
            )
        )
        # Send in safe chunks
        for i in range(0, len(stmts), 60):
            self._exec_batch(stmts[i : i + 60])

    def delete_race(self, source_type: str, lt_id: int) -> bool:
        self._ensure_schema()
        res = self._exec_batch(
            [
                ("DELETE FROM hub_race_athletes WHERE source_type = ? AND lt_id = ?", (source_type, lt_id)),
                ("DELETE FROM hub_races WHERE source_type = ? AND lt_id = ?", (source_type, lt_id)),
            ]
        )
        return res is not None and len(res) == 2

    def get_json(self, key: str) -> Optional[Any]:
        self._ensure_schema()
        res = self._exec_batch([("SELECT v, expires_at FROM hub_kv WHERE k = ?", (key,))])
        if not res or not res[0]:
            return None
        row = res[0][0]
        exp = row.get("expires_at")
        if exp is not None and float(exp) <= time.time():
            return None
        return _decode_blob(row.get("v"))

    def set_json(self, key: str, value: Any, ttl_seconds: Optional[int] = None) -> None:
        self._ensure_schema()
        exp = None if ttl_seconds is None else (time.time() + max(1, int(ttl_seconds)))
        self._exec_batch(
            [
                (
                    "INSERT INTO hub_kv (k, v, expires_at) VALUES (?, ?, ?) "
                    "ON CONFLICT(k) DO UPDATE SET v = excluded.v, expires_at = excluded.expires_at",
                    (key, _encode_blob(value), exp),
                )
            ]
        )

    def delete_json(self, key: str) -> bool:
        self._ensure_schema()
        res = self._exec_batch([("DELETE FROM hub_kv WHERE k = ?", (key,))])
        return res is not None and len(res) == 1

    def scan_page(self, stage: str, cursor: str) -> Optional[Tuple[str, List[Any]]]:
        """One page of stored race metas ("race") or official result sheets ("fis"); cursor "0" ends."""
        self._ensure_schema()
        sql = (
            "SELECT rowid AS rid, meta_blob AS blob FROM hub_races WHERE rowid > ? ORDER BY rowid LIMIT 100"
            if stage == "race"
            else "SELECT rowid AS rid, v AS blob FROM hub_kv WHERE rowid > ? AND k LIKE 'fis:v3:race:%' ORDER BY rowid LIMIT 100"
        )
        res = self._exec_batch([(sql, (int(cursor),))])
        if not res:
            return None
        rows = res[0]
        next_cursor = str(rows[-1]["rid"]) if len(rows) == 100 else "0"
        return next_cursor, [_decode_blob(r.get("blob")) for r in rows]


def _detect_remote_adapter() -> Optional[Any]:
    turso_url = (os.environ.get("TURSO_DATABASE_URL") or os.environ.get("LIBSQL_URL") or "").strip()
    turso_tok = (os.environ.get("TURSO_AUTH_TOKEN") or os.environ.get("LIBSQL_AUTH_TOKEN") or "").strip()
    if turso_url and turso_tok:
        return _TursoHttpAdapter(turso_url, turso_tok)

    kv_url = (os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL") or "").strip()
    kv_tok = (os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN") or "").strip()
    if kv_url and kv_tok:
        return _UpstashKvAdapter(kv_url, kv_tok)
    return None


# ---------------------------------------------------------------------------
# Primary 3-Tier Timing Hub Database (Memory L1 + SQLite WAL L2 + Remote L3)
# ---------------------------------------------------------------------------

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS races (
    source_type TEXT NOT NULL,
    lt_id INTEGER NOT NULL,
    db_epoch TEXT NOT NULL,
    lifecycle TEXT NOT NULL,
    online INTEGER NOT NULL DEFAULT 0,
    server_stamp REAL NOT NULL DEFAULT 0.0,
    revision INTEGER NOT NULL DEFAULT 1,
    last_reset_rev INTEGER NOT NULL DEFAULT 1,
    last_hht_change_rev INTEGER NOT NULL DEFAULT 1,
    last_structure_change_rev INTEGER NOT NULL DEFAULT 1,
    last_scoring_rev INTEGER NOT NULL DEFAULT 1,
    refresh_seconds INTEGER NOT NULL DEFAULT 30,
    num_runs INTEGER NOT NULL DEFAULT 2,
    hide_times_mode INTEGER NOT NULL DEFAULT 0,
    h_nr INTEGER NOT NULL DEFAULT 0,
    race_date TEXT,
    default_season INTEGER NOT NULL DEFAULT 2027,
    default_category TEXT NOT NULL DEFAULT 'FIS',
    leader_time_ms INTEGER,
    leader_time_display TEXT,
    default_penalty_json TEXT,
    header_meta_json TEXT NOT NULL,
    extra_state_json TEXT,
    total_athletes INTEGER NOT NULL DEFAULT 0,
    finished_athletes INTEGER NOT NULL DEFAULT 0,
    active_athletes INTEGER NOT NULL DEFAULT 0,
    last_upstream_poll_at REAL NOT NULL DEFAULT 0.0,
    last_data_change_at REAL NOT NULL DEFAULT 0.0,
    recheck_after REAL,
    finalized_at REAL,
    finalize_reason TEXT,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    PRIMARY KEY (source_type, lt_id)
);

CREATE TABLE IF NOT EXISTS race_athletes (
    source_type TEXT NOT NULL,
    lt_id INTEGER NOT NULL,
    athlete_key TEXT NOT NULL,
    seq_order INTEGER NOT NULL DEFAULT 0,
    bib INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL DEFAULT '',
    nation TEXT NOT NULL DEFAULT '',
    club TEXT NOT NULL DEFAULT '',
    category_class TEXT NOT NULL DEFAULT '',
    fis_code TEXT,
    fis_points REAL,
    points_enriched INTEGER NOT NULL DEFAULT 0,
    national_id TEXT,
    national_points REAL,
    status TEXT NOT NULL DEFAULT 'NOT_STARTED',
    is_terminal INTEGER NOT NULL DEFAULT 0,
    is_on_course INTEGER NOT NULL DEFAULT 0,
    is_on_final_run INTEGER NOT NULL DEFAULT 0,
    r1_raw TEXT NOT NULL DEFAULT '',
    r2_raw TEXT NOT NULL DEFAULT '',
    r3_raw TEXT NOT NULL DEFAULT '',
    r1_display TEXT NOT NULL DEFAULT '',
    r1_ms INTEGER,
    r2_display TEXT NOT NULL DEFAULT '',
    r2_ms INTEGER,
    r3_display TEXT NOT NULL DEFAULT '',
    r3_ms INTEGER,
    total_display TEXT NOT NULL DEFAULT '',
    total_ms INTEGER,
    tm INTEGER,
    my_stamp REAL,
    prior_runs_ms INTEGER,
    elapsed_live_ms INTEGER,
    intermediates_json TEXT NOT NULL DEFAULT '{}',
    speeds_json TEXT NOT NULL DEFAULT '{}',
    extra_json TEXT,
    rank INTEGER,
    diff_ms INTEGER,
    race_points REAL,
    expected_fis_points REAL,
    content_hash TEXT NOT NULL,
    updated_rev INTEGER NOT NULL DEFAULT 1,
    derived_rev INTEGER NOT NULL DEFAULT 1,
    finished_at REAL,
    PRIMARY KEY (source_type, lt_id, athlete_key)
);

CREATE INDEX IF NOT EXISTS idx_race_athletes_terminal
    ON race_athletes (source_type, lt_id, is_terminal);

CREATE INDEX IF NOT EXISTS idx_race_athletes_rev
    ON race_athletes (source_type, lt_id, updated_rev, derived_rev);

CREATE TABLE IF NOT EXISTS race_deletes (
    source_type TEXT NOT NULL,
    lt_id INTEGER NOT NULL,
    athlete_key TEXT NOT NULL,
    deleted_rev INTEGER NOT NULL,
    PRIMARY KEY (source_type, lt_id, athlete_key)
);

CREATE TABLE IF NOT EXISTS fis_races_archive (
    race_id INTEGER PRIMARY KEY,
    codex TEXT,
    season INTEGER,
    race_date TEXT,
    is_official INTEGER NOT NULL DEFAULT 1,
    payload_json TEXT NOT NULL,
    fetched_at REAL NOT NULL,
    expires_at REAL
);

CREATE INDEX IF NOT EXISTS idx_fis_races_codex
    ON fis_races_archive (season, codex);

CREATE TABLE IF NOT EXISTS daily_boards (
    race_date TEXT PRIMARY KEY,
    is_archived INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    fetched_at REAL NOT NULL,
    expires_at REAL
);

CREATE TABLE IF NOT EXISTS race_source_hints (
    lt_id INTEGER PRIMARY KEY,
    source_type TEXT NOT NULL,
    daily_summary_json TEXT,
    updated_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS upstream_rate_guard (
    host TEXT PRIMARY KEY,
    cooldown_until REAL NOT NULL DEFAULT 0.0,
    consecutive_errors INTEGER NOT NULL DEFAULT 0,
    updated_at REAL NOT NULL DEFAULT 0.0
);
"""


class RaceDatabase:
    """
    Thread-safe persistent relational database for Timing Hub live sync,
    finished-athlete DB routing, finalized race archival, and rate-limit coordination.
    """

    def __init__(self, max_mem_races: int = 48) -> None:
        self._lock = threading.RLock()
        self._max_mem_races = max(8, int(max_mem_races))
        self._active_db_path: Optional[Path] = None
        self._conn: Optional[sqlite3.Connection] = None
        # L1 hot cache: (source_type, lt_id) -> (meta_dict, athletes_dict_by_key, deleted_log_dict)
        self._mem_races: Dict[
            Tuple[str, int],
            Tuple[Dict[str, Any], Dict[str, Dict[str, Any]], Dict[str, int]],
        ] = {}
        self._mem_source_hints: Dict[int, Tuple[str, Optional[Dict[str, Any]]]] = {}
        self._remote_override: Optional[Any] = None
        # (recheck time, last report) once the stored-race sweep has finished
        self._sweep_done: Optional[Tuple[float, Dict[str, Any]]] = None

    def _resolve_db_path(self) -> Path:
        env_path = (os.environ.get("HUB_DB_PATH") or "").strip()
        if env_path:
            return Path(env_path)
        return Path(shared_cache.cache_dir) / "timing_hub.sqlite3"

    def _remote(self) -> Optional[Any]:
        if self._remote_override is not None:
            return self._remote_override
        return _detect_remote_adapter()

    def set_remote_adapter(self, adapter: Optional[Any]) -> None:
        """Override the remote L3 adapter (or pass None to restore auto-detection)."""
        with self._lock:
            self._remote_override = adapter

    @property
    def backend_label(self) -> str:
        rem = self._remote()
        return f"sqlite+{rem.name}" if rem is not None else "sqlite"

    def _ensure_conn(self) -> sqlite3.Connection:
        target = self._resolve_db_path()
        # Re-open cleanly if path changed or test cleared the directory on disk
        if self._conn is not None and (self._active_db_path != target or not target.exists()):
            try:
                self._conn.close()
            except Exception:
                pass
            self._conn = None
            self._mem_races.clear()
            self._mem_source_hints.clear()

        if self._conn is None:
            target.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(
                str(target),
                timeout=10.0,
                check_same_thread=False,
                isolation_level=None,
            )
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            conn.execute("PRAGMA busy_timeout=5000;")
            conn.execute("PRAGMA temp_store=MEMORY;")
            conn.executescript(_SCHEMA_SQL)
            cur_ver_row = conn.execute("PRAGMA user_version;").fetchone()
            cur_ver = int(cur_ver_row[0]) if cur_ver_row else 0
            if cur_ver < _SQLITE_CACHE_VERSION:
                conn.executescript(
                    "DELETE FROM fis_races_archive;"
                    "DELETE FROM daily_boards;"
                    "DELETE FROM races;"
                    "DELETE FROM race_athletes;"
                    "DELETE FROM race_source_hints;"
                )
                conn.execute(f"PRAGMA user_version = {_SQLITE_CACHE_VERSION};")
            self._conn = conn
            self._active_db_path = target
        return self._conn

    def clear_memory(self) -> None:
        """Drop L1 in-memory race cache (keeps SQLite L2 & Remote L3 intact)."""
        with self._lock:
            self._mem_races.clear()
            self._mem_source_hints.clear()

    def reset(self, delete_file: bool = False) -> None:
        with self._lock:
            self._mem_races.clear()
            self._mem_source_hints.clear()
            if self._conn is not None:
                try:
                    self._conn.close()
                except Exception:
                    pass
                self._conn = None
            if delete_file and self._active_db_path is not None:
                for suffix in ("", "-wal", "-shm"):
                    p = Path(str(self._active_db_path) + suffix)
                    try:
                        p.unlink(missing_ok=True)
                    except OSError:
                        pass
            self._active_db_path = None

    def _evict_mem_if_needed(self) -> None:
        while len(self._mem_races) >= self._max_mem_races:
            oldest = next(iter(self._mem_races))
            self._mem_races.pop(oldest, None)

    def acquire_remote_lock(self, source_type: str, lt_id: int, ttl_ms: int = 8000) -> Optional[str]:
        rem = self._remote()
        if rem is None:
            return None
        try:
            return rem.acquire_lock(source_type, lt_id, ttl_ms=ttl_ms)
        except Exception:
            return None

    def release_remote_lock(self, source_type: str, lt_id: int, token: Optional[str]) -> None:
        if not token:
            return
        rem = self._remote()
        if rem is None:
            return
        try:
            rem.release_lock(source_type, lt_id, token)
        except Exception:
            pass

    # --- Source hints (lt_id -> source_type + daily_meta) ---

    def save_race_source_hints(self, races: Sequence[Dict[str, Any]]) -> None:
        if not races:
            return
        now = time.time()
        rows: List[Tuple[int, str, str, float]] = []
        with self._lock:
            conn = self._ensure_conn()
            for r in races:
                lt_id = r.get("lt_id")
                if lt_id is None:
                    continue
                lt_i = int(lt_id)
                src = str(r.get("source_type") or "U").strip().upper()
                if src not in ("U", "C", "C2", "N"):
                    continue
                self._mem_source_hints[lt_i] = (src, copy.deepcopy(r))
                rows.append((lt_i, src, json.dumps(r, ensure_ascii=False), now))
            if rows:
                conn.execute("BEGIN")
                try:
                    conn.executemany(
                        "INSERT INTO race_source_hints (lt_id, source_type, daily_summary_json, updated_at) "
                        "VALUES (?, ?, ?, ?) "
                        "ON CONFLICT(lt_id) DO UPDATE SET "
                        "source_type = excluded.source_type, "
                        "daily_summary_json = COALESCE(excluded.daily_summary_json, race_source_hints.daily_summary_json), "
                        "updated_at = excluded.updated_at",
                        rows,
                    )
                    conn.execute("COMMIT")
                except Exception:
                    conn.execute("ROLLBACK")
                    raise

    def set_race_source_type(self, lt_id: int, source_type: str) -> None:
        src = str(source_type or "U").strip().upper()
        if src not in ("U", "C", "C2", "N"):
            return
        now = time.time()
        with self._lock:
            existing = self._mem_source_hints.get(int(lt_id))
            summary = existing[1] if existing else None
            self._mem_source_hints[int(lt_id)] = (src, summary)
            conn = self._ensure_conn()
            conn.execute(
                "INSERT INTO race_source_hints (lt_id, source_type, daily_summary_json, updated_at) "
                "VALUES (?, ?, NULL, ?) "
                "ON CONFLICT(lt_id) DO UPDATE SET source_type = excluded.source_type, updated_at = excluded.updated_at",
                (int(lt_id), src, now),
            )

    def get_race_source_hint(self, lt_id: int) -> Tuple[Optional[str], Optional[Dict[str, Any]]]:
        lt_i = int(lt_id)
        with self._lock:
            hit = self._mem_source_hints.get(lt_i)
            if hit is not None:
                return hit[0], copy.deepcopy(hit[1]) if hit[1] is not None else None
            conn = self._ensure_conn()
            row = conn.execute(
                "SELECT source_type, daily_summary_json FROM race_source_hints WHERE lt_id = ?",
                (lt_i,),
            ).fetchone()
            if row is not None:
                src = str(row["source_type"])
                summary = json.loads(row["daily_summary_json"]) if row["daily_summary_json"] else None
                self._mem_source_hints[lt_i] = (src, summary)
                return src, copy.deepcopy(summary) if summary is not None else None
        return None, None

    # --- Race + Athletes Relational Storage ---

    @staticmethod
    def _row_to_race_meta(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "source_type": str(row["source_type"]),
            "lt_id": int(row["lt_id"]),
            "db_epoch": str(row["db_epoch"]),
            "lifecycle": str(row["lifecycle"]),
            "online": bool(row["online"]),
            "server_stamp": float(row["server_stamp"]),
            "revision": int(row["revision"]),
            "last_reset_rev": int(row["last_reset_rev"]),
            "last_hht_change_rev": int(row["last_hht_change_rev"]),
            "last_structure_change_rev": int(row["last_structure_change_rev"]),
            "last_scoring_rev": int(row["last_scoring_rev"]),
            "refresh_seconds": int(row["refresh_seconds"]),
            "num_runs": int(row["num_runs"]),
            "hide_times_mode": int(row["hide_times_mode"]),
            "h_nr": int(row["h_nr"]),
            "race_date": row["race_date"],
            "default_season": int(row["default_season"]),
            "default_category": str(row["default_category"]),
            "leader_time_ms": row["leader_time_ms"],
            "leader_time_display": row["leader_time_display"],
            "default_penalty": json.loads(row["default_penalty_json"]) if row["default_penalty_json"] else None,
            "header_meta": json.loads(row["header_meta_json"]),
            "extra_state": json.loads(row["extra_state_json"]) if row["extra_state_json"] else {},
            "total_athletes": int(row["total_athletes"]),
            "finished_athletes": int(row["finished_athletes"]),
            "active_athletes": int(row["active_athletes"]),
            "last_upstream_poll_at": float(row["last_upstream_poll_at"]),
            "last_data_change_at": float(row["last_data_change_at"]),
            "recheck_after": float(row["recheck_after"]) if row["recheck_after"] is not None else None,
            "finalized_at": float(row["finalized_at"]) if row["finalized_at"] is not None else None,
            "finalize_reason": row["finalize_reason"],
            "created_at": float(row["created_at"]),
            "updated_at": float(row["updated_at"]),
        }

    @staticmethod
    def _row_to_athlete(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "athlete_key": str(row["athlete_key"]),
            "seq_order": int(row["seq_order"]),
            "bib": int(row["bib"]),
            "name": str(row["name"]),
            "nation": str(row["nation"]),
            "club": str(row["club"]),
            "category_class": str(row["category_class"]),
            "fis_code": row["fis_code"],
            "fis_points": float(row["fis_points"]) if row["fis_points"] is not None else None,
            "points_enriched": bool(row["points_enriched"]),
            "national_id": row["national_id"],
            "national_points": float(row["national_points"]) if row["national_points"] is not None else None,
            "status": str(row["status"]),
            "is_terminal": bool(row["is_terminal"]),
            "is_on_course": bool(row["is_on_course"]),
            "is_on_final_run": bool(row["is_on_final_run"]),
            "r1_raw": str(row["r1_raw"]),
            "r2_raw": str(row["r2_raw"]),
            "r3_raw": str(row["r3_raw"]),
            "r1_display": str(row["r1_display"]),
            "r1_ms": row["r1_ms"],
            "r2_display": str(row["r2_display"]),
            "r2_ms": row["r2_ms"],
            "r3_display": str(row["r3_display"]),
            "r3_ms": row["r3_ms"],
            "total_display": str(row["total_display"]),
            "total_ms": row["total_ms"],
            "tm": row["tm"],
            "my_stamp": float(row["my_stamp"]) if row["my_stamp"] is not None else None,
            "prior_runs_ms": row["prior_runs_ms"],
            "elapsed_live_ms": row["elapsed_live_ms"],
            "intermediates_cs": json.loads(row["intermediates_json"]) if row["intermediates_json"] else {},
            "speeds": json.loads(row["speeds_json"]) if row["speeds_json"] else {},
            "extra": json.loads(row["extra_json"]) if row["extra_json"] else {},
            "rank": row["rank"],
            "diff_ms": row["diff_ms"],
            "race_points": float(row["race_points"]) if row["race_points"] is not None else None,
            "expected_fis_points": (
                float(row["expected_fis_points"]) if row["expected_fis_points"] is not None else None
            ),
            "content_hash": str(row["content_hash"]),
            "updated_rev": int(row["updated_rev"]),
            "derived_rev": int(row["derived_rev"]),
            "finished_at": float(row["finished_at"]) if row["finished_at"] is not None else None,
        }

    def load_race(
        self, source_type: str, lt_id: int, check_remote: bool = True
    ) -> Optional[Tuple[Dict[str, Any], Dict[str, Dict[str, Any]], Dict[str, int]]]:
        """
        Load race meta + keyed athletes + deleted_keys log from L1 -> SQLite L2 -> Remote L3.
        Returns read-only snapshots (callers must not mutate nested dicts in place without copying).
        """
        key = (source_type, int(lt_id))
        with self._lock:
            # Ensure DB file wasn't wiped externally (e.g. test tearDown)
            conn = self._ensure_conn()
            mem_hit = self._mem_races.get(key)
            if mem_hit is not None:
                return mem_hit

            row = conn.execute(
                "SELECT * FROM races WHERE source_type = ? AND lt_id = ?",
                (source_type, int(lt_id)),
            ).fetchone()
            if row is not None:
                meta = self._row_to_race_meta(row)
                ath_rows = conn.execute(
                    "SELECT * FROM race_athletes WHERE source_type = ? AND lt_id = ? ORDER BY seq_order ASC",
                    (source_type, int(lt_id)),
                ).fetchall()
                athletes = {str(r["athlete_key"]): self._row_to_athlete(r) for r in ath_rows}
                del_rows = conn.execute(
                    "SELECT athlete_key, deleted_rev FROM race_deletes WHERE source_type = ? AND lt_id = ?",
                    (source_type, int(lt_id)),
                ).fetchall()
                deletes = {str(r["athlete_key"]): int(r["deleted_rev"]) for r in del_rows}
                self._evict_mem_if_needed()
                bundle = (meta, athletes, deletes)
                self._mem_races[key] = bundle
                return bundle

        # L3 Remote hydration on cold local DB
        if check_remote:
            rem = self._remote()
            if rem is not None:
                remote_hit = rem.load_race(source_type, int(lt_id))
                if remote_hit is not None:
                    r_meta, r_athletes = remote_hit
                    r_deletes = r_meta.pop("_deleted_log", {}) if isinstance(r_meta.get("_deleted_log"), dict) else {}
                    self.save_race_delta(
                        meta=r_meta,
                        all_athletes=r_athletes,
                        changed_athlete_keys=list(r_athletes.keys()),
                        derived_only_keys=[],
                        deleted_keys=[],
                        deleted_log=r_deletes,
                        full_replace=True,
                        sync_remote=False,
                    )
                    return self.load_race(source_type, lt_id, check_remote=False)
        return None

    def find_race_any_source(
        self, lt_id: int, check_remote: bool = True
    ) -> Optional[Tuple[str, Dict[str, Any], Dict[str, Dict[str, Any]], Dict[str, int]]]:
        """Locate an already-stored race across U/C/C2/N without needing source_type."""
        hint_src, _ = self.get_race_source_hint(lt_id)
        order = [hint_src] if hint_src in ("U", "C", "C2", "N") else []
        for s in ("U", "C", "C2", "N"):
            if s not in order:
                order.append(s)
        # First check local L1/L2 cheaply
        for src in order:
            hit = self.load_race(src, lt_id, check_remote=False)
            if hit is not None:
                return (src, hit[0], hit[1], hit[2])
        # Then check remote L3 only for hinted source or U
        if check_remote and self._remote() is not None:
            for src in order[:2]:
                hit = self.load_race(src, lt_id, check_remote=True)
                if hit is not None:
                    return (src, hit[0], hit[1], hit[2])
        return None

    def save_race_delta(
        self,
        *,
        meta: Dict[str, Any],
        all_athletes: Dict[str, Dict[str, Any]],
        changed_athlete_keys: Sequence[str],
        derived_only_keys: Sequence[str],
        deleted_keys: Sequence[str],
        deleted_log: Dict[str, int],
        full_replace: bool = False,
        sync_remote: bool = True,
    ) -> None:
        """
        Persist ONLY changed athlete rows and derived-only updates in a single atomic
        SQLite transaction, keeping already-finished athletes untouched on disk & KV!
        """
        source_type = str(meta["source_type"])
        lt_id = int(meta["lt_id"])
        key = (source_type, lt_id)

        def _athlete_tuple(a: Dict[str, Any]) -> Tuple[Any, ...]:
            return (
                source_type,
                lt_id,
                str(a["athlete_key"]),
                int(a.get("seq_order", 0)),
                int(a.get("bib", 0)),
                str(a.get("name", "")),
                str(a.get("nation", "")),
                str(a.get("club", "")),
                str(a.get("category_class", "")),
                a.get("fis_code"),
                a.get("fis_points"),
                1 if a.get("points_enriched") else 0,
                a.get("national_id"),
                a.get("national_points"),
                str(a.get("status", "NOT_STARTED")),
                1 if a.get("is_terminal") else 0,
                1 if a.get("is_on_course") else 0,
                1 if a.get("is_on_final_run") else 0,
                str(a.get("r1_raw", "")),
                str(a.get("r2_raw", "")),
                str(a.get("r3_raw", "")),
                str(a.get("r1_display", "")),
                a.get("r1_ms"),
                str(a.get("r2_display", "")),
                a.get("r2_ms"),
                str(a.get("r3_display", "")),
                a.get("r3_ms"),
                str(a.get("total_display", "")),
                a.get("total_ms"),
                a.get("tm"),
                a.get("my_stamp"),
                a.get("prior_runs_ms"),
                a.get("elapsed_live_ms"),
                json.dumps(a.get("intermediates_cs") or {}, separators=(",", ":")),
                json.dumps(a.get("speeds") or {}, separators=(",", ":")),
                json.dumps(a.get("extra") or {}, ensure_ascii=False, separators=(",", ":")),
                a.get("rank"),
                a.get("diff_ms"),
                a.get("race_points"),
                a.get("expected_fis_points"),
                str(a.get("content_hash", "")),
                int(a.get("updated_rev", 1)),
                int(a.get("derived_rev", 1)),
                a.get("finished_at"),
            )

        with self._lock:
            conn = self._ensure_conn()
            conn.execute("BEGIN")
            try:
                if full_replace:
                    conn.execute(
                        "DELETE FROM race_athletes WHERE source_type = ? AND lt_id = ?",
                        (source_type, lt_id),
                    )
                    conn.execute(
                        "DELETE FROM race_deletes WHERE source_type = ? AND lt_id = ?",
                        (source_type, lt_id),
                    )
                    upsert_keys = list(all_athletes.keys())
                    derived_keys: List[str] = []
                else:
                    if deleted_keys:
                        conn.executemany(
                            "DELETE FROM race_athletes WHERE source_type = ? AND lt_id = ? AND athlete_key = ?",
                            [(source_type, lt_id, str(dk)) for dk in deleted_keys],
                        )
                        conn.executemany(
                            "INSERT INTO race_deletes (source_type, lt_id, athlete_key, deleted_rev) "
                            "VALUES (?, ?, ?, ?) "
                            "ON CONFLICT(source_type, lt_id, athlete_key) DO UPDATE SET deleted_rev = excluded.deleted_rev",
                            [
                                (source_type, lt_id, str(dk), int(deleted_log.get(str(dk), meta["revision"])))
                                for dk in deleted_keys
                            ],
                        )
                    upsert_keys = list(changed_athlete_keys)
                    derived_keys = [k for k in derived_only_keys if k not in set(upsert_keys)]

                if upsert_keys:
                    conn.executemany(
                        """
                        INSERT INTO race_athletes (
                            source_type, lt_id, athlete_key, seq_order, bib, name, nation, club,
                            category_class, fis_code, fis_points, points_enriched, national_id,
                            national_points, status, is_terminal, is_on_course, is_on_final_run,
                            r1_raw, r2_raw, r3_raw, r1_display, r1_ms, r2_display, r2_ms,
                            r3_display, r3_ms, total_display, total_ms, tm, my_stamp,
                            prior_runs_ms, elapsed_live_ms, intermediates_json, speeds_json,
                            extra_json, rank, diff_ms, race_points, expected_fis_points,
                            content_hash, updated_rev, derived_rev, finished_at
                        ) VALUES (
                            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                            ?, ?, ?, ?, ?, ?, ?, ?
                        )
                        ON CONFLICT(source_type, lt_id, athlete_key) DO UPDATE SET
                            seq_order=excluded.seq_order, bib=excluded.bib, name=excluded.name,
                            nation=excluded.nation, club=excluded.club, category_class=excluded.category_class,
                            fis_code=excluded.fis_code, fis_points=excluded.fis_points,
                            points_enriched=excluded.points_enriched, national_id=excluded.national_id,
                            national_points=excluded.national_points, status=excluded.status,
                            is_terminal=excluded.is_terminal, is_on_course=excluded.is_on_course,
                            is_on_final_run=excluded.is_on_final_run, r1_raw=excluded.r1_raw,
                            r2_raw=excluded.r2_raw, r3_raw=excluded.r3_raw, r1_display=excluded.r1_display,
                            r1_ms=excluded.r1_ms, r2_display=excluded.r2_display, r2_ms=excluded.r2_ms,
                            r3_display=excluded.r3_display, r3_ms=excluded.r3_ms,
                            total_display=excluded.total_display, total_ms=excluded.total_ms,
                            tm=excluded.tm, my_stamp=excluded.my_stamp, prior_runs_ms=excluded.prior_runs_ms,
                            elapsed_live_ms=excluded.elapsed_live_ms,
                            intermediates_json=excluded.intermediates_json, speeds_json=excluded.speeds_json,
                            extra_json=excluded.extra_json, rank=excluded.rank, diff_ms=excluded.diff_ms,
                            race_points=excluded.race_points, expected_fis_points=excluded.expected_fis_points,
                            content_hash=excluded.content_hash, updated_rev=excluded.updated_rev,
                            derived_rev=excluded.derived_rev, finished_at=excluded.finished_at
                        """,
                        [_athlete_tuple(all_athletes[ak]) for ak in upsert_keys if ak in all_athletes],
                    )

                if derived_keys:
                    conn.executemany(
                        """
                        UPDATE race_athletes
                        SET rank = ?, diff_ms = ?, race_points = ?, expected_fis_points = ?, derived_rev = ?
                        WHERE source_type = ? AND lt_id = ? AND athlete_key = ?
                        """,
                        [
                            (
                                all_athletes[ak].get("rank"),
                                all_athletes[ak].get("diff_ms"),
                                all_athletes[ak].get("race_points"),
                                all_athletes[ak].get("expected_fis_points"),
                                int(all_athletes[ak].get("derived_rev", meta["revision"])),
                                source_type,
                                lt_id,
                                ak,
                            )
                            for ak in derived_keys
                            if ak in all_athletes
                        ],
                    )

                conn.execute(
                    """
                    INSERT INTO races (
                        source_type, lt_id, db_epoch, lifecycle, online, server_stamp, revision,
                        last_reset_rev, last_hht_change_rev, last_structure_change_rev, last_scoring_rev,
                        refresh_seconds, num_runs, hide_times_mode, h_nr, race_date,
                        default_season, default_category, leader_time_ms, leader_time_display,
                        default_penalty_json, header_meta_json, extra_state_json,
                        total_athletes, finished_athletes, active_athletes,
                        last_upstream_poll_at, last_data_change_at, recheck_after,
                        finalized_at, finalize_reason, created_at, updated_at
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                    )
                    ON CONFLICT(source_type, lt_id) DO UPDATE SET
                        db_epoch=excluded.db_epoch, lifecycle=excluded.lifecycle, online=excluded.online,
                        server_stamp=excluded.server_stamp, revision=excluded.revision,
                        last_reset_rev=excluded.last_reset_rev, last_hht_change_rev=excluded.last_hht_change_rev,
                        last_structure_change_rev=excluded.last_structure_change_rev,
                        last_scoring_rev=excluded.last_scoring_rev, refresh_seconds=excluded.refresh_seconds,
                        num_runs=excluded.num_runs, hide_times_mode=excluded.hide_times_mode,
                        h_nr=excluded.h_nr, race_date=excluded.race_date,
                        default_season=excluded.default_season, default_category=excluded.default_category,
                        leader_time_ms=excluded.leader_time_ms, leader_time_display=excluded.leader_time_display,
                        default_penalty_json=excluded.default_penalty_json,
                        header_meta_json=excluded.header_meta_json, extra_state_json=excluded.extra_state_json,
                        total_athletes=excluded.total_athletes, finished_athletes=excluded.finished_athletes,
                        active_athletes=excluded.active_athletes,
                        last_upstream_poll_at=excluded.last_upstream_poll_at,
                        last_data_change_at=excluded.last_data_change_at,
                        recheck_after=excluded.recheck_after, finalized_at=excluded.finalized_at,
                        finalize_reason=excluded.finalize_reason, updated_at=excluded.updated_at
                    """,
                    (
                        source_type,
                        lt_id,
                        str(meta["db_epoch"]),
                        str(meta["lifecycle"]),
                        1 if meta.get("online") else 0,
                        float(meta.get("server_stamp", 0.0)),
                        int(meta.get("revision", 1)),
                        int(meta.get("last_reset_rev", 1)),
                        int(meta.get("last_hht_change_rev", 1)),
                        int(meta.get("last_structure_change_rev", 1)),
                        int(meta.get("last_scoring_rev", 1)),
                        int(meta.get("refresh_seconds", 30)),
                        int(meta.get("num_runs", 2)),
                        int(meta.get("hide_times_mode", 0)),
                        int(meta.get("h_nr", 0)),
                        meta.get("race_date"),
                        int(meta.get("default_season", 2027)),
                        str(meta.get("default_category", "FIS")),
                        meta.get("leader_time_ms"),
                        meta.get("leader_time_display"),
                        json.dumps(meta.get("default_penalty"), ensure_ascii=False, separators=(",", ":"))
                        if meta.get("default_penalty") is not None
                        else None,
                        json.dumps(meta.get("header_meta") or {}, ensure_ascii=False, separators=(",", ":")),
                        json.dumps(meta.get("extra_state") or {}, ensure_ascii=False, separators=(",", ":")),
                        int(meta.get("total_athletes", len(all_athletes))),
                        int(meta.get("finished_athletes", 0)),
                        int(meta.get("active_athletes", 0)),
                        float(meta.get("last_upstream_poll_at", 0.0)),
                        float(meta.get("last_data_change_at", 0.0)),
                        meta.get("recheck_after"),
                        meta.get("finalized_at"),
                        meta.get("finalize_reason"),
                        float(meta.get("created_at", time.time())),
                        float(meta.get("updated_at", time.time())),
                    ),
                )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise

            # Update L1 hot cache cleanly
            if key not in self._mem_races:
                self._evict_mem_if_needed()
            self._mem_races[key] = (meta, all_athletes, deleted_log)

        # Write-through ONLY changed & derived-patched athletes to remote L3 store
        if sync_remote:
            rem = self._remote()
            if rem is not None:
                remote_keys = set(all_athletes.keys()) if full_replace else (
                    set(changed_athlete_keys) | set(derived_only_keys)
                )
                remote_upserts = {ak: all_athletes[ak] for ak in remote_keys if ak in all_athletes}
                meta_for_remote = {**meta, "_deleted_log": deleted_log} if deleted_log else meta
                try:
                    rem.save_race_delta(
                        source_type=source_type,
                        lt_id=lt_id,
                        meta=meta_for_remote,
                        upserted_athletes=remote_upserts,
                        deleted_keys=deleted_keys,
                        full_replace=full_replace,
                        is_finalized=(meta.get("lifecycle") == LIFECYCLE_FINALIZED),
                    )
                except Exception:
                    pass

    def touch_race_poll_window(
        self,
        source_type: str,
        lt_id: int,
        *,
        server_stamp: float,
        lifecycle: str,
        online: bool,
        refresh_seconds: int,
        last_upstream_poll_at: float,
        recheck_after: Optional[float],
        finalized_at: Optional[float] = None,
        finalize_reason: Optional[str] = None,
    ) -> None:
        """Fast lightweight metadata-only update on unchanged heartbeats (0 athlete row writes!)."""
        key = (source_type, int(lt_id))
        now = time.time()
        with self._lock:
            conn = self._ensure_conn()
            conn.execute(
                """
                UPDATE races
                SET server_stamp = ?, lifecycle = ?, online = ?, refresh_seconds = ?,
                    last_upstream_poll_at = ?, recheck_after = ?, finalized_at = COALESCE(?, finalized_at),
                    finalize_reason = COALESCE(?, finalize_reason), updated_at = ?
                WHERE source_type = ? AND lt_id = ?
                """,
                (
                    float(server_stamp),
                    str(lifecycle),
                    1 if online else 0,
                    int(refresh_seconds),
                    float(last_upstream_poll_at),
                    recheck_after,
                    finalized_at,
                    finalize_reason,
                    now,
                    source_type,
                    int(lt_id),
                ),
            )
            bundle = self._mem_races.get(key)
            if bundle is not None:
                meta = bundle[0]
                meta["server_stamp"] = float(server_stamp)
                meta["lifecycle"] = str(lifecycle)
                meta["online"] = bool(online)
                meta["refresh_seconds"] = int(refresh_seconds)
                meta["last_upstream_poll_at"] = float(last_upstream_poll_at)
                meta["recheck_after"] = recheck_after
                if finalized_at is not None:
                    meta["finalized_at"] = finalized_at
                if finalize_reason is not None:
                    meta["finalize_reason"] = finalize_reason
                meta["updated_at"] = now

        if lifecycle == LIFECYCLE_FINALIZED:
            rem = self._remote()
            if rem is not None:
                hit = self.load_race(source_type, lt_id, check_remote=False)
                if hit is not None:
                    try:
                        rem.save_race_delta(
                            source_type=source_type,
                            lt_id=int(lt_id),
                            meta=hit[0],
                            upserted_athletes={},
                            deleted_keys=[],
                            full_replace=False,
                            is_finalized=True,
                        )
                    except Exception:
                        pass

    def delete_race(self, source_type: str, lt_id: int) -> None:
        key = (source_type, int(lt_id))
        with self._lock:
            self._mem_races.pop(key, None)
            conn = self._ensure_conn()
            conn.execute("BEGIN")
            try:
                conn.execute("DELETE FROM race_athletes WHERE source_type = ? AND lt_id = ?", (source_type, int(lt_id)))
                conn.execute("DELETE FROM race_deletes WHERE source_type = ? AND lt_id = ?", (source_type, int(lt_id)))
                conn.execute("DELETE FROM races WHERE source_type = ? AND lt_id = ?", (source_type, int(lt_id)))
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
        rem = self._remote()
        if rem is not None:
            try:
                rem.delete_race(source_type, int(lt_id))
            except Exception:
                pass

    def get_race_lifecycles_for_ids(self, lt_ids: Iterable[int]) -> Dict[int, str]:
        ids = [int(i) for i in lt_ids if i is not None]
        if not ids:
            return {}
        placeholders = ",".join("?" for _ in ids)
        with self._lock:
            conn = self._ensure_conn()
            rows = conn.execute(
                f"SELECT lt_id, lifecycle FROM races WHERE lt_id IN ({placeholders})",
                ids,
            ).fetchall()
            return {int(r["lt_id"]): str(r["lifecycle"]) for r in rows}

    # --- Official FIS Race Archive ---

    def get_fis_race(self, race_id: int, allow_expired: bool = False) -> Optional[Dict[str, Any]]:
        now = time.time()
        with self._lock:
            conn = self._ensure_conn()
            row = conn.execute(
                "SELECT payload_json, expires_at FROM fis_races_archive WHERE race_id = ?",
                (int(race_id),),
            ).fetchone()
            if row is not None:
                exp = row["expires_at"]
                if allow_expired or exp is None or float(exp) > now:
                    try:
                        return json.loads(row["payload_json"])
                    except ValueError:
                        return None
        rem = self._remote()
        if rem is not None:
            data = rem.get_json(f"fis:v3:race:{int(race_id)}")
            if isinstance(data, dict):
                self.save_fis_race(data, is_official=True, ttl_seconds=None, sync_remote=False)
                return data
        return None

    def has_official_fis_race_for_codex(self, season: int, codex: Optional[str]) -> bool:
        if not codex:
            return False
        norm = str(codex).strip().lstrip("0") or str(codex).strip()
        with self._lock:
            conn = self._ensure_conn()
            rows = conn.execute(
                "SELECT codex FROM fis_races_archive WHERE season = ? AND is_official = 1",
                (int(season),),
            ).fetchall()
            for r in rows:
                c = str(r["codex"] or "").strip().lstrip("0")
                if c and c == norm:
                    return True
        return False

    def save_fis_race(
        self,
        payload: Dict[str, Any],
        *,
        is_official: bool,
        ttl_seconds: Optional[int],
        sync_remote: bool = True,
    ) -> None:
        rid = int(payload["race_id"])
        now = time.time()
        exp = None if (is_official or ttl_seconds is None) else (now + max(60, int(ttl_seconds)))
        raw_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        with self._lock:
            conn = self._ensure_conn()
            conn.execute(
                """
                INSERT INTO fis_races_archive (race_id, codex, season, race_date, is_official, payload_json, fetched_at, expires_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(race_id) DO UPDATE SET
                    codex=excluded.codex, season=excluded.season, race_date=excluded.race_date,
                    is_official=excluded.is_official, payload_json=excluded.payload_json,
                    fetched_at=excluded.fetched_at, expires_at=excluded.expires_at
                """,
                (
                    rid,
                    payload.get("codex"),
                    payload.get("season"),
                    payload.get("date"),
                    1 if is_official else 0,
                    raw_json,
                    now,
                    exp,
                ),
            )
        if sync_remote:
            rem = self._remote()
            if rem is not None:
                try:
                    rem.set_json(f"fis:v3:race:{rid}", payload, ttl_seconds=None if is_official else ttl_seconds)
                except Exception:
                    pass

    def delete_fis_race(self, race_id: int) -> None:
        with self._lock:
            self._ensure_conn().execute(
                "DELETE FROM fis_races_archive WHERE race_id = ?", (int(race_id),)
            )
        rem = self._remote()
        if rem is not None:
            try:
                rem.delete_json(f"fis:v3:race:{int(race_id)}")
            except Exception:
                pass

    def sweep_excluded(
        self,
        *,
        keep_race: Callable[[Dict[str, Any]], bool],
        keep_fis_results: Callable[[Dict[str, Any]], bool],
        budget_seconds: float = 2.5,
        repeat_after_seconds: int = 7 * 86400,
    ) -> Dict[str, Any]:
        """
        Delete remote races that `keep_race` / `keep_fis_results` reject. Each call works for at most
        `budget_seconds` and saves its place, so a health check can drive it to the end. The local
        SQLite copy needs no sweep: raising _SQLITE_CACHE_VERSION empties it.
        """
        rem = self._remote()
        if rem is None:
            return {"state": "done", "deleted": 0}
        if self._sweep_done is not None and time.time() < self._sweep_done[0]:
            return dict(self._sweep_done[1])

        state = rem.get_json(_SWEEP_KEY)
        if not isinstance(state, dict) or state.get("stage") not in _SWEEP_STAGES:
            state = {"stage": "race", "cursor": "0", "deleted": 0}
        if state["stage"] != "done":
            token = rem.acquire_lock("sweep", 0, 15000)
            if token is None:
                return {"state": "running", "deleted": int(state["deleted"])}
            deadline = time.monotonic() + budget_seconds
            try:
                while state["stage"] != "done" and time.monotonic() < deadline:
                    page = rem.scan_page(state["stage"], str(state["cursor"]))
                    if page is None:
                        return {"state": "unavailable", "deleted": int(state["deleted"])}
                    next_cursor, payloads = page
                    for payload in payloads:
                        if not isinstance(payload, dict):
                            continue
                        if state["stage"] == "race":
                            if keep_race(payload):
                                continue
                            gone = rem.delete_race(str(payload["source_type"]), int(payload["lt_id"]))
                        else:
                            if keep_fis_results(payload):
                                continue
                            gone = rem.delete_json(f"fis:v3:race:{int(payload['race_id'])}")
                        if not gone:
                            return {"state": "unavailable", "deleted": int(state["deleted"])}
                        state["deleted"] += 1
                    state["cursor"] = next_cursor
                    if next_cursor == "0":
                        state["stage"] = _SWEEP_STAGES[_SWEEP_STAGES.index(state["stage"]) + 1]
            finally:
                rem.set_json(_SWEEP_KEY, state, ttl_seconds=repeat_after_seconds)
                rem.release_lock("sweep", 0, token)

        report = {
            "state": "done" if state["stage"] == "done" else "running",
            "deleted": int(state["deleted"]),
        }
        if report["state"] == "done":
            self._sweep_done = (time.time() + 600.0, report)
        return report

    # --- Daily Race Boards Archive ---

    def get_daily_board(self, date_str: str, allow_expired: bool = False) -> Optional[Dict[str, Any]]:
        now = time.time()
        with self._lock:
            conn = self._ensure_conn()
            row = conn.execute(
                "SELECT payload_json, is_archived, expires_at FROM daily_boards WHERE race_date = ?",
                (date_str,),
            ).fetchone()
            if row is not None:
                exp = row["expires_at"]
                if allow_expired or bool(row["is_archived"]) or exp is None or float(exp) > now:
                    try:
                        return json.loads(row["payload_json"])
                    except ValueError:
                        return None
        rem = self._remote()
        if rem is not None:
            data = rem.get_json(f"daily:v3:{date_str}")
            if isinstance(data, dict):
                is_arch = bool(data.get("_archived"))
                clean = {k: v for k, v in data.items() if k != "_archived"}
                self.save_daily_board(
                    date_str,
                    clean,
                    is_archived=is_arch,
                    ttl_seconds=None if is_arch else 30,
                    sync_remote=False,
                )
                return clean
        return None

    def find_latest_scored_date(self, before_or_equal: Optional[str] = None) -> Optional[str]:
        """Return the most recent cached daily_boards date that has at least one scored/live race."""
        with self._lock:
            conn = self._ensure_conn()
            if before_or_equal:
                rows = conn.execute(
                    "SELECT race_date, payload_json FROM daily_boards WHERE race_date <= ? ORDER BY race_date DESC LIMIT 21",
                    (before_or_equal,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT race_date, payload_json FROM daily_boards ORDER BY race_date DESC LIMIT 21"
                ).fetchall()
        for row in rows:
            try:
                payload = json.loads(row["payload_json"])
            except ValueError:
                continue
            races = payload.get("races") if isinstance(payload, dict) else None
            if not isinstance(races, list):
                continue
            for r in races:
                if not isinstance(r, dict) or not is_hub_race(r):
                    continue
                zone = str(r.get("zone_status") or "").strip().upper()
                if zone in ("R", "L") and (
                    r.get("lt_id") is not None
                    or r.get("fis_race_id") is not None
                    or r.get("fis_live_codex")
                    or r.get("ficr_id")
                ):
                    return str(row["race_date"])
        return None

    def save_daily_board(
        self,
        date_str: str,
        payload: Dict[str, Any],
        *,
        is_archived: bool,
        ttl_seconds: Optional[int],
        sync_remote: bool = True,
    ) -> None:
        now = time.time()
        exp = None if (is_archived or ttl_seconds is None) else (now + max(5, int(ttl_seconds)))
        raw_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        with self._lock:
            conn = self._ensure_conn()
            conn.execute(
                """
                INSERT INTO daily_boards (race_date, is_archived, payload_json, fetched_at, expires_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(race_date) DO UPDATE SET
                    is_archived=excluded.is_archived, payload_json=excluded.payload_json,
                    fetched_at=excluded.fetched_at, expires_at=excluded.expires_at
                """,
                (date_str, 1 if is_archived else 0, raw_json, now, exp),
            )
        if sync_remote:
            rem = self._remote()
            if rem is not None:
                try:
                    to_store = {**payload, "_archived": is_archived}
                    rem.set_json(
                        f"daily:v3:{date_str}",
                        to_store,
                        ttl_seconds=None if is_archived else ttl_seconds,
                    )
                except Exception:
                    pass

    # --- Rate Guard Cooldown Persistence ---

    def read_host_cooldown(self, host: str) -> float:
        until = 0.0
        with self._lock:
            conn = self._ensure_conn()
            row = conn.execute(
                "SELECT cooldown_until FROM upstream_rate_guard WHERE host = ?",
                (host,),
            ).fetchone()
            if row is not None:
                until = float(row["cooldown_until"] or 0.0)
        rem = self._remote()
        if rem is not None and until <= time.time():
            try:
                remote_val = rem.get_json(f"ratelimit:{host}")
                if isinstance(remote_val, dict):
                    r_until = float(remote_val.get("cooldown_until") or 0.0)
                    if r_until > until:
                        until = r_until
            except Exception:
                pass
        return until

    def write_host_cooldown(self, host: str, cooldown_until: float, consecutive_errors: int) -> None:
        now = time.time()
        with self._lock:
            conn = self._ensure_conn()
            conn.execute(
                """
                INSERT INTO upstream_rate_guard (host, cooldown_until, consecutive_errors, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(host) DO UPDATE SET
                    cooldown_until=MAX(upstream_rate_guard.cooldown_until, excluded.cooldown_until),
                    consecutive_errors=excluded.consecutive_errors,
                    updated_at=excluded.updated_at
                """,
                (host, float(cooldown_until), int(consecutive_errors), now),
            )
        rem = self._remote()
        if rem is not None:
            ttl = max(10, int(cooldown_until - now) + 30)
            try:
                rem.set_json(
                    f"ratelimit:{host}",
                    {"cooldown_until": float(cooldown_until), "consecutive_errors": int(consecutive_errors)},
                    ttl_seconds=ttl,
                )
            except Exception:
                pass

    # --- Health / Telemetry Diagnostics ---

    def get_stats(self) -> Dict[str, Any]:
        with self._lock:
            conn = self._ensure_conn()
            r_row = conn.execute(
                "SELECT COUNT(*) AS total, "
                "SUM(CASE WHEN lifecycle = 'FINALIZED' THEN 1 ELSE 0 END) AS finalized "
                "FROM races"
            ).fetchone()
            a_row = conn.execute(
                "SELECT COUNT(*) AS total, "
                "SUM(CASE WHEN is_terminal = 1 THEN 1 ELSE 0 END) AS finished "
                "FROM race_athletes"
            ).fetchone()
            f_row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM fis_races_archive WHERE is_official = 1"
            ).fetchone()
            d_row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM daily_boards WHERE is_archived = 1"
            ).fetchone()
            return {
                "backend": self.backend_label,
                "cached_races": int(r_row["total"] or 0) if r_row else 0,
                "finalized_races": int(r_row["finalized"] or 0) if r_row else 0,
                "stored_athletes": int(a_row["total"] or 0) if a_row else 0,
                "finished_athletes": int(a_row["finished"] or 0) if a_row else 0,
                "archived_fis_races": int(f_row["cnt"] or 0) if f_row else 0,
                "archived_daily_boards": int(d_row["cnt"] or 0) if d_row else 0,
            }


race_db = RaceDatabase()

from api.hub.rate_guard import rate_guard as _shared_rate_guard  # noqa: E402

_shared_rate_guard.configure_persistence(
    reader=race_db.read_host_cooldown,
    writer=race_db.write_host_cooldown,
)

