"""
Backend tests. Run: python -m unittest discover -s tests/backend -t .

They use FIS list 20 from fixtures/, never fis-ski.com or the cache of the machine they run on:
the current list changes every week, and race codes used in tests get taken by real races.
"""

import atexit
import datetime as dt
import functools
import os
from pathlib import Path
import shutil
import tempfile
from typing import Tuple

_CACHE_DIR = tempfile.mkdtemp(prefix="hub_backend_tests_")
os.environ["HUB_CACHE_DIR"] = _CACHE_DIR
atexit.register(shutil.rmtree, _CACHE_DIR, ignore_errors=True)

from api.hub import fis_client  # noqa: E402  (reads HUB_CACHE_DIR on import)

real_download_current_fis_list = fis_client.download_current_fis_list


@functools.lru_cache(maxsize=1)
def _fixture_fis_list() -> Tuple[bytes, fis_client.FisBulkIndex]:
    raw = (Path(__file__).parent / "fixtures" / "ALFP2027F.zip").read_bytes()
    return raw, fis_client.parse_alfp_zip_bytes(raw)


def _download_fixture_fis_list(_today: dt.date) -> Tuple[bytes, fis_client.FisBulkIndex]:
    return _fixture_fis_list()


fis_client.download_current_fis_list = _download_fixture_fis_list
