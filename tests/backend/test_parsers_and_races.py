"""Integration unit tests against real captured live-timing.com and fis-ski.com fixtures."""

import datetime as dt
from pathlib import Path
import time
from typing import Any
import unittest

from api.hub.fis_client import (
    NotFoundError,
    filter_calendar_events_for_date,
    parse_alfp_zip_bytes,
    parse_athlete_biography,
    parse_athletes_list_html,
    parse_calendar_html,
    parse_listbyfispoints_html,
    parse_results_html,
)
from api.hub.live_timing import parse_aj_race_bytes, parse_daily_races


FIXTURES = Path(__file__).resolve().parent / "fixtures"


class TestRealFixturesAndParsers(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        zip_bytes = (FIXTURES / "ALFP2027F.zip").read_bytes()
        cls.bulk = parse_alfp_zip_bytes(zip_bytes, source="fixture_zip")

    def test_alfp2027f_zip_10_files_quotes_and_fast_search(self) -> None:
        # All 10 TSV files inside ALFP2027F.zip parsed cleanly
        self.assertEqual(len(self.bulk.parsed_files), 10)
        self.assertEqual(self.bulk.header["list_id"], 472)
        self.assertEqual(self.bulk.header["season"], 2027)
        self.assertEqual(len(self.bulk.athletes_by_cid), 11415)
        # QUOTE_NONE preserved unescaped quotes in AL2027evt.csv
        self.assertGreaterEqual(len(self.bulk.events_by_id), 41)
        # AL2027pts blank discipline guard worked cleanly
        self.assertIn(160443, self.bulk.points_by_cid)  # Kristoffer Jakobsen

        t0 = time.perf_counter()
        hits = self.bulk.search_athletes("502015")
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0]["competitor_id"], 160443)
        self.assertLess(elapsed_ms, 5.0)

        t1 = time.perf_counter()
        name_hits = self.bulk.search_athletes("JAKOBSEN Kristoffer")
        elapsed_name_ms = (time.perf_counter() - t1) * 1000.0
        self.assertGreaterEqual(len(name_hits), 1)
        self.assertEqual(name_hits[0]["fis_code"], "502015")
        self.assertLess(elapsed_name_ms, 5.0)

    def test_daily_races_parsing_entities_and_empty_day(self) -> None:
        _, races_apr11 = parse_daily_races((FIXTURES / "races_2026-04-11.txt").read_bytes())
        self.assertEqual(len(races_apr11), 33)
        r_309223 = next(r for r in races_apr11 if r["lt_id"] == 309223)
        self.assertEqual(r_309223["source_type"], "U")
        self.assertEqual(r_309223["fis_codex"], "0484")
        self.assertEqual(r_309223["discipline_code"], "GS")
        self.assertEqual(r_309223["gender"], "M")
        self.assertTrue(r_309223["has_pdf_report"])

        _, races_nov15 = parse_daily_races((FIXTURES / "races_2026-11-15.txt").read_bytes())
        self.assertEqual(len(races_nov15), 3)
        r_309519 = next(r for r in races_nov15 if r["lt_id"] == 309519)
        self.assertEqual(r_309519["fis_codex"], "5440")
        self.assertIn("provisional rerun", r_309519["message"])
        self.assertFalse(r_309519["has_pdf_report"])
        self.assertEqual(len(r_309519["pdf_reports"]), 2)

        ms_empty, races_empty = parse_daily_races((FIXTURES / "races_2026-11-16.txt").read_bytes())
        self.assertIsNotNone(ms_empty)
        self.assertEqual(races_empty, [])

        _, races_jan23 = parse_daily_races((FIXTURES / "races_2026-01-23.txt").read_bytes())
        joined = " ".join(f"{r['name']} {r['resort']} {r['message']}" for r in races_jan23)
        self.assertIn("SUPER SÉRIE", joined)
        self.assertIn("FEMININ", joined)

    def test_live_race_309223_julian_brunet_exact_match(self) -> None:
        out = parse_aj_race_bytes(
            (FIXTURES / "aj_309223.txt").read_bytes(),
            lt_id=309223,
            bulk_idx=self.bulk,
        )
        self.assertEqual(out["race"]["season"], 2026)
        self.assertEqual(out["race"]["f_value"], 1010)
        self.assertEqual(out["leader_time_ms"], 109470)
        pen = out["penalty"]
        self.assertEqual(pen["sum_b"], 121.95)
        self.assertEqual(pen["sum_a"], 143.10)
        self.assertEqual(pen["sum_c"], 22.60)
        self.assertEqual(pen["applied_penalty"], 24.25)

        julian = next(r for r in out["racers"] if r["fis_code"] == "6100596")
        self.assertEqual(julian["bib"], 27)
        self.assertEqual(julian["rank"], 12)
        self.assertEqual(julian["total_ms"], 110630)
        self.assertEqual(julian["race_points"], 10.70)
        self.assertEqual(julian["expected_fis_points"], 34.95)

        # Verify FIS official results.html 130671 matches and captures '2027 points'
        fis_130671 = parse_results_html(
            (FIXTURES / "results_130671.html").read_bytes(),
            race_id=130671,
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_130671.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        self.assertEqual(fis_130671["codex"], "0484")
        self.assertEqual(fis_130671["applied_penalty"], 24.25)
        jul_fis = next(r for r in fis_130671["results"] if r["fis_code"] == "6100596")
        self.assertEqual(jul_fis["rank"], 12)
        self.assertEqual(jul_fis["fis_points"], 34.95)
        self.assertEqual(jul_fis["points_2027"], 42.95)
        dnf_rows = [r for r in fis_130671["results"] if r["status"] == "DNF2"]
        self.assertTrue(any(r["name"] == "GAVETT Tim" for r in dnf_rows))

    def test_fis_benchmark_132230_132229_131463_135776(self) -> None:
        # 132230: CalcRaw=9.77 + 8 = 17.77 -> clamped to 23.00; DNF2 in Sum B
        r_132230 = parse_results_html(
            (FIXTURES / "results_132230.html").read_bytes(),
            race_id=132230,
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_132230.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        p30 = r_132230["penalty_audit"]
        self.assertEqual(p30["adder"], 8.0)
        self.assertEqual(p30["provisional_calc"], 17.77)
        self.assertEqual(p30["applied_penalty"], 23.00)
        self.assertTrue(p30["clamped"])
        self.assertTrue(any(e["status"] == "DNF2" for e in p30["b_pool"]))

        # 132229: CalcRaw=24.42 + 8 = 32.42; DNF1 in Sum B
        r_132229 = parse_results_html(
            (FIXTURES / "results_132229.html").read_bytes(),
            race_id=132229,
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_132229.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        p29 = r_132229["penalty_audit"]
        self.assertEqual(p29["provisional_calc"], 32.42)
        self.assertEqual(p29["applied_penalty"], 32.42)
        self.assertTrue(any(e["status"] == "DNF1" for e in p29["b_pool"]))

        # 131463: Calc=105.55, Applied=330.00 double-max floor (<3 FIS finishers), <5 fill, DNS2 in Sum B
        r_131463 = parse_results_html(
            (FIXTURES / "results_131463.html").read_bytes(),
            race_id=131463,
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_131463.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        p63 = r_131463["penalty_audit"]
        self.assertEqual(p63["provisional_calc"], 105.55)
        self.assertTrue(p63["double_max_triggered"])
        self.assertEqual(p63["applied_penalty"], 330.00)
        self.assertEqual(p63["fis_finishers_top10_count"], 2)
        self.assertEqual(p63["fis_starters_count"], 7)
        self.assertTrue(any(e["is_padding"] for e in p63["a_pool"]))
        self.assertTrue(any(r["status"] == "DNS2" for r in r_131463["results"]))

        # 135776: Art. 4.4.5 ties at 10th place -> 11th finisher enters Sum A (47.15)
        r_135776 = parse_results_html(
            (FIXTURES / "results_135776.html").read_bytes(),
            race_id=135776,
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_135776.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        p76 = r_135776["penalty_audit"]
        self.assertEqual(r_135776["category"], "NC")
        self.assertEqual(p76["adder"], 8.0)
        self.assertEqual(p76["applied_penalty"], 47.15)
        self.assertTrue(any("SEILER" in e["name"] for e in p76["a_pool"]))

    def test_309519_and_135672_season_2027_codex_match(self) -> None:
        lt_309519 = parse_aj_race_bytes(
            (FIXTURES / "aj_309519.txt").read_bytes(),
            lt_id=309519,
            bulk_idx=self.bulk,
        )
        self.assertEqual(lt_309519["race"]["season"], 2027)
        self.assertEqual(lt_309519["race"]["adder"], 8.0)
        self.assertEqual(lt_309519["penalty"]["applied_penalty"], 50.84)

        fis_135672 = parse_results_html(
            (FIXTURES / "results_135672.html").read_bytes(),
            race_id=135672,
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_135672.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        self.assertEqual(fis_135672["codex"], "5440")
        self.assertEqual(fis_135672["applied_penalty"], 50.84)

    def test_300126_dh_units_and_309205_french_entities_and_iso8859_1(self) -> None:
        # 300126 DH: r1 in ms (82110), i11 in centiseconds (615), 1-run race
        dh = parse_aj_race_bytes(
            (FIXTURES / "aj_300126.txt").read_bytes(),
            lt_id=300126,
            bulk_idx=self.bulk,
        )
        self.assertEqual(dh["num_runs"], 1)
        gabby = next(r for r in dh["racers"] if r["bib"] == 15)
        self.assertEqual(gabby["name"], "WALL, Gabby")
        self.assertEqual(gabby["status"], "QLF")
        self.assertEqual(gabby["r1_ms"], 78420)
        self.assertEqual(gabby["total_ms"], 78420)
        self.assertEqual(gabby["intermediates_cs"]["i11"], 608)
        kenzie = next(r for r in dh["racers"] if r["bib"] == 3)
        self.assertEqual(kenzie["r1_ms"], 82110)
        self.assertEqual(kenzie["intermediates_cs"]["i11"], 615)
        self.assertEqual(kenzie["intermediates_cs"]["i12"], 4331)
        self.assertEqual(kenzie["status"], "QLF")
        # fp=99999 enriched from AL2027pts.csv if present in List #472
        enriched_rows = [r for r in dh["racers"] if r["points_enriched"]]
        self.assertTrue(len(enriched_rows) >= 0)

        # Verify explicit AL2027pts enrichment when fp=99999 on known active athlete (502015 Jakobsen)
        synth_enrich = (
            "1=0=794867000.0=N=30|clearC|hNR=0|hN=U=TEST SL|hT=Slalom=Men|hC=SWE=|hR=Test|"
            "hST=11/15/2026 10:00 AM|hE|b=1|m=JAKOBSEN, Kristoffer|t=SWE|fn=502015|fp=99999|"
            "r1=43.24=43240|r2=43.58=43580|endC|"
        ).encode("iso-8859-1")
        parsed_enr = parse_aj_race_bytes(synth_enrich, lt_id=990001, bulk_idx=self.bulk)
        self.assertTrue(parsed_enr["racers"][0]["points_enriched"])
        self.assertEqual(parsed_enr["racers"][0]["fis_points"], 14.95)

        # 309205 French HTML numeric entities + raw ISO-8859-1 fallback
        fr = parse_aj_race_bytes(
            (FIXTURES / "aj_309205.txt").read_bytes(),
            lt_id=309205,
            bulk_idx=self.bulk,
        )
        self.assertEqual(fr["num_runs"], 1)
        self.assertTrue(any("Médard" in r["name"] for r in fr["racers"]))

        raw_latin1 = (
            b"1=0=794867000.0=N=30|hNR=0|hN=U=TEST|hT=Slalom=Men|hC=CAN=QC|hR=Mont \xc9douard|"
            b"hST=11/15/2026 10:00 AM|hE|b=1|m=\xc9douard, Ming|t=CAN|fn=1|fp=3500|"
            b"r1=40.00=40000|r2=40.00=40000|endC|"
        )
        latin_parsed = parse_aj_race_bytes(raw_latin1, lt_id=990002, bulk_idx=self.bulk)
        self.assertEqual(latin_parsed["race"]["resort"], "Mont Édouard")
        self.assertEqual(latin_parsed["racers"][0]["name"], "Édouard, Ming")

    def test_3run_sl_hnr3_and_fis_135605(self) -> None:
        fis_3r = parse_results_html(
            (FIXTURES / "results_135605.html").read_bytes(),
            race_id=135605,
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_135605.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        self.assertEqual(fis_3r["applied_penalty"], 80.54)
        self.assertEqual(fis_3r["results"][0]["r3_display"], "25.28")

        synth_3r = (
            "1=0=794867000.0=N=30|clearC|hNR=3|hN=U=INDOOR 3-RUN SL|hT=Slalom=Men|hC=GER=|"
            "hR=Wittenburg|hST=10/31/2026 10:00 AM|hE|"
            "b=1|m=ONE, Skier|t=GER|fp=6000|r1=26.69=26690|r2=25.06=25060|r3=25.28=25280|tm=77030|tt=1:17.03|"
            "b=2|m=TWO, Skier|t=GER|fp=7000|r1=27.00=27000|r2=25.50=25500|r3=25.50=25500|tm=78000|tt=1:18.00|"
            "b=3|m=THREE, Skier|t=GER|fp=8000|r1=27.20=27200|r2=25.60=25600|r3=25.70=25700|tm=78500|tt=1:18.50|"
            "endC|"
        ).encode("iso-8859-1")
        parsed_3r = parse_aj_race_bytes(synth_3r, lt_id=990003, bulk_idx=self.bulk)
        self.assertEqual(parsed_3r["num_runs"], 3)
        self.assertEqual(parsed_3r["racers"][0]["total_ms"], 77030)
        self.assertEqual(parsed_3r["racers"][0]["r3_ms"], 25280)

    def test_hht_hiding_and_on_course_live_elapsed_and_invalid_race(self) -> None:
        base_stream = (
            "1=0=1000.0=Y=5|clearC|hNR=0|hN=U=LIVE SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            "hST=11/15/2026 10:00 AM|{HT}hE|"
            "b=1|m=LEADER, One|t=CAN|fp=2500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            "b=2|m=SECOND, Two|t=CAN|fp=3000|r1=50.50=50500|r2=50.50=50500|tt=1:41.00|"
            "b=3|m=THIRD, Three|t=CAN|fp=3500|r1=51.00=51000|r2=51.00=51000|tt=1:42.00|"
            "b=4|m=RUNNER, OnCourse|t=CAN|ms=970.0|fp=2800|r1=50.00=50000|r2=On Course=2147483500|i21=2500=2500|"
            "b=5|m=WAIT, Gate|t=CAN|fp=1800|r1=0=0|r2=0=0|endC|"
        )
        # hHT=0 -> live On Course elapsed = (1000 - 970 - 3 + 25.00) * 1000 = 52000ms
        live_0 = parse_aj_race_bytes(
            base_stream.format(HT="hHT=0|").encode("iso-8859-1"),
            lt_id=990004,
            bulk_idx=self.bulk,
        )
        self.assertEqual(live_0["penalty"]["status"], "PROVISIONAL")
        oc = next(r for r in live_0["racers"] if r["bib"] == 4)
        self.assertTrue(oc["is_on_course"])
        self.assertEqual(oc["elapsed_live_ms"], 52000)
        # Projected total = 50000 + 52000 = 102000ms vs leader 100000ms -> RP = 730*(0.02) = 14.60
        self.assertEqual(oc["race_points"], 14.60)
        self.assertIsNotNone(oc["expected_fis_points"])
        threat_kinds = {t["kind"] for t in live_0["penalty"]["threats"]}
        self.assertIn("unstarted_b_candidate", threat_kinds)
        self.assertIn("on_course_or_r2_a_threat", threat_kinds)

        # hHT=1 -> hides R2, total, rank, penalty, expected points
        live_1 = parse_aj_race_bytes(
            base_stream.format(HT="hHT=1|").encode("iso-8859-1"),
            lt_id=990005,
            bulk_idx=self.bulk,
        )
        self.assertEqual(live_1["hide_times_mode"], 1)
        self.assertEqual(live_1["penalty"]["status"], "HIDDEN")
        self.assertIsNone(live_1["leader_time_ms"])
        self.assertEqual(live_1["racers"][0]["r2_display"], "")
        self.assertIsNone(live_1["racers"][0]["expected_fis_points"])

        # hHT=2 & hHT=Y -> hides everything
        for flag in ("hHT=2|", "hHT=Y|"):
            live_2 = parse_aj_race_bytes(
                base_stream.format(HT=flag).encode("iso-8859-1"),
                lt_id=990006,
                bulk_idx=self.bulk,
            )
            self.assertEqual(live_2["hide_times_mode"], 2)
            self.assertEqual(live_2["penalty"]["status"], "HIDDEN")
            self.assertEqual(live_2["racers"][0]["r1_display"], "")
            self.assertEqual(live_2["racers"][0]["status"], "HIDDEN")

        # invalidRaceID raises NotFoundError
        with self.assertRaises(NotFoundError):
            parse_aj_race_bytes(b"invalidRaceID=99999999", lt_id=99999999, bulk_idx=self.bulk)

    def test_club2020_c2_and_nastar_n_non_fis_sources(self) -> None:
        club = parse_aj_race_bytes(
            (FIXTURES / "aj_club_304208.txt").read_bytes(),
            lt_id=304208,
            bulk_idx=self.bulk,
        )
        self.assertEqual(club["source_type"], "C2")
        self.assertEqual(club["penalty"]["status"], "NON_FIS")
        self.assertGreater(len(club["racers"]), 10)

        nastar = parse_aj_race_bytes(
            (FIXTURES / "aj_nastar_309135.txt").read_bytes(),
            lt_id=309135,
            bulk_idx=self.bulk,
        )
        self.assertEqual(nastar["source_type"], "N")
        self.assertEqual(nastar["penalty"]["status"], "NON_FIS")
        self.assertGreater(len(nastar["racers"]), 50)

    def test_fis_calendar_and_inactive_athlete_6100596_parsers(self) -> None:
        cal_nov = parse_calendar_html((FIXTURES / "calendar_2026_11_CAN.html").read_bytes())
        self.assertEqual(len(cal_nov), 2)
        nov15 = filter_calendar_events_for_date(cal_nov, dt.date(2026, 11, 15))
        self.assertEqual(len(nov15), 1)
        self.assertEqual(nov15[0]["event_id"], 64406)

        cal_apr = parse_calendar_html((FIXTURES / "calendar_2026_04_CAN.html").read_bytes())
        apr11 = filter_calendar_events_for_date(cal_apr, dt.date(2026, 4, 11))
        self.assertGreaterEqual(len(apr11), 2)

        ath_hits = parse_athletes_list_html((FIXTURES / "athletes_6100596.html").read_bytes())
        self.assertEqual(len(ath_hits), 1)
        self.assertEqual(ath_hits[0]["competitor_id"], 256564)
        self.assertEqual(ath_hits[0]["fis_code"], "6100596")
        self.assertEqual(ath_hits[0]["name"], "BRUNET Julian")

        bio = parse_athlete_biography(
            (FIXTURES / "bio_256564_fispoints.html").read_bytes(),
            (FIXTURES / "bio_256564_result.html").read_bytes(),
            competitor_id=256564,
        )
        self.assertEqual(bio["profile"]["fis_code"], "6100596")
        self.assertFalse(bio["profile"]["active"])
        self.assertEqual(bio["current_points"]["GS"], 58.38)
        self.assertEqual(bio["current_points"]["SL"], 93.52)
        self.assertEqual(bio["current_points"]["SG"], 135.54)
        msa = next(r for r in bio["recent_results"] if r["race_id"] == 130671)
        self.assertEqual(msa["rank"], "12")
        self.assertEqual(msa["fis_points"], 34.95)

    def test_delta_resets_deletes_and_concurrent_thread_safety(self) -> None:
        from concurrent.futures import ThreadPoolExecutor
        import tempfile
        from unittest import mock
        from api.hub.cache import shared_cache
        from api.hub.live_timing import _parse_aj_race_with_state, fetch_live_race

        # 1. C2 delete token (*=CD|dc=<id>|endD|) removes competitor & recalculates
        c2_base = (FIXTURES / "aj_club_304208.txt").read_bytes()
        c2_resp, c2_state = _parse_aj_race_with_state(c2_base, lt_id=304208, bulk_idx=self.bulk)
        self.assertEqual(len(c2_resp["racers"]), 117)
        c2_del = b"1=771104984=771105000=N=30|*=CD|dc=wnRzw|endD|"
        c2_after = parse_aj_race_bytes(
            c2_del, lt_id=304208, requested_m=771104984.0, bulk_idx=self.bulk, baseline_state=c2_state
        )
        self.assertTrue(c2_after["is_delta"])
        self.assertEqual(len(c2_after["racers"]), 116)
        self.assertFalse(any(r["bib"] == 111 for r in c2_after["racers"]))

        # 2. NASTAR AllDeleted reset clears previous field & starts fresh
        n_base = (FIXTURES / "aj_nastar_309135.txt").read_bytes()
        _, n_state = _parse_aj_race_with_state(n_base, lt_id=309135, bulk_idx=self.bulk)
        n_reset = (
            b"1=777294746=777294800=N=30|*=CD|AllDeleted|endD|"
            b"r=zz1|b=1|n=Only One|c=10|d=A|h=VT|endC|*=R|x=zz1|y=O=22.00=22.00=P=Y|endR|"
        )
        n_after = parse_aj_race_bytes(
            n_reset, lt_id=309135, requested_m=777294746.0, bulk_idx=self.bulk, baseline_state=n_state
        )
        self.assertFalse(n_after["is_delta"])
        self.assertEqual(len(n_after["racers"]), 1)
        self.assertEqual(n_after["racers"][0]["name"], "Only One")

        # 3. TTLCache deep-copy isolation & concurrent delta updates via fetch_live_race
        with tempfile.TemporaryDirectory(prefix="hub_conc_cache_") as tdir:
            orig_dir = shared_cache.cache_dir
            shared_cache.cache_dir = Path(tdir)
            shared_cache.clear(clear_disk=True)
            try:
                shared_cache.set_json("isolation_test", {"items": [1, 2]}, ttl_seconds=60)
                snap = shared_cache.get_json("isolation_test")
                snap["items"].append(999)
                self.assertEqual(shared_cache.get_json("isolation_test")["items"], [1, 2])

                base_bytes = (
                    b"1=0=100.0=Y=5|clearC|hNR=0|hFCODE=9990|hN=U=CONC SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
                    b"hST=11/15/2026 10:00 AM|hE|"
                    b"b=1|m=ONE, A|t=CAN|fp=2500|r1=50.00=50000|r2=0=0|"
                    b"b=2|m=TWO, B|t=CAN|fp=3000|r1=50.50=50500|r2=0=0|"
                    b"b=3|m=THREE, C|t=CAN|fp=3500|r1=51.00=51000|r2=0=0|"
                    b"b=4|m=FOUR, D|t=CAN|fp=4000|r1=51.50=51500|r2=0=0|"
                    b"b=5|m=FIVE, E|t=CAN|fp=4500|r1=52.00=52000|r2=0=0|endC|"
                )

                def _conc_router(url: str, **_kw: Any) -> bytes:
                    if "m=0.0" in url:
                        return base_bytes
                    for bib in (1, 2, 3, 4, 5):
                        if f"m={100 + bib}.0" in url:
                            return (
                                f"1={100 + bib}.0=100.0=Y=5|hNR=0|"
                                f"b={bib}|r2=50.00=50000|tt=1:4{bib - 1}.00|endC|"
                            ).encode("utf-8")
                    raise NotFoundError(f"Unmocked: {url}")

                with mock.patch.dict("os.environ", {"HUB_LIVE_MIN_POLL_SECONDS": "0"}), mock.patch(
                    "api.hub.live_timing.fetch_url_bytes", side_effect=_conc_router
                ), mock.patch("api.hub.live_timing.get_bulk_index", return_value=self.bulk):
                    fetch_live_race(lt_id=990020, m=0.0)
                    with ThreadPoolExecutor(max_workers=5) as ex:
                        list(ex.map(lambda b: fetch_live_race(lt_id=990020, m=float(100 + b)), (1, 2, 3, 4, 5)))
                    final = fetch_live_race(lt_id=990020, m=101.0)
                    finished_bibs = {r["bib"] for r in final["racers"] if r["status"] == "QLF"}
                    self.assertEqual(finished_bibs, {1, 2, 3, 4, 5})
            finally:
                shared_cache.clear(clear_disk=True)
                shared_cache.cache_dir = orig_dir

    def test_hms_live_detection_and_gender_and_run_token_edge_cases(self) -> None:
        from api.hub.live_timing import _decode_run_token, _normalize_gender

        # 1. hMS vs MS LIVE detection (matches jsRaces.js: 0 <= MS - hMS < 180 AND today/tomorrow)
        today = dt.date(2026, 11, 20)
        tomorrow = dt.date(2026, 11, 21)
        stream = (
            "MS=1000.0~"
            "hMS=900.0|hN=U=ACTIVE LIVE|hT=Slalom=Men|hC=CAN=QC|hR=MSA|hST=11/20/2026 9:00 AM|hID=500001|hE|hZ=R|~"
            "hMS=800.0|hN=U=STALE PAST 180S|hT=Slalom=Men|hC=CAN=QC|hR=MSA|hST=11/20/2026 9:00 AM|hID=500002|hE|hZ=R|~"
            "hMS=1010.0|hN=U=FUTURE STAMP|hT=Slalom=Women|hC=CAN=QC|hR=MSA|hST=11/20/2026 9:00 AM|hID=500003|hE|hZ=C|~"
            "hMS=950.0|hN=C2=CLUB RULE|hT=Single Course=Combined of 2 runs (first 2 if more than 2)|hC=USA=UT|hR=Park|hST=11/20/2026 9:00 AM|hID=500004|hE|hZ=X|~"
        ).encode("utf-8")

        _, races_today = parse_daily_races(stream, date_str=today.isoformat(), today=today)
        by_id = {r["lt_id"]: r for r in races_today}
        self.assertEqual(by_id[500001]["zone_status"], "L")
        self.assertEqual(by_id[500002]["zone_status"], "R")
        self.assertEqual(by_id[500003]["zone_status"], "C")
        self.assertEqual(by_id[500004]["zone_status"], "L")
        # _normalize_gender never leaks Club2020 rule text
        self.assertEqual(by_id[500004]["gender"], "")

        # Tomorrow is also eligible for LIVE
        _, races_tomorrow = parse_daily_races(stream, date_str=tomorrow.isoformat(), today=today)
        self.assertEqual(next(r for r in races_tomorrow if r["lt_id"] == 500001)["zone_status"], "L")

        # Archived past date NEVER gets 'L', even if MS - hMS < 180
        _, races_past = parse_daily_races(stream, date_str="2026-04-11", today=today)
        past_by_id = {r["lt_id"]: r for r in races_past}
        self.assertEqual(past_by_id[500001]["zone_status"], "R")
        self.assertEqual(past_by_id[500004]["zone_status"], "X")

        # 2. _normalize_gender strict normalization
        self.assertEqual(_normalize_gender("Men"), "M")
        self.assertEqual(_normalize_gender("Women"), "W")
        self.assertEqual(_normalize_gender("Ladies"), "W")
        self.assertEqual(_normalize_gender("Mixed"), "Mixed")
        self.assertEqual(_normalize_gender("Combined of 2 runs (first 2 if more than 2)"), "")
        self.assertEqual(_normalize_gender("Fastest of 3 runs"), "")

        # 3. _decode_run_token never leaks "0" display time on "0=0"
        self.assertEqual(_decode_run_token("0=0"), ("", "NOT_STARTED", None))
        self.assertEqual(_decode_run_token("=0"), ("", "NOT_STARTED", None))
        self.assertEqual(_decode_run_token("56.96=56960"), ("56.96", "OK", 56960))

    def test_weather_shortened_one_run_sl_gs_fallback(self) -> None:
        # Archived (!online) SL where Run 2 was cancelled: r2=0=0, tt == r1_disp
        short_sl = (
            "1=0=795000000.0=N=30|clearC|hNR=0|hN=U=WEATHER 1-RUN SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            "hST=11/18/2026 10:00 AM|hE|"
            "b=1|m=ONE, Alpha|t=CAN|fp=3000|r1=48.00=48000|r2=0=0|tt=48.00|"
            "b=2|m=TWO, Beta|t=CAN|fp=3500|r1=48.50=48500|r2=0=0|tt=48.50|"
            "b=3|m=THREE, Gamma|t=CAN|fp=4000|r1=49.00=49000|r2=0=0|tt=49.00|"
            "b=4|m=FOUR, Delta|t=CAN|fp=4500|r1=49.50=49500|r2=0=0|tt=49.50|"
            "b=5|m=FIVE, Epsilon|t=CAN|fp=5000|r1=50.00=50000|r2=0=0|tt=50.00|"
            "b=6|m=SIX, Scratched|t=CAN|fp=5500|r1=DNS=2147483607|r2=0=0|endC|"
        ).encode("iso-8859-1")
        parsed = parse_aj_race_bytes(short_sl, lt_id=990030, bulk_idx=self.bulk)
        self.assertEqual(parsed["num_runs"], 1)
        self.assertEqual(parsed["penalty"]["status"], "OFFICIAL")
        self.assertIsNotNone(parsed["penalty"]["applied_penalty"])
        self.assertEqual(parsed["leader_time_ms"], 48000)
        bib1 = next(r for r in parsed["racers"] if r["bib"] == 1)
        self.assertEqual(bib1["status"], "QLF")
        self.assertEqual(bib1["r2_display"], "")
        bib6 = next(r for r in parsed["racers"] if r["bib"] == 6)
        self.assertEqual(bib6["r2_display"], "")

        # Live in-progress (online=Y) Run 1 SL must remain num_runs=2 and 0=0 never leaks "0"
        live_r1 = short_sl.replace(b"=N=30|", b"=Y=5|").replace(
            b"r1=DNS=2147483607", b"r1=0=0"
        )
        parsed_live = parse_aj_race_bytes(live_r1, lt_id=990031, bulk_idx=self.bulk)
        self.assertEqual(parsed_live["num_runs"], 2)
        bib6_live = next(r for r in parsed_live["racers"] if r["bib"] == 6)
        self.assertEqual(bib6_live["r1_display"], "")
        self.assertEqual(bib6_live["r2_display"], "")

    def test_event_details_date_and_year_safe_codex_and_birth_year_dd_mm_yyyy(self) -> None:
        from api.hub.fis_client import parse_event_details_html

        event_html = """
        <div class="table__body">
          <div class="table-row">
            <a href="results.html?sectorcode=AL&raceid=132172"><span class="status__item status__item_selected">D</span><span class="status__item">P</span><span class="status__item">C</span><span class="status__item">C</span></a>
            <a href="results.html?sectorcode=AL&raceid=132172">20 Nov</a>
            <div>0460 review</div>
            <a href="results.html?sectorcode=AL&raceid=132172">Slalom</a>
            <a href="results.html?sectorcode=AL&raceid=132172">NJR</a>
            <a href="results.html?sectorcode=AL&raceid=132172">M</a>
            <a href="results.html?sectorcode=AL&raceid=132172">Replaces: 22.11.2026</a>
          </div>
          <div class="table-row">
            <a href="results.html?sectorcode=AL&raceid=133183"><span class="status__item">D</span><span class="status__item">P</span><span class="status__item">C</span><span class="status__item">C</span></a>
            <a href="results.html?sectorcode=AL&raceid=133183">19 Nov</a>
            <a href="results.html?sectorcode=AL&raceid=133183">Giant Slalom</a>
            <a href="results.html?sectorcode=AL&raceid=133183">NJR</a>
            <a href="results.html?sectorcode=AL&raceid=133183">W</a>
            <a class="cancelled" href="results.html?sectorcode=AL&raceid=133183">Cancelled</a>
            <a href="results.html?sectorcode=AL&raceid=133183">Replaces: 20.11.2026</a>
          </div>
        </div>
        """.encode("utf-8")

        parsed = parse_event_details_html(event_html, season=2027)
        self.assertEqual(len(parsed), 2)
        r0, r1 = parsed
        self.assertEqual(r0["race_id"], 132172)
        self.assertEqual(r0["race_date"], "2026-11-20")
        self.assertEqual(r0["codex"], "0460")
        self.assertEqual(r0["category"], "NJR")
        self.assertEqual(r0["gender"], "M")
        self.assertEqual(r0["discipline_code"], "SL")
        self.assertTrue(r0["has_data"])
        self.assertFalse(r0["is_cancelled"])

        # Row 2 has NO codex cell and has "Replaces: 20.11.2026" -> codex MUST be None, NOT "2026"!
        self.assertEqual(r1["race_id"], 133183)
        self.assertEqual(r1["race_date"], "2026-11-19")
        self.assertIsNone(r1["codex"])
        self.assertTrue(r1["is_cancelled"])

        # DD-MM-YYYY birthdate parsing in parse_athlete_biography
        bio_html = """
        <html><body>
          <h1 class="athlete-profile__name">JAKOBSEN Kristoffer</h1>
          <div class="athlete-profile__team">Storklintens AK Skalp</div>
          <div class="athlete-profile__country"><span class="country__name-short">SWE</span></div>
          <ul class="profile-info">
            <li id="FIS Code"><span>FIS Code</span><span>502015</span></li>
            <li id="Birthdate"><span>Birthdate</span><span>09-09-1994</span><span>1994</span></li>
            <li id="Status"><span>Status</span><span>Active</span></li>
            <li id="Gender"><span>Gender</span><span>Men</span></li>
          </ul>
          <div id="fis-points-body"></div>
        </body></html>
        """.encode("utf-8")
        bio = parse_athlete_biography(bio_html, None, competitor_id=160443)
        self.assertEqual(bio["profile"]["birth_year"], 1994)
        self.assertTrue(bio["profile"]["active"])

    def test_fis_calendar_status_and_openable_race_resolution(self) -> None:
        import tempfile
        from unittest import mock
        from api.hub.cache import shared_cache
        from api.hub.live_timing import fetch_races_for_date

        # Pick an actual event_id + race_date from bulk_idx to verify zero-network resolution
        sample_bulk_race = next(
            r for r in self.bulk.races_by_id.values() if r.get("event_id") and r.get("race_date")
        )
        bulk_eid = sample_bulk_race["event_id"]
        target_date = sample_bulk_race["race_date"]

        fake_cal_events = [
            {
                "event_id": bulk_eid,
                "date_text": target_date,
                "place": "Bulk Resort",
                "nation": "ARG",
                "category": "FIS",
                "category_code": "FIS",
                "disciplines": "SL",
                "genders": ["M"],
                "has_data": True,
                "is_cancelled": False,
            },
            {
                "event_id": 777001,
                "date_text": target_date,
                "place": "Suomu",
                "nation": "FIN",
                "category": "NJR",
                "category_code": "NJR",
                "disciplines": "SL",
                "genders": ["M", "W"],
                "has_data": True,
                "is_cancelled": False,
            },
            {
                "event_id": 777002,
                "date_text": target_date,
                "place": "Upcoming Venue",
                "nation": "AUT",
                "category": "FIS",
                "category_code": "FIS",
                "disciplines": "GS",
                "genders": ["M"],
                "has_data": False,
                "is_cancelled": False,
            },
            {
                "event_id": 777003,
                "date_text": target_date,
                "place": "Cancelled Venue",
                "nation": "SUI",
                "category": "FIS",
                "category_code": "FIS",
                "disciplines": "SL",
                "genders": ["W"],
                "has_data": False,
                "is_cancelled": True,
            },
        ]

        event_detail_calls: list[int] = []

        def _fake_event_details(event_id: int, **_kw: Any) -> list[dict[str, Any]]:
            event_detail_calls.append(event_id)
            return [
                {
                    "race_id": 888101,
                    "codex": "0460",
                    "discipline": "Slalom",
                    "discipline_code": "SL",
                    "gender": "M",
                    "category": "NJR",
                    "race_date": target_date,
                    "date_text": "20 Nov",
                    "has_data": True,
                    "is_cancelled": False,
                    "summary_text": "",
                },
                {
                    "race_id": 888102,
                    "codex": "0457",
                    "discipline": "Slalom",
                    "discipline_code": "SL",
                    "gender": "M",
                    "category": "NJR",
                    "race_date": "1999-01-01",  # Different day -> excluded!
                    "date_text": "1 Jan",
                    "has_data": True,
                    "is_cancelled": False,
                    "summary_text": "",
                },
            ]

        with tempfile.TemporaryDirectory(prefix="hub_cal_test_") as tdir:
            orig_dir = shared_cache.cache_dir
            shared_cache.cache_dir = Path(tdir)
            shared_cache.clear(clear_disk=True)
            try:
                with mock.patch("api.hub.live_timing.fetch_url_bytes", return_value=b"MS=1000.0~"), mock.patch(
                    "api.hub.live_timing.fetch_calendar_for_date", return_value=(fake_cal_events, True)
                ), mock.patch("api.hub.live_timing.get_bulk_index", return_value=self.bulk), mock.patch(
                    "api.hub.live_timing.fetch_event_details", side_effect=_fake_event_details
                ):
                    res = fetch_races_for_date(target_date, fis_only=False)
            finally:
                shared_cache.clear(clear_disk=True)
                shared_cache.cache_dir = orig_dir

        # Zero network fetch for bulk_eid; only 777001 fetched
        self.assertEqual(event_detail_calls, [777001])

        races = res["races"]
        # ZERO FIS_CALENDAR rows may EVER carry zone_status == "L"
        self.assertFalse(
            any(r["source_type"] == "FIS_CALENDAR" and r["zone_status"] == "L" for r in races)
        )
        # Bulk event resolved openable race row(s)
        bulk_rows = [r for r in races if r["event_id"] == bulk_eid]
        self.assertGreaterEqual(len(bulk_rows), 1)
        self.assertTrue(all(r["fis_race_id"] is not None and r["zone_status"] == "R" for r in bulk_rows))

        # Event-details resolved ONLY matching date (888101, not 888102)
        suomu_rows = [r for r in races if r["event_id"] == 777001]
        self.assertEqual(len(suomu_rows), 1)
        self.assertEqual(suomu_rows[0]["fis_race_id"], 888101)
        self.assertEqual(suomu_rows[0]["fis_codex"], "0460")
        self.assertEqual(suomu_rows[0]["discipline_code"], "SL")
        self.assertEqual(suomu_rows[0]["gender"], "M")
        self.assertEqual(suomu_rows[0]["zone_status"], "R")

        # Upcoming -> 'S', Cancelled -> 'X' with message 'Cancelled'
        up_row = next(r for r in races if r["event_id"] == 777002)
        self.assertEqual(up_row["zone_status"], "S")
        self.assertEqual(up_row["message"], "")

        can_row = next(r for r in races if r["event_id"] == 777003)
        self.assertEqual(can_row["zone_status"], "X")
        self.assertEqual(can_row["message"], "Cancelled")

    def test_cache_eviction_and_bulk_index_concurrent_locking(self) -> None:
        from concurrent.futures import ThreadPoolExecutor
        import gc
        import tempfile
        from unittest import mock
        from api.hub.cache import TTLCache, shared_cache
        from api.hub.fis_client import get_bulk_index

        # 1. Bounded _mem eviction & weakref _key_locks reclamation
        with tempfile.TemporaryDirectory(prefix="hub_evict_") as tdir:
            c = TTLCache(cache_dir=tdir, max_mem_entries=20)
            for i in range(45):
                c.set_mem(f"k{i}", i, ttl_seconds=60)
            self.assertLessEqual(len(c._mem), 20)

            for i in range(25):
                with c.lock_for(f"lk_{i}"):
                    pass
            gc.collect()
            self.assertEqual(len(c._key_locks), 0)

        # 2. Concurrent cold-start get_bulk_index downloads the FIS list ONLY ONCE
        zip_bytes = (FIXTURES / "ALFP2027F.zip").read_bytes()
        call_count = 0

        def _slow_download(*_a: Any, **_kw: Any) -> Any:
            nonlocal call_count
            call_count += 1
            time.sleep(0.05)
            return zip_bytes, parse_alfp_zip_bytes(zip_bytes, source="remote_zip")

        with tempfile.TemporaryDirectory(prefix="hub_bulk_lock_") as tdir:
            orig_dir = shared_cache.cache_dir
            shared_cache.cache_dir = Path(tdir)
            shared_cache.clear(clear_disk=True)
            try:
                with mock.patch("api.hub.fis_client.download_current_fis_list", side_effect=_slow_download):
                    with ThreadPoolExecutor(max_workers=4) as ex:
                        results = list(ex.map(lambda _: get_bulk_index(allow_network=True), range(4)))
                self.assertEqual(call_count, 1)
                self.assertTrue(all(r.header["list_id"] == 472 for r in results))
            finally:
                shared_cache.clear(clear_disk=True)
                shared_cache.cache_dir = orig_dir

    def test_active_day_live_run2_not_started_or_in_progress_never_drops_to_results(self) -> None:
        import tempfile
        from unittest import mock
        from api.hub.cache import shared_cache
        from api.hub.live_timing import _probe_aj_race_zone_status, fetch_races_for_date

        today = dt.date.today()
        yesterday = today - dt.timedelta(days=1)
        today_iso = today.isoformat()
        today_us = f"{today.month}/{today.day}/{today.year}"

        # 1. UTC rollover: yesterday (today - 1 day) is still eligible for LIVE in parse_daily_races
        yest_stream = (
            f"MS=1000.0~hMS=950.0|hFCODE=9990|hN=U=EVENING WEST COAST SL|hT=Slalom=Men|hC=CAN=BC|hR=Whistler|"
            f"hST={yesterday.month}/{yesterday.day}/{yesterday.year} 4:30 PM|hID=600001|hE|hZ=R|~"
        ).encode("utf-8")
        _, yest_races = parse_daily_races(yest_stream, date_str=yesterday.isoformat(), today=today)
        self.assertEqual(yest_races[0]["zone_status"], "L")

        # 2. Active-day fetch_races_for_date probes U/C races marked hZ=R (with MS - hMS > 180s)
        daily_stream = (
            "MS=5000.0~"
            # 600101: Run 1 done, Run 2 NOT started yet, only Run 1 Results + Run 2 Start List PDFs
            f"hMS=1000.0|hFCODE=9990|hN=U=INTERMISSION GS|hT=Giant Slalom=Men|hC=CAN=QC|hR=MSA|hST={today_us} 9:30 AM|"
            "hID=600101|hP=pdf=Run 1 Results|hP=pdf=Run 2 Start List|hE|hZ=R|~"
            # 600102: Run 2 in progress (not done yet), brief hold > 180s
            f"hMS=4500.0|hFCODE=9990|hN=U=RUN2 IN PROGRESS SL|hT=Slalom=Women|hC=CAN=QC|hR=MSA|hST={today_us} 10:00 AM|"
            "hID=600102|hE|hZ=R|~"
            # 600103: Run 1 not started yet (start list only)
            f"hMS=1000.0|hFCODE=9990|hN=U=START LIST ONLY SL|hT=Slalom=Men|hC=USA=VT|hR=Stowe|hST={today_us} 11:00 AM|"
            "hID=600103|hE|hZ=R|~"
            # 600104: Genuinely finished 2-run race (no PDFs yet, all Run 2 complete)
            f"hMS=1000.0|hFCODE=9990|hN=U=FINISHED GS|hT=Giant Slalom=Women|hC=CAN=AB|hR=Nakiska|hST={today_us} 8:30 AM|"
            "hID=600104|hE|hZ=R|~"
            # 600105: Already has final Race Results PDF -> never probed, stays 'R'
            f"hMS=1000.0|hFCODE=9990|hN=U=FINAL PDF SL|hT=Slalom=Men|hC=CAN=BC|hR=Panorama|hST={today_us} 8:00 AM|"
            "hID=600105|hP=pdf=Race Results|hE|hZ=R|~"
        ).encode("utf-8")

        aj_600101_intermission = (
            f"1=0=5000.0=N=30|clearC|hNR=0|hFCODE=9990|hN=U=INTERMISSION GS|hT=Giant Slalom=Men|hC=CAN=QC|hR=MSA|"
            f"hST={today_us} 9:30 AM|hE|"
            "b=1|m=ONE, Fast|t=CAN|fp=2500|r1=52.10=52100|r2=0=0|tt=52.10|"
            "b=2|m=TWO, Mid|t=CAN|fp=3000|r1=52.80=52800|r2=0=0|tt=52.80|endC|"
        ).encode("iso-8859-1")

        aj_600102_run2_partial = (
            f"1=0=5000.0=N=30|clearC|hNR=0|hFCODE=9990|hN=U=RUN2 IN PROGRESS SL|hT=Slalom=Women|hC=CAN=QC|hR=MSA|"
            f"hST={today_us} 10:00 AM|hE|"
            "b=1|m=LEADER, RunOne|t=CAN|fp=2000|r1=48.00=48000|r2=0=0|"
            "b=2|m=SECOND, Done|t=CAN|fp=2500|r1=49.00=49000|r2=48.50=48500|tt=1:37.50|endC|"
        ).encode("iso-8859-1")

        aj_600103_startlist = (
            f"1=0=5000.0=N=30|clearC|hNR=0|hFCODE=9990|hN=U=START LIST ONLY SL|hT=Slalom=Men|hC=USA=VT|hR=Stowe|"
            f"hST={today_us} 11:00 AM|hE|"
            "b=1|m=WAIT, One|t=USA|fp=2500|r1=0=0|r2=0=0|"
            "b=2|m=WAIT, Two|t=USA|fp=3000|r1=0=0|r2=0=0|endC|"
        ).encode("iso-8859-1")

        aj_600104_finished = (
            f"1=0=5000.0=N=30|clearC|hNR=0|hFCODE=9990|hN=U=FINISHED GS|hT=Giant Slalom=Women|hC=CAN=AB|hR=Nakiska|"
            f"hST={today_us} 8:30 AM|hE|"
            "b=1|m=WIN, One|t=CAN|fp=2500|r1=50.00=50000|r2=50.10=50100|tt=1:40.10|"
            "b=2|m=TWO, Done|t=CAN|fp=3000|r1=50.50=50500|r2=DNF=2147483617|endC|"
        ).encode("iso-8859-1")

        probed_ids: list[str] = []

        def _router(url: str, **_kw: Any) -> bytes:
            if "dailyRaces" in url:
                return daily_stream
            if "r=600101" in url:
                probed_ids.append("600101")
                return aj_600101_intermission
            if "r=600102" in url:
                probed_ids.append("600102")
                return aj_600102_run2_partial
            if "r=600103" in url:
                probed_ids.append("600103")
                return aj_600103_startlist
            if "r=600104" in url:
                probed_ids.append("600104")
                return aj_600104_finished
            if "r=600105" in url:
                probed_ids.append("600105")
                return aj_600104_finished
            raise NotFoundError(f"Unmocked URL: {url}")

        with tempfile.TemporaryDirectory(prefix="hub_live_probe_") as tdir:
            orig_dir = shared_cache.cache_dir
            shared_cache.cache_dir = Path(tdir)
            shared_cache.clear(clear_disk=True)
            try:
                with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_router), mock.patch(
                    "api.hub.live_timing.fetch_calendar_for_date", return_value=([], True)
                ), mock.patch("api.hub.live_timing.get_bulk_index", return_value=self.bulk):
                    res = fetch_races_for_date(today_iso, fis_only=False, today=today)

                by_id = {r["lt_id"]: r for r in res["races"]}
                self.assertEqual(by_id[600101]["zone_status"], "L")
                self.assertEqual(by_id[600102]["zone_status"], "L")
                self.assertEqual(by_id[600103]["zone_status"], "C")
                self.assertEqual(by_id[600104]["zone_status"], "R")
                self.assertEqual(by_id[600105]["zone_status"], "R")
                # Race 600105 already had Race Results PDF so it should not be probed
                self.assertNotIn("600105", probed_ids)
            finally:
                shared_cache.clear(clear_disk=True)
                shared_cache.cache_dir = orig_dir

        # 3. Completed top-30 cut (all top-30 finished R2, bibs 31-35 r2=0=0, online=N) -> 'R'
        top30_blocks = [
            f"b={i}|m=TOP{i}, Skier|t=CAN|r1={50 + i * 0.1:.2f}={50000 + i * 100}|r2=50.00=50000|"
            for i in range(1, 31)
        ] + [
            f"b={i}|m=CUT{i}, Skier|t=CAN|r1={60 + i * 0.1:.2f}={60000 + i * 100}|r2=0=0|"
            for i in range(31, 36)
        ]
        top30_cut_stream = (
            f"1=0=5000.0=N=30|clearC|hNR=0|hFCODE=9990|hN=U=WC TOP30 SL|hT=Slalom=Men|hC=AUT=|hR=Kitz|hST={today_us} 10:00 AM|hE|"
            + "".join(top30_blocks)
            + "endC|"
        ).encode("iso-8859-1")
        self.assertEqual(_probe_aj_race_zone_status(top30_cut_stream), "R")

        # 4. Same-day 2-run race between Run 1 & Run 2 in parse_aj_race_bytes (online=N, tt==r1)
        #    MUST remain num_runs=2, RUN1_FINISHED, PROVISIONAL (NOT collapsed to 1-run OFFICIAL)
        parsed_intermission = parse_aj_race_bytes(
            aj_600101_intermission, lt_id=600101, bulk_idx=self.bulk
        )
        self.assertEqual(parsed_intermission["num_runs"], 2)
        self.assertEqual(parsed_intermission["penalty"]["status"], "PROVISIONAL")
        self.assertTrue(
            all(r["status"] == "RUN1_FINISHED" for r in parsed_intermission["racers"])
        )

    def test_on_course_staleness_concurrency_cap_offline_and_baseline_drift(self) -> None:
        import tempfile
        from unittest import mock
        from api.hub.cache import shared_cache
        from api.hub.live_timing import fetch_live_race

        # 1. Stale On-Course entries expire on Run 1 (NO_TIME, still in Sum B) and Run 2 (RUN1_FINISHED),
        #    while active entries remain ON_COURSE and excess concurrent entries are trimmed to newest 3 (SL).
        stream = (
            "1=0=1200.0=Y=5|clearC|hNR=0|hN=U=LIVE STALE SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
            "hST=11/15/2026 10:00 AM|hHT=0|hE|"
            # 3 finished skiers establish median R1=50s, R2=50s -> max_active_ms = 75s
            "b=1|m=FIN, One|t=CAN|ms=1100.0|fp=2500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            "b=2|m=FIN, Two|t=CAN|ms=1120.0|fp=3000|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            "b=3|m=FIN, Three|t=CAN|ms=1140.0|fp=3500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            # Stale Run 1 On-Course (started 300s ago) -> expires to NO_TIME, still counted as Run 1 starter
            "b=4|m=STALE, RunOne|t=CAN|ms=900.0|fp=1500|r1=On Course=2147483500|r2=0=0|"
            # Stale Run 2 On-Course (started 150s ago) -> expires to RUN1_FINISHED
            "b=5|m=STALE, RunTwo|t=CAN|ms=1050.0|fp=2000|r1=50.00=50000|r2=On Course=2147483500|"
            # 4 recent Run 2 On-Course skiers (elapsed 5s, 20s, 35s, 55s) -> SL cap keeps newest 3 (bibs 9, 8, 7), expires oldest (bib 6)
            "b=6|m=OLDEST, Fourth|t=CAN|ms=1142.0|fp=2600|r1=50.00=50000|r2=On Course=2147483500|"
            "b=7|m=ACTIVE, Third|t=CAN|ms=1162.0|fp=2700|r1=50.00=50000|r2=On Course=2147483500|"
            "b=8|m=ACTIVE, Second|t=CAN|ms=1177.0|fp=2800|r1=50.00=50000|r2=On Course=2147483500|"
            "b=9|m=ACTIVE, Newest|t=CAN|ms=1192.0|fp=2900|r1=50.00=50000|r2=On Course=2147483500|endC|"
        ).encode("iso-8859-1")

        parsed = parse_aj_race_bytes(stream, lt_id=990040, bulk_idx=self.bulk)
        by_bib = {r["bib"]: r for r in parsed["racers"]}
        active_oc = [r for r in parsed["racers"] if r["is_on_course"]]

        self.assertEqual([r["bib"] for r in active_oc], [9, 8, 7])
        self.assertFalse(by_bib[4]["is_on_course"])
        self.assertEqual(by_bib[4]["status"], "NO_TIME")
        self.assertEqual(by_bib[4]["r1_display"], "")
        self.assertIsNone(by_bib[4]["elapsed_live_ms"])
        # Bib 4 started Run 1 (15.00 pts) -> still included in Sum B starters!
        self.assertTrue(any(e["bib"] == 4 for e in parsed["penalty"]["b_pool"]))

        self.assertFalse(by_bib[5]["is_on_course"])
        self.assertEqual(by_bib[5]["status"], "RUN1_FINISHED")
        self.assertEqual(by_bib[5]["r2_display"], "")
        self.assertIsNone(by_bib[5]["elapsed_live_ms"])

        self.assertFalse(by_bib[6]["is_on_course"])
        self.assertEqual(by_bib[6]["status"], "RUN1_FINISHED")
        self.assertEqual(by_bib[6]["r2_display"], "")

        # 2. Offline race (=N=30) never leaves any racer marked is_on_course
        offline_stream = stream.replace(b"=Y=5|", b"=N=30|")
        parsed_off = parse_aj_race_bytes(offline_stream, lt_id=990041, bulk_idx=self.bulk)
        self.assertEqual([r for r in parsed_off["racers"] if r["is_on_course"]], [])

        # 3. Serverless baseline drift (effective_m > baseline_stamp + 5.0) triggers full m=0 resync
        with tempfile.TemporaryDirectory(prefix="hub_drift_cache_") as tdir:
            orig_dir = shared_cache.cache_dir
            shared_cache.cache_dir = Path(tdir)
            shared_cache.clear(clear_disk=True)
            try:
                seen_urls: list[str] = []
                base_t0 = (
                    b"1=0=1000.0=Y=5|clearC|hNR=0|hFCODE=9990|hN=U=DRIFT SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
                    b"hST=11/15/2026 10:00 AM|hE|"
                    b"b=1|m=ONE, A|t=CAN|ms=995.0|fp=2500|r1=On Course=2147483500|r2=0=0|endC|"
                )
                full_t20 = (
                    b"1=0=1020.0=Y=5|clearC|hNR=0|hFCODE=9990|hN=U=DRIFT SL|hT=Slalom=Men|hC=CAN=QC|hR=MSA|"
                    b"hST=11/15/2026 10:00 AM|hE|"
                    b"b=1|m=ONE, A|t=CAN|ms=1010.0|fp=2500|r1=50.00=50000|r2=0=0|"
                    b"b=2|m=TWO, B|t=CAN|ms=1018.0|fp=3000|r1=On Course=2147483500|r2=0=0|endC|"
                )
                call_num = 0

                def _drift_router(url: str, **_kw: Any) -> bytes:
                    nonlocal call_num
                    if "dailyRaces" in url:
                        return b""
                    seen_urls.append(url)
                    call_num += 1
                    if call_num == 1:
                        return base_t0
                    if "m=0.0" in url:
                        return full_t20
                    raise AssertionError(f"Expected drifted delta to fall back to m=0.0, got {url}")

                with mock.patch("api.hub.live_timing.fetch_url_bytes", side_effect=_drift_router), mock.patch(
                    "api.hub.live_timing.get_bulk_index", return_value=self.bulk
                ):
                    r0 = fetch_live_race(lt_id=990042, m=0.0)
                    self.assertEqual([r["bib"] for r in r0["racers"] if r["is_on_course"]], [1])

                    # Client arrives with m=1015.0 (from another serverless container), > 5s ahead of local baseline 1000.0
                    r1 = fetch_live_race(lt_id=990042, m=1015.0)
                    self.assertEqual([r["bib"] for r in r1["racers"] if r["is_on_course"]], [2])
                    bib1 = next(r for r in r1["racers"] if r["bib"] == 1)
                    self.assertFalse(bib1["is_on_course"])
                    self.assertEqual(bib1["status"], "RUN1_FINISHED")
                    self.assertEqual(len(seen_urls), 2)
                    self.assertIn("m=0.0", seen_urls[-1])
            finally:
                shared_cache.clear(clear_disk=True)
                shared_cache.cache_dir = orig_dir

    def test_world_cup_and_entry_league_html_category_and_venue_matching(self) -> None:
        from decimal import Decimal
        from api.hub.live_timing import _venue_matches

        # 1. ALFP2027F.zip preserves Maxfispoints=0 for WC, OWG, WSC (no falsy-Decimal fallback to 999)
        for cat in ("WC", "OWG", "WSC"):
            self.assertEqual(self.bulk.categories[cat]["min"], Decimal("0"), cat)
            self.assertEqual(self.bulk.categories[cat]["max"], Decimal("0"), cat)
            self.assertEqual(self.bulk.categories[cat]["level"], 0, cat)

        # 2. World Cup results.html NOT in AL2027rac.csv ("Audi FIS Ski World Cup") -> WC (0.00 min, 0 adder, 0.00 applied)
        wc_html = (FIXTURES / "results_132230.html").read_bytes().replace(
            b"Alpine Skiing FIS", b"Audi FIS Ski World Cup"
        )
        wc_parsed = parse_results_html(
            wc_html,
            race_id=9991705,  # Not in AL2027rac.csv
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_132230.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        self.assertEqual(wc_parsed["category"], "WC")
        self.assertEqual(wc_parsed["penalty_audit"]["adder"], 0.0)
        self.assertEqual(wc_parsed["penalty_audit"]["category_min"], 0.0)
        self.assertEqual(wc_parsed["penalty_audit"]["category_max"], 0.0)
        self.assertEqual(wc_parsed["penalty_audit"]["applied_penalty"], 0.0)

        # 3. Entry League FIS results.html NOT in AL2027rac.csv -> ENL (60.00 min, +8 adder)
        enl_parsed = parse_results_html(
            (FIXTURES / "results_135605.html").read_bytes(),
            race_id=9995605,  # Not in AL2027rac.csv
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_135605.html").read_bytes()),
            bulk_idx=self.bulk,
        )
        self.assertEqual(enl_parsed["category"], "ENL")
        self.assertEqual(enl_parsed["penalty_audit"]["category_min"], 60.0)
        self.assertEqual(enl_parsed["penalty_audit"]["adder"], 8.0)

        # 4. Multi-category event override via event_race_category
        multi_parsed = parse_results_html(
            (FIXTURES / "results_132230.html").read_bytes(),
            race_id=9992230,
            pre_race_map=parse_listbyfispoints_html((FIXTURES / "listbyfp_132230.html").read_bytes()),
            bulk_idx=self.bulk,
            event_race_category="ENL",
        )
        self.assertEqual(multi_parsed["category"], "ENL")
        self.assertEqual(multi_parsed["penalty_audit"]["category_min"], 60.0)
        self.assertEqual(multi_parsed["penalty_audit"]["applied_penalty"], 60.0)

        # 5. Live-timing stream category inference for NORAM CUP and WORLD CUP
        base_fields = (
            "b=1|m=ONE, A|t=USA|fp=500|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|"
            "b=2|m=TWO, B|t=USA|fp=600|r1=50.20=50200|r2=50.20=50200|tt=1:40.40|"
            "b=3|m=THREE, C|t=USA|fp=700|r1=50.40=50400|r2=50.40=50400|tt=1:40.80|"
            "b=4|m=FOUR, D|t=USA|fp=800|r1=50.60=50600|r2=50.60=50600|tt=1:41.20|"
            "b=5|m=FIVE, E|t=USA|fp=900|r1=50.80=50800|r2=50.80=50800|tt=1:41.60|endC|"
        )
        noram_stream = (
            "1=0=794867000.0=N=30|clearC|hNR=0|hN=U=ALPINE SKIING NORAM CUP|hT=Giant Slalom=Men|"
            "hC=USA=CO|hR=COPPER MOUNTAIN|hST=12/6/2026 10:00 AM|hE|" + base_fields
        ).encode("iso-8859-1")
        noram_out = parse_aj_race_bytes(noram_stream, lt_id=990051, bulk_idx=self.bulk)
        self.assertEqual(noram_out["race"]["category"], "NAC")
        self.assertEqual(noram_out["race"]["adder"], 0.0)
        self.assertEqual(noram_out["penalty"]["category_min"], 15.0)
        self.assertEqual(noram_out["penalty"]["applied_penalty"], 15.0)

        wc_stream = (
            "1=0=794867000.0=N=30|clearC|hNR=0|hN=U=AUDI FIS SKI WORLD CUP|hT=Giant Slalom=Men|"
            "hC=USA=CO|hR=BEAVER CREEK|hST=12/6/2026 10:00 AM|hE|" + base_fields
        ).encode("iso-8859-1")
        wc_out = parse_aj_race_bytes(wc_stream, lt_id=990052, bulk_idx=self.bulk)
        self.assertEqual(wc_out["race"]["category"], "WC")
        self.assertEqual(wc_out["race"]["adder"], 0.0)
        self.assertEqual(wc_out["penalty"]["category_min"], 0.0)
        self.assertEqual(wc_out["penalty"]["category_max"], 0.0)
        self.assertEqual(wc_out["penalty"]["applied_penalty"], 0.0)

        # 6. Venue matching must never false-match on generic words like "Mountain"
        self.assertFalse(_venue_matches("COPPER MOUNTAIN", "ALPINE SKIING NORAM CUP", "Burke Mountain"))
        self.assertFalse(_venue_matches("Mammoth Mountain", "FW MASTERS OPENER", "Burke Mountain"))
        self.assertTrue(_venue_matches("Mt Norquay, Banff", "MT NORQUAY FIS", "Mount Norquay"))
        self.assertTrue(_venue_matches("SKIBEC", "MSA SUPER SERIE", "Mont Sainte-Anne"))
        self.assertTrue(_venue_matches("Beaver Creek", "Birds of Prey", "Beaver Creek"))

    def test_backtick_apostrophe_normalization_across_races(self) -> None:
        from api.hub.live_timing import clean_lt_text

        self.assertEqual(clean_lt_text("MT NORQUAY`S FIS SL"), "MT NORQUAY'S FIS SL")
        self.assertEqual(clean_lt_text("MEN`S & WOMEN`S GS"), "MEN'S & WOMEN'S GS")

        stream = (
            "1=0=794867000.0=N=30|clearC|hNR=0|hN=U=MT NORQUAY`S SPRING FIS SL|"
            "hT=Slalom=Women|hC=CAN=AB|hR=MT NORQUAY`S RESORT|hST=4/11/2026 9:30 AM|hE|"
            "b=1|m=O`CONNOR, Marie-Pier|t=CAN|c=SQA-W|r1=42.10=42100|r2=42.71=42710|tt=1:24.81|endC|"
        ).encode("iso-8859-1")
        parsed = parse_aj_race_bytes(stream, lt_id=990060, bulk_idx=self.bulk)
        self.assertEqual(parsed["race"]["name"], "MT NORQUAY'S SPRING FIS SL")
        self.assertEqual(parsed["race"]["resort"], "MT NORQUAY'S RESORT")
        self.assertEqual(parsed["racers"][0]["name"], "O'CONNOR, Marie-Pier")


if __name__ == "__main__":
    unittest.main()

