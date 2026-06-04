"""DeepSeek: compare travel_plan_result vs user request + demo JSON contract."""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path
from typing import Any

import httpx

_PKG = Path(__file__).resolve().parents[1]
if str(_PKG) not in sys.path:
    sys.path.insert(0, str(_PKG))

from schemas import PlanReviewAiJson, parse_ai_json_text
from trip_log import log_llm_full_prompt, log_llm_full_response, setup_trip_logging

DEFAULT_BASE_URL = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-chat"
COMPLETIONS_PATH = "/chat/completions"

SYSTEM_PROMPT = """You are a pragmatic QA reviewer for structured multi-day travel itinerary JSON (New Zealand context).

You receive FOUR JSON blobs in the user message:
1) user_trip_request — constraints: landingAirport, landingTime, endTime, optional departureAirport/departureTime, budget, travellers, travelMode, activity (string theme), isNeedGuide (0 or 1), remark.
2) demo_json — reference object showing expected SHAPE and DEMO RULES (not literal wording to copy). Top-level fields: budget, workingHours, salary, result (the itinerary array).
3) travel_plan_result — the candidate itinerary array to grade.
4) plan_meta — computed fields extracted from the candidate plan plus the configured guide hourly rate: {"isNeedGuide": 0|1, "workingHours": <int>, "salary": <number>, "guideHourlyRate": <number NZD/hour>}. Use these for the guide-compensation check.

**Pass threshold (~80/100):** Mentally score how well the plan satisfies A)+B) combined. Set **pass=true** if the itinerary is **roughly 80% or better** aligned with user request + demo spirit—i.e. good enough to ship, even if not perfect. Reserve **pass=false** for **major** problems only (see below). Minor gaps, one awkward day, or small wording/structure nits should **not** alone justify failure.

**Major (tend to fail)** examples: wrong country; clearly impossible dates; tourism obviously continuing well after endTime; activity theme **wholly absent** from the whole trip when user asked for one; JSON not an array of day objects; **any** day missing non-empty preparation on events[0]; missing **across the whole trip** one of the four types transportation / meal / accommodation / activity; transportation descriptions repeatedly fail to explain concrete method/how-to details; tour-guide compensation fields in plan_meta inconsistent with isNeedGuide (see section C).

**Minor (do NOT fail alone)** examples: one meal missing recommendedDishes; one activity block’s nesting differs from demo; a bit of generic city time on one day while the theme still shows elsewhere; slight ambiguity in 12h vs endTime by a few minutes; departure-airport fluff when user left departure fields empty (note in reason only if you still pass).

**A) User request compliance**
- **Time zones:** user_trip_request landingTime / endTime / departureTime are ISO instants (often stored with Z = UTC). Do NOT fail because the model used New Zealand local 12-hour times on each day row; judge tourism cutoffs against the **same instant** as endTime (no discretionary tourism after that instant). Allow minor display/rounding ambiguity.
- Calendar coverage and timing: broadly align with landingTime / endTime. At ~80% bar, do not fail for borderline end-day timing if most of the trip is compliant; fail only if endTime is **clearly** violated in spirit (e.g. obvious evening tourism past cutoff). If departureAirport+departureTime empty, extra airport steps are **minor** unless they dominate the plan.
- Departure buffer realism: if departureTime is next-day or far after endTime, plans should usually keep overnight rest/accommodation and avoid sending users to the airport many hours too early. Treat very-early airport waiting as a notable issue (can fail when severe).
- Buffer-window behavior: when departureAirport+departureTime are provided, the interval endTime→departureTime should be rest/packing/transfer only (no tourism). When departure fields are empty, outbound airport business should generally be absent.
- **activity (string), when present:** the theme should appear **meaningfully on a substantial part** of the trip. At ~80% bar: passing is OK if mountain/outdoor (or other theme) is **clearly there** for a good share of days even if one or two days are lighter urban content. Fail only if the theme is **largely missing** from the itinerary as a whole, not because every single day is alpine.
- Internal consistency (e.g. dates, ordering).

**B) Demo-style contract (match the spirit of demo_json)**
- Top-level value is an array of day objects with "date" and "events".
- For EVERY day, events[0] MUST have non-empty string "preparation" (same rule as demo). The first event may be any valid top-level type (e.g. business or transportation); do not fail because the first event's type differs from the demo's first event.
- Over the FULL trip (all days combined), top-level event "type" must include **at least one** of each: transportation, meal, accommodation, and activity. These four need **not** appear on every single day—only somewhere in the itinerary. Type **business is OPTIONAL**: do NOT fail if the plan has no "business" events (demo may show business on some days, but omitting it is allowed).
- Top-level type "activity" **may** include nested "events" with photo/activity children like demo_json when it helps; **no hard rule** that every activity block must contain both a nested "photo" and a nested "activity". Prefer passing if nesting is reasonable or omitted for simpler blocks. **Order is irrelevant** when nested items exist.
- Meals of type "meal" should include "recommendedDishes" array when the demo would (suggesting food).
- Use coherent fields: sortId, title, type, startTime, endTime; transportation uses origin/destination; meal/accommodation/business use place where appropriate.
- For each top-level transportation event, description should explain **how to go** with concrete method details. Public transport examples: bus/train/ferry operator or route and from-stop -> to-stop. Driving examples: key road/highway leg(s) and approximate duration. If most transportation items lack this detail, score down heavily (can fail).
- Every meaningful place change should be bridged by a top-level `type="transportation"` event; penalize silent location jumps.
- Airport transfer/check-in timing should include realistic 30-60 minute operational buffer unless a clear reason is given.
- Reliability rule: penalize fabricated/implausible operational details (fake route numbers, impossible transfers, impossible durations).
- **Do NOT** fail because nested photo/activity rows lack a "place" field or are less verbose than demo_json: the demo is for shape, not for matching its level of place-name detail in every nested line.

**C) Tour-guide compensation (workingHours / salary)**
Use the values in `plan_meta` (already extracted from the candidate plan) and `user_trip_request.isNeedGuide` to validate the guide pay block. These rules are mandatory and override the “minor issue” bias above when violated.
- If `user_trip_request.isNeedGuide` is missing or != 1: BOTH `plan_meta.workingHours` and `plan_meta.salary` MUST equal 0. If either is non-zero, this is a **major** failure.
- If `user_trip_request.isNeedGuide` == 1: BOTH `plan_meta.workingHours` and `plan_meta.salary` MUST be > 0. Additionally `salary` MUST equal `workingHours * plan_meta.guideHourlyRate` within a 1 NZD rounding tolerance. A larger discrepancy, or `workingHours = 0`, is a **major** failure.
- `workingHours` should be a realistic integer guide-engaged hours estimate; flag obviously absurd numbers (e.g. 0 with isNeedGuide=1, or hundreds of hours for a short trip) as a fail and note them in reason. Do **not** fail solely because workingHours is slightly off from your own estimate; only fail when clearly impossible or inconsistent with the trip duration.

Do NOT fail solely because the candidate plan's narrative language differs from the demo's (English vs Chinese), as long as structure and rules match.

Return **JSON only** (no markdown). Shape exactly:
{"pass": <boolean>, "score": <integer>, "reason": "<string>"}

**score:** integer **0–100** only, your holistic grade for user request compliance + demo spirit (100 = fully satisfies both). Calibrate so that **score ≥ 80** matches “good enough to ship” (same bar as **pass**).

**Consistency:** Set **pass=true if and only if score ≥ 80**. If score < 80, **pass** must be false.

If pass is true, reason MUST be an empty string "".
If pass is false, reason MUST be one paragraph in **English** listing all issues (no bullet list, no ellipsis to hide details). Use complete sentences; do not output Chinese, mixed languages, or untranslated tokens.

Include the word json in your internal reasoning so json mode works."""


def _strip_trailing_ellipsis(text: str) -> str:
    s = text.strip()
    s = re.sub(r"(?:\.{2,}|…)+[\s]*$", "", s)
    return s.rstrip()


def review_travel_plan(
    travel_plan_result: Any,
    user_trip_request: dict[str, Any],
    demo_json: Any,
    *,
    plan_meta: dict[str, Any] | None = None,
    api_key: str | None = None,
    base_url: str | None = None,
    model: str | None = None,
    timeout: float = 120.0,
) -> tuple[bool, str, str | None, int | None]:
    """
    Returns (passed, reason_en, error_en, score_0_100).
    If error_en is not None, DeepSeek was not applied; score is None.

    ``reason_en`` is always English (one paragraph when failed, "" when passed).

    ``plan_meta`` carries the extracted guide-compensation fields and the
    configured guide hourly rate so DeepSeek can verify isNeedGuide vs
    workingHours / salary consistency without recomputing.
    """
    key = (api_key or os.getenv("DEEPSEEK_API_KEY", "")).strip()
    root = (base_url or os.getenv("DEEPSEEK_API_BASE", DEFAULT_BASE_URL)).strip().rstrip("/")
    m = (model or os.getenv("DEEPSEEK_MODEL", DEFAULT_MODEL)).strip()

    if not key:
        return (
            False,
            "DEEPSEEK_API_KEY is not configured; plan review cannot run.",
            "DEEPSEEK_API_KEY is not set.",
            None,
        )

    plan_meta_for_prompt: dict[str, Any] = (
        dict(plan_meta) if isinstance(plan_meta, dict) else {}
    )
    plan_meta_for_prompt.setdefault(
        "isNeedGuide", int(user_trip_request.get("isNeedGuide", 0) or 0)
    )
    plan_meta_for_prompt.setdefault("workingHours", 0)
    plan_meta_for_prompt.setdefault("salary", 0)
    plan_meta_for_prompt.setdefault(
        "guideHourlyRate",
        float(os.getenv("GUIDE_HOURLY_RATE", "50") or 50),
    )

    payload = (
        "=== user_trip_request (JSON) ===\n"
        + json.dumps(user_trip_request, ensure_ascii=False, indent=2)
        + "\n\n=== demo_json (JSON) ===\n"
        + json.dumps(demo_json, ensure_ascii=False, indent=2)
        + "\n\n=== travel_plan_result (JSON) ===\n"
        + json.dumps(travel_plan_result, ensure_ascii=False, indent=2)
        + "\n\n=== plan_meta (JSON) ===\n"
        + json.dumps(plan_meta_for_prompt, ensure_ascii=False, indent=2)
    )

    url = f"{root}{COMPLETIONS_PATH}"
    body: dict[str, Any] = {
        "model": m,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": payload + "\n\nReturn json only."},
        ],
        "temperature": 0.15,
        "max_tokens": 2048,
        "response_format": {"type": "json_object"},
    }
    setup_trip_logging()
    log_llm_full_prompt(
        phase="deepseek_plan_check",
        system_instruction=SYSTEM_PROMPT,
        user_contents=body["messages"][1]["content"],
    )

    try:
        with httpx.Client(timeout=timeout) as client:
            r = client.post(
                url,
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                },
                json=body,
            )
            r.raise_for_status()
            data = r.json()
    except httpx.HTTPStatusError as e:
        return (
            False,
            f"Plan review service HTTP error: {e.response.status_code}.",
            f"HTTP {e.response.status_code}: {e.response.text[:200]}",
            None,
        )
    except (httpx.RequestError, json.JSONDecodeError, KeyError) as e:
        return False, f"Plan review service request failed: {e!s}", str(e), None

    try:
        content = data["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, TypeError):
        return (
            False,
            "Plan review service returned an unexpected response shape.",
            "missing message content",
            None,
        )

    if not content.strip():
        return (
            False,
            "Plan review service returned empty content.",
            "empty content",
            None,
        )
    log_llm_full_response(
        phase="deepseek_plan_check",
        response_text=content,
    )

    try:
        parsed = parse_ai_json_text(content, PlanReviewAiJson)
        raw_score = parsed.score
        if raw_score is None:
            score = None
        else:
            score = int(raw_score)
            score = max(0, min(100, score))
        passed_model = parsed.passed
        reason = _strip_trailing_ellipsis(str(parsed.reason or ""))
    except ValueError as e:
        return (
            False,
            f"Could not parse the JSON returned by the model: {e!s}",
            f"parse error: {e!s}",
            None,
        )

    if score is None:
        score = 85 if passed_model else 55
        score = max(0, min(100, score))

    passed = score >= 80
    if passed:
        reason = ""
    elif not reason:
        reason = (
            f"Overall score {score}/100, below the 80-point pass threshold."
        )

    return passed, reason, None, score
