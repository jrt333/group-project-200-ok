"""Gemini + Maps tools + structured JSON itinerary."""

from __future__ import annotations

import json
import hashlib
import os
import re
from typing import Any

from google import genai
from google.genai import types
from pydantic import ValidationError

from config import Settings, load_settings
from maps_client import GoogleMapsClient, MapsBudget, MapsBudgetExceeded
from metrics_collector import time_maps_call
from trip_log import (
    log_gemini_usage,
    log_info,
    log_llm_full_prompt,
    log_llm_full_response,
    log_llm_response_preview,
    log_maps_usage,
    log_user_input,
    setup_trip_logging,
)
from plan_validation import (
    validate_activity_theme,
    validate_departure_airport_timing,
    validate_places_photo_nested,
    validate_tourism_respects_end_time,
)
from schemas import TravelPlanJson, TravelPlanResultPayload, TripRequest

SYSTEM_REVISE_NOTE = (
    "You are revising an existing itinerary, not inventing a new trip from scratch. "
    "Keep dates, pace, and details that the user did not ask to change. "
    "Still satisfy all schema and demo rules in the system instruction."
)

_CACHE_NAME_BY_KEY: dict[str, str] = {}


def read_guide_hourly_rate() -> float:
    """
    Read GUIDE_HOURLY_RATE (NZD/hour) from the environment. Falls back to 50
    when the value is missing or invalid, mirroring the Node-side helper.
    """
    raw = os.environ.get("GUIDE_HOURLY_RATE", "50")
    try:
        v = float(str(raw).strip())
    except (TypeError, ValueError):
        return 50.0
    return v if v > 0 else 50.0


def normalize_guide_compensation(
    payload: dict[str, Any],
    is_need_guide: int,
    hourly_rate: float,
) -> dict[str, Any]:
    """
    Force workingHours/salary to be consistent with isNeedGuide and the
    configured hourly rate. Source of truth lives on the Node controller as
    well; this Python copy keeps stage-1 / stage-2 outputs self-consistent
    so that plan_checker (DeepSeek) sees correct numbers even before the
    Node post-processing step.
    """
    out = dict(payload) if isinstance(payload, dict) else {}
    if int(is_need_guide or 0) != 1:
        out["workingHours"] = 0
        out["salary"] = 0
        return out
    raw_hours = out.get("workingHours")
    try:
        hours = int(round(float(raw_hours)))
    except (TypeError, ValueError):
        hours = 0
    if hours < 0:
        hours = 0
    out["workingHours"] = hours
    out["salary"] = round(hours * float(hourly_rate), 2)
    return out


SYSTEM_RESEARCH = """You are a travel research assistant. All locations, routes, and POIs must be in New Zealand only.

The user message may start with a "Server-side Maps bootstrap" block: that is real API output from this run; treat it as ground truth for the landing area and extend it with more tool calls as required below.

If the trip JSON includes \"activity\" (string theme), your research and POI picks must support that theme (e.g. mountain routes, trailheads, alpine towns)—not only the landing city.
Downstream validation scores whether the final plan text reflects that theme; generic city-only research is likely to fail.

CRITICAL — tools before text:
- You MUST call the provided tools (not guess). Before writing your summary, call geocode_new_zealand for every named area you will use, nearby_search around key coordinates (lodging, restaurant, tourist_attraction), distance_matrix_query for at least one multi-stop leg, and fetch_place_details_with_photo_url for EVERY POI that will appear in nested activity photos.
- If fetch_place_details_with_photo_url returns no photo_url, call nearby_search again and try another place until you have a working photo_url string.
- NEVER fabricate URLs. If fetch_place_details_with_photo_url returns no photo_url, do not invent one; omit that POI from VERIFIED_PHOTO_URLS and note \"no photo\".
- When you do have photo_url from tools, it looks like https://places.googleapis.com/v1/places%2FChIJ...%2Fphotos%2F.../media?maxHeightPx=...&key=...
- Forbidden: any invented URL (placeholder, fake, dummy, or paths like /v1/photos/... without the real places%2FChIJ segment).

When tools report budget exceeded, stop calling tools and work only from data already retrieved.

End your research with two sections:
1) VERIFIED_PHOTO_URLS — paste the full photo_url strings from fetch_place_details_with_photo_url only, one per line, no paraphrasing.
2) Brief notes: coordinates, nearby picks, matrix results, venue names.

Keep total output under 12000 characters."""


SYSTEM_PLAN = """You produce the final travel plan as JSON only (schema-enforced).

Non-negotiable precedence: if the trip JSON or the user message includes a mandatory activity theme block, that theme outranks demo-style filler; the server may reject JSON that does not substantiate the theme in titles, descriptions, and places.

MANDATORY (demo contract): For EVERY day object, events[0] — the FIRST event of that day — MUST include \"preparation\" as a non-empty string (e.g. items to bring, documents, gear for that day). All other events may omit \"preparation\" or leave it null.

Demo-style coverage (top-level event \"type\" on each day’s \"events\" array — match the user’s reference demo as closely as logic allows):
1) transportation — legs between places; use \"origin\" and \"destination\" when moving between named locations. In description, explicitly state the transport method and concrete how-to details. Examples: for bus/public transport include route number/operator and from-stop -> to-stop; for driving include key road/highway legs and expected drive time range.
   Every meaningful place change in the itinerary must be bridged by a top-level event with \"type\": \"transportation\" (no silent location jumps between non-transport events). Between any two consecutive events whose places differ, insert at least one explicit top-level {\"type\": \"transportation\"} event.
2) meal — use \"place\"; add \"recommendedDishes\" (array of strings) when suggesting food.
3) accommodation — use \"place\" for the lodging name/area.
4) activity — Often include a nested \"events\" array when it adds clarity (demo-style). If present, nested items use sortId (decimal e.g. 4.1), title, description, type, optional imageUrl; **do not require** every activity block to have both nested \"photo\" and nested \"activity\"—use them when reasonable and when you have tool-backed photos. Set imageUrl only when you have a real tool-backed URL: copy EXACTLY from VERIFIED_PHOTO_URLS. If there is no verified photo for that item, omit imageUrl. Preferred shape is direct photoUri (https://lh3.googleusercontent.com/place-photos/...). Places media endpoint URLs are allowed only as fallback.
5) business — formal procedures (e.g. immigration, airport counters, car rental pickup/return); use \"place\" for the venue.

Coverage rule: Over the FULL multi-day itinerary, every one of the five types — transportation, meal, accommodation, activity, business — must appear at least once somewhere in the JSON (spread across days as appropriate). On EACH day, include a mix comparable to the demo: typically multiple events covering meals and moves, and on days with sightseeing include at least one top-level \"activity\" when it fits; nested \"events\" under activity are optional unless they add value. Use \"business\" on arrival/departure or other formal-step days when it fits; if a day has no formal procedure, still ensure the five types appear across the whole trip, not necessarily every type on every single day.

Trip-request timing (always read the JSON fields):
- landingAirport + landingTime: user arrival in New Zealand. Instants in the JSON are UTC (Z); user wall times without timezone were interpreted as NZ local when parsed—still render day rows in New Zealand local 12-hour times.
- endTime: last instant for tourism, sightseeing, and discretionary excursions — nothing \"for fun\" after this time.
- Optional departureAirport + departureTime: from endTime until departureTime is a buffer only (rest, packing, surface transfer to departureAirport). No sightseeing or tourist activities in that window. If both departure fields are empty, do not add outbound airport transfer or flight check-in steps.
- If departureTime is on the next day or many hours after endTime, do NOT send users to the airport too early. Keep overnight rest/accommodation in city/near airport first, then schedule airport transfer/check-in close to departure.
- Airport transition buffer: for legs leaving/arriving the airport, reserve about 30-60 minutes of buffer for pickup/drop-off, terminal walking, baggage, and queue uncertainty unless local evidence strongly justifies otherwise.
- If departureTime is provided, the LAST event in the entire output JSON must be a top-level {\"type\": \"transportation\"} event for final transfer/check-in, and that last event's endTime must be between 30 and 60 minutes before departureTime.
- For EACH day, the LAST top-level event must be either (A) {\"type\": \"accommodation\"} (typically no startTime/endTime, representing overnight return/rest), or (B) {\"type\": \"transportation\", \"destination\": departureAirport}. Option B is mainly for the departure-day transfer.

User theme (always read the trip JSON):
- If \"activity\" (string theme) is present, make that theme clearly visible on a substantial part of the trip (e.g. \"Mountain Trip\" → alpine driving, passes, day walks). A lighter urban or recovery day is fine; the whole trip must not ignore the theme.
- budget, travellers, travelMode, and remark must also be respected in pacing and choices.
- If there is clearly spare time remaining in a day or across the trip, and the user's constraints/remark permit a fuller schedule, add suitable optional activities (still respecting transport time, buffers, and endTime/departure rules). Do not over-pack.

General rules:
- New Zealand only; use English for all narrative fields (titles, descriptions, place names may stay conventional English).
- Times use 12-hour clock with AM/PM like 10:00 AM.
- Top-level sortId: whole numbers (1, 2, 3…); nested activity children use decimals (e.g. 4.1, 4.2).
- Ground descriptions in the research summary; do not contradict tool-backed distances.
- NEVER fabricate facts, links, places, timings, travel durations, availability, or photos. If uncertain, keep descriptions conservative and explicit.
- Self-test before finalizing: mentally validate the full JSON against the demo structure and required fields for every day, then emit only the final JSON.
- Output must pass strict schema validation (Pydantic TravelPlanJson). Return one complete JSON array only; no markdown, no extra text."""

SYSTEM_PLAN_WITH_BUDGET = (
    SYSTEM_PLAN
    + "\n\nFor initial planning (non-revise path), output one JSON object:\n"
    + '{"budget": <number>, "workingHours": <integer>, "salary": <number>, "result": <itinerary array>}\n'
    + "- budget is an AI-estimated NZD total trip budget.\n"
    + "- Do not blindly copy the user's raw budget input.\n"
    + "- result must be the full itinerary array that satisfies all rules.\n"
    + "- Tour-guide compensation rules (read trip_request.isNeedGuide):\n"
    + "  * If isNeedGuide == 1: estimate workingHours as the realistic total guide-engaged hours\n"
    + "    across the whole trip (typically 6-10 hours per active sightseeing day). Then set\n"
    + "    salary = workingHours * <GUIDE_HOURLY_RATE> where <GUIDE_HOURLY_RATE> is the rate\n"
    + "    embedded into the prompt for this run; both fields must be > 0.\n"
    + "  * If isNeedGuide is missing or != 1: set both workingHours and salary to 0.\n"
    + "- Return JSON object only."
)

SESSION_HINTS_PREAMBLE = """Session hints (supporting text only).
Conflict resolution — when anything disagrees, follow this order strictly:
(1) The single AUTHORITATIVE trip request JSON object printed immediately after this section (same payload as the current API call) — wins on every field.
(2) contextSummary — use only where it aligns with (1); discard conflicting claims.
(3) preferenceSummary — lower priority than (2); discard if it conflicts with (1) or (2).
(4) recent_user_inputs entries (older before newer) — lowest priority; never override (1).

Use (2)-(4) only to enrich pacing, themes, or disambiguate when they agree with the JSON."""


def _session_hints_prefix(session_hints: dict[str, Any] | None) -> str:
    """Returns prefix string to place immediately before the trip JSON in prompts, or \"\"."""
    if not session_hints:
        return ""
    ctx = str(session_hints.get("contextSummary") or "").strip()
    pref = str(session_hints.get("preferenceSummary") or "").strip()
    recent = session_hints.get("recent_user_inputs") or []
    parts: list[str] = [SESSION_HINTS_PREAMBLE]
    if ctx:
        parts.append(f"contextSummary:\n{ctx}")
    if pref:
        parts.append(f"preferenceSummary:\n{pref}")
    if isinstance(recent, list) and recent:
        lines = ["recent_user_inputs (historical; JSON below overrides):"]
        for item in recent:
            lines.append(json.dumps(item, ensure_ascii=False))
        parts.append("\n".join(lines))
    if len(parts) == 1:
        return ""
    body = "\n\n".join(parts)
    return body + "\n\n---\nAUTHORITATIVE trip request JSON (highest priority):\n"


def _truncate(s: str, max_chars: int) -> str:
    if len(s) <= max_chars:
        return s
    return s[: max_chars - 20] + "\n...[truncated]..."


def _maybe_get_cached_content_name(
    *,
    client: genai.Client,
    settings: Settings,
    cache_key: str,
    system_instruction: str,
) -> str | None:
    """Create/reuse Gemini context cache for long static prompts. Fallback-safe."""
    if not settings.gemini_use_context_cache:
        return None
    ver = hashlib.sha1(system_instruction.encode("utf-8")).hexdigest()[:10]
    versioned_key = f"{cache_key}:{ver}"
    cached_name = _CACHE_NAME_BY_KEY.get(versioned_key)
    if cached_name:
        try:
            client.caches.get(name=cached_name)
            return cached_name
        except Exception:
            _CACHE_NAME_BY_KEY.pop(versioned_key, None)
    ttl = max(300, settings.gemini_context_cache_ttl_seconds)
    try:
        cc = client.caches.create(
            model=settings.gemini_model,
            config=types.CreateCachedContentConfig(
                display_name=f"itinerary-assist-{cache_key}-{ver}",
                system_instruction=system_instruction,
                contents=[
                    types.Content(
                        role="user",
                        parts=[types.Part(text="itinerary assist context cache seed")],
                    )
                ],
                ttl=f"{ttl}s",
            ),
        )
        name = cc.name
        _CACHE_NAME_BY_KEY[versioned_key] = name
        log_info(f"context_cache: created {versioned_key} -> {name}")
        return name
    except Exception as e:
        log_info(f"context_cache: disabled for {versioned_key} due to error: {e!s}")
        return None


def _bootstrap_maps_mandatory(req: TripRequest, maps: GoogleMapsClient) -> str:
    """
    Call Google Maps APIs before any Gemini research so planning always has real NZ data.
    Raises RuntimeError if landing geocode fails.
    """
    land = (req.landing_airport or "").strip()
    if not land or land.lower() == "unspecified":
        land = "Christchurch, New Zealand"

    parts: list[str] = [
        "=== Server-side Maps bootstrap (already executed; use as ground truth for the landing area) ===",
    ]
    with time_maps_call("geocode") as ctx:
        try:
            geo = maps.geocode_new_zealand(land)
            ctx["ok"] = bool(geo.get("ok")) if isinstance(geo, dict) else False
        except MapsBudgetExceeded as e:
            ctx["capExceeded"] = True
            raise RuntimeError(f"Maps bootstrap: geocode budget exceeded: {e}") from e

    parts.append(json.dumps({"geocode_landing": geo}, ensure_ascii=False))
    if not geo.get("ok"):
        raise RuntimeError(
            "Maps geocode failed for the landing area; planning is blocked until Maps works. "
            f"Query={land!r} response={geo!r}"
        )

    lat = float(geo["latitude"])
    lng = float(geo["longitude"])
    nearby_all: dict[str, Any] = {}
    for cat in ("lodging", "restaurant", "tourist_attraction"):
        with time_maps_call("nearby") as ctx:
            try:
                res = maps.nearby_search(lat, lng, cat)  # type: ignore[arg-type]
                ctx["ok"] = bool(res.get("ok")) if isinstance(res, dict) else False
                nearby_all[cat] = res
            except MapsBudgetExceeded as e:
                ctx["capExceeded"] = True
                raise RuntimeError(f"Maps bootstrap: nearby budget exceeded: {e}") from e
            except Exception as e:
                nearby_all[cat] = {"ok": False, "error": repr(e)}
    parts.append(json.dumps({"nearby_from_landing": nearby_all}, ensure_ascii=False))

    origin = f"{lat},{lng}"
    dest = str(geo.get("formatted_address") or land)
    with time_maps_call("distanceMatrix") as ctx:
        try:
            matrix = maps.distance_matrix([origin], [dest], "driving")
            ctx["ok"] = bool(matrix.get("ok")) if isinstance(matrix, dict) else False
            parts.append(json.dumps({"distance_matrix_sample": matrix}, ensure_ascii=False))
        except MapsBudgetExceeded as e:
            ctx["capExceeded"] = True
            parts.append(json.dumps({"distance_matrix_sample": {"ok": False, "error": str(e)}}))
        except Exception as e:
            parts.append(json.dumps({"distance_matrix_sample": {"ok": False, "error": repr(e)}}))

    return "\n".join(parts)


def run_planning(
    req: TripRequest,
    settings: Settings | None = None,
    session_hints: dict[str, Any] | None = None,
) -> dict[str, Any]:
    setup_trip_logging()
    settings = settings or load_settings()
    body = req.dump_for_prompt()
    log_user_input(body)
    guide_hourly_rate = read_guide_hourly_rate()
    system_plan_with_budget_runtime = SYSTEM_PLAN_WITH_BUDGET.replace(
        "<GUIDE_HOURLY_RATE>", f"{guide_hourly_rate:g}"
    )
    trip_json_base = json.dumps(body, ensure_ascii=False)
    trip_json_base = _truncate(trip_json_base, settings.gemini_max_input_chars)
    prefix = _session_hints_prefix(session_hints)
    trip_json = _truncate(
        prefix + trip_json_base if prefix else trip_json_base,
        settings.gemini_max_input_chars,
    )
    cal_span = (
        f"{req.planning_start_date} through {req.planning_calendar_end_date} inclusive "
        "(UTC calendar span: landing through last tourism day and optional outbound departure day)."
    )
    schedule_rules = req.schedule_constraint_blurb()
    activity_banner = req.activity_priority_banner()

    budget = MapsBudget(limits=settings)
    maps = GoogleMapsClient(settings, budget)

    bootstrap_text = _bootstrap_maps_mandatory(req, maps)
    log_info(
        "maps_bootstrap: completed (geocode landing + nearby x3 + distance sample); "
        f"counts geocode={budget.geocode} nearby={budget.nearby}"
    )

    def geocode_new_zealand(address: str) -> dict[str, Any]:
        """Resolve a free-text place name or address to coordinates in New Zealand."""
        with time_maps_call("geocode") as ctx:
            try:
                res = maps.geocode_new_zealand(address)
                ctx["ok"] = bool(res.get("ok")) if isinstance(res, dict) else False
                return res
            except MapsBudgetExceeded as e:
                ctx["capExceeded"] = True
                return {"ok": False, "error": str(e)}
            except Exception as e:
                return {"ok": False, "error": repr(e)}

    def nearby_search(
        latitude: float,
        longitude: float,
        category: str,
    ) -> dict[str, Any]:
        """Find nearby POIs. category must be one of: lodging, restaurant, tourist_attraction."""
        if category not in ("lodging", "restaurant", "tourist_attraction"):
            return {"ok": False, "error": "invalid category"}
        with time_maps_call("nearby") as ctx:
            try:
                res = maps.nearby_search(latitude, longitude, category)  # type: ignore[arg-type]
                ctx["ok"] = bool(res.get("ok")) if isinstance(res, dict) else False
                return res
            except MapsBudgetExceeded as e:
                ctx["capExceeded"] = True
                return {"ok": False, "error": str(e)}
            except Exception as e:
                return {"ok": False, "error": repr(e)}

    def fetch_place_details_with_photo_url(place_resource_name: str) -> dict[str, Any]:
        """
        Get display name, address, and a Google Places photo media URL for a place.
        place_resource_name: Places API resource id, e.g. places/ChIJ... or ChIJ...
        """
        with time_maps_call("placeDetails") as ctx:
            try:
                res = maps.fetch_place_details_with_photo_url(place_resource_name)
                ctx["ok"] = bool(res.get("ok")) if isinstance(res, dict) else False
                return res
            except MapsBudgetExceeded as e:
                ctx["capExceeded"] = True
                return {"ok": False, "error": str(e)}
            except Exception as e:
                return {"ok": False, "error": repr(e)}

    def distance_matrix_query(
        origins: list[str],
        destinations: list[str],
        mode: str,
    ) -> dict[str, Any]:
        """
        Travel times and distances between many origins and destinations.
        mode: driving, walking, bicycling, or transit. Use addresses or \"lat,lng\" strings.
        """
        if mode not in ("driving", "walking", "bicycling", "transit"):
            return {"ok": False, "error": "invalid mode"}
        with time_maps_call("distanceMatrix") as ctx:
            try:
                res = maps.distance_matrix(origins, destinations, mode)  # type: ignore[arg-type]
                ctx["ok"] = bool(res.get("ok")) if isinstance(res, dict) else False
                return res
            except MapsBudgetExceeded as e:
                ctx["capExceeded"] = True
                return {"ok": False, "error": str(e)}
            except Exception as e:
                return {"ok": False, "error": repr(e)}

    tools = [
        geocode_new_zealand,
        nearby_search,
        fetch_place_details_with_photo_url,
        distance_matrix_query,
    ]

    client = genai.Client(api_key=settings.gemini_api_key)

    try:
        research_cfg = types.GenerateContentConfig(
            tools=tools,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(
                maximum_remote_calls=settings.gemini_max_tool_rounds,
            ),
            max_output_tokens=settings.gemini_max_output_tokens,
            temperature=0.25,
        )
        research_cache_name = _maybe_get_cached_content_name(
            client=client,
            settings=settings,
            cache_key="research",
            system_instruction=SYSTEM_RESEARCH,
        )
        if research_cache_name:
            research_cfg.cached_content = research_cache_name
        else:
            research_cfg.system_instruction = SYSTEM_RESEARCH
        research_prompt = (
            (activity_banner + "\n\n" if activity_banner else "")
            + _truncate(bootstrap_text, settings.gemini_max_input_chars // 3)
            + "\n\n"
            + trip_json
            + f"\n\nScheduling: {schedule_rules}\n"
            + f"Day-by-day rows must cover {cal_span}. "
            "Use New Zealand local time for event times. "
            "The bootstrap block above is real Maps data — cite it and extend with more tool calls "
            "(geocode, nearby, place details, distance_matrix) as needed; end with VERIFIED_PHOTO_URLS."
        )
        log_llm_full_prompt(
            phase="run.py_research",
            system_instruction=SYSTEM_RESEARCH,
            user_contents=research_prompt,
        )
        research = client.models.generate_content(
            model=settings.gemini_model,
            contents=research_prompt,
            config=research_cfg,
        )
        log_gemini_usage("research_with_tools", research)
        log_llm_full_response(phase="research_with_tools", response_text=research.text or "")
        log_llm_response_preview(phase="research_with_tools", response=research)
        research_text = (research.text or "").strip()
        if budget.geocode == 0 and budget.nearby == 0:
            log_info("research_phase: no geocode/nearby calls; retrying with stricter tool instruction")
            retry_user = (
                trip_json
                + "\n\nYour last reply did not use map tools (no geocode/nearby). "
                "Retry: call geocode_new_zealand, nearby_search, fetch_place_details_with_photo_url, "
                "and distance_matrix_query repeatedly until VERIFIED_PHOTO_URLS lists real photo_url "
                "strings from the tools. Do not output prose without tool calls first."
            )
            log_llm_full_prompt(
                phase="run.py_research_retry",
                system_instruction=SYSTEM_RESEARCH,
                user_contents=retry_user,
            )
            research = client.models.generate_content(
                model=settings.gemini_model,
                contents=retry_user,
                config=research_cfg,
            )
            log_gemini_usage("research_retry_forced_tools", research)
            log_llm_full_response(
                phase="research_retry_forced_tools", response_text=research.text or ""
            )
            log_llm_response_preview(phase="research_retry_forced_tools", response=research)
            research_text = (research.text or "").strip()
        if not research_text:
            raise RuntimeError("Gemini returned empty research phase text")

        if budget.geocode < 1 or budget.nearby < 1:
            raise RuntimeError(
                "Maps is mandatory before planning: expected at least one geocode and one nearby search "
                f"in total (including bootstrap). Got geocode={budget.geocode}, nearby={budget.nearby}."
            )

        plan_max_tokens = min(
            65536, max(settings.gemini_max_output_tokens, 32768)
        )

        def _parse_plan_response(resp: Any) -> TravelPlanResultPayload:
            parsed = resp.parsed
            if isinstance(parsed, TravelPlanResultPayload):
                return parsed
            return TravelPlanResultPayload.model_validate_json(resp.text or "{}")

        plan_contents = (
            (activity_banner + "\n\n" if activity_banner else "")
            + "Trip scheduling rules:\n"
            + schedule_rules
            + "\n\nResearch summary:\n"
            + _truncate(research_text, settings.gemini_max_input_chars)
            + "\n\nTrip request JSON:\n"
            + trip_json
            + "\n\nEmit one JSON object with budget and result matching the schema."
        )
        log_llm_full_prompt(
            phase="run.py_plan_json",
            system_instruction=system_plan_with_budget_runtime,
            user_contents=plan_contents,
        )
        plan_cfg = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=TravelPlanResultPayload,
            max_output_tokens=plan_max_tokens,
            temperature=0.2,
        )
        plan_cache_name = _maybe_get_cached_content_name(
            client=client,
            settings=settings,
            cache_key="plan",
            system_instruction=system_plan_with_budget_runtime,
        )
        if plan_cache_name:
            plan_cfg.cached_content = plan_cache_name
        else:
            plan_cfg.system_instruction = system_plan_with_budget_runtime
        current_resp = client.models.generate_content(
            model=settings.gemini_model,
            contents=plan_contents,
            config=plan_cfg,
        )
        log_gemini_usage("plan_json_initial", current_resp)
        log_llm_full_response(phase="plan_json_initial", response_text=current_resp.text or "")
        log_llm_response_preview(phase="plan_json_initial", response=current_resp)

        plan_payload: TravelPlanResultPayload | None = None
        max_desc_lens = (120, 90, 60, 45)
        research_lens = (14000, 10000, 6000, 4000)
        for repair_i in range(len(max_desc_lens)):
            try:
                plan_payload = _parse_plan_response(current_resp)
                if float(plan_payload.budget) <= 0:
                    log_info(
                        f"stage1 budget normalized from invalid value {plan_payload.budget!r} "
                        f"to request budget {req.budget!r}"
                    )
                    plan_payload.budget = req.budget
                plan = TravelPlanJson.model_validate(plan_payload.result)
                # Stage 1 must not fail on model-external semantic checks.
                # Defer strict enforcement to check/revise loop.
                for fn, name in (
                    (validate_places_photo_nested, "places_photo_nested"),
                    (validate_tourism_respects_end_time, "tourism_end_time"),
                    (validate_departure_airport_timing, "departure_airport_timing"),
                    (validate_activity_theme, "activity_theme"),
                ):
                    try:
                        fn(plan, req)
                    except Exception as e:
                        log_info(f"stage1 deferred check [{name}] warning: {e!s}")
                break
            except ValidationError as exc:
                if repair_i == len(max_desc_lens) - 1:
                    raise RuntimeError(
                        "Itinerary JSON invalid after retries; last error: " + str(exc)
                    ) from exc
                md = max_desc_lens[repair_i]
                rl = research_lens[repair_i]
                current_resp = client.models.generate_content(
                    model=settings.gemini_model,
                    contents=(
                        f"Repair attempt {repair_i + 1}. Output ONLY one complete valid JSON object "
                        f'{{"budget": number, "result": [..]}} '
                        f"matching the schema. Each day events[0] MUST have non-empty \"preparation\". "
                        "Keep all five top-level types across the trip. Nested activity children when used: "
                        "set imageUrl only when copying verbatim from VERIFIED_PHOTO_URLS, "
                        "otherwise omit imageUrl.\n"
                        "If the error mentions mandatory activity theme, rewrite titles/descriptions/places so the "
                        "user's activity theme is unmistakably reflected (not generic city filler).\n"
                        "If the error mentions endTime: on the calendar day of user endTime (NZ local), every event "
                        "must END on or before that instant—no 8:00 PM blocks when endTime is 7:00 PM; trim or drop "
                        "late events. If departureAirport/departureTime are empty, do not add airport return or post-tourism airport business.\n"
                        f"STRICT: every title, description, place, origin, destination ≤ {md} characters "
                        "(shorter is better) so the full JSON is not truncated.\n\n"
                        f"Parse/schema error:\n{exc!s:.450}\n\nTrip request JSON:\n{trip_json}\n\n"
                        "Research summary:\n"
                        + _truncate(research_text, rl)
                    ),
                    config=plan_cfg,
                )
                log_gemini_usage(f"plan_json_repair_{repair_i + 1}", current_resp)
                log_llm_full_response(
                    phase=f"plan_json_repair_{repair_i + 1}",
                    response_text=current_resp.text or "",
                )
                log_llm_response_preview(
                    phase=f"plan_json_repair_{repair_i + 1}", response=current_resp
                )
        assert plan_payload is not None
        out = {
            "budget": plan_payload.budget,
            "workingHours": int(plan_payload.workingHours or 0),
            "salary": float(plan_payload.salary or 0),
            "result": [
                d.model_dump(exclude_none=True)
                for d in TravelPlanJson.model_validate(plan_payload.result).root
            ],
        }
        out = normalize_guide_compensation(out, req.is_need_guide, guide_hourly_rate)
        log_maps_usage(budget)
        return out
    finally:
        maps.close()


def run_plan_revise(
    trip_request: TripRequest,
    current_plan: list[dict[str, Any]],
    feedback: str,
    *,
    research_summary: str = "",
    settings: Settings | None = None,
) -> list[dict[str, Any]]:
    """
    One Gemini call (plus optional repair passes): multi-turn contents so the model sees
    original trip constraints, the current plan as prior assistant output, then user feedback.
    No Maps tools — new POIs/photos are not fetched here.
    """
    setup_trip_logging()
    settings = settings or load_settings()
    log_user_input(
        {
            "mode": "revise",
            "trip_request": trip_request.dump_for_prompt(),
            "feedback": feedback[:4000],
            "current_plan_days": len(current_plan),
        }
    )
    client = genai.Client(api_key=settings.gemini_api_key)
    trip_json = json.dumps(trip_request.dump_for_prompt(), ensure_ascii=False)
    trip_json = _truncate(trip_json, max(settings.gemini_max_input_chars // 4, 4000))
    plan_json = json.dumps(current_plan, ensure_ascii=False)
    plan_json = _truncate(plan_json, max(settings.gemini_max_input_chars // 2, 12000))
    rs = (research_summary or "").strip()
    if rs:
        rs = _truncate(rs, min(12000, settings.gemini_max_input_chars // 4))

    plan_max_tokens = min(65536, max(settings.gemini_max_output_tokens, 32768))
    revise_system = SYSTEM_PLAN + "\n\n" + SYSTEM_REVISE_NOTE
    plan_cfg = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=TravelPlanJson,
        max_output_tokens=plan_max_tokens,
        temperature=0.2,
    )
    revise_cache_name = _maybe_get_cached_content_name(
        client=client,
        settings=settings,
        cache_key="revise",
        system_instruction=revise_system,
    )
    if revise_cache_name:
        plan_cfg.cached_content = revise_cache_name
    else:
        plan_cfg.system_instruction = revise_system

    fb_tail = (
        f"\n\nOptional research context (wording only; imageUrl must be real or omitted):\n{rs}"
        if rs
        else ""
    )
    activity_theme = (trip_request.activity or "").strip()
    theme_terms = [
        t
        for t in re.findall(r"[A-Za-z]{3,}", activity_theme.lower())
        if t not in {"trip", "tour", "ride", "activity", "activities", "experience"}
    ]
    mandatory_theme_block = ""
    if activity_theme:
        mandatory_theme_block = (
            "\n\nMandatory theme enforcement:\n"
            f'- User activity theme is "{activity_theme}".\n'
            "- Keep at least one top-level activity event whose title or place contains the exact theme phrase,\n"
            "  OR clearly contains the key theme terms.\n"
        )
        if theme_terms:
            mandatory_theme_block += (
                "  Key terms to preserve in wording: " + ", ".join(theme_terms[:6]) + ".\n"
            )
        mandatory_theme_block += (
            "- Avoid generic replacements that remove these theme cues.\n"
        )
    ab = trip_request.activity_priority_banner()
    trip_block = (
        "Original trip constraints (must still be satisfied):\n"
        + (ab + "\n" if ab else "")
        + trip_json
    )
    contents: list[types.Content] = [
        types.Content(
            role="user",
            parts=[
                types.Part(
                    text=trip_block
                )
            ],
        ),
        types.Content(
            role="model",
            parts=[types.Part(text="Current itinerary JSON:\n" + plan_json)],
        ),
        types.Content(
            role="user",
            parts=[
                types.Part(
                    text=(
                        "Apply the feedback below. Output ONLY the full revised itinerary as one JSON array "
                        "(same schema). Preserve everything the feedback does not ask to change.\n\n"
                        f"Feedback:\n{feedback}"
                        + mandatory_theme_block
                        + fb_tail
                    )
                )
            ],
        ),
    ]
    revise_user_contents = "\n\n".join(
        str((part.text or "").strip())
        for c in contents
        for part in (c.parts or [])
        if getattr(part, "text", None)
    )
    log_llm_full_prompt(
        phase="plan_revise_initial",
        system_instruction=revise_system,
        user_contents=revise_user_contents,
    )

    def _parse_plan_response(resp: Any) -> TravelPlanJson:
        parsed = resp.parsed
        if isinstance(parsed, TravelPlanJson):
            return parsed
        return TravelPlanJson.model_validate_json(resp.text or "{}")

    current_resp = client.models.generate_content(
        model=settings.gemini_model,
        contents=contents,
        config=plan_cfg,
    )
    log_gemini_usage("plan_revise_initial", current_resp)
    log_llm_full_response(phase="plan_revise_initial", response_text=current_resp.text or "")
    log_llm_response_preview(phase="plan_revise_initial", response=current_resp)

    plan: TravelPlanJson | None = None
    max_desc_lens = (120, 90, 60, 45)
    plan_json_trunc = _truncate(plan_json, 8000)
    for repair_i in range(len(max_desc_lens)):
        try:
            plan = _parse_plan_response(current_resp)
            validate_places_photo_nested(plan)
            validate_activity_theme(plan, trip_request)
            validate_tourism_respects_end_time(plan, trip_request)
            validate_departure_airport_timing(plan, trip_request)
            break
        except (ValidationError, ValueError) as exc:
            if repair_i == len(max_desc_lens) - 1:
                raise RuntimeError(
                    "Revise output invalid after retries; last error: " + str(exc)
                ) from exc
            md = max_desc_lens[repair_i]
            current_resp = client.models.generate_content(
                model=settings.gemini_model,
                contents=(
                    f"Repair attempt {repair_i + 1} (revise). Output ONLY one complete valid JSON array. "
                    f'Each day events[0] MUST have non-empty "preparation". '
                    "Keep all five top-level types across the trip. Nested activity details when reasonable; "
                    "set imageUrl only for real Places URLs from context, otherwise omit imageUrl.\n"
                    "If the error mentions mandatory activity theme, fix wording so the user's activity theme is clear.\n"
                    + (
                        f'Hard requirement: include the exact theme phrase "{activity_theme}" '
                        "or unmistakable key terms in at least one activity title/place/description.\n"
                        if activity_theme
                        else ""
                    )
                    + "If the error mentions endTime: on the endTime calendar day (NZ), no event may end after that instant; "
                    "if departure fields are empty, omit airport return and late buffer activities.\n"
                    f"STRICT: title, description, place, origin, destination ≤ {md} characters each.\n\n"
                    f"Error:\n{exc!s:.500}\n\nTrip constraints:\n{trip_json}\n\n"
                    f"Feedback:\n{feedback[:2000]}\n\nCurrent plan (may be truncated):\n{plan_json_trunc}"
                ),
                config=plan_cfg,
            )
            log_llm_full_prompt(
                phase=f"plan_revise_repair_{repair_i + 1}",
                system_instruction=revise_system,
                user_contents=(
                    f"Repair attempt {repair_i + 1} (revise). Output ONLY one complete valid JSON array. "
                    f'Each day events[0] MUST have non-empty "preparation". '
                    "Keep all five top-level types across the trip. Nested activity details when reasonable; "
                    "set imageUrl only for real Places URLs from context, otherwise omit imageUrl.\n"
                    "If the error mentions mandatory activity theme, fix wording so the user's activity theme is clear.\n"
                    + (
                        f'Hard requirement: include the exact theme phrase "{activity_theme}" '
                        "or unmistakable key terms in at least one activity title/place/description.\n"
                        if activity_theme
                        else ""
                    )
                    + "If the error mentions endTime: on the endTime calendar day (NZ), no event may end after that instant; "
                    "if departure fields are empty, omit airport return and late buffer activities.\n"
                    f"STRICT: title, description, place, origin, destination ≤ {md} characters each.\n\n"
                    f"Error:\n{exc!s:.500}\n\nTrip constraints:\n{trip_json}\n\n"
                    f"Feedback:\n{feedback[:2000]}\n\nCurrent plan (may be truncated):\n{plan_json_trunc}"
                ),
            )
            log_gemini_usage(f"plan_revise_repair_{repair_i + 1}", current_resp)
            log_llm_full_response(
                phase=f"plan_revise_repair_{repair_i + 1}",
                response_text=current_resp.text or "",
            )
            log_llm_response_preview(
                phase=f"plan_revise_repair_{repair_i + 1}", response=current_resp
            )
    assert plan is not None
    return [d.model_dump(exclude_none=True) for d in plan.root]
