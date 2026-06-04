#!/usr/bin/env python3
"""stdin = trip request JSON → stdout = structured preference JSON."""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path
from typing import Any

_PKG_DIR = Path(__file__).resolve().parent
_ROOT = _PKG_DIR.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

try:
    import httpx
except ImportError:
    httpx = None  # type: ignore[assignment, misc]

from dotenv_compat import load_itinerary_ai_dotenv
from schemas import PreferenceSummaryAiJson, parse_ai_json_text
from trip_log import log_llm_full_prompt, log_llm_full_response, setup_trip_logging

load_itinerary_ai_dotenv()

DEFAULT_BASE_URL = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-chat"
COMPLETIONS_PATH = "/chat/completions"
OUTPUT_FILE = _PKG_DIR / "preference_result.json"

SYSTEM_PROMPT = """You are a travel-planning assistant for New Zealand trips.

You receive one JSON object (the user's trip request): landingAirport, landingTime, endTime, optional departureAirport/departureTime, budget, travellers, travelMode, activity, remark.

Respond with JSON only (no markdown). Shape exactly:
{
  "preferenceSummary":"<string>",
  "likes":["<string>", "..."],
  "dislikes":["<string>", "..."],
  "constraints":["<string>", "..."]
}

Rules:
- preferenceSummary: clear English in 2-5 sentences. Summarize stable travel preferences.
- likes: explicit user likes or preferred styles/activities (short phrases).
- dislikes: explicit dislikes/avoidances; if none are clearly stated, return [].
- constraints: hard constraints (time windows, budget limits, transport constraints, group size, accessibility) that planning must respect.
- Never invent facts. If evidence is weak, leave the item out.
- Keep each list item concise (<120 chars). No duplicates.

Max 1200 characters.

Include the word json in your internal reasoning so json mode stays valid."""


def _strip_trailing_ellipsis(text: str) -> str:
    s = text.strip()
    s = re.sub(r"(?:\.{2,}|…)+[\s]*$", "", s)
    return s.rstrip()


def run_preference_summary(
    request: dict[str, Any],
    *,
    timeout: float = 60.0,
) -> dict[str, Any]:
    setup_trip_logging()
    key = os.getenv("DEEPSEEK_API_KEY", "").strip()
    root = os.getenv("DEEPSEEK_API_BASE", DEFAULT_BASE_URL).strip().rstrip("/")
    m = os.getenv("DEEPSEEK_MODEL", DEFAULT_MODEL).strip()
    empty: dict[str, Any] = {
        "preferenceSummary": "",
        "likes": [],
        "dislikes": [],
        "constraints": [],
        "error": None,
    }

    if httpx is None:
        return {
            **empty,
            "error": "httpx missing; pip install -r itineraryAI/requirements.txt",
        }
    if not key:
        return {**empty, "error": "DEEPSEEK_API_KEY is not set; preference summary skipped."}

    user_payload = json.dumps(request, ensure_ascii=False, indent=2)
    url = f"{root}{COMPLETIONS_PATH}"
    body: dict[str, Any] = {
        "model": m,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": (
                    "Produce preferenceSummary + likes/dislikes/constraints for this trip request JSON:\n"
                    f"{user_payload}\n\nReturn json only."
                ),
            },
        ],
        "temperature": 0.25,
        "max_tokens": 800,
        "response_format": {"type": "json_object"},
    }
    log_llm_full_prompt(
        phase="deepseek_preference_summary",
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
            **empty,
            "error": f"DeepSeek HTTP {e.response.status_code}: {e.response.text[:200]}",
        }
    except (httpx.RequestError, json.JSONDecodeError, KeyError) as e:
        return {**empty, "error": f"DeepSeek request failed: {e!s}"[:500]}

    try:
        content = data["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, TypeError):
        return {**empty, "error": "DeepSeek response missing message content."}

    if not content.strip():
        return {**empty, "error": "DeepSeek returned empty content."}
    log_llm_full_response(
        phase="deepseek_preference_summary",
        response_text=content,
    )

    try:
        parsed = parse_ai_json_text(content, PreferenceSummaryAiJson)
    except ValueError as e:
        return {
            **empty,
            "error": f"Could not parse model JSON: {e!s}; raw={content[:300]!r}",
        }

    text = _strip_trailing_ellipsis(parsed.preferenceSummary.strip())[:1200]
    likes = [str(x).strip()[:120] for x in parsed.likes if str(x).strip()][:20]
    dislikes = [str(x).strip()[:120] for x in parsed.dislikes if str(x).strip()][:20]
    constraints = [str(x).strip()[:120] for x in parsed.constraints if str(x).strip()][:20]
    return {
        "preferenceSummary": text,
        "likes": likes,
        "dislikes": dislikes,
        "constraints": constraints,
        "error": None,
    }


def main() -> None:
    import argparse

    ap = argparse.ArgumentParser(description="preferenceSummary from trip request JSON (stdin → stdout)")
    ap.add_argument("--input", "-i", type=Path, default=None)
    ap.add_argument(
        "--no-write-file",
        action="store_true",
        help="Do not write preference_result.json (for server subprocess).",
    )
    args = ap.parse_args()

    if args.input is not None:
        if not args.input.is_file():
            print(f"--input not a file: {args.input}", file=sys.stderr)
            sys.exit(1)
        raw = args.input.read_text(encoding="utf-8")
    else:
        raw = sys.stdin.read()

    if not raw.strip():
        out = {"preferenceSummary": "", "error": "No JSON on stdin."}
    else:
        try:
            req = json.loads(raw)
            if not isinstance(req, dict):
                raise TypeError("Top-level JSON must be an object")
            out = run_preference_summary(req)
        except (json.JSONDecodeError, TypeError) as e:
            out = {"preferenceSummary": "", "error": f"Invalid stdin JSON: {e!s}"}

    text = json.dumps(out, ensure_ascii=False, indent=2) + "\n"
    if not args.no_write_file:
        OUTPUT_FILE.write_text(text, encoding="utf-8")
    sys.stdout.write(text)
    sys.stdout.flush()


if __name__ == "__main__":
    main()
