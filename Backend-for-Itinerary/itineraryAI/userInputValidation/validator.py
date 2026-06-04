"""DeepSeek-backed sanity check for trip request JSON (OpenAI-compatible API)."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
import sys
from typing import Any

try:
    import httpx
except ImportError:
    httpx = None  # type: ignore[assignment, misc]

_ROOT = Path(__file__).resolve().parents[1]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from schemas import UserInputAiJson, parse_ai_json_text
from trip_log import log_llm_full_prompt, log_llm_full_response, setup_trip_logging

DEFAULT_BASE_URL = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-chat"
COMPLETIONS_PATH = "/chat/completions"

SYSTEM_PROMPT = """You are a travel-plan feasibility checker focused on New Zealand trips.

You receive a single JSON object describing the user's requirements (e.g. landingAirport, landingTime, endTime, departureAirport, departureTime, budget, travellers, travelMode, activity, remark).

Decide whether the request is **realistic enough** to plan a coherent itinerary.

Flag as **invalid** (valid=false) when you see clear problems, such as:
- Trip window too short for the stated ambition or geography (e.g. full South Island loop in one day).
- Budget clearly inadequate for party size, duration, and travel mode (use rough common-sense; currency unspecified—assume NZD unless the JSON clearly states otherwise).
- landingTime not before endTime, or departureTime before endTime when both are set.
- departureAirport/departureTime impossible in themselves (e.g. impossible connection), but note:
  endTime and departureTime are allowed to be far apart. A gap where endTime is earlier than
  departureTime is valid and should be treated as a buffer window (rest/packing/transfer only),
  not a contradiction.
- Contradictory fields (e.g. fly-in but only driving between distant cities with no time).
- Non-positive travellers or absurd values.

If the request is only **optimistic** but still plannable, set valid=true and reason="".

When valid=false, set "reason" to one concise English paragraph (plain text, no bullet list) summarizing all issues. Use **complete sentences** and state the problems explicitly. **Do not** use "...", "…", or similar ellipsis to shorten or hide the explanation; do not trail off mid-thought.

Respond with **JSON only** (no markdown fences). The response must match this shape:
{"valid": <boolean>, "reason": "<string>"}

Include the word json in your reasoning internally so structured output stays valid."""


def _strip_trailing_ellipsis(text: str) -> str:
    """Remove model habit of ending with '...' (not mid-sentence legitimate dots)."""
    s = text.strip()
    s = re.sub(r"(?:\.{2,}|…)+[\s]*$", "", s)
    return s.rstrip()


def validate_trip_request_input(
    request: dict[str, Any],
    *,
    api_key: str | None = None,
    base_url: str | None = None,
    model: str | None = None,
    timeout: float = 60.0,
) -> dict[str, Any]:
    """
    Call DeepSeek to validate trip request JSON.

    Always returns a JSON-serializable dict:
    - ``valid``: whether the request is considered reasonable.
    - ``reason``: one English paragraph when invalid; empty string when valid.
    - ``error``: null if the model ran; otherwise a short English message (API/parse failure).

    On service failure, ``valid`` is true and ``reason`` is "" (fail-open) so callers can still proceed.
    """
    key = (api_key or os.getenv("DEEPSEEK_API_KEY", "")).strip()
    root = (base_url or os.getenv("DEEPSEEK_API_BASE", DEFAULT_BASE_URL)).strip().rstrip("/")
    m = (model or os.getenv("DEEPSEEK_MODEL", DEFAULT_MODEL)).strip()

    empty_ok: dict[str, Any] = {"valid": True, "reason": "", "error": None}

    if httpx is None:
        return {
            **empty_ok,
            "error": (
                "Python package httpx is missing; install dependencies: "
                "python3 -m pip install -r itineraryAI/requirements.txt"
            ),
        }

    if not key:
        return {
            **empty_ok,
            "error": "DEEPSEEK_API_KEY is not set; validation was skipped.",
        }

    user_payload = json.dumps(request, ensure_ascii=False, indent=2)
    url = f"{root}{COMPLETIONS_PATH}"
    body: dict[str, Any] = {
        "model": m,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Validate this trip request JSON:\n{user_payload}\n\nReturn json only.",
            },
        ],
        "temperature": 0.2,
        "max_tokens": 2048,
        "response_format": {"type": "json_object"},
    }
    setup_trip_logging()
    log_llm_full_prompt(
        phase="deepseek_user_input_validation",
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
        return {
            **empty_ok,
            "error": f"DeepSeek HTTP {e.response.status_code}: {e.response.text[:200]}",
        }
    except (httpx.RequestError, json.JSONDecodeError, KeyError) as e:
        return {**empty_ok, "error": f"DeepSeek request failed: {e!s}"[:500]}

    try:
        content = data["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, TypeError):
        return {**empty_ok, "error": "DeepSeek response missing message content."}

    if not content.strip():
        return {**empty_ok, "error": "DeepSeek returned empty content."}
    log_llm_full_response(
        phase="deepseek_user_input_validation",
        response_text=content,
    )

    try:
        out = parse_ai_json_text(content, UserInputAiJson)
    except ValueError as e:
        return {
            **empty_ok,
            "error": f"Could not parse model JSON: {e!s}; raw={content[:300]!r}",
        }

    reason = _strip_trailing_ellipsis(out.reason.strip() if out.reason else "")
    return {
        "valid": out.valid,
        "reason": reason,
        "error": None,
    }
