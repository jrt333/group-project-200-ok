"""Load itineraryAI/.env when python-dotenv is installed; otherwise no-op.

When spawned from Node (runItineraryAI.js), env vars are usually already in os.environ.
"""

from __future__ import annotations

import os
from pathlib import Path

CHECK_REVISE_MAX_ROUNDS_ENV = "ITINERARY_AI_CHECK_REVISE_MAX_ROUNDS"

try:
    from dotenv import load_dotenv as _load_dotenv
except ImportError:
    def _load_dotenv(*_a, **_kw):
        return False


def load_itinerary_ai_dotenv() -> None:
    root = Path(__file__).resolve().parent
    path = root / ".env"
    if path.is_file():
        _load_dotenv(path)


def read_check_revise_max_rounds() -> int:
    """Max run_check rounds for check_revise_loop (1–10). Reads itineraryAI/.env then os.environ."""
    load_itinerary_ai_dotenv()
    raw = os.environ.get(CHECK_REVISE_MAX_ROUNDS_ENV, "3")
    try:
        n = int(str(raw).strip())
    except (TypeError, ValueError):
        n = 3
    return max(1, min(10, n))
