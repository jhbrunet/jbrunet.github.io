"""The site covers FIS races and CJP only: nothing else is listed, opened or stored."""

from __future__ import annotations

import datetime as dt
import io
import json
from pathlib import Path
import re
import sqlite3
import tempfile
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple
import unittest
from unittest import mock
import zipfile

from api.hub import fis_client
from api.hub.cache import shared_cache
from api.hub.coverage import fis_results_are_covered, stored_race_is_covered, sweep_stored_races
from api.hub.fis_client import (
    NotFoundError,
    RaceNotCoveredError,
    UpstreamError,
    estimate_fis_list,
    fetch_fis_race,
    get_bulk_index,
    parse_alfp_zip_bytes,
)
from api.hub.ficr_client import _ficr_fis_category
from api.hub.fis_math import (
    HUB_BLOCK_NO_CODE,
    HUB_BLOCK_NOT_FIS,
    hub_race_block_reason,
    is_cjp_race,
    is_fis_points_race,
    is_hub_race,
)
from api.hub.live_sync import set_sync_clock
from api.hub.live_timing import fetch_live_race
from api.hub.race_db import _TursoHttpAdapter, _UpstashKvAdapter, race_db
from api.hub.rate_guard import rate_guard
from tests.backend import real_download_current_fis_list as download_current_fis_list

FIXTURES = Path(__file__).resolve().parent / "fixtures"
FIS_LIST_ZIP = (FIXTURES / "ALFP2027F.zip").read_bytes()


def _feed(name: str, codes: str = "", disc: str = "Slalom=Men", online: str = "N") -> bytes:
    return (
        f"1=0=1000.0={online}=30|clearC|hNR=0|{codes}hN=U={name}|hT={disc}|hC=CAN=QC|hR=MSA|"
        "hST=12/6/2026 9:30 AM|hHT=0|hE|"
        "b=1|m=RACER, One|t=CAN|s=U19|fn=104001|fp=2500|up=4100|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
        "b=2|m=RACER, Two|t=CAN|s=U19|fn=104002|fp=2800|up=4300|r1=50.50=50500|r2=50.50=50500|tt=1:41.00|"
        "b=3|m=RACER, Three|t=CAN|s=U19|fp=0|up=5200|r1=51.00=51000|r2=51.00=51000|tt=1:42.00|"
        "b=4|m=RACER, Four|t=CAN|s=U21|fp=0|up=5400|r1=52.00=52000|r2=DNF=2147483602|endC|"
    ).encode("utf-8")


def _day_list(lt_id: int, name: str, codes: str = "") -> bytes:
    return (
        f"MS=1000.0~hMS=950.0|hN=U={name}|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
        f"hST=12/6/2026 9:30 AM|hID={lt_id}|hE|hZ=R|{codes}~"
    ).encode("utf-8")


class TestRaceRules(unittest.TestCase):
    def test_fis_levels_are_covered(self) -> None:
        for cat in ("WC", "EC", "NAC", "SAC", "FEC", "ANC", "NC", "NJC", "NJR", "FIS", "CIT", "UNI", "CHL", "ENL"):
            race = {"source_type": "FIS_LIVE", "fis_category": cat, "fis_codex": "0011", "name": f"Venue ({cat})"}
            self.assertTrue(is_hub_race(race), cat)
            self.assertIsNone(hub_race_block_reason(race), cat)

    def test_cjp_is_covered_without_fis_points(self) -> None:
        for name in (
            "CJP ADSTOCK (SAMEDI)",
            "PARALLELE CJP OWLS HEAD",
            "CHAMPIONNAT JUNIOR PROVINCIAL",
            "Championnats juniors provinciaux GS",
        ):
            race = {"source_type": "U", "name": name, "national_codex": "NAT26.5100", "discipline": "Slalom"}
            self.assertTrue(is_cjp_race(race), name)
            self.assertTrue(is_hub_race(race), name)
            self.assertFalse(is_fis_points_race(race), name)
        # With a FIS code it is a FIS race like any other
        self.assertTrue(is_fis_points_race({"source_type": "U", "name": "CJP ENL", "fis_codex": "0812"}))
        for name in ("CJP U16 MONT-TREMBLANT", "CJP MASTERS", "CHAMPIONNAT PROVINCIAL U14"):
            self.assertFalse(is_hub_race({"source_type": "U", "name": name}), name)
        self.assertFalse(is_hub_race({"source_type": "C2", "name": "CJP ADSTOCK"}))

    def test_other_races_say_why(self) -> None:
        def reason(**race: Any) -> Optional[str]:
            return hub_race_block_reason({"source_type": "U", "discipline": "Slalom", **race})

        self.assertEqual(reason(name="U14 PRS LAKE LOUISE", fis_codex="1474"), HUB_BLOCK_NOT_FIS)
        self.assertEqual(reason(name="WHISTLER CUP 2026", fis_codex="0480"), HUB_BLOCK_NOT_FIS)
        self.assertEqual(reason(name="FIS Snowboardcross", fis_codex="7240"), HUB_BLOCK_NOT_FIS)
        # Titles prove nothing, but the organiser may still add the code
        self.assertEqual(reason(name="MM World Cup Saturday"), HUB_BLOCK_NO_CODE)
        self.assertEqual(reason(name="SKI NB FIS RACE"), HUB_BLOCK_NO_CODE)

    def test_italian_categories(self) -> None:
        self.assertEqual(_ficr_fis_category("FIS NJR GS", "1", "F"), "NJR")
        self.assertEqual(_ficr_fis_category("Trofeo FIS", None, "M"), "FIS")
        self.assertEqual(_ficr_fis_category("Trofeo FIS", "1", "Allievi M"), "CHI")
        self.assertEqual(_ficr_fis_category("Gara Master FIS", "1", "Masters A"), "MAS")
        self.assertEqual(_ficr_fis_category("Trofeo FISI", "2", "M"), "FISI")


class _HubCase(unittest.TestCase):
    def setUp(self) -> None:
        self._tdir = tempfile.TemporaryDirectory(prefix="hub_coverage_")
        self._orig_cache_dir = shared_cache.cache_dir
        shared_cache.cache_dir = Path(self._tdir.name)
        shared_cache.clear(clear_disk=True)
        race_db.clear_memory()
        race_db.set_remote_adapter(None)
        race_db._sweep_done = None
        rate_guard.reset()
        set_sync_clock(lambda: 1796587200.0)  # 2026-12-06 20:00:00 UTC
        shared_cache.set_bytes("alfp2027f_zip", FIS_LIST_ZIP, ttl_seconds=3600, persist_tmp=True)

    def tearDown(self) -> None:
        set_sync_clock(time.time)
        race_db.set_remote_adapter(None)
        race_db._sweep_done = None
        race_db.clear_memory()
        rate_guard.reset()
        shared_cache.clear(clear_disk=True)
        shared_cache.cache_dir = self._orig_cache_dir
        self._tdir.cleanup()

    def _open(self, lt_id: int, feed: bytes, day_list: Any = NotFoundError("no list"), **kw: Any) -> Dict[str, Any]:
        self.urls: List[str] = []

        def _router(url: str, **_kw: Any) -> bytes:
            self.urls.append(url)
            if f"r={lt_id}" in url:
                return feed
            if isinstance(day_list, Exception):
                raise day_list
            return day_list

        with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_router):
            return fetch_live_race(lt_id=lt_id, **kw)


class TestOpeningRaces(_HubCase):
    def test_youth_race_is_refused_and_leaves_nothing_behind(self) -> None:
        feed = _feed("U16 EXCELLENCE GARCEAU")
        with self.assertRaises(RaceNotCoveredError):
            self._open(700001, feed)
        self.assertIsNone(race_db.find_race_any_source(700001))
        stored = race_db._ensure_conn().execute("SELECT COUNT(*) FROM race_athletes").fetchone()[0]
        self.assertEqual(stored, 0)
        for path in Path(self._tdir.name).rglob("*"):
            if path.is_file():
                self.assertNotIn(b"RACER, One", path.read_bytes(), path.name)

        # Once the day list has said so, the racers are not even requested
        race_db.save_race_source_hints([{"lt_id": 700001, "source_type": "U", "name": "U16 EXCELLENCE GARCEAU"}])
        with self.assertRaises(RaceNotCoveredError):
            self._open(700001, feed)
        self.assertEqual(self.urls, [])

    def test_race_without_code_is_refused_until_the_code_is_there(self) -> None:
        feed = _feed("SKI NB RACE")
        with self.assertRaises(RaceNotCoveredError):
            self._open(700002, feed, _day_list(700002, "SKI NB RACE"))
        shared_cache.delete("lt_daily:2026-12-06")
        out = self._open(700002, feed, _day_list(700002, "SKI NB RACE", "hFCODE=9990|"))
        self.assertEqual(out["race"]["fis_codex"], "9990")
        self.assertIsNotNone(out["racers"][0]["race_points"])

    def test_day_list_failure_is_not_called_a_non_fis_race(self) -> None:
        with self.assertRaises(UpstreamError):
            self._open(700003, _feed("SKI NB RACE"), UpstreamError("timeout"))
        # A youth race stays refused whatever happens to the day list
        with self.assertRaises(RaceNotCoveredError):
            self._open(700004, _feed("U14 PROVINCIAL"), UpstreamError("timeout"))

    def test_youth_race_stored_before_the_rule_is_deleted_when_opened(self) -> None:
        self._open(700005, _feed("SUPER SERIE FIS", "hFCODE=9990|"))
        hit = race_db.find_race_any_source(700005)
        assert hit is not None
        source, meta, athletes, _ = hit
        meta = {**meta, "header_meta": {**meta["header_meta"], "name": "U14 PROVINCIAL"}}
        self.assertFalse(stored_race_is_covered(meta))
        race_db.save_race_delta(
            meta=meta,
            all_athletes=athletes,
            changed_athlete_keys=list(athletes),
            derived_only_keys=[],
            deleted_keys=[],
            deleted_log={},
            full_replace=True,
        )
        with self.assertRaises(RaceNotCoveredError):
            self._open(700005, _feed("U14 PROVINCIAL"))
        self.assertIsNone(race_db.find_race_any_source(700005))

    def test_cjp_shows_results_without_fis_points(self) -> None:
        feed = _feed("CJP ADSTOCK (SAMEDI)", "hUCODE=NAT26.5100|", online="Y")
        out = self._open(700006, feed)
        self.assertEqual(out["race"]["category"], "CJP")
        self.assertEqual(out["penalty"]["status"], "NON_FIS")
        self.assertIsNone(out["penalty"]["applied_penalty"])
        self.assertEqual(out["penalty"]["finishers_count"], 3)
        self.assertEqual(out["leader_time_ms"], 100000)
        rows = {r["bib"]: r for r in out["racers"]}
        self.assertEqual([rows[b]["rank"] for b in (1, 2, 3)], [1, 2, 3])
        self.assertEqual(rows[2]["diff_ms"], 1000)
        for row in rows.values():
            self.assertIsNone(row["race_points"])
            self.assertIsNone(row["expected_fis_points"])

        # Neither a category override nor a live patch brings points back
        forced = self._open(700006, feed, category="FIS", season=2026)
        self.assertEqual(forced["race"]["category"], "CJP")
        self.assertTrue(all(r["expected_fis_points"] is None for r in forced["racers"]))
        set_sync_clock(lambda: 1796587230.0)
        sync = out["sync"]
        patch = self._open(
            700006,
            b"1=1000.0=1030.0=Y=30|hNR=0|b=5|m=RACER, Five|t=CAN|s=U19|fp=0|r1=49.00=49000|r2=49.00=49000|tt=1:38.00|endC|",
            m=1000.0,
            compact=True,
            known_rev=sync["revision"],
            known_epoch=sync["db_epoch"],
            known_rules=sync["rules_sig"],
        )
        self.assertEqual(patch["penalty"]["status"], "NON_FIS")
        moved = (patch["updated_racers"] or []) + (patch["derived_patches"] or []) + patch["racers"]
        self.assertTrue(moved)
        self.assertTrue(all(r["race_points"] is None and r["expected_fis_points"] is None for r in moved))

    def test_challenge_league_race_is_scored(self) -> None:
        out = self._open(
            700007, _feed("STONEHAM CHALLENGE LEAGUE", "hFCODE=9990|")
        )
        self.assertEqual(out["race"]["category"], "CHL")
        self.assertEqual(out["penalty"]["category_min"], 40.0)

    def test_official_children_results_are_refused_and_deleted(self) -> None:
        self.assertTrue(fis_results_are_covered({"race_id": 1, "category": "ENL", "discipline": "Slalom"}))
        self.assertFalse(fis_results_are_covered({"race_id": 1, "category": "CHI", "discipline": "Slalom"}))
        self.assertFalse(fis_results_are_covered({"race_id": 1, "category": "TRA", "discipline": "Downhill"}))
        payload = {"race_id": 881, "category": "CHI", "season": 2027, "codex": "1", "date": "2026-12-01", "results": []}
        race_db.save_fis_race(payload, is_official=True, ttl_seconds=None)
        with self.assertRaises(RaceNotCoveredError):
            fetch_fis_race(881)
        self.assertIsNone(race_db.get_fis_race(881))


class _FakeUpstash(_UpstashKvAdapter):
    """Upstash REST semantics for the commands the hub uses, on a plain dict."""

    def __init__(self) -> None:
        super().__init__("https://mock.upstash.io", "token")
        self.data: Dict[str, Any] = {}
        self.slots: List[str] = []
        self.fail_deletes = False

    def _pipeline(self, commands: List[List[str]]) -> Optional[List[Any]]:
        return [self._run(*cmd) for cmd in commands]

    def _run(self, op: str, *args: str) -> Any:
        if op == "SET":
            if "NX" in args and args[0] in self.data:
                return None
            self.data[args[0]] = args[1]
            return "OK"
        if op == "GET":
            return self.data.get(args[0])
        if op == "MGET":
            return [self.data.get(k) for k in args]
        if op == "DEL":
            if self.fail_deletes and ":lock:" not in args[0]:
                return None
            return sum(self.data.pop(k, None) is not None for k in args)
        if op == "HSET":
            self.data.setdefault(args[0], {}).update(zip(args[1::2], args[2::2]))
            return 1
        if op == "HGETALL":
            return [x for pair in self.data.get(args[0], {}).items() for x in pair]
        if op == "SCAN":
            # Like Redis: keys that stay for the whole scan are always returned, even if others go
            self.slots += [k for k in sorted(self.data) if k not in self.slots]
            start = int(args[0])
            pattern = re.compile(re.escape(args[2]).replace(r"\*", ".*"))
            page = [k for k in self.slots[start : start + 3] if k in self.data and pattern.fullmatch(k)]
            return [str(start + 3 if start + 3 < len(self.slots) else 0), page]
        return 1


class _FakeTurso(_TursoHttpAdapter):
    """Runs the adapter's own SQL on an in-memory SQLite database."""

    def __init__(self) -> None:
        super().__init__("libsql://mock.turso.io", "token")
        self.conn = sqlite3.connect(":memory:", isolation_level=None)
        self.conn.row_factory = sqlite3.Row

    def _exec_batch(self, stmts: List[Tuple[str, Sequence[Any]]]) -> Optional[List[List[Dict[str, Any]]]]:
        return [[dict(r) for r in self.conn.execute(sql, tuple(params)).fetchall()] for sql, params in stmts]


class TestStoredRaceSweep(_HubCase):
    @staticmethod
    def _seed(remote: Any) -> None:
        races = (
            (1, "U", "SUPER SERIE FIS", "0484"),
            (2, "U", "U10/U12 KINDER KOMBI", None),
            (3, "C2", "SKI CLUB SATURDAY", None),
            (4, "U", "CJP ADSTOCK (SAMEDI)", None),
            (5, "N", "Daily NASTAR", None),
            (6, "U", "U14 PRS LAKE LOUISE", "1474"),
        )
        for lt_id, source, name, codex in races:
            meta = {"source_type": source, "lt_id": lt_id, "header_meta": {"name": name, "fis_codex": codex}}
            remote.save_race_delta(source, lt_id, meta, {"bib:1": {"name": "RACER"}}, [], True, True)
        remote.set_json("fis:v3:race:10", {"race_id": 10, "category": "FIS", "discipline": "Slalom"})
        remote.set_json("fis:v3:race:11", {"race_id": 11, "category": "CHI", "discipline": "Slalom"})
        remote.set_json("daily:v3:2026-12-06", {"date": "2026-12-06", "races": []})

    def _check(self, remote: Any) -> None:
        self._seed(remote)
        race_db.set_remote_adapter(remote)
        self.assertEqual(sweep_stored_races(), {"state": "done", "deleted": 5})
        kept = [i for i in range(1, 7) for s in ("U", "C2", "N") if remote.load_race(s, i)]
        self.assertEqual(kept, [1, 4])
        self.assertIsNotNone(remote.get_json("fis:v3:race:10"))
        self.assertIsNone(remote.get_json("fis:v3:race:11"))
        self.assertIsNotNone(remote.get_json("daily:v3:2026-12-06"))

    def test_sweep_upstash(self) -> None:
        remote = _FakeUpstash()
        self._check(remote)
        self.assertFalse([k for k in remote.data if re.search(r":race:(U:2|C2:3|N:5|U:6):", k)])
        # Finished: the next checks do not scan again
        race_db._sweep_done = None
        with mock.patch.object(remote, "scan_page", side_effect=AssertionError("scanned again")):
            self.assertEqual(sweep_stored_races()["state"], "done")

    def test_sweep_turso(self) -> None:
        self._check(_FakeTurso())

    def test_sweep_continues_where_it_stopped(self) -> None:
        remote = _FakeUpstash()
        self._seed(remote)
        race_db.set_remote_adapter(remote)
        states = []
        for _ in range(40):
            clock = iter([0.0, 0.0, 9.0, 9.0])
            with mock.patch("api.hub.race_db.time.monotonic", side_effect=lambda: next(clock)):
                states.append(sweep_stored_races())
            if states[-1]["state"] == "done":
                break
        self.assertGreater(len(states), 3)
        self.assertEqual(states[-1], {"state": "done", "deleted": 5})

    def test_failed_delete_is_reported_and_retried(self) -> None:
        remote = _FakeUpstash()
        self._seed(remote)
        race_db.set_remote_adapter(remote)
        remote.fail_deletes = True
        self.assertEqual(sweep_stored_races(), {"state": "unavailable", "deleted": 0})
        remote.fail_deletes = False
        self.assertEqual(sweep_stored_races(), {"state": "done", "deleted": 5})

    def test_preview_deployments_leave_storage_alone(self) -> None:
        remote = _FakeUpstash()
        self._seed(remote)
        race_db.set_remote_adapter(remote)
        with mock.patch.dict("os.environ", {"VERCEL_ENV": "preview"}):
            self.assertEqual(sweep_stored_races()["state"], "skipped")
        self.assertIsNotNone(remote.load_race("N", 5))


def _list_zip(number: int, valid_from: str, valid_to: str) -> bytes:
    """A small list with the file names FIS uses today (AL2627com.csv for list 26)."""
    prefix = f"AL{number}27"
    files = {
        f"{prefix}hdr.csv": "Listid\tSeasoncode\tListnumber\tListname\tCalculationdate\tValidfrom\tValidto\n"
        f"{452 + number}\t2027\t{number}\tList {number}\t{valid_from}\t{valid_from}\t{valid_to}\n",
        f"{prefix}com.csv": "Competitorid\tFiscode\tLastname\tFirstname\tGender\tBirthdate\tNationcode\n"
        "1\t100001\tRACER\tOne\tM\t2005-01-01\tCAN\n",
        f"{prefix}pts.csv": "Competitorid\tDisciplinecode\tFispoints\tPosition\tPenalty\n1\tSL\t33.10\t500\t*\n",
        "Fiscategory.txt": "Sectorcode\tCatcode\tRacelevel\nAL\tCHL\t3\n",
    }
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as zf:
        for name, text in files.items():
            zf.writestr(name, text)
    return out.getvalue()


class TestCurrentFisList(unittest.TestCase):
    def _server(self, lists: Dict[int, bytes]) -> Any:
        self.requests: List[Tuple[str, int]] = []

        def _fetch(url: str, *_a: Any, method: str = "GET", **_kw: Any) -> bytes:
            number = int(re.search(r"ALFP(\d+)27F\.zip$", url).group(1))  # type: ignore[union-attr]
            self.requests.append((method, number))
            if number not in lists:
                raise NotFoundError(url)
            return b"" if method == "HEAD" else lists[number]

        return mock.patch.object(fis_client, "fetch_url_bytes", side_effect=_fetch)

    @staticmethod
    def _weekly(last: int) -> Dict[int, bytes]:
        first = dt.date(2026, 7, 2)
        return {
            n: _list_zip(
                n,
                (first + dt.timedelta(days=7 * (n - 1))).isoformat(),
                (first + dt.timedelta(days=7 * n - 1)).isoformat(),
            )
            for n in range(1, last + 1)
        }

    def test_expected_number_matches_the_published_calendar(self) -> None:
        for day, expected in (
            ("2026-07-01", (2026, 52)),
            ("2026-07-02", (2027, 1)),
            ("2026-11-12", (2027, 20)),
            ("2026-11-18", (2027, 20)),
            ("2026-12-24", (2027, 26)),
            ("2026-12-30", (2027, 26)),
            ("2026-12-31", (2027, 27)),
        ):
            self.assertEqual(estimate_fis_list(dt.date.fromisoformat(day)), expected, day)

    def test_finds_the_valid_list(self) -> None:
        with self._server(self._weekly(26)):
            _, idx = download_current_fis_list(dt.date(2026, 12, 27))
            self.assertEqual(idx.header["list_number"], 26)
            self.assertEqual(self.requests, [("GET", 26)])

            # Next list not out yet: keep the last one, found without trying them all
            _, idx = download_current_fis_list(dt.date(2027, 3, 1))
            self.assertEqual(idx.header["list_number"], 26)
            self.assertLess(len(self.requests), 10)

    def test_trusts_dates_in_the_file_over_the_expected_number(self) -> None:
        lists = {n: _list_zip(n, "2026-12-24", "2026-12-30") for n in (28,)}
        lists.update({26: _list_zip(26, "2026-12-10", "2026-12-16"), 27: _list_zip(27, "2026-12-17", "2026-12-23")})
        with self._server(lists):
            self.assertEqual(download_current_fis_list(dt.date(2026, 12, 27))[1].header["list_number"], 28)
        lists = {26: _list_zip(26, "2026-12-31", "2027-01-06"), 25: _list_zip(25, "2026-12-24", "2026-12-30")}
        with self._server(lists):
            self.assertEqual(download_current_fis_list(dt.date(2026, 12, 27))[1].header["list_number"], 25)

    def test_reads_new_file_names_and_rejects_an_empty_list(self) -> None:
        idx = parse_alfp_zip_bytes(_list_zip(26, "2026-12-24", "2026-12-30"))
        self.assertEqual(idx.header["valid_to"], "2026-12-30")
        self.assertEqual(idx.points_by_cid[1]["SL"], 33.10)
        self.assertEqual(idx.categories["CHL"]["level"], 3)
        empty = io.BytesIO()
        with zipfile.ZipFile(empty, "w") as zf:
            zf.writestr("readme.txt", "")
        with self._server({26: empty.getvalue()}), self.assertRaises(ValueError):
            download_current_fis_list(dt.date(2026, 12, 27))

    def test_keeps_the_last_good_list_when_fis_is_down(self) -> None:
        with tempfile.TemporaryDirectory(prefix="hub_list_") as tdir:
            orig_dir, orig_good = shared_cache.cache_dir, fis_client._last_good_index
            shared_cache.cache_dir = Path(tdir)
            shared_cache.clear(clear_disk=True)
            fis_client._last_good_index = None
            try:
                with mock.patch.object(fis_client, "download_current_fis_list", side_effect=UpstreamError("down")):
                    self.assertEqual(get_bulk_index().source, "fallback_embedded")
                shared_cache.clear(clear_disk=True)
                good = parse_alfp_zip_bytes(FIS_LIST_ZIP, source="remote_zip")
                with mock.patch.object(
                    fis_client, "download_current_fis_list", return_value=(FIS_LIST_ZIP, good)
                ):
                    self.assertIs(get_bulk_index(), good)
                shared_cache.clear(clear_disk=True)
                with mock.patch.object(fis_client, "download_current_fis_list", side_effect=UpstreamError("down")):
                    self.assertIs(get_bulk_index(), good)
            finally:
                fis_client._last_good_index = orig_good
                shared_cache.clear(clear_disk=True)
                shared_cache.cache_dir = orig_dir

    def test_an_expired_stored_list_is_only_a_fallback(self) -> None:
        expired = _list_zip(20, "2026-11-12", "2026-11-18")
        current = _list_zip(26, "2020-01-01", "2099-12-31")
        with tempfile.TemporaryDirectory(prefix="hub_list_") as tdir:
            orig_dir, orig_good = shared_cache.cache_dir, fis_client._last_good_index
            shared_cache.cache_dir = Path(tdir)
            try:
                for server, expected in (
                    ({"return_value": (current, parse_alfp_zip_bytes(current))}, 26),
                    ({"side_effect": UpstreamError("down")}, 20),
                ):
                    shared_cache.clear(clear_disk=True)
                    fis_client._last_good_index = None
                    shared_cache.set_bytes("alfp2027f_zip", expired, ttl_seconds=3600, persist_tmp=True)
                    with mock.patch.object(fis_client, "download_current_fis_list", **server):
                        self.assertEqual(get_bulk_index().header["list_number"], expected)
            finally:
                fis_client._last_good_index = orig_good
                shared_cache.clear(clear_disk=True)
                shared_cache.cache_dir = orig_dir

    def test_list_is_not_kept_past_its_last_day(self) -> None:
        idx = parse_alfp_zip_bytes(_list_zip(26, "2026-12-24", "2026-12-30"))
        ttl = fis_client._fis_list_ttl_seconds
        self.assertEqual(ttl(idx, dt.datetime(2026, 12, 27, 12)), 6 * 3600)
        self.assertEqual(ttl(idx, dt.datetime(2026, 12, 30, 23)), 3600)
        self.assertEqual(ttl(idx, dt.datetime(2027, 1, 2)), 1800)


if __name__ == "__main__":
    unittest.main()
