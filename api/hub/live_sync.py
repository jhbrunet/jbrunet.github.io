"""Intelligent DB-backed live race sync engine, finished-athlete router, and delta patcher."""

from __future__ import annotations

import copy
import datetime as dt
from decimal import Decimal
import re
import time
import uuid
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from api.hub.cache import shared_cache
from api.hub.fis_client import NotFoundError, UpstreamError, UpstreamRateLimitError
from api.hub.fis_math import (
    calculate_penalty,
    format_ms,
    get_category_params,
    get_discipline_params,
    infer_category_from_race_text,
    normalize_category,
    normalize_discipline,
    parse_time_to_ms,
)
from api.hub.race_db import (
    LIFECYCLE_FINALIZED,
    LIFECYCLE_INTERMISSION,
    LIFECYCLE_PRE_RACE,
    classify_race_lifecycle,
    compute_athlete_content_hash,
    is_terminal_status,
    race_db,
)
from api.hub.rate_guard import extract_host, rate_guard


_NOW_CLOCK: Callable[[], float] = time.time


def set_sync_clock(clock: Callable[[], float]) -> None:
    """Allow deterministic clock injection in tests."""
    global _NOW_CLOCK
    _NOW_CLOCK = clock


def get_sync_now() -> float:
    return float(_NOW_CLOCK())


def _u_athlete_key(comp: Dict[str, Any]) -> str:
    bib = int(comp.get("bib") or 0)
    if bib > 0:
        return f"bib:{bib}"
    fc = comp.get("fis_code")
    if fc:
        return f"fis:{fc}"
    return f"name:{comp.get('name') or ''}"


def _u_raw_hash(c: Dict[str, Any]) -> str:
    return compute_athlete_content_hash(
        {
            "bib": int(c.get("bib") or 0),
            "name": c.get("name", ""),
            "nation": c.get("nation", ""),
            "club": c.get("club", ""),
            "s": c.get("category_class", ""),
            "fn": c.get("fis_code"),
            "fp": c.get("fp_raw"),
            "un": c.get("national_id"),
            "up": c.get("up_raw"),
            "ms": c.get("my_stamp"),
            "r1": c.get("r1_raw", ""),
            "r2": c.get("r2_raw", ""),
            "r3": c.get("r3_raw", ""),
            "tt": c.get("tt", ""),
            "tm": c.get("tm"),
            "i": c.get("intermediates_cs") or {},
            "sp": c.get("speeds") or {},
        }
    )


def _c2_raw_hash(comp: Dict[str, Any], res: Dict[str, Any]) -> str:
    return compute_athlete_content_hash(
        {
            "id": comp.get("id", ""),
            "bib": int(comp.get("bib") or 0),
            "name": comp.get("name", ""),
            "c": comp.get("category_class", ""),
            "t": comp.get("club", ""),
            "runs": res.get("runs") or {},
            "total": res.get("total", ""),
        }
    )


def _n_raw_hash(comp: Dict[str, Any], runs: List[Dict[str, str]]) -> str:
    return compute_athlete_content_hash(
        {
            "id": comp.get("id", ""),
            "bib": int(comp.get("bib") or 0),
            "name": comp.get("name", ""),
            "d": comp.get("category_class", ""),
            "h": comp.get("club", ""),
            "runs": runs,
        }
    )


def _calc_elapsed_live_ms(
    run_num: int,
    my_stamp: Optional[float],
    intermediates_cs: Dict[str, int],
    server_stamp: float,
) -> int:
    latest_cs: Optional[int] = None
    max_idx = 6 if run_num == 3 else (3 if run_num == 2 else 4)
    for idx in range(max_idx, 0, -1):
        key = f"i{run_num}{idx}"
        if key in intermediates_cs:
            latest_cs = intermediates_cs[key]
            break
    if my_stamp is not None and server_stamp > 0:
        elapsed_sec = server_stamp - my_stamp - 3.0 + (
            0.01 * latest_cs if latest_cs is not None else 0.0
        )
        return max(0, int(round(elapsed_sec * 1000)))
    if latest_cs is not None:
        return max(0, int(round(0.01 * latest_cs * 1000)))
    return 0


def _decode_u_athlete_status(
    *,
    num_runs: int,
    s1: str,
    s2: str,
    s3: str,
    r1_disp: str,
    r2_disp: str,
    r3_disp: str,
    r1_ms: Optional[int],
    r2_ms: Optional[int],
    r3_ms: Optional[int],
    tt: str,
    tm: Optional[int],
    my_stamp: Optional[float],
    intermediates_cs: Dict[str, int],
    server_stamp: float,
) -> Tuple[str, bool, bool, Optional[int], Optional[int], Optional[int], str, str]:
    """
    Derive (status, is_on_course, is_on_final_run, prior_runs_ms, elapsed_live_ms,
            total_ms, total_disp, effective_r2_disp) from decoded run tokens.
    """
    is_on_course = False
    is_on_final_run = False
    prior_runs_ms: Optional[int] = None
    elapsed_live_ms: Optional[int] = None
    total_ms: Optional[int] = None
    total_disp = tt
    eff_r2_disp = r2_disp

    if num_runs == 1:
        if s2 == "DNS":
            eff_r2_disp = ""
        if s1 == "OK" and r1_ms:
            status = "QLF"
            total_ms = tm or r1_ms
            total_disp = total_disp or r1_disp
        elif s1 == "ON_COURSE":
            status = "ON_COURSE"
            is_on_course = True
            is_on_final_run = True
            prior_runs_ms = 0
            elapsed_live_ms = _calc_elapsed_live_ms(1, my_stamp, intermediates_cs, server_stamp)
        elif s1 == "DNS":
            status = "DNS1"
        elif s1 in ("DNF1", "DNF2", "DNF"):
            status = "DNF1"
        elif s1 == "DSQ":
            status = "DSQ1"
        elif s1 == "DNQ":
            status = "DNQ"
        else:
            status = "NOT_STARTED"
    elif num_runs == 2:
        if s1 == "NOT_STARTED":
            status = "NOT_STARTED"
        elif s1 == "DNS":
            status = "DNS1"
        elif s1 in ("DNF1", "DNF"):
            status = "DNF1"
        elif s1 == "DSQ":
            status = "DSQ1"
        elif s1 == "DNQ":
            status = "DNQ"
        elif s1 == "ON_COURSE":
            status = "ON_COURSE"
            is_on_course = True
            is_on_final_run = False
            elapsed_live_ms = _calc_elapsed_live_ms(1, my_stamp, intermediates_cs, server_stamp)
        elif s1 == "OK" and r1_ms:
            if s2 == "OK" and r2_ms:
                status = "QLF"
                total_ms = tm or (r1_ms + r2_ms)
                total_disp = total_disp or format_ms(total_ms)
            elif s2 == "ON_COURSE":
                status = "ON_COURSE"
                is_on_course = True
                is_on_final_run = True
                prior_runs_ms = r1_ms
                elapsed_live_ms = _calc_elapsed_live_ms(2, my_stamp, intermediates_cs, server_stamp)
            elif s2 in ("DNF2", "DNF1", "DNF"):
                status = "DNF2"
            elif s2 == "DNS":
                status = "DNS2"
            elif s2 == "DSQ":
                status = "DSQ2"
            elif s2 == "DNQ":
                status = "DNQ2"
            else:
                status = "RUN1_FINISHED"
        else:
            status = "NOT_STARTED"
    else:  # num_runs == 3
        if s1 == "NOT_STARTED":
            status = "NOT_STARTED"
        elif s1 == "DNS":
            status = "DNS1"
        elif s1 in ("DNF1", "DNF"):
            status = "DNF1"
        elif s1 == "DSQ":
            status = "DSQ1"
        elif s1 == "ON_COURSE":
            status = "ON_COURSE"
            is_on_course = True
            elapsed_live_ms = _calc_elapsed_live_ms(1, my_stamp, intermediates_cs, server_stamp)
        elif s1 == "OK" and r1_ms:
            if s2 == "NOT_STARTED":
                status = "PENDING_R2"
            elif s2 == "DNS":
                status = "DNS2"
            elif s2 in ("DNF2", "DNF1", "DNF"):
                status = "DNF2"
            elif s2 == "DSQ":
                status = "DSQ2"
            elif s2 == "ON_COURSE":
                status = "ON_COURSE"
                is_on_course = True
                elapsed_live_ms = _calc_elapsed_live_ms(2, my_stamp, intermediates_cs, server_stamp)
            elif s2 == "OK" and r2_ms:
                if s3 == "OK" and r3_ms:
                    status = "QLF"
                    total_ms = tm or (r1_ms + r2_ms + r3_ms)
                    total_disp = total_disp or format_ms(total_ms)
                elif s3 == "ON_COURSE":
                    status = "ON_COURSE"
                    is_on_course = True
                    is_on_final_run = True
                    prior_runs_ms = r1_ms + r2_ms
                    elapsed_live_ms = _calc_elapsed_live_ms(3, my_stamp, intermediates_cs, server_stamp)
                elif s3 in ("DNF1", "DNF2", "DNF"):
                    status = "DNF3"
                elif s3 == "DNS":
                    status = "DNS3"
                elif s3 == "DSQ":
                    status = "DSQ3"
                else:
                    status = "PENDING_R3"
            else:
                status = "NOT_STARTED"
        else:
            status = "NOT_STARTED"

    return (
        status,
        is_on_course,
        is_on_final_run,
        prior_runs_ms,
        elapsed_live_ms,
        total_ms,
        total_disp,
        eff_r2_disp,
    )


def _fis_points_decimal(val: Optional[float]) -> Optional[Decimal]:
    if val is None:
        return None
    return Decimal(f"{float(val):.2f}")


def _athlete_to_racer_row(a: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "athlete_key": a["athlete_key"],
        "bib": a["bib"],
        "name": a["name"],
        "nation": a["nation"],
        "club": a["club"],
        "category_class": a["category_class"],
        "fis_code": a["fis_code"],
        "fis_points": a["fis_points"],
        "points_enriched": bool(a["points_enriched"]),
        "national_id": a["national_id"],
        "national_points": a["national_points"],
        "r1_display": a["r1_display"],
        "r1_ms": a["r1_ms"],
        "r2_display": a["r2_display"],
        "r2_ms": a["r2_ms"],
        "r3_display": a["r3_display"],
        "r3_ms": a["r3_ms"],
        "total_display": a["total_display"],
        "total_ms": a["total_ms"],
        "diff_ms": a["diff_ms"],
        "rank": a["rank"],
        "status": a["status"],
        "is_on_course": bool(a["is_on_course"]),
        "elapsed_live_ms": a["elapsed_live_ms"],
        "intermediates_cs": dict(a.get("intermediates_cs") or {}),
        "speeds": dict(a.get("speeds") or {}),
        "race_points": a["race_points"],
        "expected_fis_points": a["expected_fis_points"],
    }


ON_COURSE_DEFAULT_MAX_MS: Dict[str, int] = {
    "SL": 105_000,
    "GS": 130_000,
    "SG": 150_000,
    "DH": 190_000,
    "AC": 150_000,
}
ON_COURSE_HARD_CAP_MS: Dict[str, int] = {
    "SL": 120_000,
    "GS": 150_000,
    "SG": 165_000,
    "DH": 210_000,
    "AC": 165_000,
}
MAX_CONCURRENT_ON_COURSE: Dict[str, int] = {
    "SL": 3,
    "GS": 3,
    "SG": 4,
    "DH": 4,
    "AC": 3,
}


def _median_ms(vals: List[int]) -> Optional[int]:
    if not vals:
        return None
    s = sorted(vals)
    mid = len(s) // 2
    if len(s) % 2 == 1:
        return s[mid]
    return (s[mid - 1] + s[mid]) // 2


def _expired_status_for_run(run_num: int, num_runs: int) -> str:
    if run_num == 1:
        return "NO_TIME"
    if run_num == 2:
        return "RUN1_FINISHED" if num_runs == 2 else "PENDING_R2"
    return "PENDING_R3"


def _reconcile_on_course_bounds(
    *,
    athletes_map: Dict[str, Dict[str, Any]],
    disc_code: str,
    num_runs: int,
    online: bool,
    server_stamp: float,
    new_rev: int,
) -> Set[str]:
    """Expire stale On-Course skiers exceeding physical alpine run bounds or offline state,
    and cap simultaneously active stamped On-Course racers to newest N per discipline.
    Returns the set of athlete keys mutated so DB & compact clients stay 100% consistent.
    """
    r1_valid = [int(a["r1_ms"]) for a in athletes_map.values() if a.get("r1_ms")]
    r2_valid = [int(a["r2_ms"]) for a in athletes_map.values() if a.get("r2_ms")]
    r3_valid = [int(a["r3_ms"]) for a in athletes_map.values() if a.get("r3_ms")]
    med_r1 = _median_ms(r1_valid)
    med_r2 = _median_ms(r2_valid) or med_r1
    med_r3 = _median_ms(r3_valid) or med_r2 or med_r1
    med_by_run: Dict[int, Optional[int]] = {1: med_r1, 2: med_r2, 3: med_r3}

    default_max_ms = ON_COURSE_DEFAULT_MAX_MS.get(disc_code, 130_000)
    hard_cap_ms = ON_COURSE_HARD_CAP_MS.get(disc_code, 150_000)

    def _max_ms(run_num: int) -> int:
        ref = med_by_run.get(run_num)
        if ref is not None and ref > 0:
            return min(hard_cap_ms, max(int(ref * 1.45), ref + 25_000))
        return default_max_ms

    mutated: Set[str] = set()
    active_stamped: List[Tuple[str, int, float, int, int]] = []  # (ak, run_num, my_stamp, elapsed, bib)

    def _expire(ak: str, run_num: int) -> None:
        a = dict(athletes_map[ak])
        exp_status = _expired_status_for_run(run_num, num_runs)
        a["is_on_course"] = False
        a["is_on_final_run"] = False
        a["elapsed_live_ms"] = None
        a["status"] = exp_status
        a["is_terminal"] = is_terminal_status(exp_status)
        ex_copy = dict(a.get("extra") or {})
        if run_num == 1:
            a["r1_display"] = ""
            if ex_copy.get("s1") == "ON_COURSE":
                ex_copy["s1"] = "NO_TIME"
        elif run_num == 2:
            a["r2_display"] = ""
            if ex_copy.get("s2") == "ON_COURSE":
                ex_copy["s2"] = "NOT_STARTED"
        elif run_num == 3:
            a["r3_display"] = ""
            if ex_copy.get("s3") == "ON_COURSE":
                ex_copy["s3"] = "NOT_STARTED"
        if ex_copy:
            a["extra"] = ex_copy
        a["updated_rev"] = new_rev
        a["derived_rev"] = new_rev
        athletes_map[ak] = a
        mutated.add(ak)

    for ak, a in list(athletes_map.items()):
        if not a.get("is_on_course"):
            continue
        ex_extra = a.get("extra") or {}
        s2, s3 = ex_extra.get("s2", ""), ex_extra.get("s3", "")
        run_num = 3 if s3 == "ON_COURSE" else (2 if s2 == "ON_COURSE" else 1)
        elapsed = int(a.get("elapsed_live_ms") or 0)
        my_stamp = a.get("my_stamp")
        max_ms = _max_ms(run_num)

        stale = False
        if not online:
            stale = True
        elif my_stamp is not None and server_stamp > 0:
            since_update_ms = int(round((server_stamp - float(my_stamp)) * 1000))
            if since_update_ms > max_ms or elapsed > max_ms:
                stale = True

        if stale:
            _expire(ak, run_num)
        elif my_stamp is not None:
            active_stamped.append((ak, run_num, float(my_stamp), elapsed, int(a.get("bib") or 0)))

    max_concurrent = MAX_CONCURRENT_ON_COURSE.get(disc_code, 3)
    if len(active_stamped) > max_concurrent:
        active_stamped.sort(key=lambda item: (-item[2], item[3], item[4]))
        for ak, run_num, _, _, _ in active_stamped[max_concurrent:]:
            _expire(ak, run_num)

    return mutated


def _sort_u_racer_rows(racers: List[Dict[str, Any]], hide_mode: int) -> None:
    if hide_mode == 2:
        racers.sort(key=lambda r: r["bib"])
    elif hide_mode == 1:
        racers.sort(key=lambda r: (0 if r["r1_ms"] else 1, r["r1_ms"] or 0, r["bib"]))
    else:
        def _sort_key(row: Dict[str, Any]) -> Tuple[int, int, int]:
            if row["status"] == "QLF" and row["rank"] is not None:
                return (0, row["rank"], row["bib"])
            if row["is_on_course"]:
                return (
                    1,
                    row["elapsed_live_ms"] if row["elapsed_live_ms"] is not None else 9999999,
                    row["bib"],
                )
            if row["status"] in ("RUN1_FINISHED", "PENDING_R2", "PENDING_R3"):
                return (2, row["r1_ms"] or 9999999, row["bib"])
            if row["status"] in ("NOT_STARTED", "NO_TIME"):
                return (3, 0, row["bib"])
            return (4, 0, row["bib"])

        racers.sort(key=_sort_key)


def _apply_hht_mask_to_row(r: Dict[str, Any], hide_mode: int) -> Dict[str, Any]:
    if hide_mode == 2:
        r["r1_display"] = ""
        r["r1_ms"] = None
        r["r2_display"] = ""
        r["r2_ms"] = None
        r["r3_display"] = ""
        r["r3_ms"] = None
        r["total_display"] = ""
        r["total_ms"] = None
        r["diff_ms"] = None
        r["rank"] = None
        r["status"] = "HIDDEN"
        r["is_on_course"] = False
        r["elapsed_live_ms"] = None
        r["intermediates_cs"] = {}
        r["speeds"] = {}
        r["race_points"] = None
        r["expected_fis_points"] = None
    elif hide_mode == 1:
        r["r2_display"] = ""
        r["r2_ms"] = None
        r["r3_display"] = ""
        r["r3_ms"] = None
        r["total_display"] = ""
        r["total_ms"] = None
        r["diff_ms"] = None
        r["rank"] = None
        r["intermediates_cs"] = {
            k: v for k, v in (r.get("intermediates_cs") or {}).items() if k.startswith("i1")
        }
        r["speeds"] = {
            k: v for k, v in (r.get("speeds") or {}).items() if k.startswith("sp1")
        }
        r["race_points"] = None
        r["expected_fis_points"] = None
    return r


def _hidden_penalty_dict(cat_params: Dict[str, Any], hide_mode: int) -> Dict[str, Any]:
    note = (
        "Times and ranks hidden at resort/organizer request (hHT=2)."
        if hide_mode == 2
        else "Run 2, combined totals, and live penalty hidden at resort/organizer request (hHT=1)."
    )
    return {
        "status": "HIDDEN",
        "provisional_calc": None,
        "raw_calc": None,
        "adder": float(cat_params["adder"]),
        "z_value": float(cat_params["z_value"]),
        "applied_penalty": None,
        "category_min": float(cat_params["min"]),
        "category_max": float(cat_params["max"]),
        "clamped": False,
        "double_max_triggered": False,
        "sum_a": 0.0,
        "sum_b": 0.0,
        "sum_c": 0.0,
        "a_pool": [],
        "b_pool": [],
        "finishers_count": 0,
        "starters_count": 0,
        "fis_finishers_top10_count": 0,
        "fis_starters_count": 0,
        "confidence_note": note,
        "threats": [],
    }


def format_iso_start_time(
    raw_start_time: Optional[str],
    fallback_date: Optional[str] = None,
) -> Tuple[Optional[str], str]:
    """
    Normalize start_time strings (e.g. '12/6/2026 10:10 AM', '06 Dec', '2026-12-06 09:30')
    into (race_date_iso, display_start_time) using consistent YYYY-MM-DD [HH:mm] format.
    """
    txt = " ".join((raw_start_time or "").split()).strip()
    date_iso: Optional[str] = None
    clock_24 = ""

    m_iso = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", txt)
    if m_iso:
        try:
            date_iso = dt.date.fromisoformat(m_iso.group(1)).isoformat()
        except ValueError:
            date_iso = None

    if date_iso is None:
        m_us = re.search(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b", txt)
        if m_us:
            try:
                date_iso = dt.date(
                    int(m_us.group(3)), int(m_us.group(1)), int(m_us.group(2))
                ).isoformat()
            except ValueError:
                date_iso = None

    m_12h = re.search(r"\b(\d{1,2}):(\d{2})\s*(AM|PM)\b", txt, re.I)
    if m_12h:
        hh = int(m_12h.group(1))
        mm = int(m_12h.group(2))
        ap = m_12h.group(3).upper()
        if 1 <= hh <= 12 and 0 <= mm <= 59:
            if ap == "AM":
                hh = 0 if hh == 12 else hh
            else:
                hh = 12 if hh == 12 else hh + 12
            clock_24 = f"{hh:02d}:{mm:02d}"
    else:
        m_24h = re.search(r"\b(\d{2}):(\d{2})\b", txt)
        if m_24h:
            hh, mm = int(m_24h.group(1)), int(m_24h.group(2))
            if 0 <= hh <= 23 and 0 <= mm <= 59 and not (hh == 0 and mm == 0):
                clock_24 = f"{hh:02d}:{mm:02d}"

    if date_iso is None and fallback_date and re.fullmatch(r"\d{4}-\d{2}-\d{2}", fallback_date.strip()):
        date_iso = fallback_date.strip()

    if date_iso:
        return date_iso, (f"{date_iso} {clock_24}" if clock_24 else date_iso)
    return None, txt


def infer_run_phase_from_athletes(
    athletes: Iterable[Dict[str, Any]],
    *,
    num_runs: int,
    lifecycle: str = "",
    online: bool = False,
    message: str = "",
    pdf_reports: Optional[Sequence[Dict[str, Any]]] = None,
) -> str:
    """Derive exact run phase: RUN_1 | BETWEEN_RUNS | RUN_2 | RUN_3 | START_LIST | OFFICIAL | CANCELLED."""
    athletes_list = list(athletes)
    msg_low = (message or "").strip().lower()
    if "cancel" in msg_low and not any(a.get("status") == "QLF" for a in athletes_list):
        return "CANCELLED"
    if lifecycle == LIFECYCLE_FINALIZED:
        return "OFFICIAL"
    if not athletes_list:
        if lifecycle == LIFECYCLE_PRE_RACE:
            return "START_LIST"
        return "START_LIST" if online else "OFFICIAL"

    _NON_ACTIVE_DISP = frozenset({"", "DNS", "DNS1", "DNS2", "DNS3", "DNQ", "DNQ2", "NPS", "-"})
    _STARTED_STATUSES = frozenset(
        {
            "QLF",
            "ON_COURSE",
            "RUN1_FINISHED",
            "PENDING_R2",
            "PENDING_R3",
            "DNF",
            "DNF1",
            "DNF2",
            "DNF3",
            "DSQ",
            "DSQ1",
            "DSQ2",
            "DSQ3",
            "DNQ",
            "DNQ2",
            "NO_TIME",
        }
    )

    r1_started = 0
    r1_ok = 0
    r1_not_started = 0
    on_course_r1 = False
    on_course_r2 = False
    on_course_r3 = False
    any_r2_active = False
    any_r3_active = False
    r2_ok_count = 0
    r2_not_started_from_r1_ok = 0

    for a in athletes_list:
        ex = a.get("extra") or {}
        s1 = str(ex.get("s1") or "")
        s2 = str(ex.get("s2") or "")
        s3 = str(ex.get("s3") or "")
        st = str(a.get("status") or "").strip().upper()
        is_oc_val = a.get("is_on_course")
        # Respect explicit is_on_course=False (e.g. expired on-course athletes)
        can_be_oc = is_oc_val is not False
        r1_ms = a.get("r1_ms")
        r2_ms = a.get("r2_ms")
        r3_ms = a.get("r3_ms")
        r2_disp_up = str(a.get("r2_display") or "").strip().upper()
        r3_disp_up = str(a.get("r3_display") or "").strip().upper()
        inters = a.get("intermediates_cs") or {}
        speeds = a.get("speeds") or {}
        has_r2_split = any(str(k).startswith("i2") for k in inters) or any(
            str(k).startswith("sp2") for k in speeds
        )
        has_r3_split = any(str(k).startswith("i3") for k in inters) or any(
            str(k).startswith("sp3") for k in speeds
        )

        if can_be_oc and s3 == "ON_COURSE":
            on_course_r3 = True
        elif can_be_oc and s2 == "ON_COURSE":
            on_course_r2 = True
        elif can_be_oc and s1 == "ON_COURSE":
            on_course_r1 = True
        elif bool(is_oc_val):
            if r2_ms:
                on_course_r3 = True
            elif r1_ms:
                on_course_r2 = True
            else:
                on_course_r1 = True

        if (
            s1 not in ("", "NOT_STARTED", "DNS")
            or r1_ms
            or st in _STARTED_STATUSES
        ):
            r1_started += 1
        elif st == "NOT_STARTED":
            r1_not_started += 1

        if s1 == "OK" or r1_ms:
            r1_ok += 1
            if s2 == "OK" or r2_ms:
                r2_ok_count += 1
            elif s2 in ("", "NOT_STARTED") and st not in ("DNF2", "DSQ2", "DNS2", "DNQ2"):
                r2_not_started_from_r1_ok += 1

        if (
            (can_be_oc and s2 == "ON_COURSE")
            or s2 in ("OK", "DNF2", "DNF1", "DSQ", "DSQ2", "DNF")
            or r2_ms
            or st in ("DNF2", "DSQ2")
            or (r2_disp_up not in _NON_ACTIVE_DISP and (r2_disp_up != "ON COURSE" or can_be_oc))
            or has_r2_split
        ):
            any_r2_active = True

        if (
            (can_be_oc and s3 == "ON_COURSE")
            or s3 in ("OK", "DNF1", "DNF2", "DNF3", "DSQ", "DSQ3", "DNF")
            or r3_ms
            or st in ("DNF3", "DSQ3")
            or (r3_disp_up not in _NON_ACTIVE_DISP and (r3_disp_up != "ON COURSE" or can_be_oc))
            or has_r3_split
        ):
            any_r3_active = True

    if on_course_r3:
        return "RUN_3"
    if num_runs >= 3 and any_r3_active:
        return "RUN_3"
    if on_course_r2:
        return "RUN_2"
    if num_runs == 2 and any_r2_active:
        return "RUN_2"
    if num_runs >= 3 and any_r2_active:
        if lifecycle == LIFECYCLE_INTERMISSION or (r2_ok_count > 0 and r2_not_started_from_r1_ok == 0):
            return "BETWEEN_RUNS"
        return "RUN_2"

    if on_course_r1:
        return "RUN_1"

    if lifecycle == LIFECYCLE_PRE_RACE or r1_started == 0:
        return "START_LIST"

    if num_runs <= 1:
        return "RUN_1" if (online or r1_not_started > 0) else "OFFICIAL"

    has_r2_hint = any(
        kw in msg_low for kw in ("run 2", "2nd run", "second run", "manche 2", "2e manche")
    ) or any(
        any(kw in str(rep.get("label") or "").lower() for kw in ("run 2", "2nd run", "r2 start", "manche 2"))
        for rep in (pdf_reports or [])
    )

    if num_runs == 2:
        if r1_ok > 0 and (
            lifecycle == LIFECYCLE_INTERMISSION
            or r1_not_started == 0
            or (not online)
            or has_r2_hint
        ):
            return "BETWEEN_RUNS"
        return "RUN_1"

    if r1_ok > 0 and (lifecycle == LIFECYCLE_INTERMISSION or r1_not_started == 0 or has_r2_hint):
        return "BETWEEN_RUNS"
    return "RUN_1"


def build_live_race_response_from_db(
    *,
    meta: Dict[str, Any],
    athletes: Dict[str, Dict[str, Any]],
    deleted_log: Dict[str, int],
    requested_m: float,
    is_delta: bool,
    season_override: Optional[int],
    category_override: Optional[str],
    bulk_idx: Any,
    known_rev: Optional[int],
    known_epoch: Optional[str],
    known_rules: Optional[str],
    compact: bool,
    sync_source: str,
    upstream_fetched: bool,
    routed_from_db_count: int,
    updated_athletes_count: int,
    derived_patched_count: int,
    recommended_poll_ms: Optional[int],
    rate_guarded: bool = False,
    retry_after_seconds: Optional[float] = None,
    now: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Assemble a LiveRaceResponse directly from stored DB state, computing custom
    season/category overrides on the fly without hitting upstream, and emitting
    ultra-compact incremental patches when `compact=True` and client revision matches.
    """
    ts_now = get_sync_now() if now is None else now
    src_type = str(meta["source_type"])
    lt_id = int(meta["lt_id"])
    header_meta = meta["header_meta"]
    hide_mode = int(meta.get("hide_times_mode", 0))
    online = bool(meta.get("online", False))
    num_runs = int(meta.get("num_runs", 2))
    is_non_fis = src_type in ("C2", "N")

    rules_tables = bulk_idx.rules_tables if bulk_idx else None

    if is_non_fis:
        eff_season = int(meta.get("default_season", 2027))
        eff_cat = src_type
        disc_code = "SL"
        gender_code = header_meta.get("gender", "")
        f_value = 0
        max_points = 0.0
        adder = 0.0
        z_value = 0.0
        penalty_dict = copy.deepcopy(meta.get("default_penalty") or {})
        leader_ms = meta.get("leader_time_ms")
        leader_disp = meta.get("leader_time_display")
        custom_override = False
        rules_sig = f"{eff_season}:{eff_cat}"
        override_derived: Dict[str, Tuple[Optional[int], Optional[int], Optional[float], Optional[float]]] = {}
    else:
        disc_code = normalize_discipline(header_meta.get("discipline", ""))
        gender_code = header_meta.get("gender") if header_meta.get("gender") in ("M", "W") else "M"
        default_season = int(meta.get("default_season", 2027))
        stored_default_cat = str(meta.get("default_category", "FIS"))
        raw_fis_cat = header_meta.get("fis_category")
        if raw_fis_cat:
            default_cat = normalize_category(raw_fis_cat)
        else:
            inferred_cat = infer_category_from_race_text(header_meta.get("name"))
            default_cat = (
                inferred_cat
                if (stored_default_cat == "FIS" and inferred_cat)
                else normalize_category(stored_default_cat)
            )
        eff_season = int(season_override) if season_override is not None else default_season
        eff_cat = normalize_category(category_override) if category_override else default_cat
        rules_sig = f"{eff_season}:{eff_cat}"
        custom_override = (eff_season != default_season) or (eff_cat != stored_default_cat)

        dis_params = get_discipline_params(disc_code, gender_code, rules_tables)
        cat_params = get_category_params(eff_cat, eff_season, disc_code, gender_code, rules_tables)
        f_value = int(dis_params["f_value"])
        max_points = float(dis_params["max_points"])
        adder = float(cat_params["adder"])
        z_value = float(cat_params["z_value"])

        override_derived = {}
        if hide_mode in (1, 2):
            penalty_dict = _hidden_penalty_dict(cat_params, hide_mode)
            leader_ms = None
            leader_disp = None
        elif not custom_override and meta.get("default_penalty") is not None:
            penalty_dict = copy.deepcopy(meta["default_penalty"])
            leader_ms = meta.get("leader_time_ms")
            leader_disp = meta.get("leader_time_display")
        else:
            # Compute custom season/category override cleanly from DB athletes (ZERO upstream calls!)
            ordered = sorted(athletes.values(), key=lambda x: x.get("seq_order", 0))
            has_live = online or any(
                a["status"] in ("NOT_STARTED", "ON_COURSE", "RUN1_FINISHED", "PENDING_R2", "PENDING_R3")
                for a in ordered
            )
            pen_inputs = [
                {
                    "bib": a["bib"],
                    "name": a["name"],
                    "nation": a["nation"],
                    "fis_code": a["fis_code"],
                    "list_points": _fis_points_decimal(a["fis_points"]),
                    "total_ms": a["total_ms"],
                    "status": a["status"],
                    "prior_runs_ms": a.get("prior_runs_ms"),
                    "elapsed_live_ms": a.get("elapsed_live_ms"),
                    "is_on_course": bool(a.get("is_on_course")),
                    "is_on_final_run": bool(a.get("is_on_final_run")),
                }
                for a in ordered
            ]
            calc_out = calculate_penalty(
                discipline=disc_code,
                gender=gender_code,
                category=cat_params["category"],
                season=eff_season,
                competitors=pen_inputs,
                is_live_in_progress=has_live,
                rules_tables=rules_tables,
            )
            penalty_dict = calc_out["penalty"]
            leader_ms = calc_out["leader_time_ms"]
            leader_disp = calc_out["leader_time_display"]
            for a, c_res in zip(ordered, calc_out["competitor_results"]):
                diff_v = (
                    (a["total_ms"] - leader_ms)
                    if (a["status"] == "QLF" and a["total_ms"] and leader_ms)
                    else None
                )
                override_derived[a["athlete_key"]] = (
                    c_res["rank"],
                    diff_v,
                    c_res["race_points"],
                    c_res["expected_fis_points"],
                )

    rev = int(meta["revision"])
    db_epoch = str(meta["db_epoch"])
    can_compact = (
        compact
        and known_rev is not None
        and known_rev > 0
        and known_epoch == db_epoch
        and (not known_rules or known_rules == rules_sig)
        and known_rev <= rev
        and known_rev >= int(meta.get("last_reset_rev", 1))
        and known_rev >= int(meta.get("last_hht_change_rev", 1))
        and known_rev >= int(meta.get("last_structure_change_rev", 1))
        and hide_mode != 2
    )

    any_on_course = any(bool(a.get("is_on_course")) for a in athletes.values())

    delta_mode = "full"
    racers_out: List[Dict[str, Any]] = []
    updated_racers_out: Optional[List[Dict[str, Any]]] = None
    derived_patches_out: Optional[List[Dict[str, Any]]] = None
    removed_keys_out: Optional[List[str]] = None

    if can_compact:
        if known_rev == rev and (not any_on_course or not upstream_fetched):
            delta_mode = "not_modified"
            updated_racers_out = []
            derived_patches_out = []
            removed_keys_out = []
        else:
            delta_mode = "patch"
            upd_rows: List[Dict[str, Any]] = []
            der_patches: List[Dict[str, Any]] = []
            last_scoring_rev = int(meta.get("last_scoring_rev", 1))

            for ak, a in athletes.items():
                is_upd = int(a.get("updated_rev", 1)) > known_rev or bool(a.get("is_on_course"))
                if is_upd:
                    row = _athlete_to_racer_row(a)
                    if custom_override and ak in override_derived:
                        rk, df, rp, ep = override_derived[ak]
                        row["rank"] = rk
                        row["diff_ms"] = df
                        row["race_points"] = rp
                        row["expected_fis_points"] = ep
                    if hide_mode in (1, 2):
                        _apply_hht_mask_to_row(row, hide_mode)
                    upd_rows.append(row)
                else:
                    need_derived = (
                        int(a.get("derived_rev", 1)) > known_rev
                        if not custom_override
                        else (
                            last_scoring_rev > known_rev
                            and ak in override_derived
                            and (a["status"] == "QLF" or a["rank"] is not None)
                        )
                    )
                    if need_derived and hide_mode == 0:
                        if custom_override and ak in override_derived:
                            rk, df, rp, ep = override_derived[ak]
                        else:
                            rk = a["rank"]
                            df = a["diff_ms"]
                            rp = a["race_points"]
                            ep = a["expected_fis_points"]
                        der_patches.append(
                            {
                                "athlete_key": ak,
                                "bib": a["bib"],
                                "rank": rk,
                                "diff_ms": df,
                                "race_points": rp,
                                "expected_fis_points": ep,
                            }
                        )

            rem_keys = [k for k, drev in (deleted_log or {}).items() if int(drev) > known_rev]
            updated_racers_out = upd_rows
            derived_patches_out = der_patches
            removed_keys_out = rem_keys
    else:
        ordered_athletes = sorted(athletes.values(), key=lambda x: x.get("seq_order", 0))
        for a in ordered_athletes:
            row = _athlete_to_racer_row(a)
            ak = a["athlete_key"]
            if custom_override and ak in override_derived:
                rk, df, rp, ep = override_derived[ak]
                row["rank"] = rk
                row["diff_ms"] = df
                row["race_points"] = rp
                row["expected_fis_points"] = ep
            if hide_mode in (1, 2):
                _apply_hht_mask_to_row(row, hide_mode)
            racers_out.append(row)
        if not is_non_fis:
            _sort_u_racer_rows(racers_out, hide_mode)

    lifecycle_str = str(meta.get("lifecycle", "LIVE_ACTIVE"))
    is_finalized = lifecycle_str == LIFECYCLE_FINALIZED
    run_phase = infer_run_phase_from_athletes(
        athletes.values(),
        num_runs=num_runs,
        lifecycle=lifecycle_str,
        online=online,
        message=str(header_meta.get("message", "") or ""),
        pdf_reports=header_meta.get("pdf_reports") or [],
    )
    race_date_iso, start_time_iso = format_iso_start_time(
        header_meta.get("start_time", ""),
        fallback_date=meta.get("race_date"),
    )
    sync_meta = {
        "source": sync_source,
        "lifecycle": lifecycle_str,
        "is_finalized": is_finalized,
        "revision": rev,
        "base_revision": known_rev if can_compact else None,
        "db_epoch": db_epoch,
        "rules_sig": rules_sig,
        "delta_mode": delta_mode,
        "recommended_poll_ms": None if is_finalized else recommended_poll_ms,
        "upstream_fetched": upstream_fetched,
        "rate_guarded": rate_guarded,
        "retry_after_seconds": round(retry_after_seconds, 1) if retry_after_seconds else None,
        "total_athletes": len(athletes),
        "finished_athletes": int(meta.get("finished_athletes", 0)),
        "routed_from_db_count": int(routed_from_db_count),
        "updated_athletes_count": (
            len(updated_racers_out) if updated_racers_out is not None else int(updated_athletes_count)
        ),
        "derived_patched_count": (
            len(derived_patches_out) if derived_patches_out is not None else int(derived_patched_count)
        ),
        "db_backend": race_db.backend_label,
        "finalize_reason": meta.get("finalize_reason"),
        "synced_at": round(ts_now, 3),
    }

    return {
        "lt_id": lt_id,
        "source_type": src_type,
        "server_stamp": float(meta.get("server_stamp", 0.0)),
        "requested_m": float(requested_m),
        "online": online,
        "is_delta": bool(is_delta),
        "refresh_seconds": int(meta.get("refresh_seconds", 30)),
        "num_runs": num_runs,
        "hide_times_mode": hide_mode,
        "run_phase": run_phase,
        "race": {
            "name": header_meta.get("name", ""),
            "discipline": header_meta.get("discipline", "") or disc_code,
            "discipline_code": disc_code,
            "gender": gender_code,
            "resort": header_meta.get("resort", ""),
            "country": header_meta.get("country", ""),
            "region": header_meta.get("region", ""),
            "race_date": race_date_iso or meta.get("race_date"),
            "start_time": start_time_iso,
            "fis_codex": None if is_non_fis else header_meta.get("fis_codex"),
            "national_codex": header_meta.get("national_codex"),
            "fis_race_id": None if is_non_fis else header_meta.get("fis_race_id"),
            "fis_live_codex": None,
            "ficr_id": None,
            "live_source": "live-timing",
            "category": eff_cat,
            "season": eff_season,
            "f_value": f_value,
            "max_points": max_points,
            "adder": adder,
            "z_value": z_value,
            "message": header_meta.get("message", ""),
            "source_type": src_type,
            "pdf_reports": header_meta.get("pdf_reports", []),
        },
        "penalty": penalty_dict,
        "leader_time_ms": leader_ms,
        "leader_time_display": leader_disp,
        "racers": racers_out,
        "sync": sync_meta,
        "updated_racers": updated_racers_out,
        "derived_patches": derived_patches_out,
        "removed_keys": removed_keys_out,
    }


def _recompute_u_derived_and_diff(
    *,
    athletes: Dict[str, Dict[str, Any]],
    changed_keys: Set[str],
    disc_code: str,
    gender_code: str,
    cat_code: str,
    season_int: int,
    online: bool,
    hide_mode: int,
    rules_tables: Optional[Dict[str, Any]],
    new_rev: int,
) -> Tuple[Dict[str, Any], Optional[int], Optional[str], List[str], bool]:
    """
    Recompute FIS penalty, ranks, time diffs, race_points, expected_fis_points
    using exact Decimal math, and return ONLY the untouched athlete keys whose
    derived fields actually changed (minimizing DB writes and network patches!).
    """
    cat_params = get_category_params(cat_code, season_int, disc_code, gender_code, rules_tables)
    if hide_mode in (1, 2):
        return _hidden_penalty_dict(cat_params, hide_mode), None, None, [], False

    ordered = sorted(athletes.values(), key=lambda x: x.get("seq_order", 0))
    has_live = online or any(
        a["status"] in ("NOT_STARTED", "ON_COURSE", "RUN1_FINISHED", "PENDING_R2", "PENDING_R3")
        for a in ordered
    )
    pen_inputs = [
        {
            "bib": a["bib"],
            "name": a["name"],
            "nation": a["nation"],
            "fis_code": a["fis_code"],
            "list_points": _fis_points_decimal(a["fis_points"]),
            "total_ms": a["total_ms"],
            "status": a["status"],
            "prior_runs_ms": a.get("prior_runs_ms"),
            "elapsed_live_ms": a.get("elapsed_live_ms"),
            "is_on_course": bool(a.get("is_on_course")),
            "is_on_final_run": bool(a.get("is_on_final_run")),
        }
        for a in ordered
    ]
    calc_out = calculate_penalty(
        discipline=disc_code,
        gender=gender_code,
        category=cat_params["category"],
        season=season_int,
        competitors=pen_inputs,
        is_live_in_progress=has_live,
        rules_tables=rules_tables,
    )
    penalty_dict = calc_out["penalty"]
    leader_ms = calc_out["leader_time_ms"]
    leader_disp = calc_out["leader_time_display"]

    derived_only_keys: List[str] = []
    any_derived_changed = False

    for a, c_res in zip(ordered, calc_out["competitor_results"]):
        ak = a["athlete_key"]
        new_rank = c_res["rank"]
        new_rp = c_res["race_points"]
        new_ep = c_res["expected_fis_points"]
        new_diff = (
            (a["total_ms"] - leader_ms)
            if (a["status"] == "QLF" and a["total_ms"] and leader_ms)
            else None
        )
        old_tuple = (a.get("rank"), a.get("diff_ms"), a.get("race_points"), a.get("expected_fis_points"))
        new_tuple = (new_rank, new_diff, new_rp, new_ep)
        if old_tuple != new_tuple:
            any_derived_changed = True
            if ak not in changed_keys:
                # Copy-on-write so L1 cached dict isn't mutated in place before commit
                a = dict(a)
                athletes[ak] = a
                derived_only_keys.append(ak)
            a["rank"] = new_rank
            a["diff_ms"] = new_diff
            a["race_points"] = new_rp
            a["expected_fis_points"] = new_ep
            a["derived_rev"] = new_rev

    return penalty_dict, leader_ms, leader_disp, derived_only_keys, any_derived_changed


def _recompute_non_fis_derived_and_diff(
    athletes: Dict[str, Dict[str, Any]],
    changed_keys: Set[str],
    new_rev: int,
    allow_ties: bool,
) -> Tuple[Optional[int], Optional[str], List[str], bool]:
    finishers = [a for a in athletes.values() if a["status"] == "QLF" and a.get("total_ms")]
    finishers.sort(key=lambda a: (a["total_ms"], a.get("seq_order", 0)))
    leader_ms = finishers[0]["total_ms"] if finishers else None
    leader_disp = format_ms(leader_ms) if leader_ms else None

    new_ranks: Dict[str, Tuple[Optional[int], Optional[int]]] = {}
    prev_ms: Optional[int] = None
    rk = 0
    for idx, f in enumerate(finishers, start=1):
        if allow_ties:
            if f["total_ms"] != prev_ms:
                rk = idx
                prev_ms = f["total_ms"]
            rank_val = rk
        else:
            rank_val = idx
        diff_val = (f["total_ms"] - leader_ms) if leader_ms else None
        new_ranks[f["athlete_key"]] = (rank_val, diff_val)

    derived_only_keys: List[str] = []
    any_changed = False
    for ak, a in list(athletes.items()):
        nr, nd = new_ranks.get(ak, (None, None))
        if (a.get("rank"), a.get("diff_ms")) != (nr, nd):
            any_changed = True
            if ak not in changed_keys:
                a = dict(a)
                athletes[ak] = a
                derived_only_keys.append(ak)
            a["rank"] = nr
            a["diff_ms"] = nd
            a["derived_rev"] = new_rev
    return leader_ms, leader_disp, derived_only_keys, any_changed


def _non_fis_penalty_dict(source_type: str, athletes: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    note = (
        "Club/Dual race (non-FIS); FIS penalty calculation does not apply."
        if source_type == "C2"
        else "NASTAR recreational race (non-FIS); FIS penalty calculation does not apply."
    )
    return {
        "status": "NON_FIS",
        "provisional_calc": None,
        "raw_calc": None,
        "adder": 0.0,
        "z_value": 0.0,
        "applied_penalty": None,
        "category_min": 0.0,
        "category_max": 999.0,
        "clamped": False,
        "double_max_triggered": False,
        "sum_a": 0.0,
        "sum_b": 0.0,
        "sum_c": 0.0,
        "a_pool": [],
        "b_pool": [],
        "finishers_count": sum(1 for a in athletes.values() if a["status"] == "QLF"),
        "starters_count": len(athletes),
        "fis_finishers_top10_count": 0,
        "fis_starters_count": 0,
        "confidence_note": note,
        "threats": [],
    }


def sync_live_race(
    *,
    lt_id: int,
    m: float,
    season: Optional[int],
    category: Optional[str],
    source_type: Optional[str],
    known_rev: Optional[int],
    known_epoch: Optional[str],
    known_rules: Optional[str],
    compact: bool,
    # Injected helpers from live_timing.py so existing mock.patch("api.hub.live_timing.*") works seamlessly
    normalize_source_type_fn: Callable[[Optional[str]], Optional[str]],
    endpoint_for_source_type_fn: Callable[[Optional[str]], Tuple[str, str]],
    decode_lt_bytes_fn: Callable[[bytes], str],
    clean_lt_text_fn: Callable[[str], str],
    parse_ht_mode_fn: Callable[[str], int],
    build_report_ref_fn: Callable[[int, str], Dict[str, Any]],
    has_final_results_report_fn: Optional[Callable[[List[Dict[str, Any]]], bool]] = None,
    normalize_gender_fn: Callable[[str], str],
    season_from_start_time_fn: Callable[[str, int], int],
    date_iso_from_start_time_fn: Callable[[str], Optional[str]],
    decode_run_token_fn: Callable[[str], Tuple[str, str, Optional[int]]],
    parse_daily_races_fn: Callable[..., Tuple[Optional[float], List[Dict[str, Any]]]],
    fetch_url_bytes_fn: Callable[..., bytes],
    get_bulk_index_fn: Callable[..., Any],
    daily_races_url_tpl: str,
    aj_race_url: str,
    sentinel_on_course: int,
    legacy_daily_summary_fn: Callable[[int], Optional[Dict[str, Any]]],
    legacy_race_source_fn: Callable[[int], Optional[str]],
    legacy_cache_daily_fn: Callable[[List[Dict[str, Any]]], None],
    legacy_set_race_source_fn: Callable[[int, str], None],
) -> Dict[str, Any]:
    """
    Master DB-backed live race sync orchestrator:
    1. Finalized races -> instant 100% DB read (ZERO upstream calls, ever).
    2. Live/settling races within freshness window -> instant DB read (ZERO upstream calls).
    3. Concurrent viewers -> singleflight coalesced into 1 upstream delta call using canonical server_stamp.
    4. Finished athletes -> routed straight from DB without re-parsing/re-enriching; only changed
       athletes & shifted derived fields (diffs/ranks/points) update.
    5. Upstream 429/503/network errors -> graceful DB fallback with adaptive backoff.
    """
    now = get_sync_now()
    explicit_src = normalize_source_type_fn(source_type)
    hint_src, db_daily_meta = race_db.get_race_source_hint(lt_id)
    daily_meta = db_daily_meta or legacy_daily_summary_fn(lt_id)

    known_src = explicit_src
    if known_src is None and hint_src:
        known_src = normalize_source_type_fn(hint_src)
    if known_src is None and daily_meta:
        known_src = normalize_source_type_fn(daily_meta.get("source_type"))
    if known_src is None:
        known_src = legacy_race_source_fn(lt_id)

    # Locate existing race in DB (fast L1/L2, or L3 remote on cold instance)
    existing_bundle: Optional[Tuple[Dict[str, Any], Dict[str, Dict[str, Any]], Dict[str, int]]] = None
    if known_src is not None:
        existing_bundle = race_db.load_race(known_src, lt_id, check_remote=True)
    else:
        found = race_db.find_race_any_source(lt_id, check_remote=True)
        if found is not None:
            known_src, f_meta, f_ath, f_del = found
            existing_bundle = (f_meta, f_ath, f_del)

    client_m = float(m) if m and m > 0 else 0.0

    # --- FAST PATH 1: Race is FINALIZED in DB -> 100% DB read, ZERO upstream calls EVER! ---
    if existing_bundle is not None:
        ex_meta, ex_athletes, ex_deletes = existing_bundle
        if ex_meta.get("lifecycle") == LIFECYCLE_FINALIZED:
            rate_guard.record_db_routed_hit()
            bulk_idx = get_bulk_index_fn()
            return build_live_race_response_from_db(
                meta=ex_meta,
                athletes=ex_athletes,
                deleted_log=ex_deletes,
                requested_m=client_m,
                is_delta=bool(client_m > 0),
                season_override=season,
                category_override=category,
                bulk_idx=bulk_idx,
                known_rev=known_rev,
                known_epoch=known_epoch,
                known_rules=known_rules,
                compact=compact,
                sync_source="database_final",
                upstream_fetched=False,
                routed_from_db_count=len(ex_athletes),
                updated_athletes_count=0,
                derived_patched_count=0,
                recommended_poll_ms=None,
                now=now,
            )

        # --- FAST PATH 2: Active/settling race within freshness window -> DB read (0 upstream calls) ---
        recheck_after = ex_meta.get("recheck_after")
        ex_stamp = float(ex_meta.get("server_stamp", 0.0))
        explicit_newer_watermark = client_m > 0 and client_m > ex_stamp
        baseline_drifted = client_m > 0 and (ex_stamp <= 0.0 or client_m > ex_stamp + 5.0)
        if (
            recheck_after is not None
            and now < float(recheck_after)
            and not explicit_newer_watermark
            and not baseline_drifted
        ):
            rate_guard.record_db_routed_hit()
            bulk_idx = get_bulk_index_fn()
            _, _, _, _, rec_poll_ms = classify_race_lifecycle(
                online=bool(ex_meta.get("online")),
                race_date_iso=ex_meta.get("race_date"),
                athletes=list(ex_athletes.values()),
                hide_times_mode=int(ex_meta.get("hide_times_mode", 0)),
                pdf_reports=(ex_meta.get("header_meta") or {}).get("pdf_reports") or [],
                refresh_seconds=int(ex_meta.get("refresh_seconds", 30)),
                last_data_change_at=float(ex_meta.get("last_data_change_at", now)),
                now=now,
            )
            return build_live_race_response_from_db(
                meta=ex_meta,
                athletes=ex_athletes,
                deleted_log=ex_deletes,
                requested_m=client_m,
                is_delta=bool(client_m > 0),
                season_override=season,
                category_override=category,
                bulk_idx=bulk_idx,
                known_rev=known_rev,
                known_epoch=known_epoch,
                known_rules=known_rules,
                compact=compact,
                sync_source="database_fresh",
                upstream_fetched=False,
                routed_from_db_count=len(ex_athletes),
                updated_athletes_count=0,
                derived_patched_count=0,
                recommended_poll_ms=rec_poll_ms,
                now=now,
            )

        # --- FAST PATH 3: Host in upstream rate-limit cooldown -> serve intact DB state gracefully ---
        _, endpoint_url_chk = endpoint_for_source_type_fn(known_src)
        in_cd, cd_rem = rate_guard.is_in_cooldown(extract_host(endpoint_url_chk))
        if in_cd:
            rate_guard.record_db_routed_hit()
            bulk_idx = get_bulk_index_fn()
            return build_live_race_response_from_db(
                meta=ex_meta,
                athletes=ex_athletes,
                deleted_log=ex_deletes,
                requested_m=client_m,
                is_delta=bool(client_m > 0),
                season_override=season,
                category_override=category,
                bulk_idx=bulk_idx,
                known_rev=known_rev,
                known_epoch=known_epoch,
                known_rules=known_rules,
                compact=compact,
                sync_source="database_rate_guarded",
                upstream_fetched=False,
                routed_from_db_count=len(ex_athletes),
                updated_athletes_count=0,
                derived_patched_count=0,
                recommended_poll_ms=int(max(15000, min(60000, cd_rem * 1000))),
                rate_guarded=True,
                retry_after_seconds=cd_rem,
                now=now,
            )

    # --- SLOW PATH (Coalesced via Singleflight!): Poll live-timing.com delta & merge with DB ---
    eff_src_initial, _ = endpoint_for_source_type_fn(known_src)
    # Include client_m in singleflight key ONLY when caller probes an explicit near-term watermark
    sf_m_suffix = (
        f":m{client_m}"
        if (
            existing_bundle is not None
            and client_m > float(existing_bundle[0].get("server_stamp", 0.0))
            and client_m <= float(existing_bundle[0].get("server_stamp", 0.0)) + 5.0
        )
        else ""
    )
    sf_key = f"live_sync:{eff_src_initial}:{lt_id}{sf_m_suffix}"

    def _poll_and_merge() -> Tuple[
        Dict[str, Any],
        Dict[str, Dict[str, Any]],
        Dict[str, int],
        float,
        bool,
        str,
        bool,
        int,
        int,
        int,
        Optional[int],
        bool,
        Optional[float],
    ]:
        nonlocal daily_meta
        t_now = get_sync_now()

        # Re-read DB inside singleflight in case another caller just updated/finalized this race
        cur_src = known_src
        cur_bundle = (
            race_db.load_race(cur_src, lt_id, check_remote=False)
            if cur_src is not None
            else None
        )
        if cur_bundle is None and cur_src is None:
            found_inner = race_db.find_race_any_source(lt_id, check_remote=False)
            if found_inner is not None:
                cur_src, f_m, f_a, f_d = found_inner
                cur_bundle = (f_m, f_a, f_d)

        if cur_bundle is not None:
            cm, ca, cd = cur_bundle
            if cm.get("lifecycle") == LIFECYCLE_FINALIZED:
                rate_guard.record_db_routed_hit()
                return (
                    cm, ca, cd, client_m, bool(client_m > 0), "database_final",
                    False, len(ca), 0, 0, None, False, None,
                )
            rc_after = cm.get("recheck_after")
            cm_stamp = float(cm.get("server_stamp", 0.0))
            inner_drifted = client_m > 0 and (cm_stamp <= 0.0 or client_m > cm_stamp + 5.0)
            if (
                rc_after is not None
                and t_now < float(rc_after)
                and not (client_m > 0 and client_m > cm_stamp)
                and not inner_drifted
            ):
                rate_guard.record_db_routed_hit()
                _, _, _, _, rec_ms = classify_race_lifecycle(
                    online=bool(cm.get("online")),
                    race_date_iso=cm.get("race_date"),
                    athletes=list(ca.values()),
                    hide_times_mode=int(cm.get("hide_times_mode", 0)),
                    pdf_reports=(cm.get("header_meta") or {}).get("pdf_reports") or [],
                    refresh_seconds=int(cm.get("refresh_seconds", 30)),
                    last_data_change_at=float(cm.get("last_data_change_at", t_now)),
                    now=t_now,
                )
                return (
                    cm, ca, cd, client_m, bool(client_m > 0), "database_fresh",
                    False, len(ca), 0, 0, rec_ms, False, None,
                )

        # Acquire optional distributed lock (Upstash KV) so multi-lambda cold races don't double-poll
        dist_token = race_db.acquire_remote_lock(eff_src_initial, lt_id, ttl_ms=8000)
        try:
            effective_src, endpoint_url = endpoint_for_source_type_fn(cur_src)
            if cur_bundle is None:
                upstream_m = 0.0
            else:
                db_stamp = float(cur_bundle[0].get("server_stamp", 0.0))
                if client_m > 0 and (db_stamp <= 0.0 or client_m > db_stamp + 5.0):
                    # Serverless container baseline drifted behind client m -> full m=0 resync
                    # so finish/DNF transitions in the gap are never dropped.
                    upstream_m = 0.0
                elif client_m > 0 and client_m > db_stamp:
                    upstream_m = client_m
                elif db_stamp > 0:
                    upstream_m = db_stamp
                else:
                    upstream_m = 0.0

            url = f"{endpoint_url}?r={lt_id}&m={upstream_m}&u=5"
            use_http_cache = upstream_m == 0.0 and cur_bundle is None
            cache_key = f"lt_race:{effective_src}:{lt_id}:m0"

            try:
                raw_bytes = fetch_url_bytes_fn(
                    url,
                    cache_key=cache_key,
                    ttl_seconds=5,
                    timeout=8,
                    use_cache=use_http_cache,
                    persist_tmp=use_http_cache,
                    retries=2,
                )
            except UpstreamRateLimitError as rl_exc:
                if cur_bundle is not None:
                    cm, ca, cd = cur_bundle
                    ra_s = max(10.0, rl_exc.retry_after)
                    race_db.touch_race_poll_window(
                        cm["source_type"],
                        lt_id,
                        server_stamp=float(cm["server_stamp"]),
                        lifecycle=str(cm["lifecycle"]),
                        online=bool(cm["online"]),
                        refresh_seconds=int(cm["refresh_seconds"]),
                        last_upstream_poll_at=t_now,
                        recheck_after=t_now + ra_s,
                    )
                    rate_guard.record_db_routed_hit()
                    return (
                        cm, ca, cd, client_m, bool(client_m > 0), "database_rate_guarded",
                        False, len(ca), 0, 0, int(min(60000, ra_s * 1000)), True, ra_s,
                    )
                raise
            except UpstreamError:
                if cur_bundle is not None:
                    cm, ca, cd = cur_bundle
                    race_db.touch_race_poll_window(
                        cm["source_type"],
                        lt_id,
                        server_stamp=float(cm["server_stamp"]),
                        lifecycle=str(cm["lifecycle"]),
                        online=bool(cm["online"]),
                        refresh_seconds=int(cm["refresh_seconds"]),
                        last_upstream_poll_at=t_now,
                        recheck_after=t_now + 10.0,
                    )
                    rate_guard.record_db_routed_hit()
                    return (
                        cm, ca, cd, client_m, bool(client_m > 0), "database_rate_guarded",
                        False, len(ca), 0, 0, 15000, True, 10.0,
                    )
                raise

            text_decoded = decode_lt_bytes_fn(raw_bytes).strip()
            if not text_decoded or text_decoded.startswith("invalidRaceID"):
                if cur_src:
                    race_db.delete_race(cur_src, lt_id)
                raise NotFoundError(f"Live-timing race {lt_id} not found")

            # Enrich daily_meta ONLY on cold load (or if codex still missing on m=0)
            if cur_bundle is None and (daily_meta is None or not daily_meta.get("fis_codex")):
                m_st = re.search(r"\|hST=([^|]+)", text_decoded[:2000])
                if m_st:
                    iso_date = date_iso_from_start_time_fn(m_st.group(1))
                    if iso_date:
                        # Check DB daily board FIRST before hitting network!
                        cached_board = race_db.get_daily_board(iso_date)
                        if cached_board and isinstance(cached_board.get("races"), list):
                            for dr in cached_board["races"]:
                                if dr.get("lt_id") == lt_id:
                                    daily_meta = dr
                                    break
                        if daily_meta is None or not daily_meta.get("fis_codex"):
                            try:
                                day_url = daily_races_url_tpl.format(year=int(iso_date[:4]), date=iso_date)
                                day_bytes = fetch_url_bytes_fn(
                                    day_url, cache_key=f"lt_daily:{iso_date}", ttl_seconds=3600
                                )
                                _, day_races = parse_daily_races_fn(day_bytes, date_str=iso_date)
                                legacy_cache_daily_fn(day_races)
                                race_db.save_race_source_hints(day_races)
                                for dr in day_races:
                                    if dr.get("lt_id") == lt_id:
                                        daily_meta = dr
                                        break
                            except Exception:
                                pass

            # Auto-upgrade cold C2 / N fetched via aj_race.php
            if explicit_src is None and endpoint_url == aj_race_url:
                m_hn = re.search(r"(?:^|\|)hN=(C2|N|C|U)=", text_decoded[:2000])
                detected_src = m_hn.group(1) if m_hn else None
                if detected_src is None and daily_meta:
                    detected_src = normalize_source_type_fn(daily_meta.get("source_type"))
                if detected_src in ("C2", "N"):
                    effective_src, endpoint_url = endpoint_for_source_type_fn(detected_src)
                    legacy_set_race_source_fn(lt_id, effective_src)
                    race_db.set_race_source_type(lt_id, effective_src)
                    # Re-check DB under upgraded source_type before refetching!
                    upgraded_bundle = race_db.load_race(effective_src, lt_id, check_remote=True)
                    if upgraded_bundle is not None and upgraded_bundle[0].get("lifecycle") == LIFECYCLE_FINALIZED:
                        um, ua, ud = upgraded_bundle
                        rate_guard.record_db_routed_hit()
                        return (
                            um, ua, ud, client_m, bool(client_m > 0), "database_final",
                            False, len(ua), 0, 0, None, False, None,
                        )
                    if "|*=CD|" not in text_decoded and "|*=R|" not in text_decoded:
                        redirect_url = f"{endpoint_url}?r={lt_id}&m={upstream_m}&u=5"
                        raw_bytes = fetch_url_bytes_fn(
                            redirect_url,
                            cache_key=f"lt_race:{effective_src}:{lt_id}:m0",
                            ttl_seconds=5,
                            timeout=8,
                            use_cache=use_http_cache,
                            persist_tmp=use_http_cache,
                            retries=2,
                        )
                        text_decoded = decode_lt_bytes_fn(raw_bytes).strip()
                        if not text_decoded or text_decoded.startswith("invalidRaceID"):
                            race_db.delete_race(effective_src, lt_id)
                            raise NotFoundError(f"Live-timing race {lt_id} not found")
                elif detected_src in ("C", "U"):
                    effective_src = detected_src

            # Now parse + merge into DB with per-race serialization lock so concurrent deltas never lose updates
            bulk_idx = get_bulk_index_fn()
            with shared_cache.lock_for(f"race_db_merge:{lt_id}"):
                latest_bundle = race_db.load_race(effective_src, lt_id, check_remote=False)
                if latest_bundle is None:
                    found_latest = race_db.find_race_any_source(lt_id, check_remote=False)
                    if found_latest is not None:
                        _, lm, la, ld = found_latest
                        latest_bundle = (lm, la, ld)
                return _merge_stream_into_db(
                    text=text_decoded,
                    lt_id=lt_id,
                    effective_src=effective_src,
                    upstream_m=upstream_m,
                    daily_meta=daily_meta,
                    bulk_idx=bulk_idx,
                    cur_bundle=latest_bundle if latest_bundle is not None else cur_bundle,
                    now=t_now,
                    clean_lt_text_fn=clean_lt_text_fn,
                    parse_ht_mode_fn=parse_ht_mode_fn,
                    build_report_ref_fn=build_report_ref_fn,
                    has_final_results_report_fn=has_final_results_report_fn,
                    normalize_gender_fn=normalize_gender_fn,
                    season_from_start_time_fn=season_from_start_time_fn,
                    date_iso_from_start_time_fn=date_iso_from_start_time_fn,
                    decode_run_token_fn=decode_run_token_fn,
                    legacy_set_race_source_fn=legacy_set_race_source_fn,
                )
        finally:
            race_db.release_remote_lock(eff_src_initial, lt_id, dist_token)

    (
        final_meta,
        final_athletes,
        final_deletes,
        resp_req_m,
        resp_is_delta,
        sync_source,
        upstream_fetched,
        routed_from_db_count,
        updated_athletes_count,
        derived_patched_count,
        recommended_poll_ms,
        rate_guarded,
        retry_after_s,
    ), was_coalesced = rate_guard.singleflight.do(sf_key, _poll_and_merge)

    if was_coalesced and upstream_fetched:
        # Coalesced waiter rode along on the single upstream fetch
        sync_source = "database_fresh"
        upstream_fetched = False

    bulk_idx = get_bulk_index_fn()
    return build_live_race_response_from_db(
        meta=final_meta,
        athletes=final_athletes,
        deleted_log=final_deletes,
        requested_m=resp_req_m,
        is_delta=resp_is_delta,
        season_override=season,
        category_override=category,
        bulk_idx=bulk_idx,
        known_rev=known_rev,
        known_epoch=known_epoch,
        known_rules=known_rules,
        compact=compact,
        sync_source=sync_source,
        upstream_fetched=upstream_fetched,
        routed_from_db_count=routed_from_db_count,
        updated_athletes_count=updated_athletes_count,
        derived_patched_count=derived_patched_count,
        recommended_poll_ms=recommended_poll_ms,
        rate_guarded=rate_guarded,
        retry_after_seconds=retry_after_s,
        now=get_sync_now(),
    )


def _merge_stream_into_db(
    *,
    text: str,
    lt_id: int,
    effective_src: str,
    upstream_m: float,
    daily_meta: Optional[Dict[str, Any]],
    bulk_idx: Any,
    cur_bundle: Optional[Tuple[Dict[str, Any], Dict[str, Dict[str, Any]], Dict[str, int]]],
    now: float,
    clean_lt_text_fn: Callable[[str], str],
    parse_ht_mode_fn: Callable[[str], int],
    build_report_ref_fn: Callable[[int, str], Dict[str, Any]],
    has_final_results_report_fn: Optional[Callable[[List[Dict[str, Any]]], bool]] = None,
    normalize_gender_fn: Callable[[str], str],
    season_from_start_time_fn: Callable[[str, int], int],
    date_iso_from_start_time_fn: Callable[[str], Optional[str]],
    decode_run_token_fn: Callable[[str], Tuple[str, str, Optional[int]]],
    legacy_set_race_source_fn: Callable[[int, str], None],
) -> Tuple[
    Dict[str, Any],
    Dict[str, Dict[str, Any]],
    Dict[str, int],
    float,
    bool,
    str,
    bool,
    int,
    int,
    int,
    Optional[int],
    bool,
    Optional[float],
]:
    tokens = [t for t in text.split("|") if t]
    ex_meta = cur_bundle[0] if cur_bundle else None
    ex_athletes = cur_bundle[1] if cur_bundle else {}
    ex_deletes = dict(cur_bundle[2]) if cur_bundle else {}

    server_stamp = float(ex_meta["server_stamp"]) if ex_meta else 0.0
    online = bool(ex_meta["online"]) if ex_meta else False
    refresh_seconds = int(ex_meta["refresh_seconds"]) if ex_meta else 30
    req_m = upstream_m

    if tokens and tokens[0].startswith("1="):
        parts = tokens[0].split("=")
        if len(parts) >= 5:
            try:
                req_m = float(parts[1])
            except ValueError:
                pass
            try:
                server_stamp = float(parts[2])
            except ValueError:
                pass
            online = parts[3].strip().upper() == "Y"
            try:
                refresh_seconds = int(parts[4])
            except ValueError:
                pass

    has_full_reset = any(t in ("clearC", "AllDeleted") for t in tokens)
    is_delta = bool(upstream_m > 0 and not has_full_reset)
    if ex_meta is not None and is_delta and not has_full_reset and server_stamp > 0:
        server_stamp = max(server_stamp, float(ex_meta.get("server_stamp", 0.0)))

    if ex_meta is not None:
        header_meta = copy.deepcopy(ex_meta["header_meta"])
        h_nr = int(ex_meta.get("h_nr", 0))
        if daily_meta:
            for meta_k in ("fis_codex", "national_codex", "fis_race_id", "fis_category"):
                if not header_meta.get(meta_k) and daily_meta.get(meta_k) is not None:
                    header_meta[meta_k] = daily_meta.get(meta_k)
            if not header_meta.get("pdf_reports") and daily_meta.get("pdf_reports"):
                header_meta["pdf_reports"] = list(daily_meta.get("pdf_reports", []))
    else:
        header_meta = {
            "source_type": (daily_meta or {}).get("source_type", effective_src or "U"),
            "name": (daily_meta or {}).get("name", ""),
            "discipline": (daily_meta or {}).get("discipline", ""),
            "gender": (daily_meta or {}).get("gender", ""),
            "country": (daily_meta or {}).get("country", ""),
            "region": (daily_meta or {}).get("region", ""),
            "resort": (daily_meta or {}).get("resort", ""),
            "start_time": (daily_meta or {}).get("start_time", ""),
            "fis_codex": (daily_meta or {}).get("fis_codex"),
            "national_codex": (daily_meta or {}).get("national_codex"),
            "fis_race_id": (daily_meta or {}).get("fis_race_id"),
            "fis_category": (daily_meta or {}).get("fis_category"),
            "hide_times_mode": (daily_meta or {}).get("hide_times_mode", 0),
            "message": (daily_meta or {}).get("message", ""),
            "pdf_reports": list((daily_meta or {}).get("pdf_reports", [])),
        }
        h_nr = 0

    raw_reports: List[str] = []
    for tok in tokens:
        if (
            tok in ("*=C", "*=R", "endC")
            or tok.startswith("b=")
            or (tok.startswith("r=") and "=" not in tok[2:])
        ):
            break
        if "=" not in tok:
            continue
        k, v = tok.split("=", 1)
        if k == "hNR":
            h_nr = int(v) if v.strip().isdigit() else 0
        elif k == "hN":
            if "=" in v:
                src, nm = v.split("=", 1)
                header_meta["source_type"] = src.strip() or "U"
                header_meta["name"] = clean_lt_text_fn(nm)
            else:
                header_meta["name"] = clean_lt_text_fn(v)
        elif k == "hT":
            if "=" in v:
                d_raw, g_raw = v.split("=", 1)
                header_meta["discipline"] = clean_lt_text_fn(d_raw)
                header_meta["gender"] = normalize_gender_fn(g_raw)
            else:
                header_meta["discipline"] = clean_lt_text_fn(v)
        elif k == "hC":
            if "=" in v:
                ctry, reg = v.split("=", 1)
                header_meta["country"] = clean_lt_text_fn(ctry)
                header_meta["region"] = clean_lt_text_fn(reg)
        elif k == "hR":
            header_meta["resort"] = clean_lt_text_fn(v)
        elif k == "hST":
            header_meta["start_time"] = clean_lt_text_fn(v)
        elif k == "hM":
            header_meta["message"] = clean_lt_text_fn(v)
        elif k == "hHT":
            header_meta["hide_times_mode"] = parse_ht_mode_fn(v)
        elif k == "hFCODE":
            header_meta["fis_codex"] = clean_lt_text_fn(v) or None
        elif k == "hUCODE":
            header_meta["national_codex"] = clean_lt_text_fn(v) or None
        elif k == "hP":
            raw_reports.append(v)

    if raw_reports:
        header_meta["pdf_reports"] = [build_report_ref_fn(lt_id, r) for r in raw_reports]

    src_type = header_meta.get("source_type", effective_src or "U")
    is_c2 = (
        src_type == "C2"
        or any(t == "*=C" for t in tokens)
        or (any(t == "*=R" for t in tokens) and any(t.startswith("I=") for t in tokens))
    )
    if is_c2:
        header_meta["source_type"] = "C2"
        legacy_set_race_source_fn(lt_id, "C2")
        race_db.set_race_source_type(lt_id, "C2")
        return _merge_c2_stream(
            tokens=tokens,
            lt_id=lt_id,
            server_stamp=server_stamp,
            req_m=req_m,
            online=online,
            refresh_seconds=refresh_seconds,
            header_meta=header_meta,
            is_delta=is_delta,
            has_full_reset=has_full_reset,
            ex_meta=ex_meta if (ex_meta and ex_meta.get("source_type") == "C2") else None,
            ex_athletes=ex_athletes if (ex_meta and ex_meta.get("source_type") == "C2") else {},
            ex_deletes=ex_deletes if (ex_meta and ex_meta.get("source_type") == "C2") else {},
            now=now,
            clean_lt_text_fn=clean_lt_text_fn,
            season_from_start_time_fn=season_from_start_time_fn,
            date_iso_from_start_time_fn=date_iso_from_start_time_fn,
        )

    is_nastar = (
        src_type == "N"
        or any(t.startswith("Crs1=") for t in tokens)
        or (any(t == "*=R" for t in tokens) and any(t.startswith("x=") for t in tokens))
        or any(t.startswith("r=") and "=" not in t[2:] for t in tokens)
    )
    if is_nastar:
        header_meta["source_type"] = "N"
        legacy_set_race_source_fn(lt_id, "N")
        race_db.set_race_source_type(lt_id, "N")
        return _merge_nastar_stream(
            tokens=tokens,
            lt_id=lt_id,
            server_stamp=server_stamp,
            req_m=req_m,
            online=online,
            refresh_seconds=refresh_seconds,
            header_meta=header_meta,
            is_delta=is_delta,
            has_full_reset=has_full_reset,
            ex_meta=ex_meta if (ex_meta and ex_meta.get("source_type") == "N") else None,
            ex_athletes=ex_athletes if (ex_meta and ex_meta.get("source_type") == "N") else {},
            ex_deletes=ex_deletes if (ex_meta and ex_meta.get("source_type") == "N") else {},
            now=now,
            clean_lt_text_fn=clean_lt_text_fn,
            season_from_start_time_fn=season_from_start_time_fn,
            date_iso_from_start_time_fn=date_iso_from_start_time_fn,
        )

    # Standard U / C race stream
    src_type = "C" if src_type == "C" else "U"
    header_meta["source_type"] = src_type
    legacy_set_race_source_fn(lt_id, src_type)
    race_db.set_race_source_type(lt_id, src_type)

    return _merge_u_stream(
        tokens=tokens,
        lt_id=lt_id,
        src_type=src_type,
        server_stamp=server_stamp,
        req_m=req_m,
        online=online,
        refresh_seconds=refresh_seconds,
        h_nr=h_nr,
        header_meta=header_meta,
        is_delta=is_delta,
        has_full_reset=has_full_reset,
        bulk_idx=bulk_idx,
        ex_meta=ex_meta if (ex_meta and ex_meta.get("source_type") in ("U", "C")) else None,
        ex_athletes=ex_athletes if (ex_meta and ex_meta.get("source_type") in ("U", "C")) else {},
        ex_deletes=ex_deletes if (ex_meta and ex_meta.get("source_type") in ("U", "C")) else {},
        now=now,
        clean_lt_text_fn=clean_lt_text_fn,
        season_from_start_time_fn=season_from_start_time_fn,
        date_iso_from_start_time_fn=date_iso_from_start_time_fn,
        decode_run_token_fn=decode_run_token_fn,
        has_final_results_report_fn=has_final_results_report_fn,
    )


def _merge_u_stream(
    *,
    tokens: List[str],
    lt_id: int,
    src_type: str,
    server_stamp: float,
    req_m: float,
    online: bool,
    refresh_seconds: int,
    h_nr: int,
    header_meta: Dict[str, Any],
    is_delta: bool,
    has_full_reset: bool,
    bulk_idx: Any,
    ex_meta: Optional[Dict[str, Any]],
    ex_athletes: Dict[str, Dict[str, Any]],
    ex_deletes: Dict[str, int],
    now: float,
    clean_lt_text_fn: Callable[[str], str],
    season_from_start_time_fn: Callable[[str, int], int],
    date_iso_from_start_time_fn: Callable[[str], Optional[str]],
    decode_run_token_fn: Callable[[str], Tuple[str, str, Optional[int]]],
    has_final_results_report_fn: Optional[Callable[[List[Dict[str, Any]]], bool]] = None,
) -> Tuple[
    Dict[str, Any],
    Dict[str, Dict[str, Any]],
    Dict[str, int],
    float,
    bool,
    str,
    bool,
    int,
    int,
    int,
    Optional[int],
    bool,
    Optional[float],
]:
    season_int = season_from_start_time_fn(header_meta.get("start_time", ""), 2027)
    disc_code = normalize_discipline(header_meta.get("discipline", ""))
    gender_code = header_meta.get("gender") if header_meta.get("gender") in ("M", "W") else "M"
    race_date_iso = date_iso_from_start_time_fn(header_meta.get("start_time", ""))

    # Enrich codex / category / race_id from AL2027rac.csv if matched
    codex = header_meta.get("fis_codex")
    if codex and codex.isdigit() and bulk_idx:
        rac_hit = bulk_idx.races_by_season_codex.get((season_int, int(codex)))
        if rac_hit:
            header_meta["fis_race_id"] = header_meta.get("fis_race_id") or rac_hit["race_id"]
            if rac_hit.get("category"):
                header_meta["fis_category"] = rac_hit["category"]

    if not header_meta.get("fis_category"):
        inferred_cat = infer_category_from_race_text(header_meta.get("name"))
        if inferred_cat:
            header_meta["fis_category"] = inferred_cat

    cat_code = normalize_category(header_meta.get("fis_category") or "FIS")
    hide_mode = int(header_meta.get("hide_times_mode", 0))

    # Parse ONLY competitor blocks present in this upstream payload
    parsed_blocks: List[Tuple[Dict[str, Any], Set[str]]] = []
    cur: Optional[Dict[str, Any]] = None
    cur_keys: Set[str] = set()
    in_photos = False
    for tok in tokens:
        if tok == "endC" or tok.startswith("*=Photos"):
            if cur is not None:
                parsed_blocks.append((cur, cur_keys))
                cur = None
                cur_keys = set()
            if tok.startswith("*=Photos"):
                in_photos = True
            continue
        if in_photos:
            continue
        if tok.startswith("b="):
            if cur is not None:
                parsed_blocks.append((cur, cur_keys))
            bib_str = tok[2:].strip()
            cur = {
                "bib": int(bib_str) if bib_str.isdigit() else 0,
                "name": "",
                "nation": "",
                "club": "",
                "category_class": "",
                "fis_code": None,
                "fp_raw": None,
                "national_id": None,
                "up_raw": None,
                "my_stamp": None,
                "r1_raw": "",
                "r2_raw": "",
                "r3_raw": "",
                "tt": "",
                "tm": None,
                "intermediates_cs": {},
                "speeds": {},
            }
            cur_keys = {"bib"}
            continue
        if cur is None or "=" not in tok:
            continue
        k, v = tok.split("=", 1)
        if k == "m":
            cur["name"] = clean_lt_text_fn(v)
            cur_keys.add("m")
        elif k == "t":
            cur["nation"] = clean_lt_text_fn(v)
            cur_keys.add("t")
        elif k == "c":
            cur["club"] = clean_lt_text_fn(v)
            cur_keys.add("c")
        elif k == "s":
            cur["category_class"] = clean_lt_text_fn(v)
            cur_keys.add("s")
        elif k == "fn":
            cur["fis_code"] = clean_lt_text_fn(v) or None
            cur_keys.add("fn")
        elif k == "fp":
            cur["fp_raw"] = v.strip()
            cur_keys.add("fp")
        elif k == "un":
            cur["national_id"] = clean_lt_text_fn(v) or None
            cur_keys.add("un")
        elif k == "up":
            cur["up_raw"] = v.strip()
            cur_keys.add("up")
        elif k == "ms":
            try:
                cur["my_stamp"] = float(v.strip())
                cur_keys.add("ms")
            except ValueError:
                pass
        elif k == "r1":
            cur["r1_raw"] = v
            cur_keys.add("r1")
        elif k == "r2":
            cur["r2_raw"] = v
            cur_keys.add("r2")
        elif k == "r3":
            cur["r3_raw"] = v
            cur_keys.add("r3")
        elif k == "tt":
            cur["tt"] = clean_lt_text_fn(v)
            cur_keys.add("tt")
        elif k == "tm":
            try:
                tm_int = int(v.strip())
                cur["tm"] = tm_int if tm_int > 0 else None
                cur_keys.add("tm")
            except ValueError:
                pass
        elif re.match(r"^i[123][1-6]$", k):
            _, cs_str = v.split("=", 1) if "=" in v else ("", v)
            try:
                cs_int = int(cs_str.strip())
                if 0 < cs_int < 2147483500:
                    cur["intermediates_cs"][k] = cs_int
            except ValueError:
                pass
        elif re.match(r"^sp[123][1-3]$", k):
            sp_disp, _ = v.split("=", 1) if "=" in v else (v, "")
            if clean_lt_text_fn(sp_disp):
                cur["speeds"][k] = clean_lt_text_fn(sp_disp)
    if cur is not None:
        parsed_blocks.append((cur, cur_keys))

    src_switched = ex_meta is not None and ex_meta.get("source_type") != src_type
    if src_switched and ex_meta is not None:
        race_db.delete_race(str(ex_meta["source_type"]), lt_id)
    is_full_reset = (ex_meta is None) or has_full_reset or src_switched
    prev_header = ex_meta["header_meta"] if ex_meta else None
    header_changed = (
        is_full_reset
        or header_meta != prev_header
        or h_nr != int(ex_meta.get("h_nr", 0))
        or online != bool(ex_meta.get("online"))
    )
    hht_changed = (ex_meta is not None) and (hide_mode != int(ex_meta.get("hide_times_mode", 0)))
    has_official_fis = race_db.has_official_fis_race_for_codex(season_int, codex)

    # --- ZERO-WORK HEARTBEAT FAST PATH (0 parsed blocks & header unchanged) ---
    if not is_full_reset and not parsed_blocks and not header_changed and ex_meta is not None:
        on_course_keys = [ak for ak, a in ex_athletes.items() if a.get("is_on_course")]
        stamp_advanced = server_stamp != float(ex_meta.get("server_stamp", 0.0))

        if not on_course_keys or not stamp_advanced:
            # 100% unchanged heartbeat — ZERO athlete parsing, ZERO penalty recalc, ZERO athlete DB writes!
            lifecycle, is_fin, fin_reason, recheck_s, rec_poll_ms = classify_race_lifecycle(
                online=online,
                race_date_iso=race_date_iso,
                athletes=list(ex_athletes.values()),
                hide_times_mode=hide_mode,
                pdf_reports=header_meta.get("pdf_reports") or [],
                refresh_seconds=refresh_seconds,
                last_data_change_at=float(ex_meta.get("last_data_change_at", now)),
                now=now,
                has_official_fis_results=has_official_fis,
            )
            race_db.touch_race_poll_window(
                src_type,
                lt_id,
                server_stamp=server_stamp,
                lifecycle=lifecycle,
                online=online,
                refresh_seconds=refresh_seconds,
                last_upstream_poll_at=now,
                recheck_after=None if is_fin else (now + float(recheck_s or 5.0)),
                finalized_at=now if is_fin else None,
                finalize_reason=fin_reason,
            )
            refreshed = race_db.load_race(src_type, lt_id, check_remote=False)
            out_meta = refreshed[0] if refreshed else ex_meta
            return (
                out_meta,
                ex_athletes,
                ex_deletes,
                req_m,
                is_delta,
                "live_delta",
                True,
                len(ex_athletes),
                0,
                0,
                rec_poll_ms,
                False,
                None,
            )

        # Heartbeat WITH active ON_COURSE skier(s): route ALL finished athletes straight from DB,
        # update ONLY the 1-2 ON_COURSE skiers' elapsed time & projected points!
        new_rev = int(ex_meta["revision"]) + 1
        athletes_map = dict(ex_athletes)
        changed_keys: Set[str] = set()
        num_runs = int(ex_meta["num_runs"])

        for ak in on_course_keys:
            old_a = athletes_map[ak]
            a = dict(old_a)
            ex_extra = a.get("extra") or {}
            s1, s2, s3 = ex_extra.get("s1", ""), ex_extra.get("s2", ""), ex_extra.get("s3", "")
            run_num = 3 if s3 == "ON_COURSE" else (2 if s2 == "ON_COURSE" else 1)
            new_elapsed = _calc_elapsed_live_ms(
                run_num, a.get("my_stamp"), a.get("intermediates_cs") or {}, server_stamp
            )
            a["elapsed_live_ms"] = new_elapsed
            a["updated_rev"] = new_rev
            a["derived_rev"] = new_rev
            athletes_map[ak] = a
            changed_keys.add(ak)

        expired_hb = _reconcile_on_course_bounds(
            athletes_map=athletes_map,
            disc_code=disc_code,
            num_runs=num_runs,
            online=online,
            server_stamp=server_stamp,
            new_rev=new_rev,
        )
        changed_keys |= expired_hb

        rules_tables = bulk_idx.rules_tables if bulk_idx else None
        pen_dict, leader_ms, leader_disp, derived_only, any_der = _recompute_u_derived_and_diff(
            athletes=athletes_map,
            changed_keys=changed_keys,
            disc_code=disc_code,
            gender_code=gender_code,
            cat_code=cat_code,
            season_int=season_int,
            online=online,
            hide_mode=hide_mode,
            rules_tables=rules_tables,
            new_rev=new_rev,
        )
        lifecycle, is_fin, fin_reason, recheck_s, rec_poll_ms = classify_race_lifecycle(
            online=online,
            race_date_iso=race_date_iso,
            athletes=list(athletes_map.values()),
            hide_times_mode=hide_mode,
            pdf_reports=header_meta.get("pdf_reports") or [],
            refresh_seconds=refresh_seconds,
            last_data_change_at=float(ex_meta.get("last_data_change_at", now)),
            now=now,
            has_official_fis_results=has_official_fis,
        )
        new_meta = dict(ex_meta)
        new_meta.update(
            {
                "server_stamp": server_stamp,
                "revision": new_rev,
                "online": online,
                "refresh_seconds": refresh_seconds,
                "lifecycle": lifecycle,
                "leader_time_ms": leader_ms,
                "leader_time_display": leader_disp,
                "default_penalty": pen_dict,
                "last_upstream_poll_at": now,
                "recheck_after": None if is_fin else (now + float(recheck_s or 4.0)),
                "finalized_at": now if is_fin else new_meta.get("finalized_at"),
                "finalize_reason": fin_reason or new_meta.get("finalize_reason"),
                "updated_at": now,
            }
        )
        race_db.save_race_delta(
            meta=new_meta,
            all_athletes=athletes_map,
            changed_athlete_keys=list(changed_keys),
            derived_only_keys=derived_only,
            deleted_keys=[],
            deleted_log=ex_deletes,
            full_replace=False,
        )
        return (
            new_meta,
            athletes_map,
            ex_deletes,
            req_m,
            is_delta,
            "live_delta",
            True,
            max(0, len(athletes_map) - len(changed_keys)),
            len(changed_keys),
            len(derived_only),
            rec_poll_ms,
            False,
            None,
        )

    # --- GENERAL MERGE WITH INTELLIGENT FINISHED-ATHLETE DB ROUTING ---
    new_rev = 1 if ex_meta is None else (int(ex_meta["revision"]) + 1)
    db_epoch = ex_meta["db_epoch"] if ex_meta is not None else uuid.uuid4().hex[:10]

    athletes_map: Dict[str, Dict[str, Any]] = {} if is_full_reset else dict(ex_athletes)
    next_seq = 0 if is_full_reset else (
        max((int(a.get("seq_order", 0)) for a in athletes_map.values()), default=-1) + 1
    )
    if is_full_reset:
        ex_deletes = {}

    # Build fast lookup maps for delta matching (bib / fis_code / name)
    key_by_bib: Dict[int, str] = {}
    key_by_fis: Dict[str, str] = {}
    for ak, a in athletes_map.items():
        if a["bib"] > 0:
            key_by_bib[a["bib"]] = ak
        if a.get("fis_code"):
            key_by_fis[str(a["fis_code"])] = ak

    raw_changed_keys: Set[str] = set()
    merged_raw_by_key: Dict[str, Dict[str, Any]] = {}

    for block, present_keys in parsed_blocks:
        match_key: Optional[str] = None
        bib_val = int(block.get("bib") or 0)
        if bib_val > 0 and bib_val in key_by_bib:
            match_key = key_by_bib[bib_val]
        elif block.get("fis_code") and str(block["fis_code"]) in key_by_fis:
            match_key = key_by_fis[str(block["fis_code"])]
        elif block.get("name"):
            for ak, a in athletes_map.items():
                if a["bib"] == 0 and a["name"] == block["name"]:
                    match_key = ak
                    break
        elif not is_full_reset:
            continue

        if match_key is None:
            ak = _u_athlete_key(block)
            if ak in athletes_map:
                # Rare duplicate bib=0 fallback
                ak = f"{ak}#{next_seq}"
            raw_merged = block
            new_hash = _u_raw_hash(raw_merged)
            merged_raw_by_key[ak] = raw_merged
            raw_changed_keys.add(ak)
            athletes_map[ak] = {
                "athlete_key": ak,
                "seq_order": next_seq,
                "bib": bib_val,
                "content_hash": new_hash,
                "_is_new": True,
            }
            next_seq += 1
            if bib_val > 0:
                key_by_bib[bib_val] = ak
            if raw_merged.get("fis_code"):
                key_by_fis[str(raw_merged["fis_code"])] = ak
        else:
            existing = athletes_map[match_key]
            ex_extra = existing.get("extra") or {}
            if "m" in present_keys:
                raw_merged = block
            else:
                raw_merged = {
                    "bib": existing["bib"],
                    "name": existing["name"],
                    "nation": existing["nation"],
                    "club": existing["club"],
                    "category_class": existing["category_class"],
                    "fis_code": existing["fis_code"],
                    "fp_raw": ex_extra.get("fp_raw"),
                    "national_id": existing["national_id"],
                    "up_raw": ex_extra.get("up_raw"),
                    "my_stamp": existing["my_stamp"],
                    "r1_raw": existing["r1_raw"],
                    "r2_raw": existing["r2_raw"],
                    "r3_raw": existing["r3_raw"],
                    "tt": ex_extra.get("tt_raw", existing["total_display"]),
                    "tm": existing["tm"],
                    "intermediates_cs": dict(existing.get("intermediates_cs") or {}),
                    "speeds": dict(existing.get("speeds") or {}),
                }
                field_map = {
                    "t": "nation",
                    "c": "club",
                    "s": "category_class",
                    "fn": "fis_code",
                    "fp": "fp_raw",
                    "un": "national_id",
                    "up": "up_raw",
                    "ms": "my_stamp",
                    "r1": "r1_raw",
                    "r2": "r2_raw",
                    "r3": "r3_raw",
                    "tt": "tt",
                    "tm": "tm",
                }
                for tok_k, dict_k in field_map.items():
                    if tok_k in present_keys:
                        raw_merged[dict_k] = block[dict_k]
                if block["intermediates_cs"]:
                    raw_merged["intermediates_cs"].update(block["intermediates_cs"])
                if block["speeds"]:
                    raw_merged["speeds"].update(block["speeds"])

            new_hash = _u_raw_hash(raw_merged)
            # Intelligent accuracy check: even for already-finished athletes, if hash differs
            # (e.g. jury DSQ / timing correction / provisional rerun), ALWAYS process the update!
            if existing.get("content_hash") != new_hash:
                merged_raw_by_key[match_key] = raw_merged
                raw_changed_keys.add(match_key)

    # Decode run tokens ONLY for raw_changed_keys! Untouched DB athletes already have s1/s2/s3 cached!
    decoded_cache: Dict[str, Tuple[str, str, Optional[int], str, str, Optional[int], str, str, Optional[int]]] = {}
    for ak in raw_changed_keys:
        c = merged_raw_by_key[ak]
        r1_d, s1, r1_ms = decode_run_token_fn(c["r1_raw"]) if c["r1_raw"] else ("", "NOT_STARTED", None)
        r2_d, s2, r2_ms = decode_run_token_fn(c["r2_raw"]) if c["r2_raw"] else ("", "NOT_STARTED", None)
        r3_d, s3, r3_ms = decode_run_token_fn(c["r3_raw"]) if c["r3_raw"] else ("", "NOT_STARTED", None)
        decoded_cache[ak] = (r1_d, s1, r1_ms, r2_d, s2, r2_ms, r3_d, s3, r3_ms)

    # Detect num_runs across field without re-decoding untouched DB athletes!
    any_r3_active = False
    any_r2_active = False
    any_r1_valid_with_pending_r2 = False
    any_r1_ok_r2_dns = False
    any_r1_ok_tt_eq_r1 = False
    all_r2_not_started_or_dns = True

    for ak, a in athletes_map.items():
        if ak in decoded_cache:
            r1_d, s1, _, _, s2, _, _, s3, _ = decoded_cache[ak]
            raw_cur = merged_raw_by_key[ak]
            tt_raw = raw_cur["tt"]
            inters = raw_cur.get("intermediates_cs") or {}
            speeds = raw_cur.get("speeds") or {}
        else:
            ex_extra = a.get("extra") or {}
            s1 = ex_extra.get("s1", "NOT_STARTED")
            s2 = ex_extra.get("s2", "NOT_STARTED")
            s3 = ex_extra.get("s3", "NOT_STARTED")
            r1_d = a.get("r1_display", "")
            tt_raw = ex_extra.get("tt_raw", a.get("total_display", ""))
            inters = a.get("intermediates_cs") or {}
            speeds = a.get("speeds") or {}

        has_r2_split = any(str(k).startswith("i2") for k in inters) or any(
            str(k).startswith("sp2") for k in speeds
        )
        has_r3_split = any(str(k).startswith("i3") for k in inters) or any(
            str(k).startswith("sp3") for k in speeds
        )

        if s3 in ("OK", "ON_COURSE", "DNF1", "DNF2", "DNF3", "DSQ", "DSQ3", "DNF") or has_r3_split:
            any_r3_active = True
        if s2 in ("OK", "ON_COURSE", "DNF2", "DNF1", "DSQ", "DSQ2", "DNF") or has_r2_split:
            any_r2_active = True
        if s1 == "OK" and s2 == "NOT_STARTED" and tt_raw != r1_d:
            any_r1_valid_with_pending_r2 = True
        if s1 == "OK" and s2 == "DNS":
            any_r1_ok_r2_dns = True
        if s1 == "OK" and r1_d and tt_raw == r1_d:
            any_r1_ok_tt_eq_r1 = True
        if s2 not in ("NOT_STARTED", "DNS") or has_r2_split:
            all_r2_not_started_or_dns = False

    ref_today = (
        dt.datetime.fromtimestamp(now).date()
        if now >= 946684800.0
        else dt.date.today()
    )
    is_archived_race_date = False
    if race_date_iso:
        try:
            is_archived_race_date = dt.date.fromisoformat(race_date_iso) < (
                ref_today - dt.timedelta(days=1)
            )
        except ValueError:
            is_archived_race_date = False
    has_final_report = (
        bool(has_final_results_report_fn(header_meta.get("pdf_reports") or []))
        if has_final_results_report_fn is not None
        else False
    )

    if h_nr == 3 or any_r3_active:
        num_runs = 3
    elif any_r2_active:
        num_runs = 2
    elif disc_code in ("DH", "SG"):
        num_runs = 1
    elif any_r1_valid_with_pending_r2:
        num_runs = 2
    elif any_r1_ok_r2_dns:
        num_runs = 1
    elif (
        (not online)
        and (not any_r2_active)
        and (is_archived_race_date or has_final_report)
        and any_r1_ok_tt_eq_r1
        and all_r2_not_started_or_dns
    ):
        num_runs = 1
    else:
        num_runs = 2

    structure_changed = (ex_meta is not None) and (num_runs != int(ex_meta.get("num_runs", 2)))
    if structure_changed:
        # Weather-shortened 1-run or 3-run transition: re-evaluate every athlete's status cleanly
        for ak, a in athletes_map.items():
            if ak not in raw_changed_keys:
                ex_extra = a.get("extra") or {}
                merged_raw_by_key[ak] = {
                    "bib": a["bib"],
                    "name": a["name"],
                    "nation": a["nation"],
                    "club": a["club"],
                    "category_class": a["category_class"],
                    "fis_code": a["fis_code"],
                    "fp_raw": ex_extra.get("fp_raw"),
                    "national_id": a["national_id"],
                    "up_raw": ex_extra.get("up_raw"),
                    "my_stamp": a["my_stamp"],
                    "r1_raw": a["r1_raw"],
                    "r2_raw": a["r2_raw"],
                    "r3_raw": a["r3_raw"],
                    "tt": ex_extra.get("tt_raw", a["total_display"]),
                    "tm": a["tm"],
                    "intermediates_cs": dict(a.get("intermediates_cs") or {}),
                    "speeds": dict(a.get("speeds") or {}),
                }
                decoded_cache[ak] = (
                    a["r1_display"], ex_extra.get("s1", "NOT_STARTED"), a["r1_ms"],
                    a["r2_display"], ex_extra.get("s2", "NOT_STARTED"), a["r2_ms"],
                    a["r3_display"], ex_extra.get("s3", "NOT_STARTED"), a["r3_ms"],
                )
                raw_changed_keys.add(ak)

    # Also update active ON_COURSE skiers' elapsed time if server_stamp advanced
    stamp_advanced = ex_meta is not None and server_stamp != float(ex_meta.get("server_stamp", 0.0))
    on_course_elapsed_keys: Set[str] = set()
    if stamp_advanced:
        for ak, a in athletes_map.items():
            if ak not in raw_changed_keys and a.get("is_on_course"):
                on_course_elapsed_keys.add(ak)

    # Count untouched finished athletes routed cleanly from DB!
    routed_from_db_count = 0
    for ak, a in athletes_map.items():
        if ak not in raw_changed_keys and ak not in on_course_elapsed_keys:
            routed_from_db_count += 1

    # Materialize ONLY raw_changed_keys (zero work for DB-routed finished athletes!)
    bulk_has_athletes = bool(bulk_idx and getattr(bulk_idx, "source", "") != "fallback_embedded")
    for ak in raw_changed_keys:
        c = merged_raw_by_key[ak]
        prev_a = athletes_map.get(ak) or {}
        r1_d, s1, r1_ms, r2_d, s2, r2_ms, r3_d, s3, r3_ms = decoded_cache[ak]

        fis_points_dec: Optional[Decimal] = None
        points_enriched = False
        if c["fp_raw"] and str(c["fp_raw"]).isdigit():
            fp_int = int(c["fp_raw"])
            if 0 < fp_int < 99900:
                fis_points_dec = Decimal(fp_int) / Decimal(100)
        if fis_points_dec is None and c["fis_code"] and bulk_idx:
            enriched = bulk_idx.get_points_by_fiscode(c["fis_code"], disc_code)
            if enriched is not None and Decimal("0") <= enriched < Decimal("999.00"):
                fis_points_dec = enriched
                points_enriched = True

        nat_pts: Optional[float] = None
        if c["up_raw"] and str(c["up_raw"]).isdigit():
            up_int = int(c["up_raw"])
            if 0 < up_int < 99900:
                nat_pts = float(Decimal(up_int) / Decimal(100))

        (
            status,
            is_on_course,
            is_on_final_run,
            prior_runs_ms,
            elapsed_live_ms,
            total_ms,
            total_disp,
            eff_r2_disp,
        ) = _decode_u_athlete_status(
            num_runs=num_runs,
            s1=s1,
            s2=s2,
            s3=s3,
            r1_disp=r1_d,
            r2_disp=r2_d,
            r3_disp=r3_d,
            r1_ms=r1_ms,
            r2_ms=r2_ms,
            r3_ms=r3_ms,
            tt=c["tt"],
            tm=c["tm"],
            my_stamp=c["my_stamp"],
            intermediates_cs=c["intermediates_cs"],
            server_stamp=server_stamp,
        )

        term = is_terminal_status(status)
        prev_fin_at = prev_a.get("finished_at")
        fin_at = (prev_fin_at or now) if term else None

        athletes_map[ak] = {
            "athlete_key": ak,
            "seq_order": int(prev_a.get("seq_order", 0)),
            "bib": int(c["bib"]),
            "name": c["name"],
            "nation": c["nation"],
            "club": c["club"],
            "category_class": c["category_class"],
            "fis_code": c["fis_code"],
            "fis_points": float(fis_points_dec) if fis_points_dec is not None else None,
            "points_enriched": points_enriched,
            "national_id": c["national_id"],
            "national_points": nat_pts,
            "status": status,
            "is_terminal": term,
            "is_on_course": is_on_course,
            "is_on_final_run": is_on_final_run,
            "r1_raw": c["r1_raw"],
            "r2_raw": c["r2_raw"],
            "r3_raw": c["r3_raw"],
            "r1_display": r1_d,
            "r1_ms": r1_ms,
            "r2_display": eff_r2_disp,
            "r2_ms": r2_ms,
            "r3_display": r3_d,
            "r3_ms": r3_ms,
            "total_display": total_disp,
            "total_ms": total_ms,
            "tm": c["tm"],
            "my_stamp": c["my_stamp"],
            "prior_runs_ms": prior_runs_ms,
            "elapsed_live_ms": elapsed_live_ms,
            "intermediates_cs": dict(c["intermediates_cs"]),
            "speeds": dict(c["speeds"]),
            "extra": {
                "fp_raw": c["fp_raw"],
                "up_raw": c["up_raw"],
                "tt_raw": c["tt"],
                "s1": s1,
                "s2": s2,
                "s3": s3,
                "enriched_checked": bulk_has_athletes,
            },
            "rank": prev_a.get("rank") if not prev_a.get("_is_new") else None,
            "diff_ms": prev_a.get("diff_ms") if not prev_a.get("_is_new") else None,
            "race_points": prev_a.get("race_points") if not prev_a.get("_is_new") else None,
            "expected_fis_points": prev_a.get("expected_fis_points") if not prev_a.get("_is_new") else None,
            "content_hash": _u_raw_hash(c),
            "updated_rev": new_rev,
            "derived_rev": new_rev,
            "finished_at": fin_at,
        }

    # Update untouched active ON_COURSE skiers' elapsed time
    for ak in on_course_elapsed_keys:
        a = dict(athletes_map[ak])
        ex_extra = a.get("extra") or {}
        s2, s3 = ex_extra.get("s2", ""), ex_extra.get("s3", "")
        run_num = 3 if s3 == "ON_COURSE" else (2 if s2 == "ON_COURSE" else 1)
        a["elapsed_live_ms"] = _calc_elapsed_live_ms(
            run_num, a.get("my_stamp"), a.get("intermediates_cs") or {}, server_stamp
        )
        a["updated_rev"] = new_rev
        a["derived_rev"] = new_rev
        athletes_map[ak] = a

    # Opportunistically enrich athletes that were first cached while bulk FIS list was unavailable
    deferred_enriched_keys: Set[str] = set()
    if bulk_has_athletes:
        for ak, a in list(athletes_map.items()):
            if ak in raw_changed_keys:
                continue
            ex_extra = a.get("extra") or {}
            if not ex_extra.get("enriched_checked") and a.get("fis_points") is None and a.get("fis_code"):
                enriched = bulk_idx.get_points_by_fiscode(a["fis_code"], disc_code)
                updated_a = dict(a)
                updated_extra = dict(ex_extra)
                updated_extra["enriched_checked"] = True
                updated_a["extra"] = updated_extra
                if enriched is not None and Decimal("0") <= enriched < Decimal("999.00"):
                    updated_a["fis_points"] = float(enriched)
                    updated_a["points_enriched"] = True
                updated_a["updated_rev"] = new_rev
                updated_a["derived_rev"] = new_rev
                athletes_map[ak] = updated_a
                deferred_enriched_keys.add(ak)

    expired_oc_keys = _reconcile_on_course_bounds(
        athletes_map=athletes_map,
        disc_code=disc_code,
        num_runs=num_runs,
        online=online,
        server_stamp=server_stamp,
        new_rev=new_rev,
    )

    all_changed_keys = (
        raw_changed_keys | on_course_elapsed_keys | deferred_enriched_keys | expired_oc_keys
    )

    # Recompute exact Decimal FIS penalty ONLY when scoring inputs actually changed!
    rules_tables = bulk_idx.rules_tables if bulk_idx else None
    if (
        not is_full_reset
        and not header_changed
        and not all_changed_keys
        and not structure_changed
        and ex_meta is not None
        and ex_meta.get("default_penalty") is not None
    ):
        pen_dict = ex_meta["default_penalty"]
        leader_ms = ex_meta.get("leader_time_ms")
        leader_disp = ex_meta.get("leader_time_display")
        derived_only_keys = []
        any_der_changed = False
    else:
        pen_dict, leader_ms, leader_disp, derived_only_keys, any_der_changed = _recompute_u_derived_and_diff(
            athletes=athletes_map,
            changed_keys=all_changed_keys,
            disc_code=disc_code,
            gender_code=gender_code,
            cat_code=cat_code,
            season_int=season_int,
            online=online,
            hide_mode=hide_mode,
            rules_tables=rules_tables,
            new_rev=new_rev,
        )

    material_change = bool(
        is_full_reset or header_changed or all_changed_keys or any_der_changed or structure_changed
    )
    effective_rev = new_rev if material_change else int(ex_meta["revision"]) if ex_meta else 1
    last_change_at = now if (is_full_reset or raw_changed_keys or header_changed or any_der_changed) else float(
        ex_meta.get("last_data_change_at", now) if ex_meta else now
    )

    lifecycle, is_fin, fin_reason, recheck_s, rec_poll_ms = classify_race_lifecycle(
        online=online,
        race_date_iso=race_date_iso,
        athletes=list(athletes_map.values()),
        hide_times_mode=hide_mode,
        pdf_reports=header_meta.get("pdf_reports") or [],
        refresh_seconds=refresh_seconds,
        last_data_change_at=last_change_at,
        now=now,
        has_official_fis_results=has_official_fis,
    )

    finished_cnt = sum(1 for a in athletes_map.values() if a.get("is_terminal"))
    active_cnt = len(athletes_map) - finished_cnt
    prev_scoring_rev = int(ex_meta.get("last_scoring_rev", 1)) if ex_meta else 1
    scoring_changed = bool(
        is_full_reset
        or header_changed
        or structure_changed
        or any_der_changed
        or raw_changed_keys
        or deferred_enriched_keys
        or (ex_meta is not None and pen_dict.get("applied_penalty") != (ex_meta.get("default_penalty") or {}).get("applied_penalty"))
    )

    new_meta: Dict[str, Any] = {
        "source_type": src_type,
        "lt_id": lt_id,
        "db_epoch": db_epoch,
        "lifecycle": lifecycle,
        "online": online,
        "server_stamp": server_stamp,
        "revision": effective_rev,
        "last_reset_rev": effective_rev if is_full_reset else int(ex_meta.get("last_reset_rev", 1)) if ex_meta else 1,
        "last_hht_change_rev": effective_rev if (is_full_reset or hht_changed) else int(ex_meta.get("last_hht_change_rev", 1)) if ex_meta else 1,
        "last_structure_change_rev": effective_rev if (is_full_reset or structure_changed) else int(ex_meta.get("last_structure_change_rev", 1)) if ex_meta else 1,
        "last_scoring_rev": effective_rev if scoring_changed else prev_scoring_rev,
        "refresh_seconds": refresh_seconds,
        "num_runs": num_runs,
        "hide_times_mode": hide_mode,
        "h_nr": h_nr,
        "race_date": race_date_iso,
        "default_season": season_int,
        "default_category": cat_code,
        "leader_time_ms": leader_ms,
        "leader_time_display": leader_disp,
        "default_penalty": pen_dict,
        "header_meta": header_meta,
        "extra_state": {},
        "total_athletes": len(athletes_map),
        "finished_athletes": finished_cnt,
        "active_athletes": active_cnt,
        "last_upstream_poll_at": now,
        "last_data_change_at": last_change_at,
        "recheck_after": None if is_fin else (now + float(recheck_s or 4.0)),
        "finalized_at": now if is_fin else (ex_meta.get("finalized_at") if ex_meta else None),
        "finalize_reason": fin_reason or (ex_meta.get("finalize_reason") if ex_meta else None),
        "created_at": float(ex_meta.get("created_at", now)) if ex_meta else now,
        "updated_at": now,
    }

    race_db.save_race_delta(
        meta=new_meta,
        all_athletes=athletes_map,
        changed_athlete_keys=list(all_changed_keys),
        derived_only_keys=derived_only_keys,
        deleted_keys=[],
        deleted_log=ex_deletes,
        full_replace=is_full_reset,
    )

    return (
        new_meta,
        athletes_map,
        ex_deletes,
        req_m,
        is_delta,
        "live_full" if is_full_reset else "live_delta",
        True,
        routed_from_db_count,
        len(all_changed_keys),
        len(derived_only_keys),
        rec_poll_ms,
        False,
        None,
    )


def _merge_c2_stream(
    *,
    tokens: List[str],
    lt_id: int,
    server_stamp: float,
    req_m: float,
    online: bool,
    refresh_seconds: int,
    header_meta: Dict[str, Any],
    is_delta: bool,
    has_full_reset: bool,
    ex_meta: Optional[Dict[str, Any]],
    ex_athletes: Dict[str, Dict[str, Any]],
    ex_deletes: Dict[str, int],
    now: float,
    clean_lt_text_fn: Callable[[str], str],
    season_from_start_time_fn: Callable[[str, int], int],
    date_iso_from_start_time_fn: Callable[[str], Optional[str]],
) -> Tuple[
    Dict[str, Any],
    Dict[str, Dict[str, Any]],
    Dict[str, int],
    float,
    bool,
    str,
    bool,
    int,
    int,
    int,
    Optional[int],
    bool,
    Optional[float],
]:
    is_full_reset = (ex_meta is None) or has_full_reset
    new_rev = 1 if ex_meta is None else (int(ex_meta["revision"]) + 1)
    db_epoch = ex_meta["db_epoch"] if ex_meta is not None else uuid.uuid4().hex[:10]

    athletes_map: Dict[str, Dict[str, Any]] = {} if is_full_reset else dict(ex_athletes)
    deleted_log = {} if is_full_reset else dict(ex_deletes)
    next_seq = 0 if is_full_reset else (
        max((int(a.get("seq_order", 0)) for a in athletes_map.values()), default=-1) + 1
    )

    # Extract delta competitor / result / delete mutations from tokens
    mut_comps: Dict[str, Dict[str, Any]] = {}
    mut_results: Dict[str, Dict[str, Any]] = {}
    del_ids: List[str] = []
    saw_all_deleted = False

    mode: Optional[str] = None
    cur_c: Optional[Dict[str, Any]] = None
    cur_r: Optional[Dict[str, Any]] = None

    def _commit_c(comp: Optional[Dict[str, Any]]) -> None:
        if not comp or not comp.get("id"):
            return
        cid = comp["id"]
        if cid in mut_comps and "name" not in comp:
            mut_comps[cid] = {**mut_comps[cid], **comp}
        else:
            mut_comps[cid] = comp

    def _commit_r(res: Optional[Dict[str, Any]]) -> None:
        if not res or not res.get("id"):
            return
        mut_results[res["id"]] = res

    for tok in tokens:
        if tok == "*=CD":
            _commit_c(cur_c)
            _commit_r(cur_r)
            cur_c = cur_r = None
            mode = "CD"
            continue
        if tok == "endD":
            mode = None
            continue
        if tok == "*=C":
            _commit_c(cur_c)
            _commit_r(cur_r)
            cur_r = None
            mode = "C"
            cur_c = {}
            continue
        if tok == "endC":
            _commit_c(cur_c)
            cur_c = None
            mode = None
            continue
        if tok == "*=R":
            _commit_c(cur_c)
            _commit_r(cur_r)
            cur_c = None
            mode = "R"
            cur_r = {"runs": {}}
            continue
        if tok == "endR":
            _commit_r(cur_r)
            cur_r = None
            mode = None
            continue
        if tok.startswith("*="):
            _commit_c(cur_c)
            _commit_r(cur_r)
            cur_c = cur_r = None
            mode = None
            continue

        if mode == "CD":
            if tok == "AllDeleted":
                saw_all_deleted = True
                athletes_map.clear()
                mut_comps.clear()
                mut_results.clear()
                del_ids.clear()
                deleted_log.clear()
                continue
            if "=" in tok:
                k, v = tok.split("=", 1)
                if k == "dc":
                    del_ids.append(v.strip())
            continue

        if "=" not in tok:
            continue
        k, v = tok.split("=", 1)
        if mode == "C" and cur_c is not None:
            if k == "I":
                cur_c["id"] = v.strip()
            elif k == "b":
                cur_c["bib"] = int(v) if v.strip().isdigit() else 0
            elif k == "n":
                cur_c["name"] = clean_lt_text_fn(v)
            elif k == "c":
                cur_c["category_class"] = clean_lt_text_fn(v)
            elif k == "t":
                cur_c["club"] = clean_lt_text_fn(v)
        elif mode == "R" and cur_r is not None:
            if k == "I":
                cur_r["id"] = v.strip()
            elif k == "r" and "=" in v:
                r_idx, r_str = v.split("=", 1)
                cur_r["runs"][r_idx.strip()] = clean_lt_text_fn(r_str)
            elif k == "f":
                cur_r["total"] = clean_lt_text_fn(v)

    _commit_c(cur_c)
    _commit_r(cur_r)

    if saw_all_deleted:
        is_full_reset = True

    removed_keys: List[str] = []
    for did in del_ids:
        ak = f"id:{did}"
        if ak in athletes_map:
            athletes_map.pop(ak, None)
            removed_keys.append(ak)
            deleted_log[ak] = new_rev

    touched_ids = list(dict.fromkeys([*mut_comps.keys(), *mut_results.keys()]))
    changed_keys: Set[str] = set()
    for cid in touched_ids:
        ak = f"id:{cid}"
        existing = athletes_map.get(ak)
        ex_extra = (existing.get("extra") or {}) if existing else {}
        base_comp = {
            "id": cid,
            "bib": existing["bib"] if existing else 0,
            "name": existing["name"] if existing else "",
            "category_class": existing["category_class"] if existing else "",
            "club": existing["club"] if existing else "",
        }
        if cid in mut_comps:
            mc = mut_comps[cid]
            if "name" in mc:
                base_comp = {
                    "id": cid,
                    "bib": mc.get("bib", 0),
                    "name": mc.get("name", ""),
                    "category_class": mc.get("category_class", ""),
                    "club": mc.get("club", ""),
                }
            else:
                base_comp.update(mc)
        elif existing is None:
            continue

        base_res = mut_results.get(cid) if cid in mut_results else {
            "runs": dict(ex_extra.get("runs") or {}),
            "total": ex_extra.get("total", existing["total_display"] if existing else ""),
        }
        new_hash = _c2_raw_hash(base_comp, base_res)
        if existing is not None and existing.get("content_hash") == new_hash:
            continue

        runs = base_res.get("runs") or {}
        r1_disp = runs.get("0", "")
        r2_disp = runs.get("1", "")
        tot_disp = base_res.get("total", "")
        r1_ms = parse_time_to_ms(r1_disp)
        r2_ms = parse_time_to_ms(r2_disp)
        tot_ms = parse_time_to_ms(tot_disp)
        status = "QLF" if tot_ms else ("NOT_STARTED" if not tot_disp else tot_disp.upper())
        term = is_terminal_status(status)
        seq = int(existing["seq_order"]) if existing else next_seq
        if existing is None:
            next_seq += 1

        athletes_map[ak] = {
            "athlete_key": ak,
            "seq_order": seq,
            "bib": int(base_comp.get("bib", 0)),
            "name": base_comp.get("name", ""),
            "nation": header_meta.get("country", ""),
            "club": base_comp.get("club", ""),
            "category_class": base_comp.get("category_class", ""),
            "fis_code": None,
            "fis_points": None,
            "points_enriched": False,
            "national_id": None,
            "national_points": None,
            "status": status,
            "is_terminal": term,
            "is_on_course": False,
            "is_on_final_run": False,
            "r1_raw": r1_disp,
            "r2_raw": r2_disp,
            "r3_raw": "",
            "r1_display": r1_disp,
            "r1_ms": r1_ms,
            "r2_display": r2_disp,
            "r2_ms": r2_ms,
            "r3_display": "",
            "r3_ms": None,
            "total_display": tot_disp,
            "total_ms": tot_ms,
            "tm": tot_ms,
            "my_stamp": None,
            "prior_runs_ms": None,
            "elapsed_live_ms": None,
            "intermediates_cs": {},
            "speeds": {},
            "extra": {"runs": runs, "total": tot_disp},
            "rank": existing.get("rank") if existing else None,
            "diff_ms": existing.get("diff_ms") if existing else None,
            "race_points": None,
            "expected_fis_points": None,
            "content_hash": new_hash,
            "updated_rev": new_rev,
            "derived_rev": new_rev,
            "finished_at": (existing.get("finished_at") or now) if (existing and term) else (now if term else None),
        }
        changed_keys.add(ak)

    routed_cnt = max(0, len(athletes_map) - len(changed_keys))
    leader_ms, leader_disp, derived_only_keys, any_der = _recompute_non_fis_derived_and_diff(
        athletes_map, changed_keys, new_rev, allow_ties=True
    )
    pen_dict = _non_fis_penalty_dict("C2", athletes_map)
    num_runs = 2 if any(a.get("r2_display") for a in athletes_map.values()) else 1
    race_date_iso = date_iso_from_start_time_fn(header_meta.get("start_time", ""))
    material = bool(is_full_reset or changed_keys or removed_keys or any_der or ex_meta is None)
    eff_rev = new_rev if material else int(ex_meta["revision"])
    last_change_at = now if material else float(ex_meta.get("last_data_change_at", now))

    lifecycle, is_fin, fin_reason, recheck_s, rec_poll_ms = classify_race_lifecycle(
        online=online,
        race_date_iso=race_date_iso,
        athletes=list(athletes_map.values()),
        hide_times_mode=int(header_meta.get("hide_times_mode", 0)),
        pdf_reports=header_meta.get("pdf_reports") or [],
        refresh_seconds=refresh_seconds,
        last_data_change_at=last_change_at,
        now=now,
    )
    finished_cnt = sum(1 for a in athletes_map.values() if a.get("is_terminal"))
    new_meta: Dict[str, Any] = {
        "source_type": "C2",
        "lt_id": lt_id,
        "db_epoch": db_epoch,
        "lifecycle": lifecycle,
        "online": online,
        "server_stamp": server_stamp,
        "revision": eff_rev,
        "last_reset_rev": eff_rev if is_full_reset else int(ex_meta.get("last_reset_rev", 1)) if ex_meta else 1,
        "last_hht_change_rev": int(ex_meta.get("last_hht_change_rev", 1)) if ex_meta else 1,
        "last_structure_change_rev": int(ex_meta.get("last_structure_change_rev", 1)) if ex_meta else 1,
        "last_scoring_rev": eff_rev if material else int(ex_meta.get("last_scoring_rev", 1)) if ex_meta else 1,
        "refresh_seconds": refresh_seconds,
        "num_runs": num_runs,
        "hide_times_mode": int(header_meta.get("hide_times_mode", 0)),
        "h_nr": 0,
        "race_date": race_date_iso,
        "default_season": season_from_start_time_fn(header_meta.get("start_time", ""), 2027),
        "default_category": "C2",
        "leader_time_ms": leader_ms,
        "leader_time_display": leader_disp,
        "default_penalty": pen_dict,
        "header_meta": header_meta,
        "extra_state": {},
        "total_athletes": len(athletes_map),
        "finished_athletes": finished_cnt,
        "active_athletes": len(athletes_map) - finished_cnt,
        "last_upstream_poll_at": now,
        "last_data_change_at": last_change_at,
        "recheck_after": None if is_fin else (now + float(recheck_s or 10.0)),
        "finalized_at": now if is_fin else (ex_meta.get("finalized_at") if ex_meta else None),
        "finalize_reason": fin_reason or (ex_meta.get("finalize_reason") if ex_meta else None),
        "created_at": float(ex_meta.get("created_at", now)) if ex_meta else now,
        "updated_at": now,
    }
    race_db.save_race_delta(
        meta=new_meta,
        all_athletes=athletes_map,
        changed_athlete_keys=list(changed_keys),
        derived_only_keys=derived_only_keys,
        deleted_keys=removed_keys,
        deleted_log=deleted_log,
        full_replace=is_full_reset,
    )
    return (
        new_meta,
        athletes_map,
        deleted_log,
        req_m,
        is_delta,
        "live_full" if is_full_reset else "live_delta",
        True,
        routed_cnt,
        len(changed_keys),
        len(derived_only_keys),
        rec_poll_ms,
        False,
        None,
    )


def _merge_nastar_stream(
    *,
    tokens: List[str],
    lt_id: int,
    server_stamp: float,
    req_m: float,
    online: bool,
    refresh_seconds: int,
    header_meta: Dict[str, Any],
    is_delta: bool,
    has_full_reset: bool,
    ex_meta: Optional[Dict[str, Any]],
    ex_athletes: Dict[str, Dict[str, Any]],
    ex_deletes: Dict[str, int],
    now: float,
    clean_lt_text_fn: Callable[[str], str],
    season_from_start_time_fn: Callable[[str, int], int],
    date_iso_from_start_time_fn: Callable[[str], Optional[str]],
) -> Tuple[
    Dict[str, Any],
    Dict[str, Dict[str, Any]],
    Dict[str, int],
    float,
    bool,
    str,
    bool,
    int,
    int,
    int,
    Optional[int],
    bool,
    Optional[float],
]:
    is_full_reset = (ex_meta is None) or has_full_reset
    new_rev = 1 if ex_meta is None else (int(ex_meta["revision"]) + 1)
    db_epoch = ex_meta["db_epoch"] if ex_meta is not None else uuid.uuid4().hex[:10]

    athletes_map: Dict[str, Dict[str, Any]] = {} if is_full_reset else dict(ex_athletes)
    deleted_log = {} if is_full_reset else dict(ex_deletes)
    next_seq = 0 if is_full_reset else (
        max((int(a.get("seq_order", 0)) for a in athletes_map.values()), default=-1) + 1
    )

    mut_comps: Dict[str, Dict[str, Any]] = {}
    mut_runs: Dict[str, List[Dict[str, str]]] = {}
    del_ids: List[str] = []
    saw_all_deleted = False

    cur_c: Optional[Dict[str, Any]] = None
    mode: Optional[str] = None
    cur_r: Optional[Dict[str, Any]] = None

    def _commit_c(comp: Optional[Dict[str, Any]]) -> None:
        if not comp or not comp.get("id"):
            return
        xid = comp["id"]
        if xid in mut_comps and "name" not in comp:
            mut_comps[xid] = {**mut_comps[xid], **comp}
        else:
            mut_comps[xid] = comp

    def _commit_r(res: Optional[Dict[str, Any]]) -> None:
        if not res or not res.get("x"):
            return
        xid = res["x"]
        mut_runs.setdefault(xid, []).extend(res["runs"])

    for tok in tokens:
        if tok == "*=CD":
            _commit_c(cur_c)
            _commit_r(cur_r)
            cur_c = cur_r = None
            mode = "CD"
            continue
        if tok == "endD":
            mode = None
            continue
        if tok.startswith("*=Photos"):
            _commit_c(cur_c)
            _commit_r(cur_r)
            cur_c = cur_r = None
            mode = "PHOTOS"
            continue
        if tok == "*=PhotosEnd":
            mode = None
            continue
        if mode == "PHOTOS":
            continue
        if tok == "endC":
            _commit_c(cur_c)
            cur_c = None
            continue
        if tok == "*=R":
            _commit_c(cur_c)
            _commit_r(cur_r)
            cur_c = None
            mode = "R"
            cur_r = {"runs": []}
            continue
        if tok == "endR":
            _commit_r(cur_r)
            cur_r = None
            mode = None
            continue
        if tok.startswith("*="):
            _commit_c(cur_c)
            _commit_r(cur_r)
            cur_c = cur_r = None
            mode = None
            continue

        if mode == "CD":
            if tok == "AllDeleted":
                saw_all_deleted = True
                athletes_map.clear()
                mut_comps.clear()
                mut_runs.clear()
                del_ids.clear()
                deleted_log.clear()
                continue
            if "=" in tok:
                k, v = tok.split("=", 1)
                if k == "dc":
                    del_ids.append(v.strip())
            continue

        if "=" not in tok:
            continue
        k, v = tok.split("=", 1)
        if mode != "R":
            if k == "r":
                _commit_c(cur_c)
                cur_c = {"id": v.strip()}
            elif cur_c is not None:
                if k == "b":
                    cur_c["bib"] = int(v) if v.strip().isdigit() else 0
                elif k == "n":
                    cur_c["name"] = clean_lt_text_fn(v)
                elif k == "d":
                    cur_c["category_class"] = clean_lt_text_fn(v)
                elif k == "h":
                    cur_c["club"] = clean_lt_text_fn(v)
        elif cur_r is not None:
            if k == "x":
                cur_r["x"] = v.strip()
            elif k == "y":
                parts = v.replace("{58}", ":").split("=")
                if len(parts) >= 2:
                    cur_r["runs"].append(
                        {"course": parts[0], "time": clean_lt_text_fn(parts[1]), "best": parts[-1]}
                    )

    _commit_c(cur_c)
    _commit_r(cur_r)

    if saw_all_deleted:
        is_full_reset = True

    removed_keys: List[str] = []
    for did in del_ids:
        ak = f"id:{did}"
        if ak in athletes_map:
            athletes_map.pop(ak, None)
            removed_keys.append(ak)
            deleted_log[ak] = new_rev

    touched_ids = list(dict.fromkeys([*mut_comps.keys(), *mut_runs.keys()]))
    changed_keys: Set[str] = set()
    for xid in touched_ids:
        ak = f"id:{xid}"
        existing = athletes_map.get(ak)
        ex_extra = (existing.get("extra") or {}) if existing else {}
        base_comp = {
            "id": xid,
            "bib": existing["bib"] if existing else 0,
            "name": existing["name"] if existing else "",
            "category_class": existing["category_class"] if existing else "",
            "club": existing["club"] if existing else "",
        }
        if xid in mut_comps:
            mc = mut_comps[xid]
            if "name" in mc:
                base_comp = {
                    "id": xid,
                    "bib": mc.get("bib", 0),
                    "name": mc.get("name", ""),
                    "category_class": mc.get("category_class", ""),
                    "club": mc.get("club", ""),
                }
            else:
                base_comp.update(mc)
        elif existing is None:
            continue

        runs = mut_runs[xid] if xid in mut_runs else list(ex_extra.get("runs") or [])
        new_hash = _n_raw_hash(base_comp, runs)
        if existing is not None and existing.get("content_hash") == new_hash:
            continue

        best_disp = ""
        best_ms: Optional[int] = None
        for r_item in runs:
            t_ms = parse_time_to_ms(r_item["time"])
            if t_ms is not None and (best_ms is None or t_ms < best_ms):
                best_ms = t_ms
                best_disp = r_item["time"]
        r1_disp = runs[0]["time"] if runs else ""
        r2_disp = runs[1]["time"] if len(runs) > 1 else ""
        status = "QLF" if best_ms else "NOT_STARTED"
        term = is_terminal_status(status)
        seq = int(existing["seq_order"]) if existing else next_seq
        if existing is None:
            next_seq += 1

        athletes_map[ak] = {
            "athlete_key": ak,
            "seq_order": seq,
            "bib": int(base_comp.get("bib", 0)),
            "name": base_comp.get("name", ""),
            "nation": header_meta.get("country", ""),
            "club": base_comp.get("club", ""),
            "category_class": base_comp.get("category_class", ""),
            "fis_code": None,
            "fis_points": None,
            "points_enriched": False,
            "national_id": None,
            "national_points": None,
            "status": status,
            "is_terminal": term,
            "is_on_course": False,
            "is_on_final_run": False,
            "r1_raw": r1_disp,
            "r2_raw": r2_disp,
            "r3_raw": "",
            "r1_display": r1_disp,
            "r1_ms": parse_time_to_ms(r1_disp),
            "r2_display": r2_disp,
            "r2_ms": parse_time_to_ms(r2_disp),
            "r3_display": "",
            "r3_ms": None,
            "total_display": best_disp,
            "total_ms": best_ms,
            "tm": best_ms,
            "my_stamp": None,
            "prior_runs_ms": None,
            "elapsed_live_ms": None,
            "intermediates_cs": {},
            "speeds": {},
            "extra": {"runs": runs},
            "rank": existing.get("rank") if existing else None,
            "diff_ms": existing.get("diff_ms") if existing else None,
            "race_points": None,
            "expected_fis_points": None,
            "content_hash": new_hash,
            "updated_rev": new_rev,
            "derived_rev": new_rev,
            "finished_at": (existing.get("finished_at") or now) if (existing and term) else (now if term else None),
        }
        changed_keys.add(ak)

    routed_cnt = max(0, len(athletes_map) - len(changed_keys))
    leader_ms, leader_disp, derived_only_keys, any_der = _recompute_non_fis_derived_and_diff(
        athletes_map, changed_keys, new_rev, allow_ties=False
    )
    pen_dict = _non_fis_penalty_dict("N", athletes_map)
    num_runs = 2 if any(a.get("r2_display") for a in athletes_map.values()) else 1
    race_date_iso = date_iso_from_start_time_fn(header_meta.get("start_time", ""))
    material = bool(is_full_reset or changed_keys or removed_keys or any_der or ex_meta is None)
    eff_rev = new_rev if material else int(ex_meta["revision"])
    last_change_at = now if material else float(ex_meta.get("last_data_change_at", now))

    lifecycle, is_fin, fin_reason, recheck_s, rec_poll_ms = classify_race_lifecycle(
        online=online,
        race_date_iso=race_date_iso,
        athletes=list(athletes_map.values()),
        hide_times_mode=int(header_meta.get("hide_times_mode", 0)),
        pdf_reports=header_meta.get("pdf_reports") or [],
        refresh_seconds=refresh_seconds,
        last_data_change_at=last_change_at,
        now=now,
    )
    finished_cnt = sum(1 for a in athletes_map.values() if a.get("is_terminal"))
    new_meta: Dict[str, Any] = {
        "source_type": "N",
        "lt_id": lt_id,
        "db_epoch": db_epoch,
        "lifecycle": lifecycle,
        "online": online,
        "server_stamp": server_stamp,
        "revision": eff_rev,
        "last_reset_rev": eff_rev if is_full_reset else int(ex_meta.get("last_reset_rev", 1)) if ex_meta else 1,
        "last_hht_change_rev": int(ex_meta.get("last_hht_change_rev", 1)) if ex_meta else 1,
        "last_structure_change_rev": int(ex_meta.get("last_structure_change_rev", 1)) if ex_meta else 1,
        "last_scoring_rev": eff_rev if material else int(ex_meta.get("last_scoring_rev", 1)) if ex_meta else 1,
        "refresh_seconds": refresh_seconds,
        "num_runs": num_runs,
        "hide_times_mode": int(header_meta.get("hide_times_mode", 0)),
        "h_nr": 0,
        "race_date": race_date_iso,
        "default_season": season_from_start_time_fn(header_meta.get("start_time", ""), 2027),
        "default_category": "N",
        "leader_time_ms": leader_ms,
        "leader_time_display": leader_disp,
        "default_penalty": pen_dict,
        "header_meta": header_meta,
        "extra_state": {},
        "total_athletes": len(athletes_map),
        "finished_athletes": finished_cnt,
        "active_athletes": len(athletes_map) - finished_cnt,
        "last_upstream_poll_at": now,
        "last_data_change_at": last_change_at,
        "recheck_after": None if is_fin else (now + float(recheck_s or 10.0)),
        "finalized_at": now if is_fin else (ex_meta.get("finalized_at") if ex_meta else None),
        "finalize_reason": fin_reason or (ex_meta.get("finalize_reason") if ex_meta else None),
        "created_at": float(ex_meta.get("created_at", now)) if ex_meta else now,
        "updated_at": now,
    }
    race_db.save_race_delta(
        meta=new_meta,
        all_athletes=athletes_map,
        changed_athlete_keys=list(changed_keys),
        derived_only_keys=derived_only_keys,
        deleted_keys=removed_keys,
        deleted_log=deleted_log,
        full_replace=is_full_reset,
    )
    return (
        new_meta,
        athletes_map,
        deleted_log,
        req_m,
        is_delta,
        "live_full" if is_full_reset else "live_delta",
        True,
        routed_cnt,
        len(changed_keys),
        len(derived_only_keys),
        rec_poll_ms,
        False,
        None,
    )
