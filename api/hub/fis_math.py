"""Exact Decimal FIS Alpine Points, Penalty, Target Time, and Next-List Engine (2025/26 & 2026/27)."""

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import re
from typing import Any, Dict, List, Optional, Tuple


Q2 = Decimal("0.01")
Q0 = Decimal("1")
ZERO = Decimal("0.00")
UNRANKED_THRESHOLD = Decimal("999.00")
SEASON_2027_ADDER_DEFAULT = Decimal("8.00")


def round_half_up(value: Decimal, quant: Decimal = Q2) -> Decimal:
    """Quantize a Decimal with exact FIS ROUND_HALF_UP semantics."""
    return value.quantize(quant, rounding=ROUND_HALF_UP)


def to_decimal(value: Any) -> Optional[Decimal]:
    """Safely parse string/int/float/Decimal to Decimal, returning None if invalid/blank."""
    if value is None:
        return None
    if isinstance(value, Decimal):
        return value
    s = str(value).strip()
    if not s or s in ("-", "---", "None", "null"):
        return None
    try:
        return Decimal(s)
    except (InvalidOperation, ValueError):
        return None


# Authoritative fallback tables from ALFP2027F.zip (List #472, 2026-11-10)
DEFAULT_HEADER: Dict[str, Any] = {
    "list_id": 472,
    "season": 2027,
    "list_number": 20,
    "list_name": "20th FIS points list 2026/27",
    "calculation_date": "2026-11-10",
    "valid_from": "2026-11-12",
    "valid_to": "2026-11-18",
}

DEFAULT_DISCIPLINES: Dict[str, Dict[str, Any]] = {
    "SL": {
        "f_value": 730,
        "max_points": Decimal("165.00"),
        "z_value": Decimal("0.00"),
        "adders": (Decimal("0.00"), Decimal("0.00"), Decimal("8.00"), Decimal("8.00"), Decimal("8.00")),
    },
    "GS": {
        "f_value": 1010,
        "max_points": Decimal("220.00"),
        "z_value": Decimal("0.00"),
        "adders": (Decimal("0.00"), Decimal("0.00"), Decimal("8.00"), Decimal("8.00"), Decimal("8.00")),
    },
    "SG": {
        "f_value": 1190,
        "max_points": Decimal("270.00"),
        "z_value": Decimal("0.00"),
        "adders": (Decimal("0.00"), Decimal("0.00"), Decimal("8.00"), Decimal("8.00"), Decimal("8.00")),
    },
    "DH": {
        "f_value": 1250,
        "max_points": Decimal("330.00"),
        "z_value": Decimal("0.00"),
        "adders": (Decimal("0.00"), Decimal("0.00"), Decimal("8.00"), Decimal("8.00"), Decimal("8.00")),
    },
    "AC": {
        "f_value": 1360,
        "max_points": Decimal("270.00"),
        "z_value": Decimal("0.00"),
        "adders": (Decimal("0.00"), Decimal("0.00"), Decimal("8.00"), Decimal("8.00"), Decimal("8.00")),
    },
}

# Combined AL2027cat.csv (29 scoring categories) + Fiscategory.txt AL levels + CHL alias
DEFAULT_CATEGORIES: Dict[str, Dict[str, Any]] = {
    "OWG": {"min": Decimal("0.00"), "max": Decimal("0.00"), "level": 0},
    "WC": {"min": Decimal("0.00"), "max": Decimal("0.00"), "level": 0},
    "WSC": {"min": Decimal("0.00"), "max": Decimal("0.00"), "level": 0},
    "COM": {"min": Decimal("0.00"), "max": Decimal("4.00"), "level": 0},
    "WQUA": {"min": Decimal("0.00"), "max": Decimal("4.00"), "level": 0},
    "NGP": {"min": Decimal("0.00"), "max": Decimal("999.00"), "level": 0},
    "ANC": {"min": Decimal("15.00"), "max": Decimal("999.00"), "level": 1},
    "EC": {"min": Decimal("15.00"), "max": Decimal("999.00"), "level": 1},
    "ECOM": {"min": Decimal("15.00"), "max": Decimal("999.00"), "level": 1},
    "FEC": {"min": Decimal("15.00"), "max": Decimal("999.00"), "level": 1},
    "NAC": {"min": Decimal("15.00"), "max": Decimal("999.00"), "level": 1},
    "SAC": {"min": Decimal("15.00"), "max": Decimal("999.00"), "level": 1},
    "UVS": {"min": Decimal("15.00"), "max": Decimal("999.00"), "level": 1},
    "WJC": {"min": Decimal("15.00"), "max": Decimal("999.00"), "level": 1},
    "EQUA": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 1},
    "NC": {"min": Decimal("20.00"), "max": Decimal("999.00"), "level": 2},
    "AWG": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "CISM": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "CORP": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "EYOF": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "FIS": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "FQUA": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "JUN": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "NJC": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "NJR": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "UNI": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "YOG": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "DAR": {"min": Decimal("23.00"), "max": Decimal("999.00"), "level": 3},
    "CIT": {"min": Decimal("40.00"), "max": Decimal("999.00"), "level": 3},
    "CITWC": {"min": Decimal("40.00"), "max": Decimal("999.00"), "level": 3},
    "CHL": {"min": Decimal("40.00"), "max": Decimal("999.00"), "level": 3},
    "CHI": {"min": Decimal("40.00"), "max": Decimal("999.00"), "level": 3},
    "ENL": {"min": Decimal("60.00"), "max": Decimal("999.00"), "level": 4},
    "EXI": {"min": Decimal("60.00"), "max": Decimal("999.00"), "level": 4},
    "TRA": {"min": Decimal("60.00"), "max": Decimal("999.00"), "level": 4},
}

# Official FIS Alpine scoring categories (every race type that awards FIS points)
FIS_POINTS_CATEGORIES = frozenset(
    {
        # Level 0 — Olympic / World Championships / World Cup
        "OWG",
        "WSC",
        "WC",
        "COM",
        "WQUA",
        # Level 1 — Continental Cups / World Juniors / Universiade
        "ANC",
        "EC",
        "ECOM",
        "EQUA",
        "FEC",
        "NAC",
        "SAC",
        "UVS",
        "WJC",
        # Level 2 — National Championships
        "NC",
        # Level 3 — Standard FIS / Junior / Citizen / University / Games
        "AWG",
        "CISM",
        "CORP",
        "EYOF",
        "FIS",
        "FQUA",
        "JUN",
        "NJC",
        "NJR",
        "UNI",
        "YOG",
        "CIT",
        "CITWC",
        # Challenge League: in Fiscategory.txt (minimum penalty 40), not in the list's cat.csv
        "CHL",
        # Level 4 — Entry League FIS
        "ENL",
    }
)

# Categories that NEVER award FIS Alpine points (U16 & under children, Masters, Training, Exhibition, Para, Regional)
NON_FIS_POINTS_CATEGORIES = frozenset(
    {
        "CHI",
        "TRA",
        "EXI",
        "DAR",
        "PAR",
        "PARA",
        "WPAS",
        "NGP",
        "MAS",
        "FMC",
        "MASTER",
        "MASTERS",
        "FISI",
        "NAT",
        "USSA",
        "USSS",
        "ACA",
        "CLUB",
        "NASTAR",
        "YSL",
    }
)

_ALL_KNOWN_CATEGORIES = frozenset(DEFAULT_CATEGORIES.keys()) | NON_FIS_POINTS_CATEGORIES


def normalize_discipline(raw: Optional[str]) -> str:
    """Normalize discipline strings ('Giant Slalom', 'SL', etc.) to AL 2-letter code."""
    s = (raw or "").strip().upper()
    if not s:
        return "SL"
    if s in ("SL", "GS", "SG", "DH", "AC"):
        return s
    if "COMBINED" in s or "KOMBINATION" in s or s == "SC" or re.search(r"\bAC\b", s):
        return "AC"
    if "GIANT" in s or "GÉANT" in s or "GEANT" in s or "GS" in s:
        return "GS"
    if "SUPER" in s or "SG" in s:
        return "SG"
    if "DOWNHILL" in s or "DESCENTE" in s or "DH" in s:
        return "DH"
    if "SLALOM" in s or "SL" in s:
        return "SL"
    return "SL"


_CATEGORY_PHRASE_MAP: Tuple[Tuple[str, str], ...] = (
    ("FIS MASTERS CUP", "FMC"),
    ("MASTERS CUP", "FMC"),
    ("MASTERS", "MAS"),
    ("PARA ALPINE", "PARA"),
    ("PARALYMPIC", "PARA"),
    ("EUROPEAN YOUTH OLYMPIC", "EYOF"),
    ("YOUTH OLYMPIC", "YOG"),
    ("OLYMPIC WINTER GAMES", "OWG"),
    ("OLYMPIC GAMES", "OWG"),
    ("OLYMPICS", "OWG"),
    ("OLYMPIC", "OWG"),
    ("JUNIOR WORLD", "WJC"),
    ("WORLD JUNIOR", "WJC"),
    ("CITIZEN WORLD CUP", "CITWC"),
    ("ARNOLD LUNN WORLD CUP", "CITWC"),
    ("WORLD CUP QUALIFICATION", "WQUA"),
    ("WORLD CUP SPEED", "COM"),
    ("WORLD CUP", "WC"),
    ("WORLD SKI CHAMPIONSHIP", "WSC"),
    ("WORLD CHAMPIONSHIP", "WSC"),
    ("NATION GRAND PRIX", "NGP"),
    ("EUROPEAN CUP QUALIFICATION", "EQUA"),
    ("EUROPA CUP QUALIFICATION", "EQUA"),
    ("EUROPEAN CUP SPEED", "ECOM"),
    ("EUROPA CUP SPEED", "ECOM"),
    ("EUROPEAN CUP", "EC"),
    ("EUROPA CUP", "EC"),
    ("NORTH AMERICAN CUP", "NAC"),
    ("NOR-AM", "NAC"),
    ("NORAM", "NAC"),
    ("NOR AM", "NAC"),
    ("SOUTH AMERICAN", "SAC"),
    ("FAR EAST", "FEC"),
    ("AUSTRALIAN NEW ZEALAND", "ANC"),
    ("AUSTRALIA NEW ZEALAND", "ANC"),
    ("AUSTRALIA/NEW ZEALAND", "ANC"),
    ("WORLD UNIVERSITY GAMES", "UVS"),
    ("UNIVERSIADE", "UVS"),
    ("ENTRY LEAGUE", "ENL"),
    ("CHALLENGE LEAGUE", "CHL"),
    ("NATIONAL JUNIOR CHAMPIONSHIP", "NJC"),
    ("NATIONAL JUNIOR", "NJR"),
    ("NATIONAL CHAMPIONSHIP", "NC"),
    ("ASIAN WINTER GAMES", "AWG"),
    ("MILITARY AND POLICE", "CISM"),
    ("CORPORATE", "CORP"),
    ("DISABLED ATHLETES", "DAR"),
    ("FIS QUALIFICATION", "FQUA"),
    ("UNIVERSITY", "UNI"),
    ("CITIZEN", "CIT"),
    ("CHILDREN", "CHI"),
    ("EXHIBITION", "EXI"),
    ("TRAINING", "TRA"),
    ("JUNIOR", "JUN"),
)

_RACE_TITLE_PHRASE_MAP: Tuple[Tuple[str, str], ...] = (
    ("EUROPEAN YOUTH OLYMPIC", "EYOF"),
    ("YOUTH OLYMPIC", "YOG"),
    ("OLYMPIC WINTER GAMES", "OWG"),
    ("OLYMPIC GAMES", "OWG"),
    ("JUNIOR WORLD", "WJC"),
    ("WORLD JUNIOR", "WJC"),
    ("CITIZEN WORLD CUP", "CITWC"),
    ("ARNOLD LUNN WORLD CUP", "CITWC"),
    ("WORLD CUP QUALIFICATION", "WQUA"),
    ("WORLD CUP SPEED", "COM"),
    ("WORLD CUP", "WC"),
    ("WORLD SKI CHAMPIONSHIP", "WSC"),
    ("WORLD CHAMPIONSHIP", "WSC"),
    ("EUROPEAN CUP QUALIFICATION", "EQUA"),
    ("EUROPA CUP QUALIFICATION", "EQUA"),
    ("EUROPEAN CUP SPEED", "ECOM"),
    ("EUROPA CUP SPEED", "ECOM"),
    ("EUROPEAN CUP", "EC"),
    ("EUROPA CUP", "EC"),
    ("NORTH AMERICAN CUP", "NAC"),
    ("NOR-AM", "NAC"),
    ("NORAM", "NAC"),
    ("NOR AM", "NAC"),
    ("SOUTH AMERICAN CUP", "SAC"),
    ("FAR EAST CUP", "FEC"),
    ("AUSTRALIAN NEW ZEALAND CUP", "ANC"),
    ("AUSTRALIA NEW ZEALAND CUP", "ANC"),
    ("ANZ CUP", "ANC"),
    ("WORLD UNIVERSITY GAMES", "UVS"),
    ("UNIVERSIADE", "UVS"),
    ("ENTRY LEAGUE", "ENL"),
    ("CHALLENGE LEAGUE", "CHL"),
    ("NATIONAL JUNIOR CHAMPIONSHIP", "NJC"),
    ("NATIONAL JUNIOR RACE", "NJR"),
    ("NATIONAL CHAMPIONSHIP", "NC"),
    ("CITIZEN", "CIT"),
    ("UNIVERSITY", "UNI"),
)

_RACE_TITLE_EXPLICIT_CODE_RE = re.compile(
    r"\b(OWG|WSC|WJC|NAC|SAC|ANC|FEC|UVS|NJC|NJR|ENL|CHL|CITWC|CIT)\b"
)


def infer_category_from_race_text(raw: Optional[str]) -> Optional[str]:
    """Safely infer a specific FIS category from a live-timing race title, or None if unspecified."""
    if not raw:
        return None
    s = " ".join(raw.strip().upper().split())
    if not s:
        return None
    for needle, code in _RACE_TITLE_PHRASE_MAP:
        if needle in s:
            return code
    m = _RACE_TITLE_EXPLICIT_CODE_RE.search(s)
    if m:
        return m.group(1)
    return None


def normalize_category(raw: Optional[str]) -> str:
    """Normalize FIS category labels or descriptions to uppercase category code."""
    if not raw:
        return "FIS"
    s = " ".join(raw.strip().upper().split())
    if not s:
        return "FIS"
    # 1. Direct match on known code (scoring or non-scoring)
    if s in _ALL_KNOWN_CATEGORIES:
        return s
    # 2. Delimited calendar badge lists like "WC • TRA", "NC • FIS", "FIS / NJR"
    #    (strictly explicit list separators, never splitting descriptive phrases on spaces!)
    delim_parts = [p.strip() for p in re.split(r"[•/|,]+", s) if p.strip()]
    if len(delim_parts) >= 2 and all(p in _ALL_KNOWN_CATEGORIES for p in delim_parts):
        for p in delim_parts:
            if p in FIS_POINTS_CATEGORIES:
                return p
        return delim_parts[0]
    # 3. Specific phrase matching BEFORE whitespace token checks so subtitles like
    #    "Audi FIS Ski World Cup", "FIS Junior World Ski Championships", and
    #    "Alpine Skiing Entry League FIS" never collapse to generic "FIS".
    for needle, code in _CATEGORY_PHRASE_MAP:
        if needle in s:
            return code
    # 4. Token fallback: prefer any specific non-"FIS" category code (e.g. "Alpine Skiing CIT")
    tokens = [t.strip() for t in re.split(r"[•/|,\s()]+", s) if t.strip()]
    for tok in tokens:
        if tok in _ALL_KNOWN_CATEGORIES and tok != "FIS":
            return tok
    if "FIS" in tokens:
        return "FIS"
    return "FIS"


# Strict exclusions for non-FIS-points races (U16 & under, Masters, Para, Training, Club/High School/Fun)
_NON_FIS_YOUTH_RE = re.compile(
    r"\b(?:"
    r"u-?(?:16|15|14|13|12|11|10|9|8|7|6)"
    r"|under[- ]?(?:16|15|14|13|12|11|10|8)"
    r"|children(?:'?s)?"
    r"|kinder(?:\s*kombi)?"
    r"|kombi"
    r"|ysl"
    r"|ragazzi|ragazze|allievi|allieve|cuccioli|super\s*baby|pulcini"
    r"|benjamins?|minimes?|poussins?|microbs?"
    r"|sch[üu]ler"
    r"|parents?\s*[-/&]?\s*enfants?"
    r"|whistler\s+cup"
    r")\b|\(\s*baby\s*\)|\bcat\.?\s*baby\b|\bbaby\s+(?:sprint|cup|sl|gs|m|f|u\d+)\b",
    re.IGNORECASE,
)
_NON_FIS_MASTERS_RE = re.compile(r"\b(?:masters?|fmc)\b", re.IGNORECASE)
_NON_FIS_PARA_RE = re.compile(
    r"\b(?:para(?:lympic|[- ]?alpine)?|wpas|ipc|adaptive|disabled\s+athletes?)\b",
    re.IGNORECASE,
)
_NON_FIS_MISC_RE = re.compile(
    r"\b(?:"
    r"official\s+training|(?:dh|downhill|sg|super[- ]?g)\s+training|training\s+run"
    r"|exhibition"
    r"|non[- ]?scored"
    r"|high\s*school|middle\s*school|varsity|junior\s*varsity|jv"
    r"|nastar|fun\s*race|town\s*series|banked\s+slalom|amicale"
    # Other FIS sports timed on live-timing.com
    r"|snowboard\w*|sbx|pgs|psl|ski[- ]?cross|slopestyle|big\s*air|half\s*pipe|moguls?"
    r")\b",
    re.IGNORECASE,
)
_USSS_MASTERS_CODE_RE = re.compile(r"^M\d{3,}$", re.IGNORECASE)
_USSS_PARA_CODE_RE = re.compile(r"^P\d{3,}$", re.IGNORECASE)


# CJP: "Championnat junior provincial", Quebec's U19+ provincial circuit. Scored with
# provincial points, so it is shown without FIS points unless it also carries a FIS code.
_CJP_RE = re.compile(
    r"\bcjp\b|\b(?:championnats?|circuit|coupe)\s+juniors?\s+provincia(?:l|le|ux)\b",
    re.IGNORECASE,
)

HUB_BLOCK_NOT_FIS = "not_fis"
HUB_BLOCK_NO_CODE = "no_fis_code"


def _is_excluded_race(race: Dict[str, Any]) -> bool:
    """True when the race is youth, masters, para, training, club or fun racing, whatever its codes say."""
    if str(race.get("source_type") or "").strip().upper() in ("C2", "N"):
        return True

    raw_cat = str(race.get("fis_category") or "").strip().upper()
    norm_cat = normalize_category(raw_cat) if raw_cat else ""
    if raw_cat in NON_FIS_POINTS_CATEGORIES or norm_cat in NON_FIS_POINTS_CATEGORIES:
        return True

    gender = str(race.get("gender") or "")
    discipline = str(race.get("discipline") or "")
    nat_codex = str(race.get("national_codex") or "").strip().upper()
    text = f"{race.get('name') or ''} {discipline}"

    for pattern in (_NON_FIS_YOUTH_RE, _NON_FIS_MASTERS_RE, _NON_FIS_PARA_RE):
        if pattern.search(text) or pattern.search(gender):
            return True
    if _USSS_MASTERS_CODE_RE.fullmatch(nat_codex) or _USSS_PARA_CODE_RE.fullmatch(nat_codex):
        return True
    return bool(_NON_FIS_MISC_RE.search(text)) or "training" in discipline.lower()


def _has_fis_id(race: Dict[str, Any]) -> bool:
    return bool(race.get("fis_codex") or race.get("fis_race_id") or race.get("fis_live_codex"))


def is_fis_points_race(race: Dict[str, Any]) -> bool:
    """Return True iff the race is a FIS points-scoring Alpine race (WC, OWG, WSC, EC, NAC, NC, FIS, NJR, CIT, CHL, ENL, etc.).

    Strictly excludes U16 and under / Children (CHI, Whistler Cup, U16/U14/U12/U10/U8, Ragazzi/Allievi/Cuccioli/Baby),
    Masters (MAS, FMC, Masters), Downhill Training (TRA), Exhibition (EXI), Para/Disabled (DAR/WPAS/Para),
    Club2020 (C2), NASTAR (N), FISI non-FIS, High School/Varsity, and non-scored/friendly races.
    """
    if _is_excluded_race(race):
        return False

    has_fis_id = _has_fis_id(race)
    source_type = str(race.get("source_type") or "").strip().upper()
    if source_type in ("FIS_LIVE", "FIS_CALENDAR"):
        has_fis_id = has_fis_id or bool(race.get("event_id"))
    elif source_type != "FICR" and not has_fis_id:
        # Live-timing.com standard races (U / C) or other sources require an explicit FIS identifier
        return False

    raw_cat = str(race.get("fis_category") or "").strip().upper()
    if raw_cat:
        return raw_cat in FIS_POINTS_CATEGORIES or normalize_category(raw_cat) in FIS_POINTS_CATEGORIES
    return has_fis_id


def is_cjp_race(race: Dict[str, Any]) -> bool:
    """True for a Championnat junior provincial (CJP) race on live-timing.com."""
    if str(race.get("source_type") or "U").strip().upper() not in ("U", "C"):
        return False
    return bool(_CJP_RE.search(str(race.get("name") or ""))) and not _is_excluded_race(race)


def is_hub_race(race: Dict[str, Any]) -> bool:
    """The site covers FIS races and CJP only. Anything else is neither listed, opened nor stored."""
    return is_fis_points_race(race) or is_cjp_race(race)


def hub_race_block_reason(race: Dict[str, Any]) -> Optional[str]:
    """None when the race may be shown, else why not.

    HUB_BLOCK_NO_CODE can change (organisers add the FIS code late); HUB_BLOCK_NOT_FIS cannot.
    """
    if is_hub_race(race):
        return None
    if _is_excluded_race(race) or _has_fis_id(race):
        return HUB_BLOCK_NOT_FIS
    return HUB_BLOCK_NO_CODE


def get_discipline_params(
    discipline: str,
    gender: str = "M",
    rules_tables: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Return F-value, MaxPoints, Z-value, and Adder tuple for discipline + gender."""
    d_code = normalize_discipline(discipline)
    g_code = "W" if (gender or "").strip().upper().startswith(("W", "F", "L")) else "M"
    if rules_tables and "disciplines" in rules_tables:
        dis_map = rules_tables["disciplines"]
        if (d_code, g_code) in dis_map:
            return dis_map[(d_code, g_code)]
        if d_code in dis_map:
            return dis_map[d_code]
    return DEFAULT_DISCIPLINES.get(d_code, DEFAULT_DISCIPLINES["SL"])


def get_category_params(
    category: str,
    season: int = 2027,
    discipline: str = "SL",
    gender: str = "M",
    rules_tables: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Return category min/max bounds, race level, Z-value, and seasonal Adder."""
    cat_code = normalize_category(category)
    cat_info = None
    if rules_tables and "categories" in rules_tables:
        cat_info = rules_tables["categories"].get(cat_code)
    if cat_info is None:
        cat_info = DEFAULT_CATEGORIES.get(cat_code, DEFAULT_CATEGORIES["FIS"])

    level = int(cat_info.get("level", 3))
    cat_min = Decimal(cat_info["min"])
    cat_max = Decimal(cat_info["max"])
    if cat_code in ("OWG", "WC", "WSC"):
        level = 0
        cat_min = ZERO
        cat_max = ZERO

    dis_params = get_discipline_params(discipline, gender, rules_tables)
    z_value = Decimal(dis_params["z_value"]) if int(season) >= 2027 else ZERO

    if int(season) >= 2027:
        adders = dis_params["adders"]
        idx = max(0, min(4, level))
        adder = Decimal(adders[idx])
    else:
        adder = ZERO

    return {
        "category": cat_code,
        "min": round_half_up(cat_min, Q2),
        "max": round_half_up(cat_max, Q2),
        "level": level,
        "z_value": round_half_up(z_value, Q2),
        "adder": round_half_up(adder, Q2),
    }


def parse_time_to_ms(value: Any) -> Optional[int]:
    """Parse '1:50.63', '56.96', '1:02:03.45', float seconds, or ms int into milliseconds."""
    if value is None:
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value > 0 else None
    if isinstance(value, (float, Decimal)):
        d = to_decimal(value)
        if d is None or d <= 0:
            return None
        return int((d * Decimal(1000)).quantize(Q0, rounding=ROUND_HALF_UP))

    s = str(value).strip()
    if not s:
        return None
    low = s.lower()
    if any(tok in low for tok in ("dnf", "dns", "dsq", "dnq", "dq", "nps", "on course", "hidden")):
        return None

    # Strip leading '+' if someone passes diff string
    s = s.lstrip("+").strip()
    parts = s.split(":")
    try:
        if len(parts) == 1:
            sec = Decimal(parts[0])
            total_sec = sec
        elif len(parts) == 2:
            mins = Decimal(parts[0])
            sec = Decimal(parts[1])
            total_sec = mins * Decimal(60) + sec
        elif len(parts) == 3:
            hrs = Decimal(parts[0])
            mins = Decimal(parts[1])
            sec = Decimal(parts[2])
            total_sec = hrs * Decimal(3600) + mins * Decimal(60) + sec
        else:
            return None
    except (InvalidOperation, ValueError):
        return None

    if total_sec <= 0:
        return None
    return int((total_sec * Decimal(1000)).quantize(Q0, rounding=ROUND_HALF_UP))


def format_ms(ms: Optional[int], signed: bool = False) -> str:
    """Format milliseconds into FIS display time ('1:50.63' or '56.96' or '+1.16')."""
    if ms is None:
        return ""
    sign = ""
    if signed:
        if ms > 0:
            sign = "+"
        elif ms < 0:
            sign = "-"
            ms = -ms
    elif ms < 0:
        sign = "-"
        ms = -ms

    # Round milliseconds to hundredths of a second (centiseconds) using ROUND_HALF_UP
    total_cs = int((Decimal(ms) / Decimal(10)).quantize(Q0, rounding=ROUND_HALF_UP))
    minutes, rem_cs = divmod(total_cs, 6000)
    seconds, centis = divmod(rem_cs, 100)
    if minutes > 0:
        return f"{sign}{minutes}:{seconds:02d}.{centis:02d}"
    return f"{sign}{seconds}.{centis:02d}"


def has_valid_fis_points(list_points: Optional[Decimal]) -> bool:
    """True when athlete holds real FIS list points (0 <= pts < 999.00)."""
    if list_points is None:
        return False
    return Decimal("0") <= list_points < UNRANKED_THRESHOLD


def compute_race_points(tx_ms: int, to_ms: int, f_value: int) -> Decimal:
    """Official FIS Art. 4.3 Race Points: P = RoundHalfUp(F * (Tx / To - 1), 2)."""
    if tx_ms <= 0 or to_ms <= 0:
        return ZERO
    p = Decimal(f_value) * (Decimal(tx_ms) / Decimal(to_ms) - Decimal(1))
    return round_half_up(p)


@dataclass
class _CompetitorWork:
    index: int
    bib: Optional[int]
    name: str
    nation: str
    fis_code: Optional[str]
    status: str
    list_points_raw: Optional[Decimal]
    list_points_capped: Decimal
    is_fis_point_holder: bool
    total_ms: Optional[int]
    prior_runs_ms: Optional[int] = None
    elapsed_live_ms: Optional[int] = None
    is_on_course: bool = False
    is_on_final_run: bool = False
    rank: Optional[int] = None
    race_points: Optional[Decimal] = None
    expected_fis_points: Optional[Decimal] = None


def _normalize_status(raw_status: Optional[str], total_ms: Optional[int]) -> str:
    s = (raw_status or "").strip().upper()
    if not s:
        return "QLF" if total_ms and total_ms > 0 else "NOT_STARTED"
    if s in ("QLF", "OK", "FIN", "FINISHED"):
        return "QLF" if total_ms and total_ms > 0 else "NOT_STARTED"
    if s in ("ON_COURSE", "ON COURSE", "ONCOURSE"):
        return "ON_COURSE"
    if s.startswith("DQ"):
        return "DSQ"
    return s


def _started_run1(status: str) -> bool:
    """Art. 4.4.2: Everyone who started Run 1 enters Sum B; DNS1/DNS/NPS/NOT_STARTED/HIDDEN excluded."""
    if status in ("DNS", "DNS1", "NPS", "NOT_STARTED", "HIDDEN"):
        return False
    return True


def calculate_penalty(
    discipline: str,
    gender: str,
    category: str,
    season: int,
    competitors: List[Dict[str, Any]],
    is_live_in_progress: bool = False,
    rules_tables: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Compute exact Decimal FIS Art. 4.4 & 4.5 race penalty, pool breakdown, threats,
    and per-competitor race points / expected FIS points.
    """
    d_code = normalize_discipline(discipline)
    g_code = "W" if (gender or "").strip().upper().startswith(("W", "F", "L")) else "M"
    dis_params = get_discipline_params(d_code, g_code, rules_tables)
    cat_params = get_category_params(category, season, d_code, g_code, rules_tables)

    f_value = int(dis_params["f_value"])
    max_points = Decimal(dis_params["max_points"])
    cat_min = Decimal(cat_params["min"])
    cat_max = Decimal(cat_params["max"])
    adder = Decimal(cat_params["adder"])
    z_value = Decimal(cat_params["z_value"])

    work_items: List[_CompetitorWork] = []
    for idx, raw in enumerate(competitors):
        total_ms = raw.get("total_ms")
        if total_ms is None and raw.get("total_seconds") is not None:
            total_ms = parse_time_to_ms(raw.get("total_seconds"))
        if total_ms is None and raw.get("time_display"):
            total_ms = parse_time_to_ms(raw.get("time_display"))

        status = _normalize_status(raw.get("status"), total_ms)
        lp_raw = to_decimal(raw.get("list_points"))
        is_holder = has_valid_fis_points(lp_raw)
        if is_holder and lp_raw is not None:
            lp_capped = min(round_half_up(lp_raw), max_points)
            lp_raw_clean = round_half_up(lp_raw)
        else:
            lp_capped = max_points
            lp_raw_clean = round_half_up(lp_raw) if lp_raw is not None and lp_raw >= 0 else None

        raw_prior = raw.get("prior_runs_ms")
        if isinstance(raw_prior, list):
            prior_runs_ms: Optional[int] = sum(int(x) for x in raw_prior)
        elif raw_prior is not None:
            prior_runs_ms = int(raw_prior)
        else:
            prior_runs_ms = None

        work_items.append(
            _CompetitorWork(
                index=idx,
                bib=raw.get("bib"),
                name=str(raw.get("name") or ""),
                nation=str(raw.get("nation") or ""),
                fis_code=str(raw["fis_code"]) if raw.get("fis_code") else None,
                status=status,
                list_points_raw=lp_raw_clean,
                list_points_capped=lp_capped,
                is_fis_point_holder=is_holder,
                total_ms=total_ms if (status == "QLF" and total_ms and total_ms > 0) else None,
                prior_runs_ms=prior_runs_ms,
                elapsed_live_ms=raw.get("elapsed_live_ms"),
                is_on_course=bool(raw.get("is_on_course") or status == "ON_COURSE"),
                is_on_final_run=bool(raw.get("is_on_final_run")),
            )
        )

    # 1. Classify & rank finishers
    classified = [w for w in work_items if w.status == "QLF" and w.total_ms and w.total_ms > 0]
    classified.sort(key=lambda w: (w.total_ms or 0, w.bib if w.bib is not None else 999999, w.index))

    leader_time_ms: Optional[int] = classified[0].total_ms if classified else None
    prev_ms: Optional[int] = None
    current_rank = 0
    for pos, item in enumerate(classified, start=1):
        if item.total_ms != prev_ms:
            current_rank = pos
            prev_ms = item.total_ms
        item.rank = current_rank
        if leader_time_ms:
            item.race_points = compute_race_points(item.total_ms or 0, leader_time_ms, f_value)

    # 2. Sum B: best 5 starters (excluding DNS1 / unstarted R1)
    starters = [w for w in work_items if _started_run1(w.status)]
    starters_sorted = sorted(
        starters,
        key=lambda w: (
            w.list_points_capped,
            0 if w.is_fis_point_holder else 1,
            w.bib if w.bib is not None else 999999,
            w.index,
        ),
    )
    selected_b = starters_sorted[:5]
    b_pool: List[Dict[str, Any]] = []
    for item in selected_b:
        b_pool.append(
            {
                "bib": item.bib,
                "name": item.name,
                "nation": item.nation,
                "fis_code": item.fis_code,
                "rank": item.rank,
                "status": item.status,
                "list_points_raw": float(item.list_points_raw) if item.list_points_raw is not None else None,
                "list_points_capped": float(item.list_points_capped),
                "is_fis_point_holder": item.is_fis_point_holder,
                "race_points": float(item.race_points) if item.race_points is not None else 0.0,
                "race_points_capped": float(min(item.race_points, max_points)) if item.race_points is not None else 0.0,
                "is_padding": False,
                "_lp_dec": item.list_points_capped,
            }
        )
    while len(b_pool) < 5:
        b_pool.append(
            {
                "bib": None,
                "name": "Slot fill (Max Points)",
                "nation": "",
                "fis_code": None,
                "rank": None,
                "status": "FILL",
                "list_points_raw": None,
                "list_points_capped": float(max_points),
                "is_fis_point_holder": False,
                "race_points": 0.0,
                "race_points_capped": 0.0,
                "is_padding": True,
                "_lp_dec": max_points,
            }
        )
    sum_b = sum((entry["_lp_dec"] for entry in b_pool), ZERO)

    # 3. Sum A & C: top 10 ranked finishers (incl. ties at 10th per Art. 4.4.5),
    # tie-breaking 5th slot by higher race_points per Art. 4.4.6
    top10 = [w for w in classified if w.rank is not None and w.rank <= 10]
    top10_sorted = sorted(
        top10,
        key=lambda w: (
            w.list_points_capped,
            -min(w.race_points if w.race_points is not None else ZERO, max_points),
            0 if w.is_fis_point_holder else 1,
            w.rank or 999,
            w.bib if w.bib is not None else 999999,
            w.index,
        ),
    )
    selected_a = top10_sorted[:5]
    a_pool: List[Dict[str, Any]] = []
    for item in selected_a:
        rp = item.race_points if item.race_points is not None else ZERO
        rp_capped = min(rp, max_points)
        a_pool.append(
            {
                "bib": item.bib,
                "name": item.name,
                "nation": item.nation,
                "fis_code": item.fis_code,
                "rank": item.rank,
                "status": item.status,
                "list_points_raw": float(item.list_points_raw) if item.list_points_raw is not None else None,
                "list_points_capped": float(item.list_points_capped),
                "is_fis_point_holder": item.is_fis_point_holder,
                "race_points": float(rp),
                "race_points_capped": float(rp_capped),
                "is_padding": False,
                "_lp_dec": item.list_points_capped,
                "_rp_dec": rp_capped,
            }
        )
    while len(a_pool) < 5:
        a_pool.append(
            {
                "bib": None,
                "name": "Slot fill (Max Points)",
                "nation": "",
                "fis_code": None,
                "rank": None,
                "status": "FILL",
                "list_points_raw": None,
                "list_points_capped": float(max_points),
                "is_fis_point_holder": False,
                "race_points": 0.0,
                "race_points_capped": 0.0,
                "is_padding": True,
                "_lp_dec": max_points,
                "_rp_dec": ZERO,
            }
        )
    sum_a = sum((entry["_lp_dec"] for entry in a_pool), ZERO)
    sum_c = sum((entry["_rp_dec"] for entry in a_pool), ZERO)

    finishers_count = len(classified)
    starters_count = len(starters)
    fis_starters_count = sum(1 for w in starters if w.is_fis_point_holder)
    fis_finishers_top10_count = sum(1 for w in top10 if w.is_fis_point_holder)
    fis_in_a_count = sum(1 for e in a_pool if not e["is_padding"] and e["is_fis_point_holder"])

    double_max_triggered = False
    clamped = False
    raw_calc: Optional[Decimal] = None
    provisional_calc: Optional[Decimal] = None
    applied_penalty: Optional[Decimal] = None

    if finishers_count == 0:
        status_label = "PROVISIONAL" if is_live_in_progress else "INSUFFICIENT_FINISHERS"
        confidence_note = (
            "No classified finishers yet; awaiting finish times."
            if is_live_in_progress
            else "No classified finishers; race cannot score FIS penalty."
        )
    elif finishers_count < 3:
        raw_calc = round_half_up((sum_a + sum_b - sum_c) / Decimal(10))
        provisional_calc = raw_calc + z_value + adder
        status_label = "PROVISIONAL" if is_live_in_progress else "INSUFFICIENT_FINISHERS"
        confidence_note = (
            f"Only {finishers_count}/3 minimum classified finishers so far; provisional raw {provisional_calc}."
            if is_live_in_progress
            else f"Fewer than 3 classified finishers ({finishers_count}); race cannot score FIS penalty."
        )
    else:
        raw_calc = round_half_up((sum_a + sum_b - sum_c) / Decimal(10))
        provisional_calc = raw_calc + z_value + adder
        if fis_finishers_top10_count < 3 and cat_max != ZERO:
            double_max_triggered = True
            clamped = True
            applied_penalty = Decimal(2) * max_points
            status_label = "PROVISIONAL" if is_live_in_progress else "OFFICIAL"
            confidence_note = (
                f"Double-max floor triggered: only {fis_finishers_top10_count}/3 required FIS-point-holders in Top 10 "
                f"(applied {applied_penalty})."
            )
        else:
            if provisional_calc < cat_min:
                applied_penalty = cat_min
                clamped = True
            elif provisional_calc > cat_max:
                applied_penalty = cat_max
                clamped = True
            else:
                applied_penalty = provisional_calc
                clamped = False
            status_label = "PROVISIONAL" if is_live_in_progress else "OFFICIAL"
            if is_live_in_progress:
                confidence_note = (
                    f"Provisional penalty from {min(finishers_count, 5)}/5 A-pool "
                    f"({finishers_count} finishers, {starters_count} starters)."
                )
            elif cat_min == ZERO and cat_max == ZERO:
                confidence_note = (
                    f"Fixed 0.00 penalty for {cat_params['category']} "
                    f"(raw {provisional_calc}, Adder +{adder})."
                )
            elif clamped:
                confidence_note = (
                    f"Clamped from {provisional_calc} to category range [{cat_min}, {cat_max}]."
                )
            else:
                confidence_note = (
                    f"Exact {cat_params['category']} Season {season} penalty "
                    f"(Adder +{adder}, {finishers_count} finishers)."
                )

    # 4. Populate expected FIS points for classified finishers & On-Course scoring-run skiers
    for item in work_items:
        if item.status == "QLF" and item.race_points is not None:
            if applied_penalty is not None:
                item.expected_fis_points = item.race_points + applied_penalty
        elif item.is_on_course and item.is_on_final_run and leader_time_ms and item.elapsed_live_ms is not None:
            prior = item.prior_runs_ms or 0
            projected_ms = prior + item.elapsed_live_ms
            if projected_ms <= leader_time_ms:
                rp = ZERO
            else:
                rp = compute_race_points(projected_ms, leader_time_ms, f_value)
            item.race_points = rp
            if applied_penalty is not None:
                item.expected_fis_points = rp + applied_penalty

    # 5. Live threat analysis
    threats: List[Dict[str, Any]] = []
    if is_live_in_progress:
        worst_b = max(entry["_lp_dec"] for entry in b_pool)
        worst_a = max(entry["_lp_dec"] for entry in a_pool)

        # Unstarted Run 1 starters who could lower Sum B
        b_threats = [
            w
            for w in work_items
            if w.status == "NOT_STARTED" and w.is_fis_point_holder and w.list_points_capped < worst_b
        ]
        b_threats.sort(key=lambda w: w.list_points_capped)
        for w in b_threats[:5]:
            threats.append(
                {
                    "kind": "unstarted_b_candidate",
                    "bib": w.bib,
                    "name": w.name,
                    "nation": w.nation,
                    "fis_code": w.fis_code,
                    "list_points": float(w.list_points_raw) if w.list_points_raw is not None else None,
                    "current_rank": None,
                    "note": f"Bib {w.bib} ({w.list_points_capped}) has not started Run 1 and beats current 5th Sum B ({worst_b}).",
                }
            )

        # Remaining Run 2/3 or On-Course finishers who could enter Top 10 & lower Sum A
        a_threats = [
            w
            for w in work_items
            if w.status in ("ON_COURSE", "RUN1_FINISHED", "PENDING_R2", "PENDING_R3")
            and w.is_fis_point_holder
            and w.list_points_capped < worst_a
        ]
        a_threats.sort(key=lambda w: w.list_points_capped)
        for w in a_threats[:5]:
            threats.append(
                {
                    "kind": "on_course_or_r2_a_threat",
                    "bib": w.bib,
                    "name": w.name,
                    "nation": w.nation,
                    "fis_code": w.fis_code,
                    "list_points": float(w.list_points_raw) if w.list_points_raw is not None else None,
                    "current_rank": w.rank,
                    "note": f"Bib {w.bib} ({w.list_points_capped}) is still on course/pending final run and beats 5th Sum A ({worst_a}).",
                }
            )

        if finishers_count >= 3 and double_max_triggered:
            needed = 3 - fis_in_a_count
            threats.append(
                {
                    "kind": "double_max_risk",
                    "bib": None,
                    "name": "Double-Max Minimum Active",
                    "nation": "",
                    "fis_code": None,
                    "list_points": None,
                    "current_rank": None,
                    "note": f"Need {needed} more FIS-point-holder(s) to finish Top 10 to clear {Decimal(2)*max_points} floor.",
                }
            )

    # Strip internal Decimal sort keys
    clean_a_pool = [{k: v for k, v in e.items() if not k.startswith("_")} for e in a_pool]
    clean_b_pool = [{k: v for k, v in e.items() if not k.startswith("_")} for e in b_pool]

    return {
        "discipline": d_code,
        "gender": g_code,
        "category": cat_params["category"],
        "season": int(season),
        "f_value": f_value,
        "max_points": float(max_points),
        "leader_time_ms": leader_time_ms,
        "leader_time_display": format_ms(leader_time_ms) if leader_time_ms else None,
        "penalty": {
            "status": status_label,
            "provisional_calc": float(provisional_calc) if provisional_calc is not None else None,
            "raw_calc": float(raw_calc) if raw_calc is not None else None,
            "adder": float(adder),
            "z_value": float(z_value),
            "applied_penalty": float(applied_penalty) if applied_penalty is not None else None,
            "category_min": float(cat_min),
            "category_max": float(cat_max),
            "clamped": clamped,
            "double_max_triggered": double_max_triggered,
            "sum_a": float(sum_a),
            "sum_b": float(sum_b),
            "sum_c": float(sum_c),
            "a_pool": clean_a_pool,
            "b_pool": clean_b_pool,
            "finishers_count": finishers_count,
            "starters_count": starters_count,
            "fis_finishers_top10_count": fis_finishers_top10_count,
            "fis_starters_count": fis_starters_count,
            "confidence_note": confidence_note,
            "threats": threats,
        },
        "competitor_results": [
            {
                "index": w.index,
                "bib": w.bib,
                "name": w.name,
                "nation": w.nation,
                "fis_code": w.fis_code,
                "rank": w.rank,
                "status": w.status,
                "list_points": float(w.list_points_raw) if w.list_points_raw is not None else None,
                "total_ms": w.total_ms,
                "total_display": format_ms(w.total_ms) if w.total_ms else "",
                "race_points": float(w.race_points) if w.race_points is not None else None,
                "expected_fis_points": float(w.expected_fis_points) if w.expected_fis_points is not None else None,
            }
            for w in work_items
        ],
    }


def calculate_target_time(
    discipline: str,
    leader_time_ms: int,
    penalty: Any,
    target_fis_points: Any,
    run1_ms: Optional[int] = None,
    rules_tables: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Inverse FIS Target Time Calculator:
      P_target = max(0, target_fis_points - penalty)
      T_target = To * (1 + P_target / F)
    """
    if leader_time_ms <= 0:
        raise ValueError("leader_time_ms must be > 0")

    d_code = normalize_discipline(discipline)
    dis_params = get_discipline_params(d_code, "M", rules_tables)
    f_value = int(dis_params["f_value"])

    pen_dec = to_decimal(penalty) or ZERO
    target_dec = to_decimal(target_fis_points) or ZERO
    achievable = target_dec >= pen_dec
    p_target = max(ZERO, target_dec - pen_dec)

    target_time_ms: Optional[int] = None
    target_time_seconds: Optional[float] = None
    target_time_display: Optional[str] = None
    diff_ms: Optional[int] = None
    diff_display: Optional[str] = None
    run2_needed_ms: Optional[int] = None
    run2_needed_sec: Optional[float] = None
    run2_needed_disp: Optional[str] = None

    if achievable:
        to_sec = Decimal(leader_time_ms) / Decimal(1000)
        t_target_sec = to_sec * (Decimal(1) + p_target / Decimal(f_value))
        target_time_ms = int((t_target_sec * Decimal(1000)).quantize(Q0, rounding=ROUND_HALF_UP))
        target_time_seconds = float(t_target_sec.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP))
        target_time_display = format_ms(target_time_ms)
        diff_ms = target_time_ms - leader_time_ms
        diff_display = format_ms(diff_ms, signed=True)

        if run1_ms is not None and run1_ms > 0:
            run2_needed_ms = target_time_ms - run1_ms
            run2_needed_sec = float(
                (Decimal(run2_needed_ms) / Decimal(1000)).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)
            )
            run2_needed_disp = format_ms(run2_needed_ms)

    return {
        "discipline": d_code,
        "f_value": f_value,
        "leader_time_ms": leader_time_ms,
        "leader_time_display": format_ms(leader_time_ms),
        "penalty": float(round_half_up(pen_dec)),
        "target_fis_points": float(round_half_up(target_dec)),
        "target_race_points": float(round_half_up(p_target)),
        "achievable": achievable,
        "target_time_ms": target_time_ms,
        "target_time_seconds": target_time_seconds,
        "target_time_display": target_time_display,
        "diff_behind_leader_ms": diff_ms,
        "diff_behind_leader_display": diff_display,
        "run1_ms": run1_ms,
        "run2_needed_ms": run2_needed_ms,
        "run2_needed_seconds": run2_needed_sec,
        "run2_needed_display": run2_needed_disp,
    }


def simulate_next_list(
    discipline: str,
    season: int,
    results: List[Any],
    current_list_points: Optional[Any] = None,
    base_list_points: Optional[Any] = None,
    has_base_points: bool = True,
) -> Dict[str, Any]:
    """
    Simulate next FIS list points (FIS Points Rules 2026/27, art. 4.2.1.2 and 4.2.2).

    SL/GS count the best 3 results, speed events the best 2 (season 2026: best 2 everywhere).
    - Racer with base points: they stay until every counting result is in AND the average beats them.
    - Racer without base points (first FIS season): average +20% with one result missing, +44% with two.

    ``current_list_points`` stands in for the base points when ``base_list_points`` is not given,
    unless ``has_base_points`` is False. Flags match the published list: "*" base points held,
    "" full average, "^" / "+" missing results.
    """
    d_code = normalize_discipline(discipline)
    season_int = int(season)
    counting_slots = 3 if (season_int >= 2027 and d_code in ("SL", "GS")) else 2

    parsed: List[Decimal] = []
    for r in results:
        d = to_decimal(r)
        if d is None:
            continue
        if d < ZERO:
            raise ValueError(f"Race score cannot be negative: {r}")
        parsed.append(round_half_up(d))
    parsed.sort()
    used = parsed[:counting_slots]

    def _points(label: str, raw: Optional[Any]) -> Optional[Decimal]:
        dec = to_decimal(raw)
        if dec is None:
            return None
        if dec < ZERO:
            raise ValueError(f"{label} cannot be negative: {raw}")
        return round_half_up(dec)

    current = _points("current_list_points", current_list_points)
    base = _points("base_list_points", base_list_points)
    if base is None and has_base_points:
        base = current

    count = len(used)
    missing = counting_slots - count
    average = sum(used, ZERO) / Decimal(count) if count else None
    multiplier = Decimal("1.00")
    held = base is not None and (missing > 0 or round_half_up(average) >= base)

    if held:
        simulated: Optional[Decimal] = base
        flag = "*"
        if missing > 0:
            note = f"Base points stay until {counting_slots} results are in ({count}/{counting_slots} for {d_code} {season_int})."
        else:
            note = f"Base points stay: they are better than the {counting_slots}-result average."
    elif average is None:
        simulated = current
        flag = ""
        note = "No race results entered."
    elif missing == 0:
        simulated = round_half_up(average)
        flag = ""
        note = f"Full {counting_slots}-result average ({d_code}, season {season_int})."
    elif missing == 1:
        multiplier = Decimal("1.20")
        simulated = round_half_up(average * multiplier)
        flag = "^" if counting_slots == 3 else "+"
        note = f"No base points: +20% for one missing result ({count}/{counting_slots} for {d_code} {season_int})."
    else:
        multiplier = Decimal("1.44")
        simulated = round_half_up(average * multiplier)
        flag = "+"
        note = f"No base points: +44% (x1.44) for two missing results ({count}/{counting_slots} for {d_code} {season_int})."

    delta = simulated - current if (simulated is not None and current is not None) else None

    return {
        "discipline": d_code,
        "season": season_int,
        "counting_slots": counting_slots,
        "results_used": [float(x) for x in used],
        "raw_average": float(round_half_up(average)) if average is not None else None,
        "multiplier": float(multiplier),
        "penalty_flag": flag,
        "penalty_note": note,
        "base_points_held": held,
        "simulated_points": float(simulated) if simulated is not None else None,
        "current_list_points": float(current) if current is not None else None,
        "delta_vs_current": float(delta) if delta is not None else None,
    }
