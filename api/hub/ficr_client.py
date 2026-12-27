"""
Italy FICr (Federazione Italiana Cronometristi) Alpine Ski Timing client & parser.

Consumes the official FICr SCI REST JSON API (https://apisci.ficr.it/SCI/...)
covering Italian FIS, NJR, and FISI alpine ski competitions — including regional
Italian NJR/FIS races that publish live timing on sci.ficr.it.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import time
from typing import Any, Dict, List, Optional, Tuple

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
    parse_time_to_ms,
)
from api.hub.rate_guard import rate_guard

FICR_API_BASE = "https://apisci.ficr.it/SCI"

_FICR_HEADERS = {
    "Origin": "https://sci.ficr.it",
    "Referer": "https://sci.ficr.it/",
    "Accept": "application/json",
}

_DISC_LABELS = {
    "SL": "Slalom",
    "GS": "Giant Slalom",
    "SG": "Super-G",
    "DH": "Downhill",
    "AC": "Alpine Combined",
}


def _clean(text: Optional[str]) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


def parse_ficr_time_to_ms(raw: Optional[str]) -> Tuple[str, Optional[int]]:
    """
    Parse Italian FICr time strings such as "1'32.78", "45.14", "1:32.78", or "NR".
    Returns (normalized_display, ms_or_none).
    """
    txt = _clean(raw)
    if not txt or txt.upper() in ("NR", "N.R.", "-", "--", "DNF", "DNS", "DSQ", "DQ", "RIT", "NP", "SQ"):
        return "", None
    # Normalize Italian minute apostrophe: 1'32.78 -> 1:32.78, 1'32"78 -> 1:32.78
    norm = txt.replace("'", ":").replace('"', ".").replace(",", ".")
    ms = parse_time_to_ms(norm)
    if ms is None or ms <= 0:
        return "", None
    return format_ms(ms), ms


def _ficr_date_to_iso(raw_date: Optional[str]) -> Optional[str]:
    txt = _clean(raw_date)
    if not txt:
        return None
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", txt):
        return txt
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", txt)
    if m:
        try:
            return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
        except ValueError:
            return None
    return None


def _ficr_get_json(
    path: str,
    *,
    cache_key: Optional[str],
    ttl_seconds: int,
    timeout: int = 5,
    fetch_url_bytes_fn: Optional[Any] = None,
) -> Any:
    url = f"{FICR_API_BASE}/{path.lstrip('/')}"
    fetcher = fetch_url_bytes_fn or _fis_client.fetch_url_bytes
    raw = fetcher(
        url,
        cache_key=cache_key,
        ttl_seconds=ttl_seconds,
        timeout=timeout,
        retries=0,
        headers=_FICR_HEADERS,
    )
    return json.loads(raw.decode("utf-8", errors="replace"))


def _infer_ficr_disc(event_desc: str, specialita: Any) -> Tuple[str, str]:
    low = (event_desc or "").lower()
    if any(k in low for k in ("slalom speciale", " sl ", "(sl)", "slalom")):
        if "gigante" not in low:
            return "SL", "Slalom"
    if any(k in low for k in ("gigante", " gs ", "(gs)", "giant")):
        return "GS", "Giant Slalom"
    if any(k in low for k in ("super g", "super-g", " sg ", "(sg)", "superg")):
        return "SG", "Super-G"
    if any(k in low for k in ("discesa", " dh ", "(dh)", "downhill")):
        return "DH", "Downhill"
    if any(k in low for k in ("combinata", " ac ", "(ac)", "combined")):
        return "AC", "Alpine Combined"
    # Fallback by FICr Specialita numeric code: 1=SL, 2=GS, 3=SG, 4=DH
    sp = str(specialita or "").strip()
    if sp == "1":
        return "SL", "Slalom"
    if sp == "2":
        return "GS", "Giant Slalom"
    if sp == "3":
        return "SG", "Super-G"
    if sp == "4":
        return "DH", "Downhill"
    return "GS", "Giant Slalom"


def _infer_ficr_gender(cat_code: str, cat_label: str) -> str:
    up = f"{cat_code} {cat_label}".upper()
    if any(tok in up for tok in ("_F", "WOMEN", "FEMMIN", "DONNE", "LADY", "LADIES", "RAGAZZE", "ALLIEVE")):
        return "W"
    if any(tok in up for tok in ("_M", "MEN", "MASCH", "UOMINI", "RAGAZZI", "ALLIEVI")):
        return "M"
    return ""


def _map_ficr_status(raw_status: Optional[str], has_r1: bool, has_r2: bool, num_runs: int) -> str:
    st = _clean(raw_status).upper()
    if st in ("QLF", "OK", "FIN", ""):
        if num_runs == 1 and has_r1:
            return "QLF"
        if num_runs >= 2 and has_r1 and has_r2:
            return "QLF"
        if num_runs >= 2 and has_r1 and not has_r2:
            return "RUN1_FINISHED"
        return "NOT_STARTED"
    if st in ("DNF", "DNF1", "DNF2", "DNS", "DNS1", "DNS2", "DSQ", "DSQ1", "DSQ2", "DNQ", "DNQ2"):
        return st
    if st.startswith("RIT") or "DNF" in st:
        return "DNF2" if has_r1 else "DNF1"
    if st in ("NP", "N.P.") or "DNS" in st:
        return "DNS2" if has_r1 else "DNS1"
    if st.startswith(("SQ", "DQ", "DSQ")):
        return "DSQ2" if has_r1 else "DSQ1"
    return st


_FICR_MASTERS_RE = re.compile(r"\bmasters?\b", re.IGNORECASE)
_FICR_YOUTH_RE = re.compile(
    r"\b(?:ragazzi|ragazze|allievi|allieve|cuccioli|pulcini|super\s*baby|baby|u-?(?:16|14|12|10|8)|children)\b",
    re.IGNORECASE,
)


def _ficr_fis_category(description: str, federation_type: Any, age_class: str) -> str:
    """FIS category of an Italian race, from its title, federation type and age class ("FISI": national)."""
    text = f"{description} {age_class}"
    if _FICR_MASTERS_RE.search(text):
        return "MAS"
    if _FICR_YOUTH_RE.search(text):
        return "CHI"
    if re.search(r"\bnjr\b", description, re.IGNORECASE):
        return "NJR"
    if str(federation_type or "") == "1" or re.search(r"\bfis\b", description, re.IGNORECASE):
        return "FIS"
    return "FISI"


def fetch_ficr_races_for_date(
    date_str: str,
    today: Optional[dt.date] = None,
    fetch_url_bytes_fn: Optional[Any] = None,
) -> Tuple[List[Dict[str, Any]], bool]:
    """
    Fetch Italian Alpine (Sci Alpino) FICr races scheduled on YYYY-MM-DD.
    Returns (race_summaries, ficr_ok). Never raises; degrades gracefully on timeout.
    """
    try:
        d_obj = dt.date.fromisoformat(date_str)
    except ValueError:
        return [], True

    ref_today = today or dt.date.today()
    is_active_day = abs((d_obj - ref_today).days) <= 1
    ttl = 600 if is_active_day else 7200

    # FICr indexes calendar by calendar year
    cal_year = d_obj.year
    if rate_guard.is_in_cooldown("apisci.ficr.it")[0]:
        return [], False

    try:
        sched_json = _ficr_get_json(
            f"mpcache-30/get/schedule/{cal_year}/*/*/*",
            cache_key=f"ficr_sched:{cal_year}",
            ttl_seconds=ttl,
            timeout=4,
            fetch_url_bytes_fn=fetch_url_bytes_fn,
        )
    except Exception:
        return [], False

    items = sched_json.get("data") if isinstance(sched_json, dict) else None
    if not isinstance(items, list):
        return [], True

    matching_events: List[Dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        if str(item.get("Disciplina") or "").strip().upper() != "A":
            continue
        ev_iso = _ficr_date_to_iso(item.get("Data"))
        if ev_iso != date_str:
            continue
        matching_events.append(item)

    if not matching_events:
        return [], True

    out: List[Dict[str, Any]] = []
    # Cap category fan-out to max 6 Italian events on any single day for latency safety
    for ev in matching_events[:6]:
        eq = ev.get("CodiceEquipe")
        gara = ev.get("Gara")
        if eq is None or gara is None:
            continue
        desc = _clean(f"{ev.get('Descrizione') or ''} {ev.get('Descrizione2') or ''}")
        place = _clean(ev.get("Luogo") or "")
        fed_type = ev.get("TipoFederazione")
        disc_code, disc_label = _infer_ficr_disc(desc, ev.get("Specialita"))

        cats: List[Dict[str, Any]] = []
        tot_manches = 2 if disc_code in ("SL", "GS") else 1
        try:
            combo = _ficr_get_json(
                f"mpcache-30/get/combogara/{cal_year}/{eq}/{gara}/*/*",
                cache_key=f"ficr_combo:{cal_year}:{eq}:{gara}",
                ttl_seconds=ttl,
                timeout=3,
                fetch_url_bytes_fn=fetch_url_bytes_fn,
            )
            cdata = combo.get("data") if isinstance(combo, dict) else None
            if isinstance(cdata, dict):
                if cdata.get("TotManches"):
                    tot_manches = max(1, int(cdata["TotManches"]))
                raw_cats = cdata.get("categorie") or []
                if isinstance(raw_cats, list):
                    cats = [c for c in raw_cats if isinstance(c, dict) and c.get("CatCod")]
        except Exception:
            cats = []

        if not cats:
            cats = [{"CatCod": "ALL", "CatEng": "", "CatIta": ""}]

        for cat_obj in cats[:4]:
            cat_cod = _clean(str(cat_obj.get("CatCod") or ""))
            cat_name = _clean(str(cat_obj.get("CatEng") or cat_obj.get("CatIta") or cat_cod))
            if not cat_cod:
                continue
            gender = _infer_ficr_gender(cat_cod, cat_name)
            race_fis_cat = _ficr_fis_category(desc, fed_type, f"{cat_cod} {cat_name}")
            ficr_id = f"{cal_year}/{eq}/{gara}/{cat_cod}"
            zone_status = "R" if d_obj < ref_today else ("L" if is_active_day and ev.get("VersioneProgramma") == "LIVE" else "S")
            run_phase = "OFFICIAL" if zone_status == "R" else ("RUN_1" if zone_status == "L" else "SCHEDULED")
            race_title = f"{place or desc} — {desc}" if place and desc and place.lower() not in desc.lower() else (desc or place or f"FICr {gara}")
            if cat_name and cat_name.upper() not in ("ALL", "MEN", "WOMEN"):
                race_title = f"{race_title} ({cat_name})"

            out.append(
                {
                    "lt_id": None,
                    "source_type": "FICR",
                    "name": race_title,
                    "discipline": disc_label,
                    "discipline_code": disc_code,
                    "gender": gender,
                    "country": "ITA",
                    "region": "FICr",
                    "resort": place or desc,
                    "race_date": date_str,
                    "start_time": date_str,
                    "zone_status": zone_status,
                    "run_phase": run_phase,
                    "fis_codex": None,
                    "national_codex": f"FICR-{gara}",
                    "fis_race_id": None,
                    "fis_live_codex": None,
                    "ficr_id": ficr_id,
                    "live_source": "ficr",
                    "fis_category": race_fis_cat,
                    "event_id": None,
                    "hide_times_mode": 0,
                    "has_pdf_report": False,
                    "pdf_reports": [],
                    "message": f"Italy FICr Timing ({tot_manches}R)",
                }
            )

    return out, True


def fetch_ficr_race(
    year: int,
    equipe: int,
    gara: int,
    cat_code: str,
    *,
    season: Optional[int] = None,
    category_override: Optional[str] = None,
    fetch_url_bytes_fn: Optional[Any] = None,
) -> Dict[str, Any]:
    """
    Fetch and parse an Italy FICr Alpine race into a full LiveRaceResponse payload
    with Run 1, Run 2, on-course pedana detection, run_phase, and FIS penalty math.
    """
    clean_cat = _clean(cat_code)
    if not clean_cat:
        raise ValueError("Invalid FICr category code")

    cache_key = f"ficr_race:{year}:{equipe}:{gara}:{clean_cat}:{season or 'auto'}:{category_override or 'auto'}"
    if fetch_url_bytes_fn is None:
        cached = shared_cache.get_json(cache_key)
        if isinstance(cached, dict):
            rate_guard.record_db_routed_hit()
            return cached

    def _extract_rows(payload: Any) -> List[Dict[str, Any]]:
        if not isinstance(payload, dict):
            return []
        d = payload.get("data")
        if isinstance(d, list):
            return d
        if isinstance(d, dict) and isinstance(d.get("data"), list):
            return d["data"]
        return []

    def _load() -> Dict[str, Any]:
        # Fetch schedule metadata if cached to get resort/date/title
        ev_meta: Dict[str, Any] = {}
        try:
            sched = _ficr_get_json(
                f"mpcache-30/get/schedule/{year}/*/*/*",
                cache_key=None if fetch_url_bytes_fn is not None else f"ficr_sched:{year}",
                ttl_seconds=0 if fetch_url_bytes_fn is not None else 1800,
                timeout=4,
                fetch_url_bytes_fn=fetch_url_bytes_fn,
            )
            for item in (sched.get("data") or []):
                if (
                    isinstance(item, dict)
                    and str(item.get("CodiceEquipe")) == str(equipe)
                    and str(item.get("Gara")) == str(gara)
                ):
                    ev_meta = item
                    break
        except Exception as exc:
            raise UpstreamError(f"FICr schedule for {year} is not reachable") from exc

        # Decide before asking for results: they list the racers by name
        desc = _clean(f"{ev_meta.get('Descrizione') or ''} {ev_meta.get('Descrizione2') or ''}")
        native_cat = _ficr_fis_category(desc, ev_meta.get("TipoFederazione"), clean_cat)
        if not is_fis_points_race({"source_type": "FICR", "name": desc, "fis_category": native_cat}):
            raise RaceNotCoveredError(f"FICr race {year}/{equipe}/{gara}/{clean_cat} is not covered")

        tot_manches = 2
        try:
            prog = _ficr_get_json(
                f"mpcache-30/get/plus/program/{year}/{equipe}/{gara}",
                cache_key=None if fetch_url_bytes_fn is not None else f"ficr_prog:{year}:{equipe}:{gara}",
                ttl_seconds=0 if fetch_url_bytes_fn is not None else 600,
                timeout=5,
                fetch_url_bytes_fn=fetch_url_bytes_fn,
            )
            p_inner = ((prog.get("data") or {}).get("program") or {}) if isinstance(prog, dict) else {}
            if p_inner.get("TOTMANCHES"):
                tot_manches = max(1, int(p_inner["TOTMANCHES"]))
        except Exception:
            pass

        # Fetch manche 1 and manche 2 (if applicable) results
        m1_rows: List[Dict[str, Any]] = []
        m2_rows: List[Dict[str, Any]] = []
        try:
            r1_json = _ficr_get_json(
                f"mpcache-10/get/plus/results/{year}/{equipe}/{gara}/1/{clean_cat}",
                cache_key=None,
                ttl_seconds=0,
                timeout=6,
                fetch_url_bytes_fn=fetch_url_bytes_fn,
            )
            m1_rows = _extract_rows(r1_json)
        except Exception:
            m1_rows = []

        if tot_manches >= 2:
            try:
                r2_json = _ficr_get_json(
                    f"mpcache-10/get/plus/results/{year}/{equipe}/{gara}/2/{clean_cat}",
                    cache_key=None,
                    ttl_seconds=0,
                    timeout=6,
                    fetch_url_bytes_fn=fetch_url_bytes_fn,
                )
                m2_rows = _extract_rows(r2_json)
            except Exception:
                m2_rows = []

        # Also check liveplus pedana (on-course athletes)
        pedana_bibs: set = set()
        active_m = 2 if m2_rows else 1
        try:
            lp_json = _ficr_get_json(
                f"mpcache-5/get/plus/live/{year}/{equipe}/{gara}/{active_m}/{clean_cat}",
                cache_key=None,
                ttl_seconds=0,
                timeout=4,
                fetch_url_bytes_fn=fetch_url_bytes_fn,
            )
            lp_data = lp_json.get("data") if isinstance(lp_json, dict) else None
            if isinstance(lp_data, dict):
                for p in (lp_data.get("pedana") or []):
                    if isinstance(p, dict) and p.get("Bib"):
                        pedana_bibs.add(str(p["Bib"]).strip())
        except Exception:
            pass

        source_rows = m2_rows if m2_rows else m1_rows
        if not source_rows:
            raise NotFoundError(f"FICr race {year}/{equipe}/{gara}/{clean_cat} has no results")

        resort = _clean(ev_meta.get("Luogo") or desc or f"FICr {gara}")
        race_date_iso = _ficr_date_to_iso(ev_meta.get("Data")) or dt.date.today().isoformat()
        disc_code, disc_label = _infer_ficr_disc(desc, ev_meta.get("Specialita"))
        gender = _infer_ficr_gender(clean_cat, clean_cat) or "M"
        cat_code = normalize_category(category_override or native_cat)

        try:
            d_obj = dt.date.fromisoformat(race_date_iso)
            inferred_season = fis_season_for_date(d_obj)
            is_old_date = d_obj < (dt.date.today() - dt.timedelta(days=1))
        except ValueError:
            inferred_season = 2027
            is_old_date = False
        season_int = int(season) if season is not None else inferred_season

        num_runs = 2 if (tot_manches >= 2 and disc_code not in ("DH", "SG")) else 1

        # Index Run 1 times from m1_rows as backup in case m2_rows omits TempoM1 for DNF1
        m1_by_bib: Dict[str, Dict[str, Any]] = {}
        for r in m1_rows:
            if isinstance(r, dict) and r.get("Bib") is not None:
                m1_by_bib[str(r["Bib"]).strip()] = r

        bulk_idx = get_bulk_index(allow_network=False)
        racers_out: List[Dict[str, Any]] = []
        penalty_inputs: List[Dict[str, Any]] = []
        any_r2_data = False
        any_r1_pending = False

        for idx, row in enumerate(source_rows):
            if not isinstance(row, dict):
                continue
            bib_str = _clean(str(row.get("Bib") or ""))
            bib = int(bib_str) if bib_str.isdigit() else (idx + 1)
            last_n = _clean(str(row.get("Cognome") or "")).upper()
            first_n = _clean(str(row.get("Nome") or ""))
            name = f"{last_n} {first_n}".strip() or f"Bib {bib}"
            nat = _clean(str(row.get("Naz") or "ITA")).upper()
            club = _clean(str(row.get("SkiClub") or ""))

            r1_disp, r1_ms = parse_ficr_time_to_ms(row.get("TempoM1"))
            if r1_ms is None and bib_str in m1_by_bib:
                r1_disp, r1_ms = parse_ficr_time_to_ms(m1_by_bib[bib_str].get("TempoM1"))
            r2_disp, r2_ms = parse_ficr_time_to_ms(row.get("TempoM2")) if num_runs >= 2 else ("", None)
            if r2_ms is not None:
                any_r2_data = True

            tot_disp, tot_ms = parse_ficr_time_to_ms(row.get("Tempo"))
            if num_runs == 1 and tot_ms is None and r1_ms is not None:
                tot_ms = r1_ms
                tot_disp = r1_disp
            elif num_runs == 2 and tot_ms is None and r1_ms is not None and r2_ms is not None:
                tot_ms = r1_ms + r2_ms
                tot_disp = format_ms(tot_ms)

            is_on_course = bib_str in pedana_bibs
            if is_on_course:
                status = "ON_COURSE"
                tot_ms = None
                tot_disp = "On Course"
            else:
                status = _map_ficr_status(row.get("Stato"), r1_ms is not None, r2_ms is not None, num_runs)
                if status == "QLF" and tot_ms is None:
                    status = "RUN1_FINISHED" if r1_ms is not None else "NOT_STARTED"
                if status == "NOT_STARTED":
                    any_r1_pending = True
                if status in ("DNF2", "DSQ2"):
                    any_r2_data = True

            racers_out.append(
                {
                    "athlete_key": f"ficr:{gara}:{bib}",
                    "bib": bib,
                    "name": name,
                    "nation": nat,
                    "club": club,
                    "category_class": clean_cat,
                    "fis_code": None,
                    "fis_points": None,
                    "points_enriched": False,
                    "national_id": None,
                    "national_points": None,
                    "r1_display": r1_disp,
                    "r1_ms": r1_ms,
                    "r2_display": r2_disp,
                    "r2_ms": r2_ms,
                    "r3_display": "",
                    "r3_ms": None,
                    "total_display": tot_disp if status == "QLF" else (tot_disp or status),
                    "total_ms": tot_ms if status == "QLF" else None,
                    "diff_ms": None,
                    "rank": None,
                    "status": status,
                    "is_on_course": is_on_course,
                    "elapsed_live_ms": None,
                    "intermediates_cs": {},
                    "speeds": {},
                    "race_points": None,
                    "expected_fis_points": None,
                }
            )
            penalty_inputs.append(
                {
                    "bib": bib,
                    "name": name,
                    "nation": nat,
                    "fis_code": None,
                    "list_points": None,
                    "total_ms": tot_ms if status == "QLF" else None,
                    "status": status,
                    "is_on_course": is_on_course,
                }
            )

        # Rank QLF finishers
        qlf = sorted(
            [r for r in racers_out if r["status"] == "QLF" and r["total_ms"]],
            key=lambda x: (int(x["total_ms"]), int(x["bib"])),
        )
        leader_ms = int(qlf[0]["total_ms"]) if qlf else None
        leader_disp = format_ms(leader_ms) if leader_ms else None
        prev_ms: Optional[int] = None
        cur_rk = 0
        for i, r in enumerate(qlf):
            if r["total_ms"] != prev_ms:
                cur_rk = i + 1
                prev_ms = r["total_ms"]
            r["rank"] = cur_rk
            r["diff_ms"] = int(r["total_ms"]) - int(leader_ms) if leader_ms else None

        # Determine run_phase & online
        any_r2_pending = any(r["status"] in ("RUN1_FINISHED", "PENDING_R2") for r in racers_out)
        r2_on_course = bool(pedana_bibs) and (
            active_m == 2
            or any_r2_data
            or any(r["is_on_course"] and r["r1_ms"] is not None for r in racers_out)
        )
        if r2_on_course:
            any_r2_data = True
        online = bool(pedana_bibs) or (
            not is_old_date
            and ev_meta.get("VersioneProgramma") == "LIVE"
            and (
                any_r1_pending
                or any_r2_pending
                or (num_runs == 2 and not any_r2_data and len(m1_rows) > 0)
            )
        )
        if pedana_bibs:
            run_phase = "RUN_2" if r2_on_course else "RUN_1"
        elif online and num_runs == 2 and any_r2_data:
            run_phase = "RUN_2"
        elif online and num_runs == 2 and not any_r2_data and len(m1_rows) > 0:
            run_phase = "BETWEEN_RUNS"
        elif online:
            run_phase = "RUN_2" if any_r2_data else "RUN_1"
        else:
            run_phase = "OFFICIAL"

        rules_tables = bulk_idx.rules_tables if bulk_idx else None
        dis_params = get_discipline_params(disc_code, gender, rules_tables)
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
            "confidence_note": "Italy FICr live timing feed (FIS list points enriched when FIS codex matches).",
            "threats": [],
        }

        def _sort_key(r: Dict[str, Any]) -> Tuple[int, int, int]:
            st = r["status"]
            if st == "QLF" and r["rank"] is not None:
                return (0, int(r["rank"]), int(r["bib"]))
            if st == "ON_COURSE":
                return (1, 0, int(r["bib"]))
            if st == "RUN1_FINISHED":
                return (2, int(r["r1_ms"] or 999999999), int(r["bib"]))
            if st == "NOT_STARTED":
                return (3, int(r["bib"]), 0)
            return (4, int(r["bib"]), 0)

        racers_out.sort(key=_sort_key)

        ficr_id = f"{year}/{equipe}/{gara}/{clean_cat}"
        now_ts = time.time()
        payload = {
            "lt_id": int(gara),
            "source_type": "FICR",
            "server_stamp": now_ts,
            "requested_m": 0.0,
            "online": online,
            "is_delta": False,
            "refresh_seconds": 8 if online else 60,
            "num_runs": num_runs,
            "hide_times_mode": 0,
            "run_phase": run_phase,
            "race": {
                "name": f"{resort} — {desc}" if desc and resort.lower() not in desc.lower() else (desc or resort),
                "discipline": disc_label,
                "discipline_code": disc_code,
                "gender": gender,
                "resort": resort,
                "country": "ITA",
                "region": "FICr",
                "race_date": race_date_iso,
                "start_time": race_date_iso,
                "fis_codex": None,
                "national_codex": f"FICR-{gara}",
                "fis_race_id": None,
                "fis_live_codex": None,
                "ficr_id": ficr_id,
                "live_source": "ficr",
                "category": cat_code,
                "season": season_int,
                "f_value": int(dis_params["f_value"]),
                "max_points": float(dis_params["max_points"]),
                "adder": 0.0,
                "z_value": 0.0,
                "message": "Italy FICr Timing",
                "source_type": "FICR",
                "pdf_reports": [],
            },
            "penalty": pen_dict,
            "leader_time_ms": leader_ms,
            "leader_time_display": leader_disp,
            "racers": racers_out,
            "sync": {
                "source": "ficr_api",
                "lifecycle": "LIVE_ACTIVE" if online else "FINALIZED",
                "is_finalized": not online,
                "revision": 1,
                "base_revision": None,
                "db_epoch": f"ficr-{year}-{equipe}-{gara}",
                "rules_sig": f"{season_int}:{cat_code}",
                "delta_mode": "full",
                "recommended_poll_ms": 8000 if online else None,
                "upstream_fetched": True,
                "rate_guarded": False,
                "retry_after_seconds": None,
                "total_athletes": len(racers_out),
                "finished_athletes": len(qlf),
                "routed_from_db_count": 0,
                "updated_athletes_count": len(racers_out),
                "derived_patched_count": 0,
                "db_backend": "ficr",
                "finalize_reason": "official_results" if not online else None,
                "synced_at": now_ts,
            },
        }
        if fetch_url_bytes_fn is None:
            shared_cache.set_json(cache_key, payload, ttl_seconds=8 if online else 300)
        return payload

    if fetch_url_bytes_fn is not None:
        return _load()
    res, _ = rate_guard.singleflight.do(f"ficr_fetch:{cache_key}", _load)
    return res
