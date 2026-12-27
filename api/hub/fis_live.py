"""
Official FIS Live Timing client & parser (live.fis-ski.com + load_live_data.html).

Covers World Cup (WC), Europa Cup (EC), NorAm (NAC), FIS, NJR, NC, ENL, CIT,
UNI, and Training (TRA) alpine races globally in real time and post-race review.
"""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
import html as html_lib
import re
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

from lxml import html as lxml_html

from api.hub.cache import shared_cache
import api.hub.fis_client as _fis_client
from api.hub.fis_client import (
    NotFoundError,
    RaceNotCoveredError,
    UpstreamError,
    fis_season_for_date,
    get_bulk_index,
)
from api.hub.fis_math import (
    calculate_penalty,
    format_ms,
    get_discipline_params,
    is_fis_points_race,
    normalize_category,
    normalize_discipline,
)
from api.hub.rate_guard import rate_guard

FIS_LIVE_DIRECTORY_URL = (
    "https://www.fis-ski.com/DB/fis_events/ajax/livefunctions/load_live_data.html?sectorcode=AL"
)
FIS_LIVE_PRIMARY_HOST = "https://live.fis-ski.com"
FIS_LIVE_SERVERLIST_URL = f"{FIS_LIVE_PRIMARY_HOST}/general/serverListFull.xml"

_DISC_LABELS = {
    "SL": "Slalom",
    "GS": "Giant Slalom",
    "SG": "Super-G",
    "DH": "Downhill",
    "AC": "Alpine Combined",
}

_OFFICIAL_MSG_RE = re.compile(
    r"(?:official\s+result|unofficial\s+result|race\s+completed|race\s+finished|"
    r"race\s+termin(?:ated|ed)|final\s+result|end\s+of\s+race|2(?:nd|st)\s+race\s+termin|"
    r"course\s+termin|r[eé]sultat\s+officiel|gara\s+(?:terminat|conclus)|"
    r"rennen\s+beendet|offiziell(?:es)?\s+ergebnis)",
    re.I,
)
_BETWEEN_RUNS_MSG_RE = re.compile(
    r"(?:1st\s+run\s+(?:finished|completed|official|unofficial)|"
    r"2nd\s+run\s+(?:starts?|at|scheduled|start\s+list)|"
    r"second\s+run|between\s+runs|intermission)",
    re.I,
)
_CANCELLED_MSG_RE = re.compile(r"\b(?:cancel(?:led|ed)|abandoned|postponed)\b", re.I)


def _clean(text: Optional[str]) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


def normalize_fis_codex(codex: Any) -> Optional[str]:
    """Normalize a numeric FIS codex (or 'al0011') into a 4-digit zero-padded string."""
    s = str(codex or "").strip().lower()
    if s.startswith("al"):
        s = s[2:]
    digits = re.sub(r"\D+", "", s)
    if not digits:
        return None
    if len(digits) <= 4:
        return digits.zfill(4)
    return digits


def php_unserialize_lt(raw_bytes: bytes) -> Any:
    """
    Byte-accurate UTF-8 PHP unserializer for FIS Live Timing <lt>...</lt> payloads.
    Uses stdlib only; handles both UTF-8 byte lengths and ISO-8859-1->UTF-8 codepoint
    lengths emitted by European FIS Live timing servers (e.g. 'Course terminée').
    """
    s = raw_bytes.strip()
    if s.startswith(b"<lt>") and s.endswith(b"</lt>"):
        s = s[4:-5].strip()
    elif b"<lt>" in s and b"</lt>" in s:
        start = s.index(b"<lt>") + 4
        end = s.rindex(b"</lt>")
        s = s[start:end].strip()

    if not s:
        return {}

    def _parse_buf(buf: bytes) -> Any:
        pos = 0
        n = len(buf)

        def parse() -> Any:
            nonlocal pos
            while pos < n and buf[pos : pos + 1] in (b" ", b"\t", b"\r", b"\n"):
                pos += 1
            if pos >= n:
                raise ValueError("Unexpected EOF in PHP serialized payload")
            tag = chr(buf[pos])
            if tag == "N":
                pos += 2  # N;
                return None
            if tag == "b":
                val = buf[pos + 2 : pos + 3] == b"1"
                pos += 4  # b:0; or b:1;
                return val
            if tag == "i":
                semi = buf.index(b";", pos + 2)
                val = int(buf[pos + 2 : semi])
                pos = semi + 1
                return val
            if tag == "d":
                semi = buf.index(b";", pos + 2)
                val_b = buf[pos + 2 : semi]
                pos = semi + 1
                if val_b in (b"NAN", b"nan"):
                    return None
                if val_b == b"INF":
                    return float("inf")
                if val_b == b"-INF":
                    return float("-inf")
                return float(val_b)
            if tag == "s":
                colon2 = buf.index(b":", pos + 2)
                length = int(buf[pos + 2 : colon2])
                start = colon2 + 2  # skip :"
                end = start + length
                if end + 2 <= n and buf[end : end + 2] == b'";':
                    val_b = buf[start:end]
                    pos = end + 2  # skip ";
                    return val_b.decode("utf-8", errors="replace")
                # Fallback 1: ISO-8859-1 -> UTF-8 transcoded strings where `length` counts codepoints
                cp_end = start
                cp_count = 0
                while cp_count < length and cp_end < n:
                    b0 = buf[cp_end]
                    if b0 < 0x80:
                        cp_end += 1
                    elif (b0 & 0xE0) == 0xC0:
                        cp_end += 2
                    elif (b0 & 0xF0) == 0xE0:
                        cp_end += 3
                    elif (b0 & 0xF8) == 0xF0:
                        cp_end += 4
                    else:
                        cp_end += 1
                    cp_count += 1
                if cp_count == length and cp_end + 2 <= n and buf[cp_end : cp_end + 2] == b'";':
                    val_b = buf[start:cp_end]
                    pos = cp_end + 2
                    return val_b.decode("utf-8", errors="replace")
                # Fallback 2: bounded scan for `";` followed by valid PHP structural delimiter
                scan = start
                while True:
                    cand = buf.find(b'";', scan)
                    if cand == -1:
                        break
                    nxt = cand + 2
                    if nxt >= n or buf[nxt : nxt + 1] in (
                        b"}",
                        b"i",
                        b"s",
                        b"a",
                        b"b",
                        b"d",
                        b"N",
                    ):
                        val_b = buf[start:cand]
                        pos = nxt
                        return val_b.decode("utf-8", errors="replace")
                    scan = cand + 1
                val_b = buf[start:end]
                pos = end + 2
                return val_b.decode("utf-8", errors="replace")
            if tag == "a":
                colon2 = buf.index(b":", pos + 2)
                count = int(buf[pos + 2 : colon2])
                pos = colon2 + 2  # skip :{
                items: List[Tuple[Any, Any]] = []
                for _ in range(count):
                    k = parse()
                    v = parse()
                    items.append((k, v))
                while pos < n and buf[pos : pos + 1] in (b" ", b"\t", b"\r", b"\n"):
                    pos += 1
                if pos < n and buf[pos : pos + 1] == b"}":
                    pos += 1
                if items and all(isinstance(k, int) for k, _ in items) and [
                    k for k, _ in items
                ] == list(range(len(items))):
                    return [v for _, v in items]
                if not items:
                    return []
                return {k: v for k, v in items}
            raise ValueError(f"Unsupported PHP tag {tag!r} at byte {pos}")

        return parse()

    try:
        return _parse_buf(s)
    except Exception:
        # Retry after unescaping XML entities (mirrors FIS live JS k())
        if any(ent in s for ent in (b"&quot;", b"&amp;", b"&lt;", b"&gt;", b"&apos;")):
            unescaped = html_lib.unescape(s.decode("utf-8", errors="replace")).encode("utf-8")
            return _parse_buf(unescaped)
        raise


def parse_fis_live_directory_html(raw_bytes: bytes) -> List[Dict[str, Any]]:
    """
    Parse fis-ski.com load_live_data.html?sectorcode=AL directory rows.
    Returns normalized list of FIS Live Timing entries with strict YYYY-MM-DD dates.
    """
    text = raw_bytes.decode("utf-8", errors="replace").strip()
    if not text:
        return []
    doc = lxml_html.fromstring(text)
    rows = doc.xpath('//div[contains(@class, "tbody")]/div[contains(@class, "table-row")]')
    if not rows:
        rows = doc.xpath('//div[contains(@class, "table-row") and @onclick]')

    out: List[Dict[str, Any]] = []
    seen_keys: set = set()

    for row in rows:
        onclick = row.get("onclick") or ""
        codex: Optional[str] = None
        m_url = re.search(r"live\.fis-ski\.com/al/(\d+)", onclick, re.I)
        if m_url:
            codex = normalize_fis_codex(m_url.group(1))
        if not codex:
            m_arg = re.search(r"fct_open_live\([^,]+,\s*'(\d+)'", onclick)
            if m_arg:
                codex = normalize_fis_codex(m_arg.group(1))

        date_els = row.xpath('.//div[contains(@class, "timezone-date") and @data-date]')
        race_date = (date_els[0].get("data-date") or "").strip() if date_els else ""
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", race_date):
            continue

        timezone = (date_els[0].get("data-timezone") or "").strip() if date_els else ""
        time_els = row.xpath('.//div[contains(@class, "timezone-time") and @data-time]')
        run_times: List[str] = []
        for te in time_els:
            t_val = (te.get("data-time") or "").strip()
            if re.fullmatch(r"\d{2}:\d{2}", t_val) and t_val != "00:00" and t_val not in run_times:
                run_times.append(t_val)
        start_time_local = run_times[0] if run_times else ""
        run2_time_local = run_times[1] if len(run_times) >= 2 else ""

        if not codex:
            # Fallback to gray codex cell
            for c_txt in row.xpath('.//div[contains(@class, "clip") and contains(@class, "gray")]/text()'):
                cand = normalize_fis_codex(c_txt)
                if cand:
                    codex = cand
                    break
        if not codex:
            continue

        dedup_key = (race_date, codex)
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)

        place_nodes = row.xpath('.//div[contains(@class, "split-row__item_text_medium") and contains(@class, "bold")]')
        place = _clean(" ".join(place_nodes[0].itertext())) if place_nodes else ""

        nation = _clean(
            "".join(row.xpath('.//span[@class="country__name-short"]//text()'))
        )

        # Live badge state: 'live' | 'prelive' | 'review' | 'scheduled'
        live_div_classes = [
            (el.get("class") or "").lower()
            for el in row.xpath('.//div[contains(concat(" ", normalize-space(@class), " "), " live ")]')
        ]
        live_badge = "scheduled"
        for cls in live_div_classes:
            if "review" in cls:
                live_badge = "review"
                break
            if "prelive" in cls:
                live_badge = "prelive"
                break
            live_badge = "live"

        row_texts = [_clean(t) for t in row.xpath(".//text()") if _clean(t)]
        full_text = " ".join(row_texts)

        # Gender badge
        gender = ""
        gender_nodes = row.xpath('.//div[contains(@class, "gender__item")]//text()')
        for g in gender_nodes:
            gu = _clean(g).upper()
            if gu in ("M", "W"):
                gender = gu
                break
        if not gender:
            if "women" in full_text.lower():
                gender = "W"
            elif "men" in full_text.lower():
                gender = "M"

        # Category badge (cover all 29 FIS scoring categories + non-scoring categories like CHI/TRA/EXI/DAR/MAS/FMC)
        category = "FIS"
        cat_nodes = row.xpath('.//div[contains(@class, "g-md-2") or contains(@class, "g-sm-2")]//text()')
        known_cats = {
            "WC", "OWG", "WSC", "COM", "WQUA",
            "ANC", "EC", "ECOM", "EQUA", "FEC", "NAC", "SAC", "UVS", "WJC",
            "NC", "AWG", "CISM", "CORP", "EYOF", "FIS", "FQUA", "JUN", "NJC", "NJR", "UNI", "YOG",
            "CIT", "CITWC", "ENL",
            "CHI", "CHL", "TRA", "EXI", "DAR", "NGP", "MAS", "FMC", "PARA", "WPAS",
        }
        for tok in row_texts:
            up = tok.upper()
            if up in known_cats:
                category = up
                break
        if category == "FIS":
            for tok in cat_nodes:
                up = _clean(tok).upper()
                if up in known_cats:
                    category = up
                    break

        # Discipline
        disc_label = "Alpine"
        disc_code = "GS"
        low_full = full_text.lower()
        for cand_label, cand_code in (
            ("Downhill Training", "DH"),
            ("Alpine Combined", "AC"),
            ("Super Combined", "AC"),
            ("Giant Slalom", "GS"),
            ("Super G", "SG"),
            ("Super-G", "SG"),
            ("Downhill", "DH"),
            ("Slalom", "SL"),
        ):
            if cand_label.lower() in low_full:
                disc_label = cand_label
                disc_code = cand_code
                break
        if "training" in low_full:
            category = "TRA"

        is_official = bool(re.search(r"\bofficial\s+result", low_full))
        is_cancelled = bool(
            row.xpath('.//*[contains(concat(" ", normalize-space(@class), " "), " cancelled ")]')
            or re.search(r"\bcancel(?:led|ed)\b", low_full)
        )
        is_scheduled_text = bool(re.search(r"\bscheduled\b", low_full))

        race_title = f"{place} ({category})" if place else f"FIS Live {codex}"
        start_time_iso = f"{race_date} {start_time_local}" if start_time_local else race_date

        out.append(
            {
                "codex": codex,
                "race_date": race_date,
                "start_time": start_time_iso,
                "start_time_local": start_time_local,
                "run2_time_local": run2_time_local,
                "timezone": timezone,
                "place": place,
                "nation": nation,
                "category": category,
                "discipline": disc_label,
                "discipline_code": disc_code,
                "gender": gender,
                "name": race_title,
                "live_badge": live_badge,
                "is_official": is_official,
                "is_cancelled": is_cancelled,
                "is_scheduled_text": is_scheduled_text,
                "live_url": f"{FIS_LIVE_PRIMARY_HOST}/al/{codex}",
            }
        )

    return out


def fetch_fis_live_directory(
    date_str: Optional[str] = None,
    today: Optional[dt.date] = None,
    fetch_url_bytes_fn: Optional[Any] = None,
) -> Tuple[List[Dict[str, Any]], bool]:
    """
    Fetch the global FIS Alpine Live Timing directory in a single cached HTTP request.
    If date_str is provided, returns only entries matching that YYYY-MM-DD.
    """
    ref_today = today or dt.date.today()
    ttl = 30
    if date_str:
        try:
            d_obj = dt.date.fromisoformat(date_str)
            if abs((d_obj - ref_today).days) > 1:
                ttl = 600
        except ValueError:
            pass

    fetcher = fetch_url_bytes_fn or _fis_client.fetch_url_bytes

    def _load() -> Tuple[List[Dict[str, Any]], bool]:
        try:
            raw = fetcher(
                FIS_LIVE_DIRECTORY_URL,
                cache_key="fis_live_dir:AL",
                ttl_seconds=ttl,
                timeout=8,
                retries=1,
            )
            entries = parse_fis_live_directory_html(raw)
            return entries, True
        except Exception:
            return [], False

    (entries, ok), _ = rate_guard.singleflight.do("fis_live_directory:AL", _load)
    if date_str:
        entries = [e for e in entries if e.get("race_date") == date_str]
    return entries, ok


def _parse_lt_time_cell(raw_val: Any) -> Optional[int]:
    """
    Parse a FIS Live result value cell (ms integer or '65670:p2' precision string) into integer ms.
    """
    if raw_val is None or isinstance(raw_val, bool):
        return None
    if isinstance(raw_val, (int, float)):
        v = int(round(raw_val))
        return v if v > 0 else None
    s = str(raw_val).strip()
    if not s:
        return None
    head = s.split(":", 1)[0].strip()
    try:
        v = int(round(float(head)))
        return v if v > 0 else None
    except ValueError:
        return None


def _parse_lt_speed_cell(raw_val: Any) -> Optional[str]:
    if raw_val is None or isinstance(raw_val, bool):
        return None
    s = str(raw_val).strip().split(":", 1)[0].strip()
    if not s:
        return None
    try:
        val = float(s)
        if val <= 0:
            return None
        # Speeds may be encoded in 1/100 km/h (e.g. 11245 -> 112.45) or km/h (e.g. 112.4)
        if val > 300:
            val = val / 100.0
        return f"{val:.1f} km/h"
    except ValueError:
        return None


def _iter_indexed(container: Any) -> List[Tuple[Any, Any]]:
    if isinstance(container, list):
        return [(i, v) for i, v in enumerate(container) if v is not None]
    if isinstance(container, dict):
        return [(k, v) for k, v in container.items() if v is not None]
    return []


def _get_indexed(container: Any, key: Any) -> Any:
    if container is None:
        return None
    if isinstance(container, list):
        try:
            idx = int(key)
            return container[idx] if 0 <= idx < len(container) else None
        except (TypeError, ValueError):
            return None
    if isinstance(container, dict):
        if key in container:
            return container[key]
        if str(key) in container:
            return container[str(key)]
        try:
            ik = int(key)
            if ik in container:
                return container[ik]
        except (TypeError, ValueError):
            pass
    return None


def _is_cumulative_run(
    run_results: Dict[str, Dict[str, int]],
    prior_totals: Dict[str, int],
    run_idx: int,
) -> bool:
    """
    Exact replica of FIS live snapshot.js `ce()` cumulative time auto-detection.
    Determines whether Run k finish/inter values include prior runs' cumulative time.
    """
    if not prior_totals or run_idx <= 0:
        return False
    votes: List[int] = []
    finish_ratio = 0.5 + 1.0 / max(1, run_idx)
    for fcode, pts in run_results.items():
        prior = prior_totals.get(fcode)
        fin = pts.get("fin")
        if prior and prior > 0 and fin and fin > 0:
            votes.append(1 if (fin / prior) > finish_ratio else 0)
    if not votes:
        for fcode, pts in run_results.items():
            prior = prior_totals.get(fcode)
            if not prior or prior <= 0:
                continue
            for k, v in pts.items():
                if k.startswith("i") and v > 0:
                    votes.append(1 if (v / prior) > 1.0 else 0)
    if not votes:
        return True
    return (sum(votes) / len(votes)) >= 0.5


def _detect_fis_live_phase(
    *,
    num_runs: int,
    active_run_1based: int,
    run_start_statuses: List[Dict[str, str]],
    run_finish_counts: List[int],
    run_has_results: Optional[List[bool]] = None,
    message: str,
    race_date_iso: Optional[str],
    today: Optional[dt.date] = None,
) -> Tuple[str, str, bool]:
    """
    Determine (zone_status, run_phase, online) from parsed FIS Live main.xml state.
    Returns:
      zone_status: 'L' (Live), 'C' (Start List / Pre-race), 'R' (Results), 'X' (Cancelled)
      run_phase: 'RUN_1' | 'BETWEEN_RUNS' | 'RUN_2' | 'RUN_3' | 'START_LIST' | 'OFFICIAL' | 'CANCELLED'
      online: bool
    """
    msg = (message or "").strip()
    total_finishes = sum(run_finish_counts)
    has_res_flags = (
        list(run_has_results)
        if run_has_results is not None
        else [c > 0 for c in run_finish_counts]
    )
    any_started_any_run = any(
        st in ("start", "finish", "dnf", "dsq", "dq")
        for st_map in run_start_statuses
        for st in st_map.values()
    ) or any(has_res_flags)
    any_on_course_by_run = [
        any(st == "start" for st in st_map.values()) for st_map in run_start_statuses
    ]

    if _CANCELLED_MSG_RE.search(msg) and total_finishes == 0:
        return "X", "CANCELLED", False

    # Past race date (> 1 day ago) with finishes -> always finalized Official Results
    ref_today = today or dt.date.today()
    is_old_date = False
    if race_date_iso and re.fullmatch(r"\d{4}-\d{2}-\d{2}", race_date_iso):
        try:
            is_old_date = dt.date.fromisoformat(race_date_iso) < (ref_today - dt.timedelta(days=1))
        except ValueError:
            pass

    if not any_started_any_run and total_finishes == 0:
        if is_old_date:
            return "S", "SCHEDULED", False
        return "C", "START_LIST", False

    # Multi-run progression checks
    r1_map = run_start_statuses[0] if len(run_start_statuses) >= 1 else {}
    r2_map = run_start_statuses[1] if len(run_start_statuses) >= 2 else {}
    r3_map = run_start_statuses[2] if len(run_start_statuses) >= 3 else {}

    def _run_counts(st_map: Dict[str, str]) -> Tuple[int, int, int]:
        # (active_done, pending_not_started, total)
        done = 0
        pending = 0
        for st in st_map.values():
            if st in ("finish", "dnf", "dsq", "dq", "dns", "dnq", "nq", "nps"):
                done += 1
            elif st in ("", "nextstart", "start"):
                pending += 1
        return done, pending, len(st_map)

    r1_done, r1_pending, r1_tot = _run_counts(r1_map)
    r2_done, r2_pending, r2_tot = _run_counts(r2_map)
    r3_done, r3_pending, r3_tot = _run_counts(r3_map)

    r2_started = (
        any(st in ("start", "finish", "dnf", "dsq", "dq") for st in r2_map.values())
        or (len(run_finish_counts) >= 2 and run_finish_counts[1] > 0)
        or (len(has_res_flags) >= 2 and bool(has_res_flags[1]))
    )
    r3_started = (
        any(st in ("start", "finish", "dnf", "dsq", "dq") for st in r3_map.values())
        or (len(run_finish_counts) >= 3 and run_finish_counts[2] > 0)
        or (len(has_res_flags) >= 3 and bool(has_res_flags[2]))
    )

    # Check if any skier is actively on course in highest active run first
    # (never allow a stale Run 1 'start' entry to mask an active Run 2 / Run 3!)
    if num_runs >= 3 and len(any_on_course_by_run) >= 3 and any_on_course_by_run[2]:
        return "L", "RUN_3", True
    if num_runs >= 2 and len(any_on_course_by_run) >= 2 and any_on_course_by_run[1] and not r3_started:
        return "L", "RUN_2", True
    if len(any_on_course_by_run) >= 1 and any_on_course_by_run[0] and not r2_started and not r3_started:
        return "L", "RUN_1", True

    # Check explicit final/official message
    if _OFFICIAL_MSG_RE.search(msg):
        return "R", "OFFICIAL", False

    if num_runs == 1:
        if r1_tot > 0 and r1_pending == 0:
            return "R", "OFFICIAL", False
        if is_old_date:
            return "R", "OFFICIAL", False
        return "L", "RUN_1", True

    if num_runs == 2:
        if r2_started:
            if r2_tot > 0 and r2_pending == 0:
                return "R", "OFFICIAL", False
            if is_old_date:
                return "R", "OFFICIAL", False
            return "L", "RUN_2", True

        # Run 2 has not started yet
        if is_old_date and total_finishes > 0:
            return "R", "OFFICIAL", False
        if (
            (r1_tot > 0 and r1_pending == 0 and r1_done > 0)
            or (active_run_1based >= 2 and r1_done > 0)
            or (r2_tot > 0 and r1_done > 0)
            or (_BETWEEN_RUNS_MSG_RE.search(msg) and r1_done > 0)
        ):
            return "L", "BETWEEN_RUNS", True
        return "L", "RUN_1", True

    # 3-run race
    if r3_started:
        if r3_tot > 0 and r3_pending == 0:
            return "R", "OFFICIAL", False
        if is_old_date:
            return "R", "OFFICIAL", False
        return "L", "RUN_3", True
    if r2_started:
        if is_old_date:
            return "R", "OFFICIAL", False
        if (r2_tot > 0 and r2_pending == 0) or active_run_1based >= 3 or r3_tot > 0:
            return "L", "BETWEEN_RUNS", True
        return "L", "RUN_2", True
    if is_old_date and total_finishes > 0:
        return "R", "OFFICIAL", False
    if (r1_tot > 0 and r1_pending == 0 and r1_done > 0) or active_run_1based >= 2 or r2_tot > 0:
        return "L", "BETWEEN_RUNS", True
    return "L", "RUN_1", True


def parse_fis_live_main_xml(
    raw_bytes: bytes,
    codex: str,
    *,
    bulk_idx: Any = None,
    season_override: Optional[int] = None,
    category_override: Optional[str] = None,
    date_hint: Optional[str] = None,
    today: Optional[dt.date] = None,
) -> Dict[str, Any]:
    """
    Parse a FIS Live Timing main.xml (<lt>...</lt>) payload into a LiveRaceResponse dict
    with full Run 1/Run 2 splits, intermediates, on-course tracking, run_phase, and
    exact Decimal FIS penalty calculation.
    """
    norm_codex = normalize_fis_codex(codex) or str(codex).strip()
    data = php_unserialize_lt(raw_bytes)
    if not isinstance(data, dict):
        raise NotFoundError(f"FIS Live feed for codex {norm_codex} returned invalid payload")

    schema = 1
    meta_obj = data.get("meta")
    if isinstance(meta_obj, dict) and meta_obj.get("schema") is not None:
        try:
            schema = int(meta_obj["schema"])
        except (TypeError, ValueError):
            schema = 1

    raceinfo = data.get("raceinfo") if isinstance(data.get("raceinfo"), list) else []
    detail = data.get("raceinfodetail") if isinstance(data.get("raceinfodetail"), dict) else {}

    def _ri(idx: int) -> str:
        return _clean(str(raceinfo[idx])) if idx < len(raceinfo) and raceinfo[idx] is not None else ""

    event_title = _clean(str(detail.get("event") or _ri(0))).rstrip(",").strip()
    race_name_raw = _clean(str(detail.get("name") or _ri(1)))
    slope = _clean(str(detail.get("slope") or _ri(2)))
    disc_raw = _clean(str(detail.get("discipline") or _ri(3)))
    gender_raw = _clean(str(detail.get("gender") or _ri(4))).upper()
    cat_raw = _clean(str(detail.get("category") or _ri(5))).upper()
    place_raw = _clean(str(detail.get("place") or _ri(6)))
    message = _clean(str(data.get("message") or ""))

    # Extract nation from "ZINAL (SUI)" style place string if present
    nation = ""
    resort = place_raw or event_title or f"FIS {norm_codex}"
    m_nat = re.search(r"^(.*?)\s*\(([A-Z]{3})\)\s*$", resort)
    if m_nat:
        resort = m_nat.group(1).strip()
        nation = m_nat.group(2).strip()

    gender = "W" if gender_raw in ("W", "L", "F") else "M"
    disc_code = normalize_discipline(disc_raw or race_name_raw or "GS")
    disc_label = _DISC_LABELS.get(disc_code, disc_raw or disc_code)

    # Select race phase (skip 'D' draw phase; prefer phase '0' / 0)
    racedef_root = data.get("racedef")
    runinfo_root = data.get("runinfo")
    startlist_root = data.get("startlist")
    result_root = data.get("result")

    phase_entries = _iter_indexed(racedef_root)
    chosen_phase_key: Any = None
    for pk, _ in phase_entries:
        if str(pk).upper() != "D":
            chosen_phase_key = pk
            break
    if chosen_phase_key is None and phase_entries:
        chosen_phase_key = phase_entries[0][0]

    phase_racedef = _get_indexed(racedef_root, chosen_phase_key) or []
    phase_runinfo = _get_indexed(runinfo_root, chosen_phase_key) or []
    phase_startlist = _get_indexed(startlist_root, chosen_phase_key) or []
    phase_result = _get_indexed(result_root, chosen_phase_key) or []

    # Extract race date & start time from runinfo[0]
    race_date_iso: Optional[str] = None
    start_clock = ""
    if isinstance(phase_runinfo, list) and phase_runinfo:
        ri0 = phase_runinfo[0]
        if isinstance(ri0, list) and len(ri0) >= 7:
            try:
                yr, mo, dy = int(ri0[2]), int(ri0[3]), int(ri0[4])
                race_date_iso = dt.date(yr, mo, dy).isoformat()
            except (TypeError, ValueError):
                pass
            try:
                hr, mn = int(ri0[5]), int(ri0[6])
                if 0 <= hr <= 23 and 0 <= mn <= 59:
                    start_clock = f"{hr:02d}:{mn:02d}"
            except (TypeError, ValueError):
                pass

    if not race_date_iso and date_hint and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_hint):
        race_date_iso = date_hint
    if not race_date_iso:
        race_date_iso = (today or dt.date.today()).isoformat()

    start_time_iso = f"{race_date_iso} {start_clock}" if start_clock else race_date_iso

    try:
        d_obj = dt.date.fromisoformat(race_date_iso)
        inferred_season = fis_season_for_date(d_obj)
    except ValueError:
        inferred_season = 2027
    season_int = int(season_override) if season_override is not None else inferred_season

    # Enrich from AL2027rac.csv if matched
    fis_race_id: Optional[int] = None
    if bulk_idx is None:
        bulk_idx = get_bulk_index(allow_network=False)
    if bulk_idx and norm_codex.isdigit():
        rac_hit = bulk_idx.races_by_season_codex.get((season_int, int(norm_codex)))
        if rac_hit:
            fis_race_id = rac_hit.get("race_id")
            if rac_hit.get("category") and not cat_raw:
                cat_raw = str(rac_hit["category"]).upper()
            if rac_hit.get("nation") and not nation:
                nation = str(rac_hit["nation"])

    if "training" in f"{event_title} {race_name_raw}".lower():
        cat_raw = "TRA"
    feed_category = normalize_category(cat_raw or "FIS")
    cat_code = normalize_category(category_override) if category_override else feed_category

    # Parse athlete directory: fiscode -> {last, first, nation, category}
    racers_by_fcode: Dict[str, Dict[str, Any]] = {}
    for row in (data.get("racers") or []):
        if not isinstance(row, list) or len(row) < 4:
            continue
        fcode = str(row[0]).strip()
        if not fcode:
            continue
        if schema == 1:
            last_n = _clean(str(row[2])) if len(row) > 2 else ""
            first_n = _clean(str(row[3])) if len(row) > 3 else ""
            nat_c = _clean(str(row[4])).upper() if len(row) > 4 else ""
            cat_cls = _clean(str(row[5])) if len(row) > 5 else ""
        else:
            last_n = _clean(str(row[1]))
            first_n = _clean(str(row[2]))
            nat_c = _clean(str(row[3])).upper()
            cat_cls = _clean(str(row[4])) if len(row) > 4 else ""
        display_name = f"{last_n.upper()} {first_n}".strip() if last_n else first_n
        racers_by_fcode[fcode] = {
            "fis_code": fcode,
            "name": display_name,
            "nation": nat_c,
            "category_class": cat_cls,
        }

    # Parse run definitions, startlists, and results per run
    num_runs_def = len(phase_racedef) if isinstance(phase_racedef, list) else 1
    if num_runs_def <= 0:
        num_runs_def = 1 if disc_code in ("DH", "SG") else 2
    num_runs = min(3, max(1, num_runs_def))

    # Extract per-run points definitions
    run_points_defs: List[List[Tuple[str, int]]] = []
    for r_idx in range(num_runs):
        rdef = phase_racedef[r_idx] if isinstance(phase_racedef, list) and r_idx < len(phase_racedef) else []
        pts: List[Tuple[str, int]] = []
        if isinstance(rdef, list):
            for p_idx, p_item in enumerate(rdef):
                if isinstance(p_item, list) and p_item:
                    ptype = str(p_item[0]).strip().lower()
                    try:
                        pno = int(p_item[1]) if len(p_item) > 1 and p_item[1] != "" else (p_idx + 1)
                    except (TypeError, ValueError):
                        pno = p_idx + 1
                    pts.append((ptype, pno))
        run_points_defs.append(pts)

    # Extract flattened startlist per run: startlist[heat][run_idx] -> list of entries
    run_starts: List[List[Dict[str, Any]]] = [[] for _ in range(num_runs)]
    if isinstance(phase_startlist, list):
        for heat in phase_startlist:
            if not isinstance(heat, list):
                continue
            for r_idx in range(num_runs):
                r_list = heat[r_idx] if r_idx < len(heat) else None
                if not isinstance(r_list, list):
                    continue
                for entry in r_list:
                    if not isinstance(entry, list) or len(entry) < 2:
                        continue
                    if schema == 1:
                        bib_v = int(entry[0]) if str(entry[0]).isdigit() else 0
                        st_v = _clean(str(entry[1])).lower()
                        qual_v = _clean(str(entry[2])).lower() if len(entry) > 2 else ""
                        fc_v = str(entry[4]).strip() if len(entry) > 4 else ""
                    else:
                        fc_v = str(entry[0]).strip()
                        bib_v = int(entry[1]) if str(entry[1]).isdigit() else 0
                        st_v = _clean(str(entry[2])).lower() if len(entry) > 2 else ""
                        qual_v = _clean(str(entry[3])).lower() if len(entry) > 3 else ""
                    if st_v == "fin":
                        st_v = "finish"
                    if not fc_v:
                        fc_v = f"bib{bib_v}"
                    run_starts[r_idx].append(
                        {"fis_code": fc_v, "bib": bib_v, "status": st_v, "qual": qual_v}
                    )

    # Extract raw results per run keyed by fis_code
    run_raw_results: List[Dict[str, Dict[str, int]]] = [{} for _ in range(num_runs)]
    run_speeds: List[Dict[str, Dict[str, str]]] = [{} for _ in range(num_runs)]
    run_start_statuses: List[Dict[str, str]] = [{} for _ in range(num_runs)]
    run_finish_counts: List[int] = [0] * num_runs
    bib_by_fcode: Dict[str, int] = {}
    ordered_fcodes: List[str] = []
    seen_fcodes: set = set()

    for r_idx in range(num_runs):
        starts_r = run_starts[r_idx]
        res_r = phase_result[r_idx] if isinstance(phase_result, list) and r_idx < len(phase_result) else []
        pts_def = run_points_defs[r_idx]
        for s_idx, s_entry in enumerate(starts_r):
            fc = s_entry["fis_code"]
            if fc not in seen_fcodes:
                seen_fcodes.add(fc)
                ordered_fcodes.append(fc)
            if s_entry["bib"] > 0 and fc not in bib_by_fcode:
                bib_by_fcode[fc] = s_entry["bib"]
            run_start_statuses[r_idx][fc] = s_entry["status"]

            row_vals = res_r[s_idx] if isinstance(res_r, list) and s_idx < len(res_r) else None
            if not isinstance(row_vals, list):
                continue
            parsed_pts: Dict[str, int] = {}
            parsed_spd: Dict[str, str] = {}
            inter_counter = 0
            spd_counter = 0
            for p_idx, (ptype, pno) in enumerate(pts_def):
                if p_idx >= len(row_vals):
                    break
                cell = row_vals[p_idx]
                if ptype == "finish":
                    ms_v = _parse_lt_time_cell(cell)
                    if ms_v is not None:
                        parsed_pts["fin"] = ms_v
                elif ptype == "inter":
                    inter_counter += 1
                    ms_v = _parse_lt_time_cell(cell)
                    if ms_v is not None:
                        parsed_pts[f"i{inter_counter}"] = ms_v
                elif ptype == "speed":
                    spd_counter += 1
                    sp_v = _parse_lt_speed_cell(cell)
                    if sp_v is not None:
                        parsed_spd[f"sp{r_idx + 1}{spd_counter}"] = sp_v
            if parsed_pts:
                run_raw_results[r_idx][fc] = parsed_pts
                if "fin" in parsed_pts:
                    run_finish_counts[r_idx] += 1
            if parsed_spd:
                run_speeds[r_idx][fc] = parsed_spd

    # Also ensure any racer from data['racers'] missing from startlist isn't lost if startlist empty
    if not ordered_fcodes:
        for fc in racers_by_fcode:
            ordered_fcodes.append(fc)

    # Compute individual run times (subtracting cumulative prior totals when cumulative!)
    run_times_ms: List[Dict[str, int]] = [{} for _ in range(num_runs)]
    run_published_ms: List[Dict[str, int]] = [{} for _ in range(num_runs)]
    run_inter_cs: List[Dict[str, Dict[str, int]]] = [{} for _ in range(num_runs)]
    cumulative_prior: Dict[str, int] = {}

    for r_idx in range(num_runs):
        is_cum = _is_cumulative_run(run_raw_results[r_idx], cumulative_prior, r_idx)
        for fc, pts in run_raw_results[r_idx].items():
            prior = cumulative_prior.get(fc) if is_cum else None
            fin = pts.get("fin")
            if fin is not None and fin > 0:
                run_published_ms[r_idx][fc] = fin
                if prior is not None and fin > prior:
                    run_times_ms[r_idx][fc] = fin - prior
                else:
                    run_times_ms[r_idx][fc] = fin
            inter_map: Dict[str, int] = {}
            for k, val_ms in pts.items():
                if k.startswith("i") and val_ms > 0:
                    adj_ms = (val_ms - prior) if (prior is not None and val_ms > prior) else val_ms
                    if adj_ms > 0:
                        inter_map[f"i{r_idx + 1}{k[1:]}"] = int(round(adj_ms / 10.0))
            if inter_map:
                run_inter_cs[r_idx][fc] = inter_map
        # Update cumulative prior sum across runs 0..r_idx
        new_prior: Dict[str, int] = {}
        for fc in ordered_fcodes:
            s_tot = 0
            ok_all = True
            for k_idx in range(r_idx + 1):
                t_k = run_times_ms[k_idx].get(fc)
                if t_k is None or t_k <= 0:
                    ok_all = False
                    break
                s_tot += t_k
            if ok_all:
                new_prior[fc] = s_tot
        cumulative_prior = new_prior

    # Determine active run, zone_status, run_phase, online
    runno = data.get("runno")
    active_run_1based = 1
    if isinstance(runno, list) and len(runno) >= 2:
        try:
            active_run_1based = max(1, int(runno[1]))
        except (TypeError, ValueError):
            active_run_1based = 1

    zone_status, run_phase, online = _detect_fis_live_phase(
        num_runs=num_runs,
        active_run_1based=active_run_1based,
        run_start_statuses=run_start_statuses,
        run_finish_counts=run_finish_counts,
        run_has_results=[bool(r) for r in run_raw_results],
        message=message,
        race_date_iso=race_date_iso,
        today=today,
    )

    r2_started_or_complete = num_runs >= 2 and (
        run_phase in ("RUN_2", "RUN_3", "OFFICIAL") or run_finish_counts[1] > 0
    )

    # Assemble LiveRacerRow list + penalty inputs
    racers_out: List[Dict[str, Any]] = []
    penalty_inputs: List[Dict[str, Any]] = []

    for fc in ordered_fcodes:
        info = racers_by_fcode.get(fc, {"fis_code": fc, "name": fc, "nation": "", "category_class": ""})
        bib = bib_by_fcode.get(fc, 0)
        s1 = run_start_statuses[0].get(fc, "") if num_runs >= 1 else ""
        s2 = run_start_statuses[1].get(fc, "") if num_runs >= 2 else ""
        s3 = run_start_statuses[2].get(fc, "") if num_runs >= 3 else ""

        r1_ms = run_times_ms[0].get(fc) if num_runs >= 1 else None
        r2_ms = run_times_ms[1].get(fc) if num_runs >= 2 else None
        r3_ms = run_times_ms[2].get(fc) if num_runs >= 3 else None

        r1_disp = format_ms(r1_ms) if r1_ms else ""
        r2_disp = format_ms(r2_ms) if r2_ms else ""
        r3_disp = format_ms(r3_ms) if r3_ms else ""

        # Resolve unified status
        is_on_course = False
        is_on_final_run = False
        prior_runs_ms: Optional[int] = None
        total_ms: Optional[int] = None
        total_disp = ""

        def _norm_terminal(st: str, run_n: int) -> Optional[str]:
            if st == "dnf":
                return f"DNF{run_n}"
            if st == "dns":
                return f"DNS{run_n}"
            if st in ("dsq", "dq"):
                return f"DSQ{run_n}"
            if st in ("dnq", "nq"):
                return "DNQ2" if run_n >= 2 else "DNQ"
            if st == "nps":
                return "NPS"
            return None

        if num_runs == 1:
            term1 = _norm_terminal(s1, 1)
            if s1 == "start" and not r1_ms:
                status = "ON_COURSE"
                is_on_course = True
                is_on_final_run = True
                total_disp = "On Course"
            elif term1:
                status = term1
                total_disp = term1
            elif r1_ms:
                status = "QLF"
                total_ms = r1_ms
                total_disp = r1_disp
            else:
                status = "NOT_STARTED"
        elif num_runs == 2:
            term1 = _norm_terminal(s1, 1)
            term2 = _norm_terminal(s2, 2)
            if s2 == "start" and not r2_ms:
                status = "ON_COURSE"
                is_on_course = True
                is_on_final_run = True
                prior_runs_ms = r1_ms
                total_disp = "On Course"
            elif term2:
                status = term2
                total_disp = term2
            elif r1_ms and r2_ms:
                status = "QLF"
                total_ms = r1_ms + r2_ms
                total_disp = format_ms(total_ms)
            elif term1:
                status = term1
                total_disp = term1
            elif s1 == "start" and not r1_ms and not r2_started_or_complete:
                status = "ON_COURSE"
                is_on_course = True
                total_disp = "On Course"
            elif r1_ms:
                # Finished Run 1: either awaiting Run 2, or DNQ2 (missed top-30 cut)
                in_r2_startlist = fc in run_start_statuses[1]
                if not in_r2_startlist and (r2_started_or_complete or len(run_start_statuses[1]) > 0):
                    status = "DNQ2"
                    total_disp = "DNQ2"
                elif run_phase == "BETWEEN_RUNS" or r2_started_or_complete:
                    status = "PENDING_R2"
                    total_disp = r1_disp
                else:
                    status = "RUN1_FINISHED"
                    total_disp = r1_disp
            elif s1 == "start" and r2_started_or_complete:
                status = "NO_TIME"
                total_disp = "NO_TIME"
            else:
                status = "NOT_STARTED"
        else:
            term1 = _norm_terminal(s1, 1)
            term2 = _norm_terminal(s2, 2)
            term3 = _norm_terminal(s3, 3)
            r3_started_or_complete = run_phase in ("RUN_3", "OFFICIAL") or run_finish_counts[2] > 0
            if s3 == "start" and not r3_ms:
                status = "ON_COURSE"
                is_on_course = True
                is_on_final_run = True
                if r1_ms and r2_ms:
                    prior_runs_ms = r1_ms + r2_ms
                total_disp = "On Course"
            elif s2 == "start" and not r2_ms and not r3_started_or_complete:
                status = "ON_COURSE"
                is_on_course = True
                if r1_ms:
                    prior_runs_ms = r1_ms
                total_disp = "On Course"
            elif s1 == "start" and not r1_ms and not r2_started_or_complete:
                status = "ON_COURSE"
                is_on_course = True
                total_disp = "On Course"
            elif term1:
                status = term1
                total_disp = term1
            elif term2:
                status = term2
                total_disp = term2
            elif term3:
                status = term3
                total_disp = term3
            elif r1_ms and r2_ms and r3_ms:
                status = "QLF"
                total_ms = r1_ms + r2_ms + r3_ms
                total_disp = format_ms(total_ms)
            elif r1_ms and r2_ms:
                status = "PENDING_R3"
                total_disp = format_ms(r1_ms + r2_ms)
            elif r1_ms:
                status = "RUN1_FINISHED"
                total_disp = r1_disp
            else:
                status = "NOT_STARTED"

        # Enrich pre-race FIS points from bulk ALFP2027F index
        fis_pts: Optional[float] = None
        points_enriched = False
        real_fcode = fc if fc.isdigit() else None
        if real_fcode and bulk_idx:
            dec_pts = bulk_idx.get_points_by_fiscode(real_fcode, disc_code)
            if dec_pts is not None and Decimal("0") <= dec_pts < Decimal("999.00"):
                fis_pts = float(dec_pts)
                points_enriched = True

        merged_inter: Dict[str, int] = {}
        merged_spd: Dict[str, str] = {}
        for r_idx in range(num_runs):
            merged_inter.update(run_inter_cs[r_idx].get(fc) or {})
            merged_spd.update(run_speeds[r_idx].get(fc) or {})

        akey = f"fis:{real_fcode}" if real_fcode else f"bib:{bib}"
        racers_out.append(
            {
                "athlete_key": akey,
                "bib": bib,
                "name": info["name"],
                "nation": info["nation"],
                "club": "",
                "category_class": info.get("category_class", ""),
                "fis_code": real_fcode,
                "fis_points": fis_pts,
                "points_enriched": points_enriched,
                "national_id": None,
                "national_points": None,
                "r1_display": r1_disp,
                "r1_ms": r1_ms,
                "r2_display": r2_disp,
                "r2_ms": r2_ms,
                "r3_display": r3_disp,
                "r3_ms": r3_ms,
                "total_display": total_disp,
                "total_ms": total_ms,
                "diff_ms": None,
                "rank": None,
                "status": status,
                "is_on_course": is_on_course,
                "elapsed_live_ms": None,
                "intermediates_cs": merged_inter,
                "speeds": merged_spd,
                "race_points": None,
                "expected_fis_points": None,
            }
        )
        penalty_inputs.append(
            {
                "bib": bib,
                "name": info["name"],
                "nation": info["nation"],
                "fis_code": real_fcode,
                "list_points": fis_pts,
                "total_ms": total_ms,
                "status": status,
                "prior_runs_ms": prior_runs_ms,
                "elapsed_live_ms": None,
                "is_on_course": is_on_course,
                "is_on_final_run": is_on_final_run,
            }
        )

    # Calculate exact FIS penalty & ranks
    rules_tables = bulk_idx.rules_tables if bulk_idx else None
    dis_params = get_discipline_params(disc_code, gender, rules_tables)

    if cat_code == "TRA":
        # Non-scoring training run: rank finishers by time without FIS penalty
        qlf = sorted(
            [r for r in racers_out if r["status"] == "QLF" and r["total_ms"]],
            key=lambda x: (int(x["total_ms"]), int(x["bib"])),
        )
        leader_ms = int(qlf[0]["total_ms"]) if qlf else None
        leader_disp = format_ms(leader_ms) if leader_ms else None
        prev_ms: Optional[int] = None
        cur_rk = 0
        for idx, r in enumerate(qlf):
            if r["total_ms"] != prev_ms:
                cur_rk = idx + 1
                prev_ms = r["total_ms"]
            r["rank"] = cur_rk
            r["diff_ms"] = int(r["total_ms"]) - int(leader_ms) if leader_ms else None
        pen_dict = {
            "status": "NON_FIS",
            "provisional_calc": None,
            "raw_calc": None,
            "adder": 0.0,
            "z_value": 0.0,
            "applied_penalty": None,
            "category_min": 0.0,
            "category_max": 0.0,
            "clamped": False,
            "double_max_triggered": False,
            "sum_a": 0.0,
            "sum_b": 0.0,
            "sum_c": 0.0,
            "a_pool": [],
            "b_pool": [],
            "finishers_count": len(qlf),
            "starters_count": sum(1 for r in racers_out if r["status"] not in ("DNS1", "NOT_STARTED")),
            "fis_finishers_top10_count": 0,
            "fis_starters_count": 0,
            "confidence_note": "Official Training Run (non-FIS scored).",
            "threats": [],
        }
        adder_val = 0.0
    else:
        pen_res = calculate_penalty(
            discipline=disc_code,
            gender=gender,
            category=cat_code,
            season=season_int,
            competitors=penalty_inputs,
            is_live_in_progress=online,
            rules_tables=rules_tables,
        )
        pen_dict = pen_res["penalty"]
        leader_ms = pen_res["leader_time_ms"]
        leader_disp = pen_res["leader_time_display"]
        adder_val = float(pen_dict.get("adder") or 0.0)
        comp_by_bib = {
            c.get("bib"): c for c in (pen_res.get("competitor_results") or []) if c.get("bib") is not None
        }
        for r in racers_out:
            c_hit = comp_by_bib.get(r["bib"])
            if c_hit and r["status"] == "QLF":
                r["rank"] = c_hit.get("rank")
                r["race_points"] = c_hit.get("race_points")
                r["expected_fis_points"] = c_hit.get("expected_fis_points")
            if r["status"] == "QLF" and r["total_ms"] and leader_ms:
                r["diff_ms"] = int(r["total_ms"]) - int(leader_ms)

    # Sort output rows cleanly: QLF by rank -> ON_COURSE -> RUN1_FINISHED/PENDING -> NOT_STARTED -> DNF/DNS/DSQ/DNQ
    def _sort_key(r: Dict[str, Any]) -> Tuple[int, int, int]:
        st = r["status"]
        if st == "QLF" and r["rank"] is not None:
            return (0, int(r["rank"]), int(r["bib"]))
        if st == "ON_COURSE":
            return (1, 0, int(r["bib"]))
        if st in ("RUN1_FINISHED", "PENDING_R2", "PENDING_R3"):
            return (2, int(r["r1_ms"] or 999999999), int(r["bib"]))
        if st == "NOT_STARTED":
            return (3, int(r["bib"]), 0)
        return (4, int(r["bib"]), 0)

    racers_out.sort(key=_sort_key)

    live_arr = data.get("live")
    refresh_s = 5 if online else 30
    next_upd = 0
    if isinstance(live_arr, list):
        try:
            if len(live_arr) >= 1:
                refresh_s = max(3, min(30, int(live_arr[0]))) if online else 30
            if len(live_arr) >= 2:
                next_upd = int(live_arr[1])
        except (TypeError, ValueError):
            pass

    title_parts = [p for p in (resort, race_name_raw or disc_label) if p]
    full_name = " — ".join(title_parts) if title_parts else f"FIS Live {norm_codex}"
    if slope and slope.lower() not in full_name.lower():
        region_str = slope
    else:
        region_str = ""

    now_ts = time.time()
    finished_cnt = sum(
        1 for r in racers_out if r["status"] in ("QLF", "DNF1", "DNF2", "DNF3", "DNS1", "DNS2", "DSQ1", "DSQ2", "DNQ", "DNQ2")
    )
    lifecycle = "LIVE_ACTIVE" if online else ("FINALIZED" if zone_status == "R" else "PRE_RACE")
    rec_poll_ms = 5000 if online else (30000 if zone_status == "C" else None)

    return {
        "lt_id": int(norm_codex) if norm_codex.isdigit() else 0,
        "source_type": "FIS_LIVE",
        "server_stamp": float(next_upd or now_ts),
        "requested_m": 0.0,
        "online": online,
        "is_delta": False,
        "refresh_seconds": refresh_s,
        "num_runs": num_runs,
        "hide_times_mode": 0,
        "run_phase": run_phase,
        "zone_status": zone_status,
        "feed_category": feed_category,
        "race": {
            "name": full_name,
            "discipline": disc_label,
            "discipline_code": disc_code,
            "gender": gender,
            "resort": resort,
            "country": nation,
            "region": region_str,
            "race_date": race_date_iso,
            "start_time": start_time_iso,
            "fis_codex": norm_codex,
            "national_codex": None,
            "fis_race_id": fis_race_id,
            "fis_live_codex": norm_codex,
            "ficr_id": None,
            "live_source": "fis-live",
            "category": cat_code,
            "season": season_int,
            "f_value": int(dis_params["f_value"]),
            "max_points": float(dis_params["max_points"]),
            "adder": adder_val,
            "z_value": 0.0,
            "message": message,
            "source_type": "FIS_LIVE",
            "pdf_reports": [],
        },
        "penalty": pen_dict,
        "leader_time_ms": leader_ms,
        "leader_time_display": leader_disp,
        "racers": racers_out,
        "sync": {
            "source": "fis_live_xml",
            "lifecycle": lifecycle,
            "is_finalized": not online and zone_status == "R",
            "revision": max(1, next_upd),
            "base_revision": None,
            "db_epoch": f"fislive-{norm_codex}",
            "rules_sig": f"{season_int}:{cat_code}",
            "delta_mode": "full",
            "recommended_poll_ms": rec_poll_ms,
            "upstream_fetched": True,
            "rate_guarded": False,
            "retry_after_seconds": None,
            "total_athletes": len(racers_out),
            "finished_athletes": finished_cnt,
            "routed_from_db_count": 0,
            "updated_athletes_count": len(racers_out),
            "derived_patched_count": 0,
            "db_backend": "fis-live",
            "finalize_reason": "official_results" if zone_status == "R" else None,
            "synced_at": now_ts,
        },
    }


def _get_fis_live_hosts(fetch_url_bytes_fn: Optional[Any] = None) -> List[str]:
    """Return primary live.fis-ski.com host plus cached official Novius mirror fallbacks."""
    hosts = [FIS_LIVE_PRIMARY_HOST]
    cached = shared_cache.get_json("fis_live_serverlist")
    if isinstance(cached, list) and cached:
        for h in cached:
            if isinstance(h, str) and h.startswith("https://") and h not in hosts:
                hosts.append(h)
        return hosts[:4]
    fetcher = fetch_url_bytes_fn or _fis_client.fetch_url_bytes
    try:
        raw = fetcher(
            FIS_LIVE_SERVERLIST_URL,
            cache_key="fis_live_serverlist_raw",
            ttl_seconds=3600,
            timeout=5,
            retries=0,
        )
        parsed = php_unserialize_lt(raw)
        mirrors: List[str] = []
        if isinstance(parsed, dict) and isinstance(parsed.get("servers"), list):
            for item in parsed["servers"]:
                if isinstance(item, list) and item and isinstance(item[0], str) and item[0].startswith("https://"):
                    mirrors.append(item[0].rstrip("/"))
        if mirrors:
            shared_cache.set_json("fis_live_serverlist", mirrors[:4], ttl_seconds=3600)
            for m in mirrors[:3]:
                if m not in hosts:
                    hosts.append(m)
    except Exception:
        pass
    return hosts[:4]


def fetch_fis_live_race(
    codex: str,
    *,
    season: Optional[int] = None,
    category: Optional[str] = None,
    date_hint: Optional[str] = None,
    fetch_url_bytes_fn: Optional[Any] = None,
) -> Dict[str, Any]:
    """
    Fetch and parse an official FIS Live Timing race (live.fis-ski.com/al{codex}/main.xml)
    with singleflight coalescing, short-TTL live caching, and Novius mirror fallback.
    """
    norm_codex = normalize_fis_codex(codex)
    if not norm_codex:
        raise ValueError(f"Invalid FIS Live codex: {codex!r}")

    cache_key = f"fis_live_race:{norm_codex}:{season or 'auto'}:{category or 'auto'}:{date_hint or 'auto'}"
    cached = shared_cache.get_json(cache_key)
    if isinstance(cached, dict):
        rate_guard.record_db_routed_hit()
        return cached

    fetcher = fetch_url_bytes_fn or _fis_client.fetch_url_bytes

    def _load() -> Dict[str, Any]:
        cached_inner = shared_cache.get_json(cache_key)
        if isinstance(cached_inner, dict):
            rate_guard.record_db_routed_hit()
            return cached_inner

        raw_bytes: Optional[bytes] = None
        last_err: Optional[Exception] = None
        for host in _get_fis_live_hosts(fetch_url_bytes_fn=fetcher):
            url = f"{host}/al{norm_codex}/main.xml"
            try:
                raw_bytes = fetcher(
                    url,
                    cache_key=None,
                    ttl_seconds=0,
                    timeout=8,
                    retries=1,
                )
                break
            except NotFoundError as exc:
                last_err = exc
                if host == FIS_LIVE_PRIMARY_HOST:
                    break
            except Exception as exc:
                last_err = exc
                continue

        if raw_bytes is None:
            if isinstance(last_err, NotFoundError):
                raise NotFoundError(f"FIS Live feed al{norm_codex} not available") from last_err
            raise UpstreamError(f"Unable to reach FIS Live feed al{norm_codex}: {last_err}")

        bulk_idx = get_bulk_index(allow_network=True)
        dir_hint: Optional[Dict[str, Any]] = None
        try:
            dir_entries, _ = fetch_fis_live_directory(fetch_url_bytes_fn=fetcher)
            dir_hint = next(
                (e for e in dir_entries if e.get("codex") == norm_codex),
                None,
            )
        except Exception:
            dir_hint = None

        effective_date_hint = date_hint or (dir_hint.get("race_date") if dir_hint else None)
        parsed = parse_fis_live_main_xml(
            raw_bytes,
            codex=norm_codex,
            bulk_idx=bulk_idx,
            season_override=season,
            category_override=category,
            date_hint=effective_date_hint,
        )
        if not is_fis_points_race(
            {
                "source_type": "FIS_LIVE",
                "fis_live_codex": norm_codex,
                "fis_category": parsed["feed_category"],
                "name": (parsed.get("race") or {}).get("name"),
            }
        ):
            raise RaceNotCoveredError(f"FIS Live race al{norm_codex} is not covered")
        if dir_hint:
            race_meta = parsed.get("race") or {}
            if not race_meta.get("country") and dir_hint.get("nation"):
                race_meta["country"] = dir_hint["nation"]
            if (
                dir_hint.get("start_time")
                and race_meta.get("start_time") == race_meta.get("race_date")
                and dir_hint.get("race_date") == race_meta.get("race_date")
            ):
                race_meta["start_time"] = dir_hint["start_time"]
        ttl = 5 if parsed.get("online") else (120 if parsed.get("zone_status") == "R" else 25)
        shared_cache.set_json(cache_key, parsed, ttl_seconds=ttl)
        probe_zone = str(parsed.get("zone_status") or "R")
        probe_phase = str(parsed.get("run_phase") or "")
        probe_msg = str((parsed.get("race") or {}).get("message") or "")
        probe_ttl = 20 if probe_zone == "L" else (60 if probe_zone == "C" else 300)
        shared_cache.set_json(
            f"fis_live_probe:{norm_codex}",
            {"zone": probe_zone, "phase": probe_phase, "message": probe_msg},
            ttl_seconds=probe_ttl,
        )
        return parsed

    res, _ = rate_guard.singleflight.do(f"fis_live_fetch:{cache_key}", _load)
    return res


def probe_fis_live_status(
    codex: str,
    date_hint: Optional[str] = None,
    fetch_url_bytes_fn: Optional[Any] = None,
) -> Optional[Tuple[str, str, str]]:
    """
    Lightweight cached probe of live.fis-ski.com/al{codex}/main.xml for daily board cards.
    Returns (zone_status, run_phase, message) or None if unavailable.
    """
    norm_codex = normalize_fis_codex(codex)
    if not norm_codex:
        return None
    cache_key = f"fis_live_probe:{norm_codex}"
    cached = shared_cache.get_json(cache_key)
    if isinstance(cached, dict) and "zone" in cached and "phase" in cached:
        return str(cached["zone"]), str(cached["phase"]), str(cached.get("message") or "")

    if rate_guard.is_in_cooldown("live.fis-ski.com")[0]:
        return None

    fetcher = fetch_url_bytes_fn or _fis_client.fetch_url_bytes
    try:
        url = f"{FIS_LIVE_PRIMARY_HOST}/al{norm_codex}/main.xml"
        raw = fetcher(url, cache_key=None, ttl_seconds=0, timeout=4, retries=0)
        parsed = parse_fis_live_main_xml(
            raw,
            codex=norm_codex,
            bulk_idx=get_bulk_index(allow_network=False),
            date_hint=date_hint,
        )
        zone = str(parsed.get("zone_status") or "R")
        phase = str(parsed.get("run_phase") or "")
        msg = str((parsed.get("race") or {}).get("message") or "")
        ttl = 20 if zone == "L" else (60 if zone == "C" else 300)
        shared_cache.set_json(cache_key, {"zone": zone, "phase": phase, "message": msg}, ttl_seconds=ttl)
        return zone, phase, msg
    except NotFoundError:
        shared_cache.set_json(
            cache_key,
            {"zone": "S", "phase": "SCHEDULED", "message": "Timing feed not live yet"},
            ttl_seconds=60,
        )
        return "S", "SCHEDULED", "Timing feed not live yet"
    except Exception:
        return None
