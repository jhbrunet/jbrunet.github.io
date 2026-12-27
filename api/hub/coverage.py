"""Keeps storage to the races the site covers: FIS races and CJP.

Races outside that (children, club, masters...) list minors by name, so they are never stored,
and copies saved before this rule existed are deleted by sweep_stored_races().
"""

from __future__ import annotations

import os
from typing import Any, Dict

from api.hub.fis_math import is_fis_points_race, is_hub_race
from api.hub.race_db import race_db


def stored_race_is_covered(meta: Dict[str, Any]) -> bool:
    """Whether a live-timing race saved in race_db may be kept."""
    header = meta.get("header_meta") or {}
    return is_hub_race({**header, "source_type": meta.get("source_type")})


def fis_results_are_covered(payload: Dict[str, Any]) -> bool:
    """Whether an official fis-ski.com result sheet may be kept (no children, masters or training)."""
    return is_fis_points_race(
        {
            "source_type": "FIS_CALENDAR",
            "fis_race_id": payload.get("race_id"),
            "fis_category": payload.get("category"),
            "discipline": payload.get("discipline"),
        }
    )


def sweep_stored_races() -> Dict[str, Any]:
    """Delete stored races the site no longer covers. Runs in short slices, then once a week."""
    if os.environ.get("VERCEL_ENV") in ("preview", "development"):
        return {"state": "skipped", "deleted": 0}
    try:
        return race_db.sweep_excluded(
            keep_race=stored_race_is_covered,
            keep_fis_results=fis_results_are_covered,
        )
    except Exception:
        # Runs inside the health check, which must answer whatever happens to storage
        return {"state": "unavailable", "deleted": 0}
