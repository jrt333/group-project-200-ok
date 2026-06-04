"""Structured logging: user input and per-API usage (Gemini tokens, Maps call counts).

Full Gemini prompts from ``run.py`` / ``run_planning`` go to a log file (see ``setup_trip_logging``).
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any

_LOG = logging.getLogger("trip_planner")
_CONFIGURED = False

_PKG_DIR = Path(__file__).resolve().parent


class _HarnessContextFilter(logging.Filter):
    def __init__(self) -> None:
        super().__init__()
        self.trip_id = os.getenv("ITINERARY_AI_TRIP_ID", "").strip() or "-"
        self.trace_id = os.getenv("ITINERARY_AI_TRACE_ID", "").strip() or "-"
        self.phase = os.getenv("ITINERARY_AI_HARNESS_PHASE", "").strip() or "-"
        self.script = os.getenv("ITINERARY_AI_HARNESS_SCRIPT", "").strip() or "-"

    def filter(self, record: logging.LogRecord) -> bool:
        record.trip_id = self.trip_id
        record.trace_id = self.trace_id
        record.phase = self.phase
        record.script = self.script
        return True


def setup_trip_logging() -> None:
    global _CONFIGURED
    if _CONFIGURED:
        return
    _CONFIGURED = True
    level_name = os.getenv("LOG_LEVEL", "INFO").upper()
    level = getattr(logging, level_name, logging.INFO)
    _LOG.setLevel(level)
    _LOG.handlers.clear()
    fmt = logging.Formatter(
        "%(asctime)s [%(levelname)s] trace=%(trace_id)s trip=%(trip_id)s "
        "phase=%(phase)s script=%(script)s | %(message)s"
    )
    context_filter = _HarnessContextFilter()
    sh = logging.StreamHandler()
    sh.setFormatter(fmt)
    sh.addFilter(context_filter)
    _LOG.addHandler(sh)
    path = os.getenv("TRIP_LOG_FILE", "").strip()
    if not path:
        log_dir = _PKG_DIR / "logs"
        log_dir.mkdir(parents=True, exist_ok=True)
        path = str(log_dir / "trip_planner.log")
    fh = logging.FileHandler(path, encoding="utf-8")
    fh.setFormatter(fmt)
    fh.addFilter(context_filter)
    _LOG.addHandler(fh)
    _LOG.propagate = False
    _log_harness_env_context()


def _log_harness_env_context() -> None:
    """One JSON line when Node harness sets ITINERARY_AI_* trace env on the child process."""
    tid = os.getenv("ITINERARY_AI_TRIP_ID", "").strip()
    phase = os.getenv("ITINERARY_AI_HARNESS_PHASE", "").strip()
    script = os.getenv("ITINERARY_AI_HARNESS_SCRIPT", "").strip()
    if not (tid or phase or script):
        return
    meta = {
        "harness_context": True,
        "tripId": tid or None,
        "traceId": os.getenv("ITINERARY_AI_TRACE_ID", "").strip() or None,
        "phase": phase or None,
        "script": script or None,
        "gemini_model": os.getenv("GEMINI_MODEL", "").strip() or None,
    }
    _LOG.info("harness_context %s", json.dumps(meta, ensure_ascii=False))


def log_user_input(payload: dict[str, Any]) -> None:
    _LOG.info("user_input=%s", json.dumps(payload, ensure_ascii=False))


def _usage_metadata_dict(response: Any) -> dict[str, Any]:
    um = getattr(response, "usage_metadata", None)
    if um is None:
        return {}
    out: dict[str, Any] = {}
    for key in (
        "prompt_token_count",
        "candidates_token_count",
        "total_token_count",
        "thoughts_token_count",
        "tool_use_prompt_token_count",
        "cached_content_token_count",
    ):
        v = getattr(um, key, None)
        if v is not None:
            out[key] = v
    return out


def log_gemini_usage(phase: str, response: Any) -> None:
    d = _usage_metadata_dict(response)
    if d:
        _LOG.info("gemini phase=%s tokens=%s", phase, json.dumps(d, ensure_ascii=False))
    else:
        _LOG.info("gemini phase=%s tokens=(not reported)", phase)


def log_info(message: str) -> None:
    _LOG.info("%s", message)


def log_error(message: str) -> None:
    """Write an ERROR line to trip_planner logger outputs."""
    setup_trip_logging()
    _LOG.error("%s", message)


def log_exception(where: str, exc: BaseException) -> None:
    """Log exception context and traceback to trip_planner logger outputs."""
    setup_trip_logging()
    _LOG.error("%s", where, exc_info=exc)


def log_llm_full_prompt(*, phase: str, system_instruction: str, user_contents: str) -> None:
    """
    Write the full system instruction + user contents sent to Gemini (run_planning / run.py path).
    Logged as one record so FileHandler captures everything.
    """
    sep = "\n" + "=" * 80 + "\n"
    full = (
        f"=== FULL_PROMPT phase={phase} ==={sep}"
        f"--- SYSTEM INSTRUCTION ---\n{system_instruction}{sep}"
        f"--- USER CONTENTS ---\n{user_contents}\n"
        f"=== END_FULL_PROMPT phase={phase} ===\n"
    )
    _LOG.info("%s", full)


def log_llm_full_response(*, phase: str, response_text: str) -> None:
    """Write the full model response text to the log file."""
    body = (response_text or "").strip()
    sep = "\n" + "=" * 80 + "\n"
    full = (
        f"=== FULL_RESPONSE phase={phase} ==={sep}"
        f"{body}\n"
        f"=== END_FULL_RESPONSE phase={phase} ===\n"
    )
    _LOG.info("%s", full)


def log_llm_response_preview(*, phase: str, response: Any, max_chars: int = 1200) -> None:
    text = (getattr(response, "text", "") or "").strip()
    if not text:
        _LOG.info("llm_response phase=%s preview=(empty)", phase)
        return
    preview = text if len(text) <= max_chars else text[:max_chars] + " ...(truncated)"
    _LOG.info("llm_response phase=%s preview=%s", phase, preview)


def log_maps_usage(budget: Any) -> None:
    _LOG.info(
        "maps_usage geocode_calls=%s places_nearby_calls=%s place_details_calls=%s "
        "photo_media_urls_built=%s distance_matrix_elements=%s",
        budget.geocode,
        budget.nearby,
        budget.place_details,
        budget.photo_urls,
        budget.matrix_elements_used,
    )
