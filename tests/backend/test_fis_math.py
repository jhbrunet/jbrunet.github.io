"""Unit tests for exact Decimal FIS 2025/26 & 2026/27 math engine."""

from decimal import Decimal
import unittest

from api.hub.fis_math import (
    calculate_penalty,
    calculate_target_time,
    compute_race_points,
    format_ms,
    get_category_params,
    get_discipline_params,
    parse_time_to_ms,
    round_half_up,
    simulate_next_list,
)


class TestFisMathEngine(unittest.TestCase):
    def test_round_half_up_boundaries(self) -> None:
        self.assertEqual(round_half_up(Decimal("24.245")), Decimal("24.25"))
        self.assertEqual(round_half_up(Decimal("13.655")), Decimal("13.66"))
        self.assertEqual(round_half_up(Decimal("13.654")), Decimal("13.65"))
        self.assertEqual(round_half_up(Decimal("24.2449")), Decimal("24.24"))

    def test_discipline_constants_and_2027_adders(self) -> None:
        expected = {
            "SL": (730, Decimal("165.00")),
            "GS": (1010, Decimal("220.00")),
            "SG": (1190, Decimal("270.00")),
            "DH": (1250, Decimal("330.00")),
            "AC": (1360, Decimal("270.00")),
        }
        for disc, (f_val, max_pts) in expected.items():
            p = get_discipline_params(disc, "M")
            self.assertEqual(p["f_value"], f_val)
            self.assertEqual(p["max_points"], max_pts)

        # Level 0-1 -> Adder 0; Level 2-4 -> Adder +8 in Season >= 2027
        for cat in ("OWG", "WC", "WSC", "NAC", "SAC", "EC", "WJC"):
            c27 = get_category_params(cat, season=2027)
            self.assertEqual(c27["adder"], Decimal("0.00"), cat)
        for cat in ("NC", "FIS", "NJR", "NJC", "CIT", "CITWC", "CHL", "CHI", "ENL"):
            c27 = get_category_params(cat, season=2027)
            self.assertEqual(c27["adder"], Decimal("8.00"), cat)
            c26 = get_category_params(cat, season=2026)
            self.assertEqual(c26["adder"], Decimal("0.00"), cat)

    def test_time_parsing_and_formatting(self) -> None:
        self.assertEqual(parse_time_to_ms("1:50.63"), 110630)
        self.assertEqual(parse_time_to_ms("56.96"), 56960)
        self.assertEqual(parse_time_to_ms("1:22.1"), 82100)
        self.assertEqual(format_ms(110630), "1:50.63")
        self.assertEqual(format_ms(56960), "56.96")
        self.assertEqual(format_ms(1160, signed=True), "+1.16")

    def test_race_points_julian_msa_309223(self) -> None:
        rp = compute_race_points(tx_ms=110630, to_ms=109470, f_value=1010)
        self.assertEqual(rp, Decimal("10.70"))

    def test_target_time_and_run2_needed_msa_309223(self) -> None:
        res = calculate_target_time(
            discipline="GS",
            leader_time_ms=109470,
            penalty=24.25,
            target_fis_points=34.95,
            run1_ms=56960,
        )
        self.assertTrue(res["achievable"])
        self.assertEqual(res["target_race_points"], 10.70)
        self.assertEqual(res["target_time_ms"], 110630)
        self.assertEqual(res["target_time_display"], "1:50.63")
        self.assertEqual(res["diff_behind_leader_ms"], 1160)
        self.assertEqual(res["diff_behind_leader_display"], "+1.16")
        self.assertEqual(res["run2_needed_ms"], 53670)
        self.assertEqual(res["run2_needed_display"], "53.67")

        # Unachievable target (< penalty) sets target time fields to None
        res_unach = calculate_target_time(
            discipline="GS",
            leader_time_ms=109470,
            penalty=24.25,
            target_fis_points=18.00,
            run1_ms=56960,
        )
        self.assertFalse(res_unach["achievable"])
        self.assertEqual(res_unach["target_race_points"], 0.0)
        self.assertIsNone(res_unach["target_time_ms"])
        self.assertIsNone(res_unach["target_time_seconds"])
        self.assertIsNone(res_unach["target_time_display"])
        self.assertIsNone(res_unach["diff_behind_leader_ms"])
        self.assertIsNone(res_unach["diff_behind_leader_display"])
        self.assertIsNone(res_unach["run2_needed_ms"])
        self.assertIsNone(res_unach["run2_needed_seconds"])
        self.assertIsNone(res_unach["run2_needed_display"])

    def test_next_list_simulator_without_base_points(self) -> None:
        # First FIS season: average of the results so far, +20% / +44% for missing ones.
        # Values from FIS list 26 (2026/27): [94.38, 108.05] -> 121.46, [236.24] -> 340.19
        two = simulate_next_list(discipline="SL", season=2027, results=[94.38, 108.05])
        self.assertEqual((two["counting_slots"], two["multiplier"], two["penalty_flag"]), (3, 1.2, "^"))
        self.assertEqual(two["simulated_points"], 121.46)
        self.assertFalse(two["base_points_held"])

        one = simulate_next_list(discipline="SL", season=2027, results=[236.24])
        self.assertEqual((one["multiplier"], one["penalty_flag"]), (1.44, "+"))
        self.assertEqual(one["simulated_points"], 340.19)

        # Points already on the list are not base points in a first season
        first = simulate_next_list(
            discipline="GS", season=2027, results=[42.95, 54.35], current_list_points=60.00, has_base_points=False
        )
        self.assertEqual(first["simulated_points"], 58.38)
        self.assertEqual(first["delta_vs_current"], -1.62)

        # Speed counts two results: [133.04] -> 159.65
        sg_one = simulate_next_list(discipline="SG", season=2027, results=[133.04])
        self.assertEqual((sg_one["counting_slots"], sg_one["multiplier"], sg_one["penalty_flag"]), (2, 1.2, "+"))
        self.assertEqual(sg_one["simulated_points"], 159.65)
        sg_full = simulate_next_list(discipline="SG", season=2027, results=[10.77, 26.16, 40.00])
        self.assertEqual((sg_full["simulated_points"], sg_full["penalty_flag"]), (18.47, ""))

        # Season 2026 used Best-2 even for SL/GS
        sim_gs26 = simulate_next_list(discipline="GS", season=2026, results=[34.95, 46.35])
        self.assertEqual(sim_gs26["counting_slots"], 2)
        self.assertEqual(sim_gs26["simulated_points"], 40.65)

    def test_next_list_simulator_keeps_base_points(self) -> None:
        # Art. 4.2.2.1 and 4.2.2.3: base points stay until the results are all in and better
        def points(results: list, disc: str = "GS", current: float = 58.38) -> tuple:
            out = simulate_next_list(
                discipline=disc, season=2027, results=results, current_list_points=current
            )
            return out["simulated_points"], out["base_points_held"], out["delta_vs_current"]

        self.assertEqual(points([]), (58.38, True, 0.0))
        self.assertEqual(points([40.0]), (58.38, True, 0.0))
        self.assertEqual(points([40.0, 42.0]), (58.38, True, 0.0))
        self.assertEqual(points([40.0, 42.0, 44.0]), (42.0, False, -16.38))
        self.assertEqual(points([60.0, 62.0, 64.0]), (58.38, True, 0.0))
        self.assertEqual(points([40.0], disc="SG"), (58.38, True, 0.0))
        self.assertEqual(points([40.0, 42.0], disc="SG"), (41.0, False, -17.38))
        # Real rows from list 26: base points kept with 1, 2 and 3 results
        self.assertEqual(points([7.38], "SL", 6.9)[0], 6.9)
        self.assertEqual(points([235.58, 248.24], "SL", 301.88)[0], 301.88)
        self.assertEqual(points([10.04, 17.57, 26.54], "SL", 14.42)[0], 14.42)

        # Explicit base points win over the current list points
        out = simulate_next_list(
            discipline="GS", season=2027, results=[40.0], current_list_points=50.0, base_list_points=55.0
        )
        self.assertEqual((out["simulated_points"], out["penalty_flag"]), (55.0, "*"))

    def test_art_446_tie_break_on_fifth_slot(self) -> None:
        # Finishers 5 and 6 tie on list_points (50.00); Art. 4.4.6 selects higher race_points
        competitors = [
            {"bib": 1, "name": "Leader", "list_points": 20.00, "total_ms": 60000, "status": "QLF"},
            {"bib": 2, "name": "Second", "list_points": 25.00, "total_ms": 60500, "status": "QLF"},
            {"bib": 3, "name": "Third", "list_points": 30.00, "total_ms": 61000, "status": "QLF"},
            {"bib": 4, "name": "Fourth", "list_points": 35.00, "total_ms": 61500, "status": "QLF"},
            {"bib": 5, "name": "TieLowRP", "list_points": 50.00, "total_ms": 62000, "status": "QLF"},
            {"bib": 6, "name": "TieHighRP", "list_points": 50.00, "total_ms": 63500, "status": "QLF"},
        ]
        out = calculate_penalty("SL", "M", "FIS", 2027, competitors)
        a_names = [e["name"] for e in out["penalty"]["a_pool"]]
        self.assertIn("TieHighRP", a_names)
        self.assertNotIn("TieLowRP", a_names)

    def test_insufficient_finishers_final_vs_live(self) -> None:
        two_finishers = [
            {"bib": 1, "name": "A", "list_points": 20.00, "total_ms": 60000, "status": "QLF"},
            {"bib": 2, "name": "B", "list_points": 30.00, "total_ms": 61000, "status": "QLF"},
            {"bib": 3, "name": "C", "list_points": 40.00, "status": "NOT_STARTED"},
        ]
        final = calculate_penalty("SL", "M", "FIS", 2027, two_finishers, is_live_in_progress=False)
        self.assertEqual(final["penalty"]["status"], "INSUFFICIENT_FINISHERS")
        self.assertIsNone(final["penalty"]["applied_penalty"])

        live = calculate_penalty("SL", "M", "FIS", 2027, two_finishers, is_live_in_progress=True)
        self.assertEqual(live["penalty"]["status"], "PROVISIONAL")
        self.assertIsNotNone(live["penalty"]["provisional_calc"])
        self.assertIsNone(live["penalty"]["applied_penalty"])

    def test_double_max_floor_across_disciplines_and_over_max_points(self) -> None:
        # 135653 rule: 440.43 > 165 STILL counts as FIS-point-holder (2 holders total -> <3 triggers 330.00)
        comps = [
            {"bib": 1, "name": "F1", "list_points": 92.66, "total_ms": 60000, "status": "QLF"},
            {"bib": 2, "name": "NoPts", "list_points": None, "total_ms": 62000, "status": "QLF"},
            {"bib": 3, "name": "OverMax", "list_points": 440.43, "total_ms": 64000, "status": "QLF"},
            {"bib": 4, "name": "ZeroPts", "list_points": 0.0, "status": "DNF1"},
            {"bib": 5, "name": "S1", "list_points": 110.00, "status": "DNF1"},
        ]
        out = calculate_penalty("SL", "W", "ENL", 2027, comps)
        self.assertEqual(out["penalty"]["fis_finishers_top10_count"], 2)
        self.assertTrue(out["penalty"]["double_max_triggered"])
        self.assertEqual(out["penalty"]["applied_penalty"], 330.00)

        # GS double-max -> 440.00; DH -> 660.00; SG/AC -> 540.00
        for disc, dmax in (("GS", 440.0), ("SG", 540.0), ("DH", 660.0), ("AC", 540.0)):
            res = calculate_penalty(disc, "M", "FIS", 2027, comps)
            self.assertEqual(res["penalty"]["applied_penalty"], dmax)
            self.assertTrue(res["penalty"]["double_max_triggered"])

    def test_normalize_discipline_super_combined_and_variants(self) -> None:
        from api.hub.fis_math import normalize_discipline

        self.assertEqual(normalize_discipline("Super Combined"), "AC")
        self.assertEqual(normalize_discipline("Super Kombination"), "AC")
        self.assertEqual(normalize_discipline("Alpine Combined"), "AC")
        self.assertEqual(normalize_discipline("SC"), "AC")
        self.assertEqual(normalize_discipline("Super G"), "SG")
        self.assertEqual(normalize_discipline("Super-G"), "SG")
        self.assertEqual(get_discipline_params("Super Combined", "M")["f_value"], 1360)

    def test_double_max_not_falsely_triggered_when_3_over_max_fis_holders_in_top10(self) -> None:
        # 3 FIS-point holders with list_points > max_points (165 SL) finish 1st-3rd (low race pts),
        # while 5 unranked skiers (list_points=None, also capped to 165) finish 4th-8th (higher race pts).
        # Art. 4.4.6 picks the 5 unranked skiers into a_pool (fis_in_a_count == 0),
        # yet fis_finishers_top10_count == 3 -> MUST NOT trigger double-max (330.00).
        comps = [
            {"bib": 1, "name": "FIS1", "list_points": 210.00, "total_ms": 60000, "status": "QLF"},
            {"bib": 2, "name": "FIS2", "list_points": 220.00, "total_ms": 60100, "status": "QLF"},
            {"bib": 3, "name": "FIS3", "list_points": 230.00, "total_ms": 60200, "status": "QLF"},
            {"bib": 4, "name": "UNR1", "list_points": None, "total_ms": 63000, "status": "QLF"},
            {"bib": 5, "name": "UNR2", "list_points": None, "total_ms": 63500, "status": "QLF"},
            {"bib": 6, "name": "UNR3", "list_points": None, "total_ms": 64000, "status": "QLF"},
            {"bib": 7, "name": "UNR4", "list_points": None, "total_ms": 64500, "status": "QLF"},
            {"bib": 8, "name": "UNR5", "list_points": None, "total_ms": 65000, "status": "QLF"},
        ]
        out = calculate_penalty("SL", "M", "FIS", 2027, comps)
        pen = out["penalty"]
        self.assertEqual(pen["fis_finishers_top10_count"], 3)
        self.assertFalse(pen["double_max_triggered"])
        self.assertLess(pen["applied_penalty"], 330.00)

    def test_fixed_zero_categories_respect_zero_max_even_under_3_fis_holders(self) -> None:
        comps = [
            {"bib": 1, "name": "F1", "list_points": 5.00, "total_ms": 60000, "status": "QLF"},
            {"bib": 2, "name": "F2", "list_points": 8.00, "total_ms": 60500, "status": "QLF"},
            {"bib": 3, "name": "NoPts", "list_points": None, "total_ms": 61000, "status": "QLF"},
        ]
        for cat in ("OWG", "WC", "WSC"):
            out = calculate_penalty("SL", "M", cat, 2027, comps)
            pen = out["penalty"]
            self.assertFalse(pen["double_max_triggered"], cat)
            self.assertEqual(pen["applied_penalty"], 0.0, cat)
            self.assertEqual(pen["category_max"], 0.0, cat)

    def test_simulate_next_list_rejects_negative_scores(self) -> None:
        with self.assertRaises(ValueError):
            simulate_next_list(discipline="GS", season=2027, results=[-5.0])
        with self.assertRaises(ValueError):
            simulate_next_list(discipline="GS", season=2027, results=[34.95, -0.01])
        with self.assertRaises(ValueError):
            simulate_next_list(
                discipline="GS", season=2027, results=[34.95], current_list_points=-1.0
            )

    def test_normalize_category_subtitles_and_calendar_badges(self) -> None:
        from api.hub.fis_math import infer_category_from_race_text, normalize_category

        # Real fis-ski.com subtitles containing the word "FIS" must NEVER collapse to "FIS"
        cases = {
            "Audi FIS Ski World Cup": "WC",
            "FIS Alpine World Ski Championships": "WSC",
            "Olympic Winter Games": "OWG",
            "FIS Junior World Ski Championships": "WJC",
            "Alpine Skiing World Junior Championships": "WJC",
            "Alpine Skiing European Cup": "EC",
            "FIS Europa Cup": "EC",
            "Alpine Skiing Nor-Am Cup": "NAC",
            "ALPINE SKIING NORAM CUP": "NAC",
            "FIS North American Cup": "NAC",
            "Alpine Skiing South American Cup": "SAC",
            "Alpine Skiing Australian New Zealand Cup": "ANC",
            "Alpine Skiing Far East Cup": "FEC",
            "FIS World University Games": "UVS",
            "Alpine Skiing Universiade": "UVS",
            "Alpine Skiing National Championships": "NC",
            "Alpine Skiing National Junior Championships": "NJC",
            "Alpine Skiing National Junior Race": "NJR",
            "Alpine Skiing University": "UNI",
            "Alpine Skiing Entry League FIS": "ENL",
            "Alpine Skiing CIT": "CIT",
            "Alpine Skiing Citizen": "CIT",
            "Alpine Skiing FIS": "FIS",
            # Disambiguation edge cases
            "Youth Olympic Winter Games": "YOG",
            "European Youth Olympic Festival": "EYOF",
            "Citizen World Cup": "CITWC",
            "Arnold Lunn World Cup": "CITWC",
            "World Cup Qualification": "WQUA",
            "World Cup Speed Event": "COM",
            "European Cup Qualification": "EQUA",
            "European Cup Speed Event": "ECOM",
            # Delimited calendar badge lists
            "WC • TRA": "WC",
            "TRA • WC": "WC",
            "NC • FIS": "NC",
            "FIS • NJR": "FIS",
            "NJR • ENL": "NJR",
            "FIS • CHL": "FIS",
        }
        for raw, expected in cases.items():
            self.assertEqual(normalize_category(raw), expected, raw)

        # Safe live-timing title inference (must never false-positive on state/school words)
        self.assertEqual(infer_category_from_race_text("ALPINE SKIING NORAM CUP"), "NAC")
        self.assertEqual(infer_category_from_race_text("AUDI FIS SKI WORLD CUP - MEN GS"), "WC")
        self.assertEqual(infer_category_from_race_text("CANADIAN NATIONAL CHAMPIONSHIPS"), "NC")
        self.assertEqual(infer_category_from_race_text("FIS ENTRY LEAGUE SL"), "ENL")
        self.assertEqual(infer_category_from_race_text("MONT TREMBLANT NJR GS"), "NJR")
        self.assertIsNone(infer_category_from_race_text("BEECH MOUNTAIN NC SL"))
        self.assertIsNone(infer_category_from_race_text("Junior Varsity Slalom - Laramie HS"))
        self.assertIsNone(infer_category_from_race_text("SUPER SERIE SPORTS EXPERTS"))

    def test_penalty_calculation_across_all_race_types(self) -> None:
        # High-level field whose raw (A + B - C) / 10 is negative (-2.00) so category min + adder rules are exact
        elite_field = [
            {"bib": 1, "name": "R1", "list_points": 0.00, "total_ms": 100000, "status": "QLF"},
            {"bib": 2, "name": "R2", "list_points": 1.00, "total_ms": 100500, "status": "QLF"},
            {"bib": 3, "name": "R3", "list_points": 2.00, "total_ms": 101000, "status": "QLF"},
            {"bib": 4, "name": "R4", "list_points": 3.00, "total_ms": 101500, "status": "QLF"},
            {"bib": 5, "name": "R5", "list_points": 4.00, "total_ms": 102000, "status": "QLF"},
        ]
        # Verify all 6 official FIS race-type tiers for Season 2027
        expectations = [
            # World Cup, Olympics, World Championships: min 0.00, adder 0
            ("WC", 0.00, 0.00, 0.00),
            ("Audi FIS Ski World Cup", 0.00, 0.00, 0.00),
            ("OWG", 0.00, 0.00, 0.00),
            ("WSC", 0.00, 0.00, 0.00),
            # Continental cups & Junior World Championships: min 15.00, adder 0
            ("NAC", 15.00, 0.00, 15.00),
            ("EC", 15.00, 0.00, 15.00),
            ("SAC", 15.00, 0.00, 15.00),
            ("ANC", 15.00, 0.00, 15.00),
            ("FEC", 15.00, 0.00, 15.00),
            ("WJC", 15.00, 0.00, 15.00),
            ("FIS Junior World Ski Championships", 15.00, 0.00, 15.00),
            # National Championships: min 20.00, adder +8
            ("NC", 20.00, 8.00, 20.00),
            # FIS, NJR, junior and university races: min 23.00, adder +8
            ("FIS", 23.00, 8.00, 23.00),
            ("NJR", 23.00, 8.00, 23.00),
            ("NJC", 23.00, 8.00, 23.00),
            ("JUN", 23.00, 8.00, 23.00),
            ("UNI", 23.00, 8.00, 23.00),
            # Citizen races: min 40.00, adder +8
            ("CIT", 40.00, 8.00, 40.00),
            ("CITWC", 40.00, 8.00, 40.00),
            # Entry League: min 60.00, adder +8
            ("ENL", 60.00, 8.00, 60.00),
            ("Alpine Skiing Entry League FIS", 60.00, 8.00, 60.00),
        ]
        for cat_in, exp_min, exp_adder, exp_applied in expectations:
            out = calculate_penalty("GS", "M", cat_in, 2027, elite_field)
            pen = out["penalty"]
            self.assertEqual(pen["category_min"], exp_min, cat_in)
            self.assertEqual(pen["adder"], exp_adder, cat_in)
            self.assertEqual(pen["applied_penalty"], exp_applied, cat_in)

        # Also verify unclamped calculation where raw_calc = 25.00:
        # WC -> 0.00 (fixed), NAC/EC/WJC -> 25.00 (+0), NC/FIS/NJR/UNI -> 33.00 (+8), CIT -> 40.00 (min), ENL -> 60.00 (min)
        mid_field = [
            {"bib": 1, "name": "R1", "list_points": 125.00, "total_ms": 100000, "status": "QLF"},
            {"bib": 2, "name": "R2", "list_points": 125.00, "total_ms": 100000, "status": "QLF"},
            {"bib": 3, "name": "R3", "list_points": 125.00, "total_ms": 100000, "status": "QLF"},
            {"bib": 4, "name": "R4", "list_points": 125.00, "total_ms": 100000, "status": "QLF"},
            {"bib": 5, "name": "R5", "list_points": 125.00, "total_ms": 100000, "status": "QLF"},
        ]
        # sum_a = 625, sum_b = 625, sum_c = 0 -> raw_calc = 125.00; use list_points = 25.00 -> sum_a = 125, sum_b = 125 -> raw_calc = 25.00
        for c in mid_field:
            c["list_points"] = 25.00
        mid_expectations = [
            ("WC", 0.00, 0.00),
            ("OWG", 0.00, 0.00),
            ("WSC", 0.00, 0.00),
            ("NAC", 0.00, 25.00),
            ("EC", 0.00, 25.00),
            ("WJC", 0.00, 25.00),
            ("NC", 8.00, 33.00),
            ("FIS", 8.00, 33.00),
            ("NJR", 8.00, 33.00),
            ("JUN", 8.00, 33.00),
            ("UNI", 8.00, 33.00),
            ("CIT", 8.00, 40.00),
            ("ENL", 8.00, 60.00),
        ]
        for cat_in, exp_adder, exp_applied in mid_expectations:
            out = calculate_penalty("GS", "M", cat_in, 2027, mid_field)
            pen = out["penalty"]
            self.assertEqual(pen["raw_calc"], 25.00, cat_in)
            self.assertEqual(pen["adder"], exp_adder, cat_in)
            self.assertEqual(pen["applied_penalty"], exp_applied, cat_in)

    def test_is_fis_points_race_all_categories_and_exclusions(self) -> None:
        from api.hub.fis_math import (
            FIS_POINTS_CATEGORIES,
            NON_FIS_POINTS_CATEGORIES,
            is_fis_points_race,
        )

        # Every official FIS Alpine scoring category (incl. WC, OWG, WSC, EC, NAC, NC, FIS, NJR, CIT, CHL, ENL, etc.)
        self.assertEqual(len(FIS_POINTS_CATEGORIES), 30)
        self.assertFalse(FIS_POINTS_CATEGORIES & NON_FIS_POINTS_CATEGORIES)
        for cat in sorted(FIS_POINTS_CATEGORIES):
            self.assertTrue(
                is_fis_points_race(
                    {
                        "source_type": "FIS_LIVE",
                        "fis_category": cat,
                        "fis_codex": "0011",
                        "name": f"Test Venue ({cat})",
                        "discipline": "Giant Slalom",
                    }
                ),
                f"FIS scoring category {cat} must be included",
            )
            self.assertTrue(
                is_fis_points_race(
                    {
                        "source_type": "FIS_CALENDAR",
                        "fis_category": cat,
                        "name": f"Test Venue ({cat})",
                        "discipline": "Slalom",
                        "event_id": 12345,
                    }
                ),
                f"FIS calendar scoring category {cat} must be included",
            )

        # U18 & U21 FIS/NJR races MUST be included
        self.assertTrue(
            is_fis_points_race(
                {
                    "source_type": "U",
                    "fis_codex": "0555",
                    "fis_category": "FIS",
                    "name": "U18 FIS SUPER SERIE GS",
                    "discipline": "Giant Slalom",
                }
            )
        )
        self.assertTrue(
            is_fis_points_race(
                {
                    "source_type": "FICR",
                    "fis_category": "NJR",
                    "name": "Senales — NJR U21 Giant Slalom",
                    "discipline": "Giant Slalom",
                }
            )
        )

        # Every non-scoring category must be excluded
        for non_cat in sorted(NON_FIS_POINTS_CATEGORIES):
            self.assertFalse(
                is_fis_points_race(
                    {
                        "source_type": "FIS_LIVE",
                        "fis_category": non_cat,
                        "fis_codex": "5461",
                        "name": f"Test Event ({non_cat})",
                        "discipline": "Slalom",
                    }
                ),
                f"Non-scoring category {non_cat} must be excluded",
            )

        # Real-world non-FIS exclusions (U16 & under, Masters, Para, Training, Club, NASTAR, FISI, High School, Non-scored)
        excluded_cases = [
            {"source_type": "U", "fis_codex": "5461", "fis_category": "CHI", "name": "WHISTLER CUP 2026", "discipline": "Slalom"},
            {"source_type": "U", "fis_codex": "0480", "fis_category": None, "name": "WHISTLER CUP 2026", "discipline": "Slalom"},
            {"source_type": "U", "fis_codex": None, "national_codex": "NAT26.5019", "name": "U16 PRS PANORAMA GS1", "discipline": "Giant Slalom"},
            {"source_type": "U", "fis_codex": "9999", "name": "U16 Provincial Finals SL", "discipline": "Slalom"},
            {"source_type": "U", "fis_codex": None, "name": "COURSE U14/U16 EXCELLENCE M SL", "discipline": "Slalom"},
            {"source_type": "C2", "fis_codex": None, "name": "U12 Provincial", "discipline": "Single Course"},
            {"source_type": "U", "fis_codex": "1111", "name": "U10 Kinder Kombi", "discipline": "2 Run Kinder Kombi"},
            {"source_type": "FICR", "fis_category": "FISI", "name": "Trofeo FISI Ragazzi GS", "discipline": "Giant Slalom"},
            {"source_type": "FICR", "fis_category": "FIS", "name": "Coppa Allievi SL", "discipline": "Slalom"},
            {"source_type": "FICR", "fis_category": "FIS", "name": "Gara Cuccioli GS", "discipline": "Giant Slalom"},
            {"source_type": "U", "fis_codex": None, "national_codex": "M0053", "fis_category": "MAS", "name": "MASTERS SPEED SG1", "discipline": "Super-G"},
            {"source_type": "U", "fis_codex": "0888", "name": "FIS MASTERS CUP GS", "discipline": "Giant Slalom"},
            {"source_type": "U", "fis_codex": "0889", "national_codex": "M0250", "name": "BERKSHIRE EAST GS RACE 1", "discipline": "Giant Slalom"},
            {"source_type": "FIS_LIVE", "fis_codex": "0102", "fis_category": "TRA", "name": "Kitzbuehel (TRA)", "discipline": "Downhill Training"},
            {"source_type": "FIS_CALENDAR", "fis_codex": "0103", "fis_category": "WC", "name": "Wengen Official Training", "discipline": "Downhill Training"},
            {"source_type": "FIS_CALENDAR", "fis_category": "EXI", "name": "City Event (EXI)", "discipline": "Parallel"},
            {"source_type": "U", "fis_codex": "0208", "national_codex": "P0013", "name": "WINTER PARK OPEN", "discipline": "Slalom"},
            {"source_type": "FIS_CALENDAR", "fis_category": "DAR", "name": "Para Alpine World Cup", "discipline": "Slalom"},
            {"source_type": "N", "fis_codex": None, "name": "Daily NASTAR", "discipline": ""},
            {"source_type": "U", "fis_codex": None, "national_codex": "U0830", "name": "LOVELAND DERBY", "discipline": "Slalom"},
            {"source_type": "U", "fis_codex": None, "name": "Varsity Slalom - Laramie HS", "discipline": "Slalom"},
            {"source_type": "U", "fis_codex": None, "name": "COURSE PARENTS ENFANTS CSMO", "discipline": "1 Run Giant Slalom"},
            # FIS-coded snowboard events are not alpine skiing
            {"source_type": "U", "fis_codex": "7197", "name": "Coupe Quebec and FIS", "discipline": "Snowboardcross"},
            {"source_type": "U", "fis_codex": "6990", "fis_category": "NAC", "name": "Alpine NorAm PSL", "discipline": "PGS PSL"},
        ]
        for case in excluded_cases:
            self.assertFalse(is_fis_points_race(case), f"Expected excluded: {case}")


if __name__ == "__main__":
    unittest.main()

