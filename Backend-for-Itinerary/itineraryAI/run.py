#!/usr/bin/env python3
"""CLI: stdin → Gemini planning → plan JSON file + stdout.

Stdin may be either:
- A TripRequest JSON object (legacy), or
- ``{"trip_request": {...}, "session": {"contextSummary", "preferenceSummary", "recent_user_inputs"}}``
  where ``session`` is merged into planner prompts with precedence: current trip_request > contextSummary >
  preferenceSummary > recent_user_inputs.

Part 1 only: does not run run_check or revise_run. Use check_revise_loop.py (or pipeline_plan_revise.py)
for check + revise cycles.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from metrics_collector import write_snapshot_to
from planner import run_planning
from pydantic import ValidationError

from schemas import PlannerStdinEnvelope, TravelPlanResultPayload, TripRequest
from trip_log import log_error, log_exception, setup_trip_logging

ROOT = Path(__file__).resolve().parent


def main() -> None:
    ap = argparse.ArgumentParser(description="Trip planner: write travel_plan_result.json and print JSON")
    ap.add_argument(
        "--plan-out",
        type=Path,
        default=ROOT / "travel_plan_result.json",
        help="Where to write the first-pass plan JSON (default: ./travel_plan_result.json).",
    )
    ap.add_argument(
        "--input",
        "-i",
        type=Path,
        default=None,
        help="Read TripRequest JSON from this file instead of stdin (for local runs).",
    )
    ap.add_argument(
        "--metrics-out",
        type=Path,
        default=None,
        help="Write per-task Maps API + Gemini retry metrics snapshot here on exit.",
    )
    args = ap.parse_args()

    setup_trip_logging()
    if args.input is not None:
        if not args.input.is_file():
            print(f"--input not a file: {args.input}", file=sys.stderr)
            sys.exit(1)
        raw = args.input.read_text(encoding="utf-8")
    else:
        raw = sys.stdin.read()
    if not raw.strip():
        print(
            "Expected JSON on stdin (or use --input FILE): landingAirport, landingTime, endTime, "
            "optional departureAirport/departureTime, budget, activity (string theme, e.g. Mountain Trip), "
            "travellers, travelMode, remark — see user_trip_request.json. "
            "Times without timezone are read as New Zealand local (Pacific/Auckland), then stored as UTC Z.",
            file=sys.stderr,
        )
        sys.exit(1)
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        print(f"Invalid JSON on stdin: {e}", file=sys.stderr)
        sys.exit(1)
    session_hints: dict = {}
    if isinstance(data, dict) and "trip_request" in data:
        try:
            env = PlannerStdinEnvelope.model_validate(data)
        except ValidationError as e:
            print(f"Invalid stdin envelope: {e}", file=sys.stderr)
            sys.exit(1)
        req = env.trip_request
        session_hints = env.session.model_dump(mode="json", by_alias=True)
    else:
        try:
            req = TripRequest.model_validate(data)
        except ValidationError as e:
            print(f"Invalid trip request JSON: {e}", file=sys.stderr)
            sys.exit(1)
    try:
        plan_payload: dict = {}
        try:
            for _ in range(3):
                plan_payload = run_planning(req, session_hints=session_hints or None)
                if plan_payload:
                    break
        except Exception as e:
            log_exception("run.py: run_planning", e)
            raise

        if not plan_payload:
            log_error("run.py: Planning produced an empty payload after up to 3 attempts.")
            print("Planning produced an empty payload.", file=sys.stderr)
            sys.exit(1)

        try:
            validated = TravelPlanResultPayload.model_validate(plan_payload)
        except Exception as e:
            log_exception("run.py: TravelPlanResultPayload.model_validate", e)
            raise
        text = json.dumps(validated.model_dump(mode="json", exclude_none=True), ensure_ascii=False, indent=2) + "\n"
        args.plan_out.parent.mkdir(parents=True, exist_ok=True)
        args.plan_out.write_text(text, encoding="utf-8")
        sys.stdout.write(text)
        sys.stdout.flush()
    finally:
        # Always emit the metrics snapshot — even on failure — so the parent
        # Node process can attribute partial Maps usage to the current hour.
        try:
            write_snapshot_to(args.metrics_out)
        except Exception as e:  # pragma: no cover — defensive
            log_exception("run.py: write_snapshot_to", e)


if __name__ == "__main__":
    main()
