"""Load settings from environment (.env)."""

from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv_compat import load_itinerary_ai_dotenv

load_itinerary_ai_dotenv()


def _i(name: str, default: int) -> int:
    v = os.getenv(name)
    if v is None or v.strip() == "":
        return default
    return int(v)


def _s(name: str, default: str) -> str:
    v = os.getenv(name)
    return default if v is None or v.strip() == "" else v.strip()


@dataclass(frozen=True)
class Settings:
    gemini_api_key: str
    gemini_model: str
    gemini_max_output_tokens: int
    gemini_max_input_chars: int
    gemini_max_tool_rounds: int
    gemini_use_context_cache: bool
    gemini_context_cache_ttl_seconds: int

    google_maps_api_key: str

    places_nearby_results_per_category: int
    places_nearby_radius_meters: float

    max_geocode_calls: int
    max_nearby_search_calls: int
    max_place_details_calls: int
    max_place_photo_urls_resolved: int
    max_distance_matrix_elements_total: int

    places_photo_max_px: int
    default_country_code: str
    maps_http_max_retries: int
    maps_http_retry_backoff_ms: int
    maps_http_timeout_seconds: float


def load_settings() -> Settings:
    gk = os.getenv("GEMINI_API_KEY", "").strip()
    mk = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()
    if not gk:
        raise RuntimeError("GEMINI_API_KEY is missing (.env)")
    if not mk:
        raise RuntimeError("GOOGLE_MAPS_API_KEY is missing (.env)")

    return Settings(
        gemini_api_key=gk,
        gemini_model=_s("GEMINI_MODEL", "gemini-2.5-flash"),
        gemini_max_output_tokens=_i("GEMINI_MAX_OUTPUT_TOKENS", 8192),
        gemini_max_input_chars=_i("GEMINI_MAX_INPUT_CHARS", 24000),
        gemini_max_tool_rounds=_i("GEMINI_MAX_TOOL_ROUNDS", 16),
        gemini_use_context_cache=(
            os.getenv("GEMINI_USE_CONTEXT_CACHE", "1").strip().lower() not in ("0", "false", "no")
        ),
        gemini_context_cache_ttl_seconds=_i("GEMINI_CONTEXT_CACHE_TTL_SECONDS", 21600),
        google_maps_api_key=mk,
        places_nearby_results_per_category=_i("PLACES_NEARBY_RESULTS_PER_CATEGORY", 3),
        places_nearby_radius_meters=float(
            os.getenv("PLACES_NEARBY_RADIUS_METERS", "2500").strip() or "2500"
        ),
        max_geocode_calls=_i("MAX_GEOCODE_CALLS", 30),
        max_nearby_search_calls=_i("MAX_NEARBY_SEARCH_CALLS", 40),
        max_place_details_calls=_i("MAX_PLACE_DETAILS_CALLS", 60),
        max_place_photo_urls_resolved=_i("MAX_PLACE_PHOTO_URLS_RESOLVED", 40),
        max_distance_matrix_elements_total=_i("MAX_DISTANCE_MATRIX_ELEMENTS_TOTAL", 200),
        places_photo_max_px=_i("PLACES_PHOTO_MAX_PX", 800),
        default_country_code=_s("DEFAULT_COUNTRY_CODE", "NZ"),
        maps_http_max_retries=max(0, _i("MAPS_HTTP_MAX_RETRIES", 2)),
        maps_http_retry_backoff_ms=max(50, _i("MAPS_HTTP_RETRY_BACKOFF_MS", 300)),
        maps_http_timeout_seconds=max(
            5.0,
            float(os.getenv("MAPS_HTTP_TIMEOUT_SECONDS", "60").strip() or "60"),
        ),
    )
