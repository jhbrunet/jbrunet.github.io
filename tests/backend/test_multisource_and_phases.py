"""Comprehensive offline tests for multi-source timing (FIS Live, FICr Italy),
run-phase detection (RUN_1/BETWEEN_RUNS/RUN_2/RUN_3/START_LIST/OFFICIAL/CANCELLED),
cancelled calendar detection, ISO YYYY-MM-DD date normalization, and API routes.
"""

import asyncio
import datetime as dt
import json
import re
from typing import Any, Dict, List, Optional, Tuple
import unittest
from unittest.mock import patch

from api.hub.cache import shared_cache
from api.hub.ficr_client import (
    fetch_ficr_race,
    fetch_ficr_races_for_date,
    parse_ficr_time_to_ms,
)
from api.hub.fis_client import (
    normalize_iso_date,
    parse_athlete_biography,
    parse_calendar_html,
    parse_event_details_html,
    parse_results_html,
)
from api.hub.fis_live import (
    parse_fis_live_directory_html,
    parse_fis_live_main_xml,
    php_unserialize_lt,
)
from api.hub.live_sync import (
    format_iso_start_time,
    infer_run_phase_from_athletes,
)
from api.hub.live_timing import (
    _probe_aj_race_zone_and_phase,
    fetch_races_for_date,
    parse_daily_races,
)
from api.hub.models import LiveRaceResponse, RacesListResponse
from api.hub.race_db import race_db
from api.index import app


def _php_serialize(val: Any) -> bytes:
    """Minimal PHP serializer for constructing exact FIS Live <lt> XML fixtures."""
    if val is None:
        return b"N;"
    if isinstance(val, bool):
        return b"b:1;" if val else b"b:0;"
    if isinstance(val, int):
        return f"i:{val};".encode("ascii")
    if isinstance(val, float):
        return f"d:{val};".encode("ascii")
    if isinstance(val, str):
        enc = val.encode("utf-8")
        return f"s:{len(enc)}:\"".encode("ascii") + enc + b"\";"
    if isinstance(val, list):
        parts = [f"a:{len(val)}:{{".encode("ascii")]
        for i, item in enumerate(val):
            parts.append(f"i:{i};".encode("ascii"))
            parts.append(_php_serialize(item))
        parts.append(b"}")
        return b"".join(parts)
    if isinstance(val, dict):
        parts = [f"a:{len(val)}:{{".encode("ascii")]
        for k, v in val.items():
            parts.append(_php_serialize(k))
            parts.append(_php_serialize(v))
        parts.append(b"}")
        return b"".join(parts)
    raise TypeError(f"Unsupported type: {type(val)}")


def _make_fis_live_xml(payload: Dict[str, Any]) -> bytes:
    serialized = _php_serialize(payload).decode("utf-8")
    # Escape XML entities inside <lt>...</lt>
    escaped = (
        serialized.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )
    return f'<?xml version="1.0" encoding="utf-8"?><lt>{escaped}</lt>'.encode("utf-8")


async def _asgi_request(
    method: str,
    path: str,
    query: str = "",
) -> Tuple[int, Dict[str, str], Dict[str, Any]]:
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("utf-8"),
        "query_string": query.encode("utf-8"),
        "headers": [(b"host", b"testserver")],
    }
    sent_body = False

    async def receive() -> Dict[str, Any]:
        nonlocal sent_body
        if not sent_body:
            sent_body = True
            return {"type": "http.request", "body": b"", "more_body": False}
        return {"type": "http.disconnect"}

    status_code = 500
    resp_headers: Dict[str, str] = {}
    chunks: List[bytes] = []

    async def send(message: Dict[str, Any]) -> None:
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = int(message["status"])
            for k, v in message.get("headers", []):
                resp_headers[k.decode("latin1").lower()] = v.decode("latin1")
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    await app(scope, receive, send)
    raw = b"".join(chunks).decode("utf-8", errors="replace")
    return status_code, resp_headers, json.loads(raw) if raw else {}


class TestMultiSourceAndPhases(unittest.TestCase):
    def setUp(self) -> None:
        shared_cache.clear()

    def test_01_php_unserializer_utf8_and_nested_structures(self) -> None:
        sample = {
            "schema": 2,
            "venue": "Fassa | San Giovanni di Fassa-Sèn Jan",
            "nordic": "Bjørli — Nödl",
            "nested": [[1, "45120:p2", None, True, False, 12.5]],
            "assoc": {"fin": 73730, "i1": 18250},
        }
        raw = _php_serialize(sample)
        decoded = php_unserialize_lt(raw)
        self.assertEqual(decoded["schema"], 2)
        self.assertEqual(decoded["venue"], "Fassa | San Giovanni di Fassa-Sèn Jan")
        self.assertEqual(decoded["nordic"], "Bjørli — Nödl")
        self.assertEqual(decoded["nested"][0][1], "45120:p2")
        self.assertIsNone(decoded["nested"][0][2])
        self.assertTrue(decoded["nested"][0][3])
        self.assertFalse(decoded["nested"][0][4])
        self.assertAlmostEqual(decoded["nested"][0][5], 12.5)
        self.assertEqual(decoded["assoc"]["fin"], 73730)

    def test_02_fis_live_directory_html_parser(self) -> None:
        html_doc = """
        <div class="tbody">
          <div class="table-row" onclick="fct_open_live('https://live.fis-ski.com/al/0011', '0011')">
            <div class="timezone-date" data-date="2026-12-06" data-timezone="America/Denver">06 Dec</div>
            <div class="timezone-time" data-time="10:00">10:00</div>
            <div class="split-row__item_text_medium bold">Beaver Creek</div>
            <span class="country__name-short">USA</span>
            <div class="g-md-2">WC</div>
            <div>Giant Slalom</div>
            <div class="gender__item">M</div>
            <div class="live review">Official result</div>
          </div>
          <div class="table-row" onclick="fct_open_live('https://live.fis-ski.com/al/5525', '5525')">
            <div class="timezone-date" data-date="2026-12-06" data-timezone="Europe/Rome">06 Dec</div>
            <div class="timezone-time" data-time="09:30">09:30</div>
            <div class="split-row__item_text_medium bold">Senales/Schnals</div>
            <span class="country__name-short">ITA</span>
            <div class="g-md-2">NJR</div>
            <div>Giant Slalom</div>
            <div class="gender__item">W</div>
            <div class="live">Live</div>
          </div>
        </div>
        """.encode("utf-8")
        entries = parse_fis_live_directory_html(html_doc)
        self.assertEqual(len(entries), 2)
        wc = next(e for e in entries if e["codex"] == "0011")
        self.assertEqual(wc["race_date"], "2026-12-06")
        self.assertEqual(wc["start_time"], "2026-12-06 10:00")
        self.assertEqual(wc["nation"], "USA")
        self.assertEqual(wc["category"], "WC")
        self.assertEqual(wc["discipline_code"], "GS")
        self.assertEqual(wc["gender"], "M")
        self.assertTrue(wc["is_official"])

        njr = next(e for e in entries if e["codex"] == "5525")
        self.assertEqual(njr["nation"], "ITA")
        self.assertEqual(njr["category"], "NJR")
        self.assertEqual(njr["gender"], "W")
        self.assertEqual(njr["live_badge"], "live")

    def test_03_fis_live_main_xml_phases_run1_between_runs_run2_official(self) -> None:
        base_info = {
            "meta": {"schema": 2},
            "raceinfo": [
                "Senales/Schnals",
                "GS",
                "Lazaun",
                "GS",
                "W",
                "NJR",
                "Senales/Schnals",
                "C",
                "m",
                "kmh",
            ],
            "racers": [
                ["6296001", "ENGL", "Elisa", "ITA", "U21"],
                ["6296002", "RANIERI", "Carlotta", "ITA", "U21"],
                ["6296003", "DEMERS", "Laurence", "CAN", "U21"],
            ],
            "racedef": [
                [
                    [["inter", 1], ["finish", 1]],
                    [["inter", 1], ["finish", 1]],
                ]
            ],
            "runinfo": [
                [
                    ["0_1", "", 2026, 12, 6, 9, 30],
                    ["0_2", "", 2026, 12, 6, 12, 0],
                ]
            ],
        }

        # Case 1: RUN_1 active (racer 1 finished R1, racer 2 on course 'start', racer 3 not started)
        xml_r1 = _make_fis_live_xml(
            {
                **base_info,
                "message": "Run 1 in progress",
                "runno": [0, 1],
                "startlist": [
                    [
                        [
                            [
                                ["6296001", 1, "fin", ""],
                                ["6296002", 2, "start", ""],
                                ["6296003", 3, "", ""],
                            ],
                            [],
                        ]
                    ]
                ],
                "result": [
                    [
                        [["18200:p2", "63440:p2"], ["18500:p2", ""], ["", ""]],
                        [],
                    ]
                ],
            }
        )
        p_r1 = parse_fis_live_main_xml(
            xml_r1, codex="5525", date_hint="2026-12-06", today=dt.date(2026, 12, 6)
        )
        LiveRaceResponse(**p_r1)
        self.assertEqual(p_r1["zone_status"], "L")
        self.assertEqual(p_r1["run_phase"], "RUN_1")
        self.assertTrue(p_r1["online"])
        r_on = next(r for r in p_r1["racers"] if r["fis_code"] == "6296002")
        self.assertTrue(r_on["is_on_course"])
        self.assertEqual(r_on["status"], "ON_COURSE")

        # Case 2: BETWEEN_RUNS (all 3 finished R1, nobody started R2 yet)
        xml_between = _make_fis_live_xml(
            {
                **base_info,
                "message": "Run 1 Official",
                "runno": [0, 1],
                "startlist": [
                    [
                        [
                            [
                                ["6296001", 1, "fin", ""],
                                ["6296002", 2, "fin", ""],
                                ["6296003", 3, "fin", ""],
                            ],
                            [
                                ["6296003", 3, "", ""],
                                ["6296002", 2, "", ""],
                                ["6296001", 1, "", ""],
                            ],
                        ]
                    ]
                ],
                "result": [
                    [
                        [["18200:p2", "63440:p2"], ["18400:p2", "63900:p2"], ["18600:p2", "64200:p2"]],
                        [["", ""], ["", ""], ["", ""]],
                    ]
                ],
            }
        )
        p_between = parse_fis_live_main_xml(
            xml_between, codex="5525", date_hint="2026-12-06", today=dt.date(2026, 12, 6)
        )
        LiveRaceResponse(**p_between)
        self.assertEqual(p_between["zone_status"], "L")
        self.assertEqual(p_between["run_phase"], "BETWEEN_RUNS")

        # Case 3: RUN_2 active (cumulative times auto-detected, racer 2 on course in Run 2)
        xml_r2 = _make_fis_live_xml(
            {
                **base_info,
                "message": "Run 2 live",
                "runno": [0, 2],
                "startlist": [
                    [
                        [
                            [
                                ["6296001", 1, "fin", ""],
                                ["6296002", 2, "fin", ""],
                                ["6296003", 3, "fin", ""],
                            ],
                            [
                                ["6296003", 3, "fin", ""],
                                ["6296002", 2, "start", ""],
                                ["6296001", 1, "", ""],
                            ],
                        ]
                    ]
                ],
                "result": [
                    [
                        [["18200:p2", "63440:p2"], ["18400:p2", "63900:p2"], ["18600:p2", "64200:p2"]],
                        # Cumulative finish time = 64200 + 61000 = 125200
                        [["82000:p2", "125200:p2"], ["", ""], ["", ""]],
                    ]
                ],
            }
        )
        p_r2 = parse_fis_live_main_xml(
            xml_r2, codex="5525", date_hint="2026-12-06", today=dt.date(2026, 12, 6)
        )
        LiveRaceResponse(**p_r2)
        self.assertEqual(p_r2["zone_status"], "L")
        self.assertEqual(p_r2["run_phase"], "RUN_2")
        demers = next(r for r in p_r2["racers"] if r["fis_code"] == "6296003")
        self.assertEqual(demers["r1_ms"], 64200)
        self.assertEqual(demers["r2_ms"], 61000)
        self.assertEqual(demers["total_ms"], 125200)

        # Case 4: OFFICIAL (all 3 finished both runs, single-run R2 times)
        xml_off = _make_fis_live_xml(
            {
                **base_info,
                "message": "Official",
                "runno": [0, 2],
                "startlist": [
                    [
                        [
                            [
                                ["6296001", 1, "fin", ""],
                                ["6296002", 2, "fin", ""],
                                ["6296003", 3, "fin", ""],
                            ],
                            [
                                ["6296003", 3, "fin", ""],
                                ["6296002", 2, "fin", ""],
                                ["6296001", 1, "fin", ""],
                            ],
                        ]
                    ]
                ],
                "result": [
                    [
                        [["18200:p2", "63440:p2"], ["18400:p2", "63900:p2"], ["18600:p2", "64200:p2"]],
                        [["17500:p2", "61000:p2"], ["17600:p2", "61400:p2"], ["17400:p2", "61270:p2"]],
                    ]
                ],
            }
        )
        p_off = parse_fis_live_main_xml(
            xml_off, codex="5525", date_hint="2026-12-06", today=dt.date(2026, 12, 6)
        )
        LiveRaceResponse(**p_off)
        self.assertEqual(p_off["zone_status"], "R")
        self.assertEqual(p_off["run_phase"], "OFFICIAL")
        self.assertFalse(p_off["online"])
        self.assertEqual(p_off["racers"][0]["name"], "ENGL Elisa")
        self.assertEqual(p_off["racers"][0]["total_display"], "2:04.71")
        self.assertEqual(p_off["race"]["race_date"], "2026-12-06")
        self.assertEqual(p_off["race"]["start_time"], "2026-12-06 09:30")

    def test_04_ficr_italy_time_schedule_and_race_parser(self) -> None:
        self.assertEqual(parse_ficr_time_to_ms("1'32.78"), ("1:32.78", 92780))
        self.assertEqual(parse_ficr_time_to_ms("45.12"), ("45.12", 45120))
        self.assertEqual(parse_ficr_time_to_ms("DNF")[1], None)

        schedule_json = {
            "data": [
                {
                    "Gara": 1128,
                    "CodiceEquipe": 899,
                    "Disciplina": "A",
                    "Descrizione": "COPPA VENETO - SLALOM",
                    "Luogo": "Passo Monte Croce",
                    "Data": "2026-11-29",
                    "Specialita": 1,
                    "TipoFederazione": 1,
                },
                {
                    "Gara": 9999,
                    "CodiceEquipe": 899,
                    "Disciplina": "F",  # Fondo (Nordic) — must be ignored
                    "Descrizione": "CROSS COUNTRY",
                    "Luogo": "Dobbiaco",
                    "Data": "2026-11-29",
                },
            ]
        }
        combo_json = {
            "data": {
                "TotManches": 2,
                "categorie": [
                    {"CatCod": "G_M", "CatIta": "Giovani Maschile", "CatEng": "Men"},
                ],
            }
        }
        program_json = {
            "data": {
                "Descrizione": "COPPA VENETO - SLALOM",
                "Luogo": "Passo Monte Croce",
                "Data": "2026-11-29",
                "Specialita": 1,
                "TipoFederazione": 1,
            }
        }
        results_m1 = {
            "data": {
                "data": [
                    {
                        "Bib": "1",
                        "Cognome": "SPARBER",
                        "Nome": "Valentin",
                        "Naz": "ITA",
                        "SkiClub": "SC VIPITENO",
                        "Tempo": "46.10",
                        "TempoM1": "46.10",
                        "Stato": "QLF",
                    },
                    {
                        "Bib": "2",
                        "Cognome": "ROSSI",
                        "Nome": "Luca",
                        "Naz": "ITA",
                        "SkiClub": "SC GARDENA",
                        "Tempo": "46.50",
                        "TempoM1": "46.50",
                        "Stato": "QLF",
                    },
                ]
            }
        }
        results_m2 = {
            "data": {
                "data": [
                    {
                        "Pos": "1",
                        "Bib": "1",
                        "Cognome": "SPARBER",
                        "Nome": "Valentin",
                        "Naz": "ITA",
                        "SkiClub": "SC VIPITENO",
                        "TempoM1": "46.10",
                        "TempoM2": "46.68",
                        "Tempo": "1'32.78",
                        "Stato": "QLF",
                    },
                    {
                        "Pos": "2",
                        "Bib": "2",
                        "Cognome": "ROSSI",
                        "Nome": "Luca",
                        "Naz": "ITA",
                        "SkiClub": "SC GARDENA",
                        "TempoM1": "46.50",
                        "TempoM2": "46.90",
                        "Tempo": "1'33.40",
                        "Stato": "QLF",
                    },
                ]
            }
        }

        def fake_fetch(url: str, **_kwargs: Any) -> bytes:
            if "/schedule/" in url:
                return json.dumps(schedule_json).encode("utf-8")
            if "/combogara/" in url:
                return json.dumps(combo_json).encode("utf-8")
            if "/program/" in url:
                return json.dumps(program_json).encode("utf-8")
            if "/results/2026/899/1128/2/" in url:
                return json.dumps(results_m2).encode("utf-8")
            if "/results/2026/899/1128/1/" in url:
                return json.dumps(results_m1).encode("utf-8")
            return json.dumps({"data": {}}).encode("utf-8")

        races, ok = fetch_ficr_races_for_date(
            "2026-11-29",
            today=dt.date(2026, 12, 6),
            fetch_url_bytes_fn=fake_fetch,
        )
        self.assertTrue(ok)
        self.assertEqual(len(races), 1)
        self.assertEqual(races[0]["ficr_id"], "2026/899/1128/G_M")
        self.assertEqual(races[0]["race_date"], "2026-11-29")
        self.assertEqual(races[0]["zone_status"], "R")

        detail = fetch_ficr_race(2026, 899, 1128, "G_M", fetch_url_bytes_fn=fake_fetch)
        LiveRaceResponse(**detail)
        self.assertEqual(detail["run_phase"], "OFFICIAL")
        self.assertEqual(detail["race"]["race_date"], "2026-11-29")
        self.assertEqual(detail["racers"][0]["name"], "SPARBER Valentin")
        self.assertEqual(detail["racers"][0]["total_ms"], 92780)
        self.assertEqual(detail["racers"][0]["r1_ms"], 46100)
        self.assertEqual(detail["racers"][0]["r2_ms"], 46680)

    def test_05_cancelled_calendar_and_iso_dates_and_startlist_status(self) -> None:
        self.assertEqual(normalize_iso_date("11-04-2026"), "2026-04-11")
        self.assertEqual(normalize_iso_date("06 Dec 2026"), "2026-12-06")
        self.assertEqual(normalize_iso_date("06.12.2026"), "2026-12-06")
        self.assertEqual(normalize_iso_date("2026-12-06"), "2026-12-06")

        iso_d, iso_dt = format_iso_start_time("4/11/2026 9:30 AM")
        self.assertEqual((iso_d, iso_dt), ("2026-04-11", "2026-04-11 09:30"))
        iso_d2, iso_dt2 = format_iso_start_time("12/6/2026 1:05 PM")
        self.assertEqual((iso_d2, iso_dt2), ("2026-12-06", "2026-12-06 13:05"))

        # Real FIS HTML pattern: status__item_cancelled on span[3] (NOT status__item_selected!)
        cal_html = """
        <div class="table__body">
          <div class="table-row" id="62810">
            <a href="event-details.html?sectorcode=AL&eventid=62810&seasoncode=2027">05-06 Dec 2026</a>
            <div class="clip-xs cancelled">Tremblant</div>
            <span class="country__name-short">CAN</span>
            <div class="category">WC</div>
            <div class="g-xs-12">2xGS</div>
            <div class="gender__item">W</div>
            <span class="status__item" title="Results"></span>
            <span class="status__item" title="Live"></span>
            <span class="status__item" title="PDF"></span>
            <span class="status__item status__item_cancelled" title="Cancelled"></span>
          </div>
        </div>
        """.encode("utf-8")
        events = parse_calendar_html(cal_html)
        self.assertEqual(len(events), 1)
        self.assertTrue(events[0]["is_cancelled"])

        # Event details with cancelled race + local start time
        ev_html = """
        <div class="event-header">06 Dec 2026</div>
        <div class="table-row">
          <a href="results.html?sectorcode=AL&raceid=131598">06 Dec 2026</a>
          <div class="timezone-time" data-time="09:30">09:30</div>
          <div>5007</div>
          <div>Giant Slalom</div>
          <div class="gender__item">W</div>
          <span class="status__item"></span>
          <span class="status__item"></span>
          <span class="status__item"></span>
          <span class="status__item status__item_cancelled" title="Cancelled"></span>
        </div>
        """.encode("utf-8")
        ev_races = parse_event_details_html(ev_html, season=2027)
        self.assertEqual(len(ev_races), 1)
        self.assertTrue(ev_races[0]["is_cancelled"])
        self.assertEqual(ev_races[0]["race_date"], "2026-12-06")
        self.assertEqual(ev_races[0]["start_time_local"], "09:30")

        # Start-list results.html row (no rank, no times) -> NOT_STARTED, never QLF
        startlist_html = """
        <html><body>
          <div class="event-header">
            <h1>St. Moritz (SUI)</h1>
            <div class="event-header__kind">Women's Downhill Training</div>
            <div class="event-header__subtitle">TRA</div>
            <div class="timezone-date" data-date="2026-12-07" data-timezone="Europe/Zurich">07 Dec 2026</div>
          </div>
          <div>
            <div class="table__head"><div class="g-row"><div>Rank</div><div>Bib</div><div>FIS Code</div><div>Athlete</div><div>Year</div><div>Nation</div><div>Tot. Time</div><div>Diff. Time</div></div></div>
            <div class="table__body" id="events-info-results">
              <a class="table-row" href="athlete-biography.html?competitorid=269650">
                <div><div><div></div><div>1</div><div>6296811</div><div><div class="athlete-name">VANNI Camilla</div></div><div>2006</div><div><span class="country__name-short">ITA</span></div><div></div><div></div></div></div>
              </a>
            </div>
          </div>
        </body></html>
        """.encode("utf-8")
        parsed_sl = parse_results_html(startlist_html, race_id=131810)
        self.assertEqual(parsed_sl["date"], "2026-12-07")
        self.assertEqual(len(parsed_sl["results"]), 1)
        self.assertEqual(parsed_sl["results"][0]["status"], "NOT_STARTED")

        # Athlete biography DD-MM-YYYY -> YYYY-MM-DD
        bio_html = """
        <html><body>
          <h1 class="athlete-profile__name">BRUNET Julian</h1>
          <div id="results-body">
            <a class="table-row" href="results.html?sectorcode=AL&raceid=130671">
              <div class="g-row">
                <div>11-04-2026</div>
                <div>Mont Sainte-Anne</div>
                <div><span class="country__name-short">CAN</span></div>
                <div>FIS</div>
                <div>Giant Slalom</div>
                <div>12</div>
                <div>34.95</div>
              </div>
            </a>
          </div>
        </body></html>
        """.encode("utf-8")
        bio = parse_athlete_biography(bio_html, bio_html, competitor_id=256564)
        self.assertEqual(len(bio["recent_results"]), 1)
        self.assertEqual(bio["recent_results"][0]["date"], "2026-04-11")

    def test_06_live_timing_run_phase_probe_and_iso_daily_races(self) -> None:
        # Daily races normalization
        daily_raw = (
            "MS=1765000000~"
            "hID=309610|hN=U=MT NORQUAY FIS SL|hT=Slalom=M|hC=CAN=AB|hR=Mt Norquay|"
            "hST=12/6/2026 11:00 AM|hZ=R|hMS=1764990000|hFCODE=0541~"
        ).encode("iso-8859-1")
        _stamp, parsed_daily = parse_daily_races(daily_raw, date_str="2026-12-06")
        self.assertEqual(len(parsed_daily), 1)
        self.assertEqual(parsed_daily[0]["race_date"], "2026-12-06")
        self.assertEqual(parsed_daily[0]["start_time"], "2026-12-06 11:00")

        # AJ probe: BETWEEN_RUNS (all R1 finished, 0 R2 started, online=Y)
        aj_between = (
            "1=0=1765000000=Y=10|hN=U=TEST GS|hT=Giant Slalom=M|hNR=2|"
            "b=1|m=A ONE|r1=52.10=52100|r2=|tt=|"
            "b=2|m=B TWO|r1=52.40=52400|r2=|tt=|endC"
        ).encode("iso-8859-1")
        self.assertEqual(_probe_aj_race_zone_and_phase(aj_between), ("L", "BETWEEN_RUNS"))

        # AJ probe: RUN_2 active (racer 1 finished R2, racer 2 on course in R2)
        aj_run2 = (
            "1=0=1765000000=Y=10|hN=U=TEST GS|hT=Giant Slalom=M|hNR=2|"
            "b=1|m=A ONE|r1=52.10=52100|r2=51.80=51800|tt=1:43.90|tm=103900|"
            "b=2|m=B TWO|r1=52.40=52400|r2=On Course=2147483500|tt=|endC"
        ).encode("iso-8859-1")
        self.assertEqual(_probe_aj_race_zone_and_phase(aj_run2), ("L", "RUN_2"))

        # AJ probe: RUN_1 active (racer 1 finished R1, racer 2 not started)
        aj_run1 = (
            "1=0=1765000000=Y=10|hN=U=TEST GS|hT=Giant Slalom=M|hNR=2|"
            "b=1|m=A ONE|r1=52.10=52100|r2=|tt=|"
            "b=2|m=B TWO|r1=|r2=|tt=|endC"
        ).encode("iso-8859-1")
        self.assertEqual(_probe_aj_race_zone_and_phase(aj_run1), ("L", "RUN_1"))

        # infer_run_phase_from_athletes direct check
        self.assertEqual(
            infer_run_phase_from_athletes(
                [{"status": "RUN1_FINISHED", "r1_ms": 50000, "r2_ms": None}],
                num_runs=2,
                online=True,
            ),
            "BETWEEN_RUNS",
        )

    def test_07_asgi_fis_live_and_ficr_endpoints_and_health(self) -> None:
        fake_live_payload = {
            "lt_id": 0,
            "source_type": "FIS_LIVE",
            "server_stamp": 1765000000.0,
            "requested_m": 0.0,
            "online": False,
            "is_delta": False,
            "refresh_seconds": 15,
            "num_runs": 2,
            "run_phase": "OFFICIAL",
            "hide_times_mode": 0,
            "race": {
                "name": "Beaver Creek — GS",
                "discipline": "Giant Slalom",
                "discipline_code": "GS",
                "gender": "M",
                "resort": "Beaver Creek",
                "country": "USA",
                "region": "",
                "race_date": "2026-12-06",
                "start_time": "2026-12-06 10:00",
                "fis_codex": "0011",
                "national_codex": None,
                "fis_race_id": 131705,
                "fis_live_codex": "0011",
                "ficr_id": None,
                "live_source": "fis-live",
                "category": "WC",
                "season": 2027,
                "f_value": 1010,
                "max_points": 0.0,
                "adder": 0.0,
                "z_value": 0.0,
                "message": "Official",
                "source_type": "FIS_LIVE",
                "pdf_reports": [],
            },
            "penalty": {
                "status": "OFFICIAL",
                "provisional_calc": 0.0,
                "raw_calc": 0.0,
                "adder": 0.0,
                "z_value": 0.0,
                "applied_penalty": 0.0,
                "category_min": 0.0,
                "category_max": 0.0,
                "clamped": False,
                "double_max_triggered": False,
                "sum_a": 0.0,
                "sum_b": 0.0,
                "sum_c": 0.0,
                "a_pool": [],
                "b_pool": [],
                "finishers_count": 1,
                "starters_count": 1,
                "fis_finishers_top10_count": 1,
                "fis_starters_count": 1,
                "confidence_note": "",
                "threats": [],
            },
            "leader_time_ms": 146550,
            "leader_time_display": "2:26.55",
            "racers": [
                {
                    "bib": 4,
                    "name": "ODERMATT Marco",
                    "nation": "SUI",
                    "club": "",
                    "category_class": "",
                    "fis_code": "512269",
                    "fis_points": 0.0,
                    "points_enriched": True,
                    "national_id": None,
                    "national_points": None,
                    "r1_display": "1:13.73",
                    "r1_ms": 73730,
                    "r2_display": "1:12.82",
                    "r2_ms": 72820,
                    "r3_display": "",
                    "r3_ms": None,
                    "total_display": "2:26.55",
                    "total_ms": 146550,
                    "diff_ms": 0,
                    "rank": 1,
                    "status": "QLF",
                    "is_on_course": False,
                    "elapsed_live_ms": None,
                    "intermediates_cs": {"i11": 1820},
                    "speeds": {},
                    "race_points": 0.0,
                    "expected_fis_points": 0.0,
                }
            ],
        }

        with patch(
            "api.index.fetch_fis_live_race",
            autospec=True,
            return_value=fake_live_payload,
        ):
            st, hdrs, body = asyncio.run(_asgi_request("GET", "/api/hub/fis-live/0011"))
            self.assertEqual(st, 200)
            self.assertEqual(hdrs.get("cache-control"), "no-store")
            self.assertEqual(body["run_phase"], "OFFICIAL")
            self.assertEqual(body["race"]["race_date"], "2026-12-06")
            self.assertEqual(body["racers"][0]["name"], "ODERMATT Marco")

        # Invalid codex rejected with 422
        st_bad, _, _ = asyncio.run(_asgi_request("GET", "/api/hub/fis-live/notacodex"))
        self.assertEqual(st_bad, 422)

        # FICr endpoint
        fake_ficr_payload = {
            **fake_live_payload,
            "source_type": "FICR",
            "race": {
                **fake_live_payload["race"],
                "ficr_id": "2026/899/1128/G_M",
                "live_source": "ficr",
                "source_type": "FICR",
            },
        }
        with patch(
            "api.index.fetch_ficr_race",
            autospec=True,
            return_value=fake_ficr_payload,
        ):
            st_f, hdrs_f, body_f = asyncio.run(
                _asgi_request("GET", "/api/hub/ficr/2026/899/1128/G_M")
            )
            self.assertEqual(st_f, 200)
            self.assertEqual(hdrs_f.get("cache-control"), "no-store")
            self.assertEqual(body_f["race"]["ficr_id"], "2026/899/1128/G_M")

        st_fbad, _, _ = asyncio.run(_asgi_request("GET", "/api/hub/ficr/1999/0/1/G_M"))
        self.assertEqual(st_fbad, 422)

        # Health endpoint lists all 4 upstream sources
        st_h, _, body_h = asyncio.run(_asgi_request("GET", "/api/hub/health"))
        self.assertEqual(st_h, 200)
        sources = body_h.get("upstream_sources", {})
        for k in ("live_timing", "fis_ski", "fis_live", "ficr"):
            self.assertIn(k, sources)

    def test_08_daily_board_resolves_over_4_events_and_strict_iso_dates(self) -> None:
        # Construct 6 FIS calendar events (previously capped at 4!) + 1 cancelled + 1 FIS Live + 1 FICr
        cal_events = [
            {
                "event_id": 70000 + i,
                "place": f"Resort {i}",
                "nation": "ITA",
                "category": "NJR",
                "category_code": "NJR",
                "disciplines": "GS",
                "genders": ["M"],
                "has_data": True,
                "is_cancelled": False,
                "date_display": "06 Dec 2026",
            }
            for i in range(6)
        ] + [
            {
                "event_id": 70099,
                "place": "Tremblant",
                "nation": "CAN",
                "category": "WC",
                "category_code": "WC",
                "disciplines": "2xGS",
                "genders": ["W"],
                "has_data": False,
                "is_cancelled": True,
                "date_display": "06 Dec 2026",
            }
        ]

        def fake_ev_details(
            event_id: int, season: Optional[int] = None, **_kwargs: Any
        ) -> List[Dict[str, Any]]:
            idx_n = event_id - 70000
            return [
                {
                    "race_id": 140000 + idx_n,
                    "race_date": "2026-12-06",
                    "start_time_local": "09:30",
                    "codex": f"{5500 + idx_n:04d}",
                    "discipline": "Giant Slalom",
                    "discipline_code": "GS",
                    "gender": "M",
                    "category": "NJR",
                    "has_data": True,
                    "is_cancelled": False,
                }
            ]

        fake_fl = [
            {
                "codex": "5500",
                "race_date": "2026-12-06",
                "start_time": "2026-12-06 09:30",
                "start_time_local": "09:30",
                "place": "Resort 0",
                "nation": "ITA",
                "category": "NJR",
                "discipline": "Giant Slalom",
                "discipline_code": "GS",
                "gender": "M",
                "name": "Resort 0 (NJR)",
                "live_badge": "review",
                "is_official": True,
                "is_cancelled": False,
                "is_scheduled_text": False,
            }
        ]
        fake_ficr = [
            {
                "lt_id": None,
                "source_type": "FICR",
                "name": "Passo Monte Croce — COPPA VENETO",
                "discipline": "Slalom",
                "discipline_code": "SL",
                "gender": "M",
                "country": "ITA",
                "region": "",
                "resort": "Passo Monte Croce",
                "race_date": "2026-12-06",
                "start_time": "2026-12-06",
                "zone_status": "R",
                "run_phase": "OFFICIAL",
                "fis_codex": None,
                "national_codex": None,
                "fis_race_id": None,
                "fis_live_codex": None,
                "ficr_id": "2026/899/1128/G_M",
                "live_source": "ficr",
                "fis_category": "FIS",
                "event_id": None,
                "hide_times_mode": 0,
                "has_pdf_report": False,
                "pdf_reports": [],
                "message": "",
            }
        ]

        with (
            patch.object(race_db, "get_daily_board", return_value=None),
            patch.object(race_db, "save_daily_board"),
            patch("api.hub.live_timing.fetch_url_bytes", return_value=b""),
            patch("api.hub.live_timing.fetch_calendar_for_date", return_value=(cal_events, True)),
            patch("api.hub.live_timing.fetch_event_details", side_effect=fake_ev_details),
            patch("api.hub.live_timing.fetch_fis_live_directory", return_value=(fake_fl, True)),
            patch("api.hub.live_timing.fetch_ficr_races_for_date", return_value=(fake_ficr, True)),
        ):
            board = fetch_races_for_date("2026-12-06")

        RacesListResponse(**board)
        races = board["races"]
        # All 6 FIS events resolved (no 4-event cap!) + 1 cancelled + 1 FICr = 8 races
        fis_resolved = [r for r in races if r.get("fis_race_id") is not None]
        self.assertEqual(len(fis_resolved), 6)
        cancelled = [r for r in races if r["zone_status"] == "X"]
        self.assertEqual(len(cancelled), 1)
        self.assertIn("Tremblant", cancelled[0]["name"])
        # Cross-linked fis_live_codex on Resort 0
        resort0 = next(r for r in fis_resolved if r["fis_race_id"] == 140000)
        self.assertEqual(resort0["fis_live_codex"], "5500")
        # FICr race included
        self.assertTrue(any(r.get("ficr_id") == "2026/899/1128/G_M" for r in races))
        # Every single date/time matches strict YYYY-MM-DD [HH:mm]
        iso_pat = re.compile(r"^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$")
        for r in races:
            self.assertRegex(r["race_date"] or "", r"^\d{4}-\d{2}-\d{2}$")
            self.assertRegex(r["start_time"], iso_pat)

    def test_09_real_world_edge_cases_utf8_php_offday_and_404_probe(self) -> None:
        # 1. PHP payload serialized with ISO-8859-1 char count (15) then UTF-8 encoded (16 bytes for 'Course terminée')
        raw_french = (
            b'<lt>a:2:{s:7:"message";s:15:"Course termin\xc3\xa9e";s:5:"place";s:6:"Tignes";}</lt>'
        )
        parsed = php_unserialize_lt(raw_french)
        self.assertEqual(parsed["message"], "Course terminée")
        self.assertEqual(parsed["place"], "Tignes")

        # 2. probe_fis_live_status returns ('S', 'SCHEDULED', ...) when main.xml returns NotFoundError (404)
        from api.hub.fis_client import NotFoundError
        from api.hub.fis_live import probe_fis_live_status

        def _raise_404(_url: str, **_kw: Any) -> bytes:
            raise NotFoundError("404")

        probed = probe_fis_live_status("9991", date_hint="2026-12-07", fetch_url_bytes_fn=_raise_404)
        self.assertIsNotNone(probed)
        self.assertEqual(probed[0], "S")
        self.assertEqual(probed[1], "SCHEDULED")

        # 3. Multi-day event with dated races ONLY on Dec 6 & Dec 8 must NOT emit a phantom card on Dec 7
        cal_events = [
            {
                "event_id": 63743,
                "place": "Waterville Valley Resort",
                "nation": "USA",
                "category": "NJR • ENL",
                "category_code": "NJR",
                "disciplines": "SL",
                "genders": ["W", "M"],
                "has_data": True,
                "is_cancelled": False,
            }
        ]
        ev_races_other_days = [
            {
                "race_id": 133529,
                "codex": "5517",
                "discipline": "Slalom",
                "discipline_code": "SL",
                "gender": "W",
                "category": "ENL",
                "race_date": "2026-12-06",
                "start_time_local": "",
                "has_data": True,
                "is_cancelled": False,
            },
            {
                "race_id": 135915,
                "codex": "2391",
                "discipline": "Slalom",
                "discipline_code": "SL",
                "gender": "M",
                "category": "ENL",
                "race_date": "2026-12-08",
                "start_time_local": "",
                "has_data": False,
                "is_cancelled": False,
            },
        ]
        fl_pending = [
            {
                "codex": "5533",
                "race_date": "2026-12-07",
                "start_time": "2026-12-07",
                "start_time_local": "",
                "place": "Copper Mountain Resort",
                "nation": "USA",
                "category": "NAC",
                "discipline": "Downhill",
                "discipline_code": "DH",
                "gender": "W",
                "name": "Copper Mountain Resort (NAC)",
                "live_badge": "live",
                "is_official": False,
                "is_cancelled": False,
                "is_scheduled_text": False,
            }
        ]
        with (
            patch.object(race_db, "get_daily_board", return_value=None),
            patch.object(race_db, "save_daily_board"),
            patch("api.hub.live_timing.fetch_url_bytes", return_value=b""),
            patch("api.hub.live_timing.fetch_calendar_for_date", return_value=(cal_events, True)),
            patch("api.hub.live_timing.fetch_event_details", return_value=ev_races_other_days),
            patch("api.hub.live_timing.fetch_fis_live_directory", return_value=(fl_pending, True)),
            patch("api.hub.live_timing.probe_fis_live_status", return_value=("S", "SCHEDULED", "Timing feed not live yet")),
            patch("api.hub.live_timing.fetch_ficr_races_for_date", return_value=([], True)),
        ):
            board = fetch_races_for_date("2026-12-07", today=dt.date(2026, 12, 7))

        # Waterville Valley must NOT appear as a phantom card on Dec 7
        self.assertFalse(any("Waterville" in r["name"] for r in board["races"]))
        # Pending 404 Copper Mountain feed must be SCHEDULED (S), never LIVE (L), and fis_live_codex=None
        copper = next(r for r in board["races"] if "Copper Mountain" in r["name"])
        self.assertEqual(copper["zone_status"], "S")
        self.assertEqual(copper["run_phase"], "SCHEDULED")
        self.assertIsNone(copper["fis_live_codex"])
        self.assertTrue(copper["is_fis_points_race"])

    def test_10_multisource_fis_only_includes_wc_and_excludes_u16_masters_tra_fisi(self) -> None:
        # Mix of World Cup (FIS_LIVE), Europa Cup (FIS_CALENDAR), FIS (live-timing), NJR (FICR),
        # plus non-FIS-points races: DH Training (TRA), Whistler Cup (CHI), U16, Masters, FISI Ragazzi, NASTAR, Club2020
        lt_raw = (
            "MS=1000~"
            "hID=400001|hN=U=SUPER SERIE FIS GS|hT=Giant Slalom=Men|hC=CAN=QC|hR=Mont Sainte-Anne|hST=12/07/2026 09:30|hZ=R|hFCODE=0484~"
            "hID=400002|hN=U=WHISTLER CUP 2026|hT=Slalom=Women|hC=CAN=BC|hR=Whistler|hST=12/07/2026 09:30|hZ=R|hFCODE=5461~"
            "hID=400003|hN=U=U16 PRS PANORAMA GS1|hT=Giant Slalom=Women|hC=CAN=BC|hR=Panorama|hST=12/07/2026 09:30|hZ=R|hUCODE=NAT26.5019~"
            "hID=400004|hN=U=BERKSHIRE EAST GS RACE 1|hT=Giant Slalom=Masters|hC=USA=MA|hR=Berkshire East|hST=12/07/2026 09:30|hZ=R|hUCODE=M0250~"
            "hID=400005|hN=C2=U12 Provincial GS|hT=Single Course=Best of 2|hC=CAN=AB|hR=Sunshine|hST=12/07/2026 09:30|hZ=R~"
            "hID=400006|hN=N=Daily NASTAR|hT==|hC=USA=CO|hR=Aspen|hST=12/07/2026 09:30|hZ=R~"
            "hID=400007|hN=U=WINTER PARK OPEN|hT=Slalom=Men|hC=USA=CO|hR=Winter Park|hST=12/07/2026 09:30|hZ=R|hFCODE=0208|hUCODE=P0013~"
        ).encode("utf-8")

        fl_entries = [
            {
                "codex": "0011",
                "race_date": "2026-12-07",
                "start_time": "2026-12-07 10:00",
                "start_time_local": "10:00",
                "place": "Beaver Creek",
                "nation": "USA",
                "category": "WC",
                "discipline": "Giant Slalom",
                "discipline_code": "GS",
                "gender": "M",
                "name": "Beaver Creek (WC)",
                "live_badge": "review",
                "is_official": True,
                "is_cancelled": False,
                "is_scheduled_text": False,
            },
            {
                "codex": "0102",
                "race_date": "2026-12-07",
                "start_time": "2026-12-07 11:00",
                "start_time_local": "11:00",
                "place": "Val Gardena",
                "nation": "ITA",
                "category": "TRA",
                "discipline": "Downhill Training",
                "discipline_code": "DH",
                "gender": "M",
                "name": "Val Gardena (TRA)",
                "live_badge": "review",
                "is_official": True,
                "is_cancelled": False,
                "is_scheduled_text": False,
            },
        ]
        cal_events = [
            {
                "event_id": 88001,
                "place": "Zinal",
                "nation": "SUI",
                "category": "EC",
                "category_code": "EC",
                "disciplines": "GS",
                "genders": ["W"],
                "has_data": False,
                "is_cancelled": False,
            },
            {
                "event_id": 88002,
                "place": "Folgaria",
                "nation": "ITA",
                "category": "CHI",
                "category_code": "CHI",
                "disciplines": "SL",
                "genders": ["W", "M"],
                "has_data": False,
                "is_cancelled": False,
            },
        ]
        ficr_entries = [
            {
                "lt_id": None,
                "source_type": "FICR",
                "name": "Passo San Pellegrino — NJR GS",
                "discipline": "Giant Slalom",
                "discipline_code": "GS",
                "gender": "W",
                "country": "ITA",
                "region": "FICr",
                "resort": "Passo San Pellegrino",
                "race_date": "2026-12-07",
                "start_time": "2026-12-07",
                "zone_status": "R",
                "run_phase": "OFFICIAL",
                "fis_codex": None,
                "national_codex": "FICR-100",
                "fis_race_id": None,
                "fis_live_codex": None,
                "ficr_id": "2026/10/100/NJR_F",
                "live_source": "ficr",
                "fis_category": "NJR",
                "event_id": None,
                "hide_times_mode": 0,
                "has_pdf_report": False,
                "pdf_reports": [],
                "message": "Italy FICr Timing (2R)",
            },
            {
                "lt_id": None,
                "source_type": "FICR",
                "name": "Abetone — Trofeo FISI Ragazzi U14",
                "discipline": "Giant Slalom",
                "discipline_code": "GS",
                "gender": "M",
                "country": "ITA",
                "region": "FICr",
                "resort": "Abetone",
                "race_date": "2026-12-07",
                "start_time": "2026-12-07",
                "zone_status": "R",
                "run_phase": "OFFICIAL",
                "fis_codex": None,
                "national_codex": "FICR-101",
                "fis_race_id": None,
                "fis_live_codex": None,
                "ficr_id": "2026/10/101/RAG_M",
                "live_source": "ficr",
                "fis_category": "FISI",
                "event_id": None,
                "hide_times_mode": 0,
                "has_pdf_report": False,
                "pdf_reports": [],
                "message": "Italy FICr Timing (1R)",
            },
        ]

        with (
            patch.object(race_db, "get_daily_board", return_value=None),
            patch.object(race_db, "save_daily_board"),
            patch("api.hub.live_timing.fetch_url_bytes", return_value=lt_raw),
            patch("api.hub.live_timing.fetch_calendar_for_date", return_value=(cal_events, True)),
            patch("api.hub.live_timing.fetch_fis_live_directory", return_value=(fl_entries, True)),
            patch("api.hub.live_timing.fetch_ficr_races_for_date", return_value=(ficr_entries, True)),
        ):
            fis_board = fetch_races_for_date("2026-12-07", fis_only=True, today=dt.date(2026, 12, 10))
            default_board = fetch_races_for_date("2026-12-07", today=dt.date(2026, 12, 10))

        names = {r["name"] for r in fis_board["races"]}
        # All 4 FIS points-scoring races included (WC, EC, FIS, NJR)
        self.assertIn("Beaver Creek (WC)", names)
        self.assertIn("Zinal (EC)", names)
        self.assertIn("SUPER SERIE FIS GS", names)
        self.assertIn("Passo San Pellegrino — NJR GS", names)
        self.assertEqual(len(fis_board["races"]), 4)
        self.assertTrue(all(r["is_fis_points_race"] for r in fis_board["races"]))
        # Same list by default: children, masters, club and training never show (no CJP that day)
        self.assertEqual({r["name"] for r in default_board["races"]}, names)

    def test_11_run2_phase_transition_without_stale_run1_lock(self) -> None:
        from api.hub.live_sync import _reconcile_on_course_bounds, set_sync_clock

        # 1. Expired Run 1 ON_COURSE clears extra['s1'] so Run 2 is never masked as RUN_1
        athletes_map = {
            "bib:1": {
                "athlete_key": "bib:1",
                "bib": 1,
                "status": "ON_COURSE",
                "is_on_course": True,
                "is_on_final_run": False,
                "r1_ms": None,
                "r2_ms": None,
                "r1_display": "On Course",
                "r2_display": "",
                "r3_display": "",
                "my_stamp": 1000.0,
                "elapsed_live_ms": 250_000,
                "extra": {"s1": "ON_COURSE", "s2": "NOT_STARTED", "s3": "NOT_STARTED"},
            },
            "bib:2": {
                "athlete_key": "bib:2",
                "bib": 2,
                "status": "QLF",
                "is_on_course": False,
                "is_on_final_run": False,
                "r1_ms": 52100,
                "r2_ms": 51800,
                "r1_display": "52.10",
                "r2_display": "51.80",
                "r3_display": "",
                "my_stamp": 2000.0,
                "elapsed_live_ms": None,
                "extra": {"s1": "OK", "s2": "OK", "s3": "NOT_STARTED"},
            },
        }
        mutated = _reconcile_on_course_bounds(
            athletes_map=athletes_map,
            disc_code="GS",
            num_runs=2,
            online=True,
            server_stamp=2000.0,
            new_rev=2,
        )
        self.assertIn("bib:1", mutated)
        self.assertFalse(athletes_map["bib:1"]["is_on_course"])
        self.assertEqual(athletes_map["bib:1"]["extra"]["s1"], "NO_TIME")
        self.assertEqual(
            infer_run_phase_from_athletes(athletes_map.values(), num_runs=2, online=True),
            "RUN_2",
        )

        # 2. Even if an earlier athlete STILL has s1=='ON_COURSE', any Run 2 activity wins
        stale_r1_vs_r2 = [
            {
                "bib": 1,
                "status": "ON_COURSE",
                "is_on_course": True,
                "r1_ms": None,
                "r2_ms": None,
                "extra": {"s1": "ON_COURSE", "s2": "NOT_STARTED", "s3": "NOT_STARTED"},
            },
            {
                "bib": 2,
                "status": "DNF2",
                "is_on_course": False,
                "r1_ms": 52100,
                "r2_ms": None,
                "r2_display": "DNF",
            },
        ]
        self.assertEqual(
            infer_run_phase_from_athletes(stale_r1_vs_r2, num_runs=2, online=True),
            "RUN_2",
        )

        # 3. LiveRacerRow (no extra dict) with Run 2 intermediate split detects RUN_2
        r2_split_only = [
            {
                "bib": 1,
                "status": "RUN1_FINISHED",
                "is_on_course": False,
                "r1_ms": 52100,
                "r2_ms": None,
                "r2_display": "",
                "intermediates_cs": {"i11": 1800, "i21": 1790},
            },
        ]
        self.assertEqual(
            infer_run_phase_from_athletes(r2_split_only, num_runs=2, online=True),
            "RUN_2",
        )

        # 4. _probe_aj_race_zone_and_phase: stale Run 1 On Course + Run 2 finisher -> RUN_2
        aj_stale_r1_with_r2 = (
            "1=0=1765005000=Y=10|hN=U=TEST GS|hT=Giant Slalom=M|hNR=2|"
            "b=1|m=STALE ONE|r1=On Course=2147483500|r2=|tt=|"
            "b=2|m=ACTIVE TWO|r1=52.10=52100|r2=51.90=51900|tt=1:44.00|tm=104000|endC"
        ).encode("iso-8859-1")
        self.assertEqual(_probe_aj_race_zone_and_phase(aj_stale_r1_with_r2), ("L", "RUN_2"))

        # 5. _probe_aj_race_zone_and_phase: Run 2 intermediate split before finish -> RUN_2
        aj_r2_split = (
            "1=0=1765005000=Y=10|hN=U=TEST GS|hT=Giant Slalom=M|hNR=2|"
            "b=1|m=A ONE|r1=52.10=52100|r2=|i21=17.90=1790|tt=|"
            "b=2|m=B TWO|r1=52.40=52400|r2=|tt=|endC"
        ).encode("iso-8859-1")
        self.assertEqual(_probe_aj_race_zone_and_phase(aj_r2_split), ("L", "RUN_2"))

        # 6. FIS Live: stale Run 1 'start' on bib 1 while Run 2 is underway -> RUN_2
        xml_stale_r1_r2 = _make_fis_live_xml(
            {
                "meta": {"schema": 2},
                "raceinfo": ["Senales", "GS", "Lazaun", "GS", "W", "NJR", "Senales", "C", "m", "kmh"],
                "racers": [
                    ["6296001", "ENGL", "Elisa", "ITA", "U21"],
                    ["6296002", "RANIERI", "Carlotta", "ITA", "U21"],
                    ["6296003", "DEMERS", "Laurence", "CAN", "U21"],
                ],
                "racedef": [[[["inter", 1], ["finish", 1]], [["inter", 1], ["finish", 1]]]],
                "runinfo": [[["0_1", "", 2026, 12, 8, 9, 30], ["0_2", "", 2026, 12, 8, 12, 0]]],
                "message": "Run 2 live",
                "runno": [0, 2],
                "startlist": [
                    [
                        [
                            [
                                ["6296001", 1, "start", ""],  # stale Run 1 start!
                                ["6296002", 2, "fin", ""],
                                ["6296003", 3, "fin", ""],
                            ],
                            [
                                ["6296003", 3, "fin", ""],
                                ["6296002", 2, "", ""],
                            ],
                        ]
                    ]
                ],
                "result": [
                    [
                        [["", ""], ["18400:p2", "63900:p2"], ["18600:p2", "64200:p2"]],
                        [["82000:p2", "125200:p2"], ["", ""]],
                    ]
                ],
            }
        )
        p_fl = parse_fis_live_main_xml(
            xml_stale_r1_r2, codex="5526", date_hint="2026-12-08", today=dt.date(2026, 12, 8)
        )
        self.assertEqual(p_fl["zone_status"], "L")
        self.assertEqual(p_fl["run_phase"], "RUN_2")
        stale_racer = next(r for r in p_fl["racers"] if r["fis_code"] == "6296001")
        self.assertFalse(stale_racer["is_on_course"])

        # 7. FICr: Run 2 just started (pedana on manche 2, 0 TempoM2 yet) -> RUN_2, not RUN_1
        today_str = dt.date.today().isoformat()
        ficr_sched = {
            "data": [
                {
                    "Gara": 2201,
                    "CodiceEquipe": 899,
                    "Disciplina": "A",
                    "Descrizione": "TROFEO TEST SLALOM",
                    "Luogo": "Bormio",
                    "Data": today_str,
                    "Specialita": 1,
                    "TipoFederazione": 1,
                    "VersioneProgramma": "LIVE",
                }
            ]
        }
        ficr_m1 = {
            "data": {
                "data": [
                    {"Bib": "1", "Cognome": "BIANCHI", "Nome": "Marco", "Naz": "ITA", "TempoM1": "46.10", "Tempo": "46.10", "Stato": "QLF"},
                    {"Bib": "2", "Cognome": "VERDI", "Nome": "Luca", "Naz": "ITA", "TempoM1": "46.50", "Tempo": "46.50", "Stato": "QLF"},
                ]
            }
        }
        ficr_m2_start = {
            "data": {
                "data": [
                    {"Bib": "2", "Cognome": "VERDI", "Nome": "Luca", "Naz": "ITA", "TempoM1": "46.50", "TempoM2": "", "Tempo": "", "Stato": ""},
                    {"Bib": "1", "Cognome": "BIANCHI", "Nome": "Marco", "Naz": "ITA", "TempoM1": "46.10", "TempoM2": "", "Tempo": "", "Stato": ""},
                ]
            }
        }
        ficr_live_m2 = {"data": {"pedana": [{"Bib": "2"}]}}

        def fake_ficr_r2_start(url: str, **_kw: Any) -> bytes:
            if "/schedule/" in url:
                return json.dumps(ficr_sched).encode("utf-8")
            if "/program/" in url:
                return json.dumps({"data": {"program": {"TOTMANCHES": 2}}}).encode("utf-8")
            if "/results/" in url and "/2/" in url:
                return json.dumps(ficr_m2_start).encode("utf-8")
            if "/results/" in url and "/1/" in url:
                return json.dumps(ficr_m1).encode("utf-8")
            if "/live/" in url and "/2/" in url:
                return json.dumps(ficr_live_m2).encode("utf-8")
            return json.dumps({"data": {}}).encode("utf-8")

        ficr_res = fetch_ficr_race(2026, 899, 2201, "G_M", fetch_url_bytes_fn=fake_ficr_r2_start)
        self.assertTrue(ficr_res["online"])
        self.assertEqual(ficr_res["run_phase"], "RUN_2")

        # 8. Daily board probe does NOT get stuck on stale Run 1 race_db row once Run 2 starts
        lt_daily = (
            "MS=1765005000~"
            "hID=409999|hN=U=LIVE RUN2 BOARD TEST|hT=Giant Slalom=Men|hC=CAN=QC|hR=MSA|"
            "hST=12/08/2026 09:30 AM|hZ=L|hMS=1765004990|hFCODE=0555~"
        ).encode("iso-8859-1")
        stale_db_hit = (
            "U",
            {
                "lifecycle": "LIVE_ACTIVE",
                "num_runs": 2,
                "online": True,
                "header_meta": {"message": "", "pdf_reports": []},
                "last_upstream_poll_at": 1000.0,
                "recheck_after": 1005.0,
            },
            {
                "bib:1": {
                    "bib": 1,
                    "status": "RUN1_FINISHED",
                    "is_on_course": False,
                    "r1_ms": 52100,
                    "r2_ms": None,
                    "extra": {"s1": "OK", "s2": "NOT_STARTED", "s3": "NOT_STARTED"},
                },
                "bib:2": {
                    "bib": 2,
                    "status": "NOT_STARTED",
                    "is_on_course": False,
                    "r1_ms": None,
                    "r2_ms": None,
                    "extra": {"s1": "NOT_STARTED", "s2": "NOT_STARTED", "s3": "NOT_STARTED"},
                },
            },
            {},
        )

        def fake_fetch_board(url: str, **_kw: Any) -> bytes:
            if "races_2026-12-08.txt" in url:
                return lt_daily
            if "aj_race.php" in url and "r=409999" in url:
                return aj_stale_r1_with_r2
            return b""

        import time as _time
        set_sync_clock(lambda: 5000.0)
        try:
            with (
                patch.object(race_db, "get_daily_board", return_value=None),
                patch.object(race_db, "save_daily_board"),
                patch.object(race_db, "find_race_any_source", return_value=stale_db_hit),
                patch("api.hub.live_timing.fetch_url_bytes", side_effect=fake_fetch_board),
                patch("api.hub.live_timing.fetch_calendar_for_date", return_value=([], True)),
                patch("api.hub.live_timing.fetch_fis_live_directory", return_value=([], True)),
                patch("api.hub.live_timing.fetch_ficr_races_for_date", return_value=([], True)),
            ):
                board = fetch_races_for_date("2026-12-08", today=dt.date(2026, 12, 8))
            card = next(r for r in board["races"] if r.get("lt_id") == 409999)
            self.assertEqual(card["zone_status"], "L")
            self.assertEqual(card["run_phase"], "RUN_2")
        finally:
            set_sync_clock(_time.time)


if __name__ == "__main__":
    unittest.main()
