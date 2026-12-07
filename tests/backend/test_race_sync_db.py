"""Comprehensive verification suite for the DB-backed Timing Hub sync engine,
finished-athlete DB router, lifecycle state machine, compact delta patcher,
anti-rate-limit guard, and optional L3 remote DB adapters (Upstash KV / Turso).
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
import datetime as dt
import io
import json
from pathlib import Path
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple
import unittest
from unittest import mock
import urllib.error

from api.hub.cache import shared_cache
from api.hub.fis_client import (
    NotFoundError,
    UpstreamRateLimitError,
    fetch_fis_race,
    fetch_url_bytes,
    get_bulk_index,
)
from api.hub.live_sync import set_sync_clock
from api.hub.live_timing import fetch_live_race, fetch_races_for_date, parse_aj_race_bytes
from api.hub.race_db import (
    LIFECYCLE_FINALIZED,
    LIFECYCLE_INTERMISSION,
    LIFECYCLE_LIVE_ACTIVE,
    LIFECYCLE_LIVE_IDLE,
    LIFECYCLE_POST_RACE_SETTLING,
    LIFECYCLE_PRE_RACE,
    _TursoHttpAdapter,
    _UpstashKvAdapter,
    classify_race_lifecycle,
    race_db,
)
from api.hub.rate_guard import rate_guard
from api.index import app

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def _call_asgi(
    method: str,
    path: str,
    query_string: str = "",
) -> Tuple[int, Dict[str, str], Any]:
    scope = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": query_string.encode("ascii"),
        "root_path": "",
        "headers": [],
        "client": ("127.0.0.1", 50001),
        "server": ("127.0.0.1", 8000),
    }
    sent = False
    status_code = 500
    resp_headers: Dict[str, str] = {}
    chunks: List[bytes] = []

    async def receive() -> Dict[str, Any]:
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": b"", "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message: Dict[str, Any]) -> None:
        nonlocal status_code, resp_headers
        if message["type"] == "http.response.start":
            status_code = int(message["status"])
            resp_headers = {
                k.decode("latin-1").lower(): v.decode("latin-1")
                for k, v in message.get("headers", [])
            }
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    asyncio.run(app(scope, receive, send))
    raw = b"".join(chunks)
    return status_code, resp_headers, json.loads(raw.decode("utf-8"))


def _apply_client_compact_merge(
    prev: Optional[Dict[str, Any]], incoming: Dict[str, Any]
) -> Dict[str, Any]:
    """Python mirror of frontend mergeLiveRaceResponse to verify bit-exact compact reconstruction."""
    sync = incoming.get("sync") or {}
    mode = sync.get("delta_mode", "full")
    if mode == "full" or prev is None:
        return incoming
    if mode == "not_modified":
        out = dict(prev)
        out["server_stamp"] = incoming["server_stamp"]
        out["sync"] = incoming["sync"]
        return out
    assert mode == "patch", f"Unexpected mode {mode}"
    by_key: Dict[str, Dict[str, Any]] = {
        r["athlete_key"]: dict(r) for r in prev["racers"]
    }
    for rk in incoming.get("removed_keys") or []:
        by_key.pop(rk, None)
    for row in incoming.get("updated_racers") or []:
        by_key[row["athlete_key"]] = dict(row)
    for patch in incoming.get("derived_patches") or []:
        ak = patch["athlete_key"]
        if ak in by_key:
            by_key[ak]["rank"] = patch["rank"]
            by_key[ak]["diff_ms"] = patch["diff_ms"]
            by_key[ak]["race_points"] = patch["race_points"]
            by_key[ak]["expected_fis_points"] = patch["expected_fis_points"]
    merged = dict(incoming)
    merged["racers"] = list(by_key.values())
    assert len(merged["racers"]) == sync["total_athletes"]
    return merged


class TestRaceSyncDatabaseEngine(unittest.TestCase):
    def setUp(self) -> None:
        self._tdir = tempfile.TemporaryDirectory(prefix="hub_sync_db_test_")
        self._orig_cache_dir = shared_cache.cache_dir
        shared_cache.cache_dir = Path(self._tdir.name)
        shared_cache.clear(clear_disk=True)
        race_db.clear_memory()
        race_db.set_remote_adapter(None)
        rate_guard.reset()
        self._sim_now = 1796587200.0  # 2026-12-06 20:00:00 UTC
        set_sync_clock(lambda: self._sim_now)

        # Pre-seed bulk FIS index so zero external FIS downloads occur
        shared_cache.set_bytes(
            "alfp2027f_zip",
            (FIXTURES / "ALFP2027F.zip").read_bytes(),
            ttl_seconds=3600,
            persist_tmp=True,
        )
        self.bulk = get_bulk_index()

    def tearDown(self) -> None:
        set_sync_clock(time.time)
        race_db.set_remote_adapter(None)
        race_db.clear_memory()
        rate_guard.reset()
        shared_cache.clear(clear_disk=True)
        shared_cache.cache_dir = self._orig_cache_dir
        self._tdir.cleanup()

    def test_01_finalized_races_zero_upstream_calls_and_overrides(self) -> None:
        """Completed races (U/C2/N) hit live-timing.com ONCE, finalize in DB, and NEVER poll again."""
        calls: List[str] = []

        def _router(url: str, **_kw: Any) -> bytes:
            calls.append(url)
            if "r=309223" in url:
                return (FIXTURES / "aj_309223.txt").read_bytes()
            if "r=304208" in url:
                return (FIXTURES / "aj_club_304208.txt").read_bytes()
            if "r=309135" in url:
                return (FIXTURES / "aj_nastar_309135.txt").read_bytes()
            if "races_2026-04-11" in url or "2026-04-11.txt" in url:
                return (FIXTURES / "races_2026-04-11.txt").read_bytes()
            raise NotFoundError(url)

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_router):
            # 1. Cold load of archived FIS race 309223
            st1, hdr1, d1 = _call_asgi("GET", "/api/hub/races/309223/live")
            self.assertEqual(st1, 200)
            self.assertTrue(d1["sync"]["is_finalized"])
            self.assertEqual(d1["sync"]["lifecycle"], LIFECYCLE_FINALIZED)
            self.assertEqual(d1["penalty"]["applied_penalty"], 24.25)
            self.assertEqual(hdr1.get("x-hub-race-lifecycle"), LIFECYCLE_FINALIZED)

            calls_after_u = len(calls)
            self.assertGreaterEqual(calls_after_u, 1)

            # 2. Repeat calls: hot L1, cold L1 (SQLite L2), compact not_modified, season=2027, category=NAC -> ALL 0 upstream!
            for query in (
                "",
                f"compact=1&known_rev={d1['sync']['revision']}&known_epoch={d1['sync']['db_epoch']}&known_rules={d1['sync']['rules_sig']}",
                "season=2027&category=FIS",
                "season=2026&category=NAC",
            ):
                race_db.clear_memory()
                shared_cache._mem.clear()
                st, hdr, data = _call_asgi("GET", "/api/hub/races/309223/live", query)
                self.assertEqual(st, 200)
                self.assertEqual(len(calls), calls_after_u, f"Unexpected upstream call on query={query!r}")
                self.assertEqual(data["sync"]["source"], "database_final")
                self.assertFalse(data["sync"]["upstream_fetched"])
                self.assertEqual(hdr.get("x-hub-sync-source"), "database_final")
                if "compact=1" in query:
                    self.assertEqual(data["sync"]["delta_mode"], "not_modified")
                    self.assertEqual(data["racers"], [])
                elif "season=2027" in query:
                    self.assertEqual(data["penalty"]["applied_penalty"], 32.25)
                    julian = next(r for r in data["racers"] if r["fis_code"] == "6100596")
                    self.assertEqual(julian["expected_fis_points"], 42.95)
                elif "category=NAC" in query:
                    self.assertEqual(data["race"]["category"], "NAC")
                else:
                    self.assertEqual(data["penalty"]["applied_penalty"], 24.25)
                    julian = next(r for r in data["racers"] if r["fis_code"] == "6100596")
                    self.assertEqual(julian["expected_fis_points"], 34.95)

            # 3. C2 & NASTAR completed races also finalize and serve 100% from DB
            for lt_id, src, expected_n in ((304208, "C2", 117), (309135, "N", 325)):
                st_a, _, d_a = _call_asgi("GET", f"/api/hub/races/{lt_id}/live", f"source_type={src}")
                self.assertEqual(st_a, 200)
                self.assertTrue(d_a["sync"]["is_finalized"])
                self.assertEqual(len(d_a["racers"]), expected_n)
                c_now = len(calls)
                race_db.clear_memory()
                st_b, _, d_b = _call_asgi("GET", f"/api/hub/races/{lt_id}/live")
                self.assertEqual(st_b, 200)
                self.assertEqual(len(calls), c_now)
                self.assertEqual(d_b["sync"]["source"], "database_final")
                self.assertEqual(len(d_b["racers"]), expected_n)

            # 4. Health endpoint reports timing_db counts accurately
            st_h, _, h = _call_asgi("GET", "/api/hub/health")
            self.assertEqual(st_h, 200)
            self.assertEqual(h["cache_mode"], "memory+tmp")
            self.assertEqual(h["timing_db"]["cached_races"], 3)
            self.assertEqual(h["timing_db"]["finalized_races"], 3)
            self.assertEqual(h["timing_db"]["stored_athletes"], 132 + 117 + 325)

    def test_02_finished_athletes_routed_from_db_without_reparse_or_reenrich(self) -> None:
        """Finished athletes are routed straight from DB without re-enriching or rewriting untouched rows."""
        active_gs_code = next(
            ath["fis_code"]
            for ath in self.bulk.athletes_by_cid.values()
            if ath.get("fis_code")
            and (pts := self.bulk.get_points_by_fiscode(ath["fis_code"], "GS")) is not None
            and 1.0 <= float(pts) <= 40.0
        )
        base_stream = (
            f"1=0=2000.0=Y=5|clearC|hNR=0|hN=U=DB ROUTING GS|hT=Giant Slalom=Men|hC=CAN=QC|hR=MSA|"
            f"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            f"b=1|m=FIN, One|t=CAN|fn={active_gs_code}|fp=0|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            f"b=2|m=FIN, Two|t=CAN|fp=3000|r1=50.50=50500|r2=50.50=50500|tt=1:41.00|"
            f"b=3|m=FIN, Three|t=CAN|fp=3200|r1=51.00=51000|r2=51.00=51000|tt=1:42.00|"
            f"b=4|m=FIN, Four|t=CAN|fp=3400|r1=51.50=51500|r2=51.50=51500|tt=1:43.00|"
            f"b=5|m=FIN, Five|t=CAN|fp=3600|r1=52.00=52000|r2=52.00=52000|tt=1:44.00|"
            f"b=6|m=BACK, Six|t=CAN|fp=9500|r1=55.00=55000|r2=0=0|"
            f"b=7|m=BACK, Seven|t=CAN|fp=9800|r1=56.00=56000|r2=0=0|endC|"
        ).encode("utf-8")
        # Delta: bib 6 finishes in 6th place (slower than top 5, does NOT change penalty/leader/diffs of bibs 1..5!)
        delta_bib6 = (
            b"1=2000.0=2010.0=Y=5|hNR=0|"
            b"b=6|r2=55.00=55000|tt=1:50.00|endC|"
        )
        # Heartbeat with 0 changed athletes
        delta_hb = b"1=2010.0=2015.0=Y=5|hNR=0|"

        def _router(url: str, **_kw: Any) -> bytes:
            if "m=0.0" in url:
                return base_stream
            if "m=2000.0" in url:
                return delta_bib6
            if "m=2010.0" in url:
                return delta_hb
            raise NotFoundError(url)

        save_calls: List[Tuple[List[str], List[str]]] = []
        orig_save = race_db.save_race_delta

        def _spy_save(*args: Any, **kwargs: Any) -> None:
            save_calls.append(
                (list(kwargs.get("changed_athlete_keys", [])), list(kwargs.get("derived_only_keys", [])))
            )
            orig_save(*args, **kwargs)

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_router), mock.patch.object(
            self.bulk, "get_points_by_fiscode", wraps=self.bulk.get_points_by_fiscode
        ) as spy_enrich, mock.patch.object(race_db, "save_race_delta", side_effect=_spy_save):
            # Initial load enriches bib 1 (fis_code=6100596, fp=0)
            r0 = fetch_live_race(lt_id=910001)
            self.assertEqual(spy_enrich.call_count, 1)
            self.assertEqual(r0["sync"]["finished_athletes"], 5)

            # Bib 6 finishes in 6th: bibs 1..5 are routed from DB (NOT re-enriched, NOT rewritten in SQLite!)
            self._sim_now += 10.0
            r1 = fetch_live_race(lt_id=910001, m=2000.0)
            self.assertEqual(spy_enrich.call_count, 1, "Finished athlete bib 1 should NOT be re-enriched!")
            self.assertEqual(r1["sync"]["routed_from_db_count"], 6)  # bibs 1..5 + bib 7 untouched
            self.assertEqual(r1["sync"]["updated_athletes_count"], 1)  # ONLY bib 6!
            self.assertEqual(r1["sync"]["derived_patched_count"], 0)  # bibs 1..5 ranks/diffs/pts unchanged!
            changed_keys, derived_keys = save_calls[-1]
            self.assertEqual(changed_keys, ["bib:6"])
            self.assertEqual(derived_keys, [])

            # Pure heartbeat with no on-course skiers: ZERO SQLite athlete writes!
            save_count_before_hb = len(save_calls)
            self._sim_now += 10.0
            r2 = fetch_live_race(lt_id=910001, m=2010.0)
            self.assertEqual(len(save_calls), save_count_before_hb)
            self.assertEqual(r2["sync"]["routed_from_db_count"], 7)
            self.assertEqual(r2["sync"]["updated_athletes_count"], 0)

    def test_03_new_leader_updates_diffs_ranks_points_with_exact_decimal_parity(self) -> None:
        """When a late racer takes 1st place, diffs/ranks/race_points/expected_fis_points update
        accurately for all previously finished athletes and compact patches match a fresh full parse 100%."""
        base_stream = (
            b"1=0=3000.0=Y=5|clearC|hNR=0|hN=U=LEADER CHANGE SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            b"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            b"b=1|m=A, First|t=CAN|fp=2500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            b"b=2|m=B, Second|t=CAN|fp=2800|r1=50.50=50500|r2=50.50=50500|tt=1:41.00|"
            b"b=3|m=C, Third|t=CAN|fp=3100|r1=51.00=51000|r2=51.00=51000|tt=1:42.00|"
            b"b=4|m=D, Fourth|t=CAN|fp=3400|r1=51.50=51500|r2=51.50=51500|tt=1:43.00|"
            b"b=5|m=E, Fifth|t=CAN|fp=3700|r1=52.00=52000|r2=52.00=52000|tt=1:44.00|"
            b"b=6|m=ROCKET, Late|t=CAN|fp=1500|r1=49.00=49000|r2=0=0|endC|"
        )
        # Bib 6 blasts into 1st place with 1:38.00 -> new leader To = 98000ms + lower penalty!
        delta_new_leader = (
            b"1=3000.0=3010.0=Y=5|hNR=0|"
            b"b=6|r2=49.00=49000|tt=1:38.00|endC|"
        )
        full_reference_bytes = (
            b"1=0=3010.0=Y=5|clearC|hNR=0|hN=U=LEADER CHANGE SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            b"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            b"b=1|m=A, First|t=CAN|fp=2500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            b"b=2|m=B, Second|t=CAN|fp=2800|r1=50.50=50500|r2=50.50=50500|tt=1:41.00|"
            b"b=3|m=C, Third|t=CAN|fp=3100|r1=51.00=51000|r2=51.00=51000|tt=1:42.00|"
            b"b=4|m=D, Fourth|t=CAN|fp=3400|r1=51.50=51500|r2=51.50=51500|tt=1:43.00|"
            b"b=5|m=E, Fifth|t=CAN|fp=3700|r1=52.00=52000|r2=52.00=52000|tt=1:44.00|"
            b"b=6|m=ROCKET, Late|t=CAN|fp=1500|r1=49.00=49000|r2=49.00=49000|tt=1:38.00|endC|"
        )

        def _router(url: str, **_kw: Any) -> bytes:
            return base_stream if "m=0.0" in url else delta_new_leader

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_router):
            r0 = fetch_live_race(lt_id=910002)
            rev0 = r0["sync"]["revision"]
            ep0 = r0["sync"]["db_epoch"]
            rules0 = r0["sync"]["rules_sig"]
            self.assertEqual(r0["leader_time_ms"], 100000)

            self._sim_now += 10.0
            patch_resp = fetch_live_race(
                lt_id=910002,
                m=3000.0,
                compact=True,
                known_rev=rev0,
                known_epoch=ep0,
                known_rules=rules0,
            )
            self.assertEqual(patch_resp["sync"]["delta_mode"], "patch")
            self.assertEqual([r["bib"] for r in patch_resp["updated_racers"]], [6])
            # All 5 previously finished athletes received ONLY compact derived_patches!
            self.assertEqual({p["bib"] for p in patch_resp["derived_patches"]}, {1, 2, 3, 4, 5})
            self.assertEqual(patch_resp["leader_time_ms"], 98000)

            reconstructed = _apply_client_compact_merge(r0, patch_resp)
            reference = parse_aj_race_bytes(full_reference_bytes, lt_id=910002, bulk_idx=self.bulk)

            self.assertEqual(reconstructed["penalty"]["applied_penalty"], reference["penalty"]["applied_penalty"])
            rec_by_bib = {r["bib"]: r for r in reconstructed["racers"]}
            ref_by_bib = {r["bib"]: r for r in reference["racers"]}
            for bib in range(1, 7):
                for fld in ("rank", "diff_ms", "race_points", "expected_fis_points", "total_ms", "status"):
                    self.assertEqual(
                        rec_by_bib[bib][fld],
                        ref_by_bib[bib][fld],
                        f"Mismatch on bib={bib} field={fld}",
                    )

    def test_04_late_jury_dsq_and_time_correction_detected_via_content_hash(self) -> None:
        """Even after an athlete is marked finished (QLF), a late jury DSQ or timing correction
        is detected via content_hash and accurately updates standings & FIS penalty."""
        base_stream = (
            b"1=0=4000.0=Y=5|clearC|hNR=0|hN=U=JURY TEST SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            b"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            b"b=1|m=WINNER, One|t=CAN|fp=1000|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            b"b=2|m=SECOND, Two|t=CAN|fp=2500|r1=50.50=50500|r2=50.50=50500|tt=1:41.00|"
            b"b=3|m=THIRD, Three|t=CAN|fp=3000|r1=51.00=51000|r2=51.00=51000|tt=1:42.00|"
            b"b=4|m=FOURTH, Four|t=CAN|fp=3500|r1=51.50=51500|r2=51.50=51500|tt=1:43.00|"
            b"b=5|m=FIFTH, Five|t=CAN|fp=4000|r1=52.00=52000|r2=52.00=52000|tt=1:44.00|"
            b"b=6|m=SIXTH, Six|t=CAN|fp=4500|r1=52.50=52500|r2=52.50=52500|tt=1:45.00|endC|"
        )
        # Jury DSQs bib 1 on Run 2 + adjusts bib 3's Run 2 time from 51.00 to 50.00!
        jury_delta = (
            b"1=4000.0=4020.0=Y=5|hNR=0|"
            b"b=1|r2=DSQ=2147483504|tt=|"
            b"b=3|r2=50.00=50000|tt=1:41.00|endC|"
        )

        def _router(url: str, **_kw: Any) -> bytes:
            return base_stream if "m=0.0" in url else jury_delta

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_router):
            r0 = fetch_live_race(lt_id=910003)
            self.assertEqual(r0["leader_time_ms"], 100000)
            old_pen = r0["penalty"]["applied_penalty"]

            self._sim_now += 10.0
            r1 = fetch_live_race(lt_id=910003, m=4000.0)
            by_bib = {r["bib"]: r for r in r1["racers"]}
            self.assertEqual(by_bib[1]["status"], "DSQ2")
            self.assertIsNone(by_bib[1]["rank"])
            # Bib 2 & Bib 3 are now tied 1st at 1:41.00 (101000ms)!
            self.assertEqual(r1["leader_time_ms"], 101000)
            self.assertEqual(by_bib[2]["rank"], 1)
            self.assertEqual(by_bib[3]["rank"], 1)
            self.assertEqual(by_bib[3]["total_ms"], 101000)
            self.assertEqual(by_bib[2]["diff_ms"], 0)
            self.assertEqual(by_bib[4]["rank"], 3)
            self.assertNotEqual(r1["penalty"]["applied_penalty"], old_pen)

    def test_05_compact_delta_modes_not_modified_patch_and_full_resync_triggers(self) -> None:
        """Compact mode emits not_modified on unchanged state, patch on updates, and full on
        clearC reset, hHT transition, db_epoch mismatch, or season/category rule switch."""
        base = (
            b"1=0=5000.0=Y=5|clearC|hNR=0|hN=U=COMPACT TEST|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            b"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            b"b=1|m=ONE, A|t=CAN|fp=2500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            b"b=2|m=TWO, B|t=CAN|fp=3000|r1=51.00=51000|r2=0=0|endC|"
        )
        hb = b"1=5000.0=5005.0=Y=5|hNR=0|"
        hht1_delta = b"1=5005.0=5010.0=Y=5|hNR=0|hHT=1|"
        reset_delta = (
            b"1=5010.0=5020.0=Y=5|clearC|hNR=0|hN=U=COMPACT TEST|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            b"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            b"b=1|m=ONE, A|t=CAN|fp=2500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|endC|"
        )

        def _router(url: str, **_kw: Any) -> bytes:
            if "m=0.0" in url:
                return base
            if "m=5000.0" in url:
                return hb
            if "m=5005.0" in url:
                return hht1_delta
            if "m=5010.0" in url:
                return reset_delta
            raise NotFoundError(url)

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_router):
            r0 = fetch_live_race(lt_id=910004)
            rev0, ep0, rules0 = r0["sync"]["revision"], r0["sync"]["db_epoch"], r0["sync"]["rules_sig"]

            # 1. Within freshness window -> not_modified with 0 racers on wire
            nm = fetch_live_race(
                lt_id=910004, compact=True, known_rev=rev0, known_epoch=ep0, known_rules=rules0
            )
            self.assertEqual(nm["sync"]["delta_mode"], "not_modified")
            self.assertEqual(nm["racers"], [])

            # 2. Epoch mismatch -> full resync
            bad_ep = fetch_live_race(
                lt_id=910004, compact=True, known_rev=rev0, known_epoch="wrong_epoch", known_rules=rules0
            )
            self.assertEqual(bad_ep["sync"]["delta_mode"], "full")
            self.assertEqual(len(bad_ep["racers"]), 2)

            # 3. Season switch -> known_rules mismatch -> full resync
            sw_rules = fetch_live_race(
                lt_id=910004, season=2026, compact=True, known_rev=rev0, known_epoch=ep0, known_rules=rules0
            )
            self.assertEqual(sw_rules["sync"]["delta_mode"], "full")
            self.assertEqual(sw_rules["sync"]["rules_sig"], "2026:FIS")

            # 4. Unchanged heartbeat -> still not_modified!
            self._sim_now += 10.0
            r_hb = fetch_live_race(
                lt_id=910004, m=5000.0, compact=True, known_rev=rev0, known_epoch=ep0, known_rules=rules0
            )
            self.assertEqual(r_hb["sync"]["delta_mode"], "not_modified")

            # 5. hHT change (0 -> 1) forces full resync so masked times apply cleanly!
            self._sim_now += 10.0
            r_hht = fetch_live_race(
                lt_id=910004, m=5005.0, compact=True, known_rev=rev0, known_epoch=ep0, known_rules=rules0
            )
            self.assertEqual(r_hht["sync"]["delta_mode"], "full")
            self.assertEqual(r_hht["hide_times_mode"], 1)

            # 6. clearC full reset forces full resync!
            rev_hht = r_hht["sync"]["revision"]
            self._sim_now += 10.0
            r_rst = fetch_live_race(
                lt_id=910004, m=5010.0, compact=True, known_rev=rev_hht, known_epoch=ep0, known_rules=rules0
            )
            self.assertEqual(r_rst["sync"]["delta_mode"], "full")
            self.assertEqual(len(r_rst["racers"]), 1)

    def test_06_race_lifecycle_state_machine_and_intermission_protection(self) -> None:
        """Lifecycle classifier progresses cleanly and NEVER prematurely finalizes during
        Run 1->Run 2 intermissions or hHT=2 hidden races."""
        today = dt.date(2026, 12, 6)
        now = 1796587200.0

        # PRE_RACE (start list only, offline)
        lc, fin, _, gap, poll = classify_race_lifecycle(
            online=False,
            race_date_iso="2026-12-06",
            athletes=[{"status": "NOT_STARTED", "is_on_course": False}],
            hide_times_mode=0,
            pdf_reports=[],
            refresh_seconds=30,
            last_data_change_at=now,
            now=now,
            today=today,
        )
        self.assertEqual(lc, LIFECYCLE_PRE_RACE)
        self.assertFalse(fin)
        self.assertIsNotNone(gap)
        self.assertEqual(poll, 30000)

        # LIVE_ACTIVE (skier on course) -> fast ~3s sync
        lc, fin, _, gap, poll = classify_race_lifecycle(
            online=True,
            race_date_iso="2026-12-06",
            athletes=[{"status": "ON_COURSE", "is_on_course": True}],
            hide_times_mode=0,
            pdf_reports=[],
            refresh_seconds=5,
            last_data_change_at=now,
            now=now,
            today=today,
        )
        self.assertEqual(lc, LIFECYCLE_LIVE_ACTIVE)
        self.assertFalse(fin)
        self.assertLessEqual(gap or 99, 3.0)
        self.assertLessEqual(poll or 99999, 4000)

        # LIVE_IDLE (online, quiet for >45s, nobody on course) -> slower ~8s sync
        lc, fin, _, gap, poll = classify_race_lifecycle(
            online=True,
            race_date_iso="2026-12-06",
            athletes=[{"status": "RUN1_FINISHED", "is_on_course": False}],
            hide_times_mode=0,
            pdf_reports=[],
            refresh_seconds=10,
            last_data_change_at=now - 60.0,
            now=now,
            today=today,
        )
        self.assertEqual(lc, LIFECYCLE_LIVE_IDLE)
        self.assertFalse(fin)
        self.assertGreaterEqual(gap or 0, 6.0)

        # INTERMISSION (Run 1 done, Run 2 pending, offline) -> MUST NOT FINALIZE even after 2 hours!
        lc, fin, _, _, _ = classify_race_lifecycle(
            online=False,
            race_date_iso="2026-12-06",
            athletes=[
                {"status": "RUN1_FINISHED", "is_on_course": False},
                {"status": "DNF1", "is_on_course": False},
            ],
            hide_times_mode=0,
            pdf_reports=[],
            refresh_seconds=30,
            last_data_change_at=now - 7200.0,
            now=now,
            today=today,
        )
        self.assertEqual(lc, LIFECYCLE_INTERMISSION)
        self.assertFalse(fin)

        # hHT=2 hidden race on race day -> MUST NOT FINALIZE!
        lc, fin, _, _, _ = classify_race_lifecycle(
            online=False,
            race_date_iso="2026-12-06",
            athletes=[{"status": "QLF", "is_on_course": False}],
            hide_times_mode=2,
            pdf_reports=[],
            refresh_seconds=30,
            last_data_change_at=now - 7200.0,
            now=now,
            today=today,
        )
        self.assertEqual(lc, LIFECYCLE_INTERMISSION)
        self.assertFalse(fin)

        # POST_RACE_SETTLING (all finished today, quiet 5 min) -> waits for protest window
        lc, fin, _, _, _ = classify_race_lifecycle(
            online=False,
            race_date_iso="2026-12-06",
            athletes=[{"status": "QLF", "is_on_course": False}, {"status": "DNF2", "is_on_course": False}],
            hide_times_mode=0,
            pdf_reports=[{"label": "Race Results"}],
            refresh_seconds=30,
            last_data_change_at=now - 300.0,
            now=now,
            today=today,
        )
        self.assertEqual(lc, LIFECYCLE_POST_RACE_SETTLING)
        self.assertFalse(fin)

        # FINALIZED after PDF protest window (20+ min quiet with Race Results PDF)
        lc, fin, reason, gap, poll = classify_race_lifecycle(
            online=False,
            race_date_iso="2026-12-06",
            athletes=[{"status": "QLF", "is_on_course": False}],
            hide_times_mode=0,
            pdf_reports=[{"label": "Race Results"}],
            refresh_seconds=30,
            last_data_change_at=now - 1300.0,
            now=now,
            today=today,
        )
        self.assertEqual(lc, LIFECYCLE_FINALIZED)
        self.assertTrue(fin)
        self.assertEqual(reason, "all_finishers_settled")
        self.assertIsNone(gap)
        self.assertIsNone(poll)

        # FINALIZED immediately when official FIS results are archived
        lc, fin, reason, _, _ = classify_race_lifecycle(
            online=False,
            race_date_iso="2026-12-06",
            athletes=[{"status": "QLF", "is_on_course": False}],
            hide_times_mode=0,
            pdf_reports=[],
            refresh_seconds=30,
            last_data_change_at=now,
            now=now,
            today=today,
            has_official_fis_results=True,
        )
        self.assertEqual(lc, LIFECYCLE_FINALIZED)
        self.assertTrue(fin)
        self.assertEqual(reason, "official_fis_results_published")

    def test_07_singleflight_coalescing_and_freshness_window(self) -> None:
        """20 concurrent viewers coalesce into ONE upstream request, and subsequent calls inside
        the freshness window hit DB with ZERO upstream calls."""
        upstream_calls: List[str] = []
        live_stream = (
            b"1=0=6000.0=Y=5|clearC|hNR=0|hN=U=CROWDED LIVE|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            b"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            b"b=1|m=ONE, A|t=CAN|fp=2500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|endC|"
        )
        delta_stream = b"1=6000.0=6005.0=Y=5|hNR=0|"

        def _slow_router(url: str, **_kw: Any) -> bytes:
            time.sleep(0.05)  # simulate 50ms network RTT so 20 threads truly overlap!
            upstream_calls.append(url)
            return live_stream if "m=0.0" in url else delta_stream

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_slow_router):
            with ThreadPoolExecutor(max_workers=20) as ex:
                results = list(ex.map(lambda _: fetch_live_race(lt_id=910005), range(20)))
            race_calls = [u for u in upstream_calls if "aj_race.php" in u]
            self.assertEqual(len(race_calls), 1, f"Expected 1 coalesced race call, got {len(race_calls)}")
            self.assertTrue(all(len(r["racers"]) == 1 for r in results))

            # Within freshness window (+1.0s < 3.0s) -> 0 upstream calls
            self._sim_now += 1.0
            fresh_r = fetch_live_race(lt_id=910005, m=6000.0)
            self.assertEqual(len([u for u in upstream_calls if "aj_race.php" in u]), 1)
            self.assertEqual(fresh_r["sync"]["source"], "database_fresh")
            self.assertFalse(fresh_r["sync"]["upstream_fetched"])

            # Past freshness window (+5.0s) -> 1 canonical delta call using m=6000.0
            self._sim_now += 5.0
            with ThreadPoolExecutor(max_workers=10) as ex:
                list(ex.map(lambda _: fetch_live_race(lt_id=910005, m=6000.0), range(10)))
            race_calls_after = [u for u in upstream_calls if "aj_race.php" in u]
            self.assertEqual(len(race_calls_after), 2)
            self.assertIn("m=6000.0", race_calls_after[1])

    def test_08_rate_guard_429_retry_after_and_graceful_db_fallback(self) -> None:
        """HTTP 429 with Retry-After engages persisted circuit breaker (zero tight-loop retries),
        returns intact DB leaderboard with rate_guarded=True when warm, and HTTP 429 when cold."""
        live_stream = (
            b"1=0=7000.0=Y=5|clearC|hNR=0|hN=U=RATE GUARD RACE|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            b"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            b"b=1|m=SAFE, One|t=CAN|fp=2500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|endC|"
        )
        # Seed warm race in DB first
        with mock.patch("api.hub.live_timing.fetch_url_bytes", return_value=live_stream):
            r0 = fetch_live_race(lt_id=910006)
            self.assertEqual(len(r0["racers"]), 1)

        # Now simulate upstream HTTP 429 with Retry-After: 45 at urllib layer
        http_attempts: List[str] = []

        def _fake_urlopen(req: Any, **_kw: Any) -> Any:
            http_attempts.append(req.full_url)
            hdrs = {"Retry-After": "45"}
            raise urllib.error.HTTPError(
                req.full_url, 429, "Too Many Requests", hdrs, io.BytesIO(b"rate limited")
            )

        self._sim_now += 15.0  # past freshness window
        with mock.patch("urllib.request.urlopen", side_effect=_fake_urlopen):
            # 1. Warm race falls back gracefully to DB (HTTP 200, intact racers, rate_guarded=True)
            st_warm, hdr_warm, d_warm = _call_asgi("GET", "/api/hub/races/910006/live", "m=7000.0")
            self.assertEqual(st_warm, 200)
            self.assertEqual(len(http_attempts), 1, "Must NEVER tight-loop retry HTTP 429!")
            self.assertEqual(d_warm["sync"]["source"], "database_rate_guarded")
            self.assertTrue(d_warm["sync"]["rate_guarded"])
            self.assertEqual(len(d_warm["racers"]), 1)
            self.assertEqual(hdr_warm.get("x-hub-sync-source"), "database_rate_guarded")

            # 2. Circuit breaker is persisted in SQLite and blocks further calls to live-timing.com!
            in_cd, rem = rate_guard.is_in_cooldown("www.live-timing.com")
            self.assertTrue(in_cd)
            self.assertGreater(rem, 30.0)

            # Cold race NOT in DB returns clean HTTP 429 + Retry-After WITHOUT hitting urllib!
            st_cold, hdr_cold, d_cold = _call_asgi("GET", "/api/hub/races/919999/live")
            self.assertEqual(st_cold, 429)
            self.assertEqual(len(http_attempts), 1, "Circuit breaker should block cold upstream call during cooldown!")
            self.assertEqual(d_cold["error"], "rate_limited")
            self.assertIn("retry-after", hdr_cold)

    def test_09_archived_fis_races_and_daily_boards_pull_from_db(self) -> None:
        """Archived official FIS races and historical daily race boards serve 100% from DB
        with ZERO upstream calls on subsequent requests (even across memory clears)."""
        fis_calls: List[str] = []

        def _fis_router(url: str, **_kw: Any) -> bytes:
            fis_calls.append(url)
            if "raceid=132230" in url and "listbyfp" in url:
                return (FIXTURES / "listbyfp_132230.html").read_bytes()
            if "raceid=132230" in url:
                return (FIXTURES / "results_132230.html").read_bytes()
            raise NotFoundError(url)

        with mock.patch("api.hub.fis_client.fetch_url_bytes", side_effect=_fis_router):
            res1 = fetch_fis_race(132230)
            self.assertGreater(res1["results_count"], 10)
            calls_after_first = len(fis_calls)
            self.assertGreaterEqual(calls_after_first, 1)

            # Clear memory cache -> loads permanently from fis_races_archive SQLite table (0 upstream!)
            shared_cache._mem.clear()
            race_db.clear_memory()
            res2 = fetch_fis_race(132230)
            self.assertEqual(len(fis_calls), calls_after_first)
            self.assertEqual(res2["applied_penalty"], res1["applied_penalty"])
            self.assertEqual(res2["results_count"], res1["results_count"])

        # Daily board for historical date 2026-04-11
        board_calls: List[str] = []

        def _board_router(url: str, **_kw: Any) -> bytes:
            board_calls.append(url)
            if "2026-04-11.txt" in url:
                return (FIXTURES / "races_2026-04-11.txt").read_bytes()
            raise NotFoundError(url)

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_board_router), mock.patch(
            "api.hub.live_timing.fetch_calendar_for_date", return_value=([], True)
        ):
            b_all = fetch_races_for_date("2026-04-11", fis_only=False)
            self.assertGreater(b_all["count"], 5)
            board_calls_after = len(board_calls)

            # Clear memory cache + toggle fis_only=True -> 0 upstream calls (served from daily_boards DB!)
            shared_cache._mem.clear()
            race_db.clear_memory()
            b_fis = fetch_races_for_date("2026-04-11", fis_only=True)
            self.assertEqual(len(board_calls), board_calls_after)
            self.assertLessEqual(b_fis["count"], b_all["count"])

    def test_10_remote_l3_upstash_kv_and_turso_adapters_roundtrip(self) -> None:
        """Verify L3 Upstash KV (/pipeline) and Turso (/v2/pipeline) adapters perform partial
        athlete writes, permanent finalized persistence, and cold container hydration."""
        # --- A. Mocked Upstash Redis / Vercel KV server ---
        kv_strings: Dict[str, str] = {}
        kv_hashes: Dict[str, Dict[str, str]] = {}
        kv_persisted: List[str] = []
        kv_commands_seen: List[List[Any]] = []

        class _FakeResp:
            def __init__(self, payload: Any) -> None:
                self._raw = json.dumps(payload).encode("utf-8")

            def read(self) -> bytes:
                return self._raw

            def __enter__(self) -> "_FakeResp":
                return self

            def __exit__(self, *args: Any) -> None:
                return None

        def _fake_kv_urlopen(req: Any, **_kw: Any) -> _FakeResp:
            body = json.loads(req.data.decode("utf-8"))
            results = []
            for cmd in body:
                kv_commands_seen.append(cmd)
                op = str(cmd[0]).upper()
                if op == "SET":
                    k, v = str(cmd[1]), str(cmd[2])
                    if "NX" in cmd and k in kv_strings:
                        results.append({"result": None})
                    else:
                        kv_strings[k] = v
                        results.append({"result": "OK"})
                elif op == "GET":
                    results.append({"result": kv_strings.get(str(cmd[1]))})
                elif op == "DEL":
                    for k in cmd[1:]:
                        kv_strings.pop(str(k), None)
                        kv_hashes.pop(str(k), None)
                    results.append({"result": 1})
                elif op == "HSET":
                    hk = str(cmd[1])
                    h = kv_hashes.setdefault(hk, {})
                    for i in range(2, len(cmd), 2):
                        h[str(cmd[i])] = str(cmd[i + 1])
                    results.append({"result": 1})
                elif op == "HDEL":
                    h = kv_hashes.get(str(cmd[1]), {})
                    for f in cmd[2:]:
                        h.pop(str(f), None)
                    results.append({"result": 1})
                elif op == "HGETALL":
                    h = kv_hashes.get(str(cmd[1]), {})
                    flat: List[str] = []
                    for fk, fv in h.items():
                        flat.extend([fk, fv])
                    results.append({"result": flat})
                elif op == "EXPIRE":
                    results.append({"result": 1})
                elif op == "PERSIST":
                    kv_persisted.append(str(cmd[1]))
                    results.append({"result": 1})
                else:
                    results.append({"result": None})
            return _FakeResp(results)

        kv_adapter = _UpstashKvAdapter("https://mock.upstash.io", "test-token")
        race_db.set_remote_adapter(kv_adapter)

        with mock.patch("urllib.request.urlopen", side_effect=_fake_kv_urlopen), mock.patch(
            "api.hub.live_timing.fetch_url_bytes",
            return_value=(FIXTURES / "aj_309223.txt").read_bytes(),
        ):
            r_init = fetch_live_race(lt_id=309223)
            self.assertTrue(r_init["sync"]["is_finalized"])
            self.assertEqual(r_init["sync"]["db_backend"], "sqlite+kv_redis")
            self.assertTrue(any("race:U:309223:athletes" in p for p in kv_persisted))

            # Wipe BOTH L1 memory AND L2 SQLite (simulate brand-new cold serverless container!)
            shared_cache.clear(clear_disk=True)
            race_db.clear_memory()

            # Must hydrate 100% from Upstash KV L3 with ZERO live-timing.com calls!
            with mock.patch(
                "api.hub.live_timing.fetch_url_bytes",
                side_effect=AssertionError("Should NOT hit live-timing.com when hydrated from Upstash KV!"),
            ):
                r_cold = fetch_live_race(lt_id=309223)
                self.assertEqual(r_cold["sync"]["source"], "database_final")
                self.assertEqual(len(r_cold["racers"]), 132)
                self.assertEqual(r_cold["penalty"]["applied_penalty"], 24.25)

        # --- B. Mocked Turso / libSQL Hrana v2 pipeline round-trip ---
        turso_sql_seen: List[str] = []

        def _fake_turso_urlopen(req: Any, **_kw: Any) -> _FakeResp:
            body = json.loads(req.data.decode("utf-8"))
            out_results = []
            for item in body.get("requests", []):
                if item.get("type") == "execute":
                    stmt = item["stmt"]
                    sql = stmt["sql"]
                    turso_sql_seen.append(sql)
                    out_results.append(
                        {"type": "ok", "response": {"type": "execute", "result": {"cols": [], "rows": []}}}
                    )
                else:
                    out_results.append({"type": "ok", "response": {"type": "close"}})
            return _FakeResp({"results": out_results})

        turso_adapter = _TursoHttpAdapter("libsql://mock-db.turso.io", "turso-jwt")
        self.assertEqual(turso_adapter.pipeline_url, "https://mock-db.turso.io/v2/pipeline")
        race_db.set_remote_adapter(turso_adapter)
        shared_cache.clear(clear_disk=True)
        race_db.clear_memory()

        with mock.patch("urllib.request.urlopen", side_effect=_fake_turso_urlopen), mock.patch(
            "api.hub.live_timing.fetch_url_bytes",
            return_value=(FIXTURES / "aj_309223.txt").read_bytes(),
        ):
            r_turso = fetch_live_race(lt_id=309223)
            self.assertEqual(r_turso["sync"]["db_backend"], "sqlite+turso")
            self.assertTrue(any("CREATE TABLE IF NOT EXISTS hub_races" in s for s in turso_sql_seen))
            self.assertTrue(any("hub_race_athletes" in s for s in turso_sql_seen))

    def test_11_live_sync_stale_on_course_expiration_and_intermission_parity(self) -> None:
        """Verify live_sync.py expires stale on-course racers (initial + heartbeat), caps concurrent
        skiers, and preserves same-day Run 1->Run 2 intermission as num_runs=2 / INTERMISSION."""
        # 1. Stale & excess concurrent on-course skiers expire cleanly through fetch_live_race + DB
        stream_oc = (
            b"1=0=2000.0=Y=5|clearC|hNR=0|hN=U=LIVE CAP GS|hT=Giant Slalom=Men|hC=CAN=QC|hR=MSA|"
            b"hST=12/6/2026 9:30 AM|hHT=0|hE|"
            b"b=1|m=FIN, One|t=CAN|fp=2500|r1=55.00=55000|r2=55.00=55000|tt=1:50.00|"
            b"b=2|m=FIN, Two|t=CAN|fp=3000|r1=55.50=55500|r2=55.50=55500|tt=1:51.00|"
            b"b=3|m=STALE, Ghost|t=CAN|ms=1700.0|fp=3500|r1=56.00=56000|r2=On Course=2147483500|"
            b"b=4|m=OLDER, Fourth|t=CAN|ms=1950.0|fp=3600|r1=56.10=56100|r2=On Course=2147483500|"
            b"b=5|m=ACTIVE, Three|t=CAN|ms=1970.0|fp=3700|r1=56.20=56200|r2=On Course=2147483500|"
            b"b=6|m=ACTIVE, Two|t=CAN|ms=1985.0|fp=3800|r1=56.30=56300|r2=On Course=2147483500|"
            b"b=7|m=ACTIVE, One|t=CAN|ms=1995.0|fp=3900|r1=56.40=56400|r2=On Course=2147483500|endC|"
        )
        # Heartbeat 150s later -> even bibs 5, 6, 7 exceed GS max active window and expire!
        hb_expire = b"1=2000.0=2200.0=Y=5|hNR=0|"

        def _oc_router(url: str, **_kw: Any) -> bytes:
            return stream_oc if "m=0.0" in url else hb_expire

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_oc_router):
            r0 = fetch_live_race(lt_id=910011)
            active_bibs = [r["bib"] for r in r0["racers"] if r["is_on_course"]]
            self.assertEqual(active_bibs, [7, 6, 5])  # GS max=3 newest-first!
            by_bib0 = {r["bib"]: r for r in r0["racers"]}
            self.assertEqual(by_bib0[3]["status"], "RUN1_FINISHED")
            self.assertEqual(by_bib0[3]["r2_display"], "")
            self.assertEqual(by_bib0[4]["status"], "RUN1_FINISHED")

            # Advance past freshness window -> heartbeat advances server_stamp to 2200.0, expiring bibs 5..7
            self._sim_now += 10.0
            r1 = fetch_live_race(lt_id=910011, m=2000.0)
            self.assertEqual([r["bib"] for r in r1["racers"] if r["is_on_course"]], [])
            self.assertEqual(next(r for r in r1["racers"] if r["bib"] == 7)["status"], "RUN1_FINISHED")

        # 2. Same-day 2-run intermission (online=N, tt==r1, only Run 1 PDF) stays num_runs=2 & INTERMISSION
        intermission_stream = (
            b"1=0=5000.0=N=30|clearC|hNR=0|hN=U=SAME DAY INTERMISSION GS|hT=Giant Slalom=Men|"
            b"hC=CAN=QC|hR=MSA|hST=12/6/2026 9:30 AM|hP=pdf=Run 1 Results|hE|"
            b"b=1|m=ONE, Fast|t=CAN|fp=2500|r1=52.10=52100|r2=0=0|tt=52.10|"
            b"b=2|m=TWO, Mid|t=CAN|fp=3000|r1=52.80=52800|r2=0=0|tt=52.80|endC|"
        )
        with mock.patch("api.hub.live_timing.fetch_url_bytes", return_value=intermission_stream):
            ri = fetch_live_race(lt_id=910012)
            self.assertEqual(ri["num_runs"], 2)
            self.assertEqual(ri["penalty"]["status"], "PROVISIONAL")
            self.assertEqual(ri["sync"]["lifecycle"], LIFECYCLE_INTERMISSION)
            self.assertFalse(ri["sync"]["is_finalized"])
            self.assertTrue(all(r["status"] == "RUN1_FINISHED" for r in ri["racers"]))


if __name__ == "__main__":
    unittest.main()

