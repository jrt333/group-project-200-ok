#!/usr/bin/env python3
"""CLI: read revise payload JSON from stdin, print revised plan JSON array to stdout.

Stdin JSON shape:
{
  "trip_request": {
    "landingAirport": "Christchurch",
    "landingTime": "2026-04-10T10:00:00Z",
    "endTime": "2026-04-12T19:00:00Z",
    "departureAirport": "",
    "departureTime": "",
    "budget": 3500,
    "activity": "Mountain Trip",
    "travellers": 2,
    "travelMode": "driving trip",
    "remark": "..."
  },
  "current_plan": [ ... travel plan array (same as run.py output) ... ],
  "feedback": "what to change",
  "research_summary": "optional"
}

Every run resends trip_request so multi-round CLI revisions stay anchored to the original trip.
"""

from __future__ import annotations

import json
import sys

from planner import run_plan_revise
from schemas import RevisePayload
from trip_log import setup_trip_logging


def main() -> None:
    setup_trip_logging()
    raw = sys.stdin.read()
    if not raw.strip():
        print(
            "Expected JSON on stdin with trip_request, current_plan, feedback — see revise_run.py docstring.",
            file=sys.stderr,
        )
        sys.exit(1)
    payload = RevisePayload.model_validate_json(raw.strip())
    plan = run_plan_revise(
        payload.trip_request,
        payload.current_plan,
        payload.feedback,
        research_summary=payload.research_summary,
    )
    json.dump(plan, sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
