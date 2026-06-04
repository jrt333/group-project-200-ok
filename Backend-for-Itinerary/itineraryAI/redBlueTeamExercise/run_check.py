#!/usr/bin/env python3
"""
CLI: compare travel_plan_result.json + user_trip_request.json against demoJson.json via DeepSeek.

Default paths (repo root = parent of this package):
  ../travel_plan_result.json
  ../user_trip_request.json
  ../demoJson.json

Writes JSON to redBlueTeamExercise/plan_check_result.json by default and prints the same JSON to stdout.
Output shape: {"passed": bool, "score": int|null (0-100), "reason": str, "error": str|null}. Pass line is score >= 80.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from pydantic import ValidationError

_PKG = Path(__file__).resolve().parent
_ROOT = _PKG.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from dotenv_compat import load_itinerary_ai_dotenv
from planner import read_guide_hourly_rate
from redBlueTeamExercise.plan_checker import review_travel_plan
from schemas import TripRequest, load_travel_plan_payload

load_itinerary_ai_dotenv()

DEFAULT_PLAN = _ROOT / "travel_plan_result.json"
DEFAULT_REQUEST = _ROOT / "user_trip_request.json"
DEFAULT_DEMO = _ROOT / "demoJson.json"
DEFAULT_JSON_OUT = _PKG / "plan_check_result.json"


def main() -> None:
    ap = argparse.ArgumentParser(description="DeepSeek plan vs request + demo JSON check")
    ap.add_argument("--plan", type=Path, default=DEFAULT_PLAN, help="travel_plan_result.json")
    ap.add_argument("--request", type=Path, default=DEFAULT_REQUEST, help="user_trip_request.json")
    ap.add_argument("--demo", type=Path, default=DEFAULT_DEMO, help="demoJson.json")
    ap.add_argument(
        "--json-out",
        type=Path,
        default=DEFAULT_JSON_OUT,
        help=f"Write result JSON to this file (default: {DEFAULT_JSON_OUT.name})",
    )
    ap.add_argument(
        "--no-json-file",
        action="store_true",
        help="Do not write plan_check_result.json; stdout only",
    )
    args = ap.parse_args()

    result: dict = {"passed": False, "score": None, "reason": "", "error": None}

    try:
        plan_payload = load_travel_plan_payload(args.plan.read_text(encoding="utf-8"))
        plan_raw = plan_payload["result"]
        req_obj = TripRequest.model_validate_json(
            args.request.read_text(encoding="utf-8")
        )
        req_raw = req_obj.model_dump(mode="json", by_alias=True)
        demo_payload = load_travel_plan_payload(args.demo.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, TypeError, ValidationError) as e:
        result["reason"] = f"Failed to read or parse the input files: {e!s}"
        result["error"] = str(e)
        _emit(result, args.json_out, args.no_json_file)
        sys.exit(2)

    plan_meta = {
        "isNeedGuide": int(req_obj.is_need_guide or 0),
        "workingHours": int(plan_payload["workingHours"] or 0),
        "salary": float(plan_payload["salary"] or 0),
        "guideHourlyRate": read_guide_hourly_rate(),
    }
    demo_for_prompt = {
        "budget": demo_payload["budget"]
        if isinstance(demo_payload["budget"], (int, float))
        else 0,
        "workingHours": int(demo_payload["workingHours"] or 0),
        "salary": float(demo_payload["salary"] or 0),
        "result": demo_payload["result"],
    }

    passed, reason, err, score = review_travel_plan(
        plan_raw, req_raw, demo_for_prompt, plan_meta=plan_meta
    )
    result["passed"] = passed
    result["score"] = score
    cleaned_reason = (reason or "").strip()
    if passed:
        result["reason"] = (
            cleaned_reason or "Passed: itinerary satisfies the current check rules."
        )
    else:
        result["reason"] = cleaned_reason or "Did not pass."
    result["error"] = err

    _emit(result, args.json_out, args.no_json_file)
    sys.exit(0 if passed else 1)


def _emit(result: dict, json_out: Path, no_file: bool) -> None:
    text = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    sys.stdout.write(text)
    sys.stdout.flush()
    if not no_file:
        json_out.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
