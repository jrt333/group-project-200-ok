#!/usr/bin/env python3
"""
Part 2: run_check → (if score < pass_score) revise_run, up to max_rounds check runs.

Stops early when score >= pass_score (default 80). If all rounds stay below pass_score,
writes travel_plan_result_rev.json from the plan that achieved the highest score among checks.
"""

from __future__ import annotations

import argparse
import copy
import json
import sys
import tempfile
from pathlib import Path
from typing import Any

_ROOT = Path(__file__).resolve().parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from dotenv_compat import read_check_revise_max_rounds
from pipeline_plan_revise import PY, ROOT, _run, build_revise_input_payload
from planner import normalize_guide_compensation, read_guide_hourly_rate
from schemas import (
    CheckReviseStdinBundle,
    PlanCheckResultFile,
    TripRequest,
    load_revised_plan_text,
    load_travel_plan_from_json_text,
    load_travel_plan_payload,
)

CHECK_PY = ROOT / "redBlueTeamExercise" / "run_check.py"
REVISE_PY = ROOT / "revise_run.py"


def _score_from_check(check_data: PlanCheckResultFile) -> int:
    raw = check_data.score
    if raw is None:
        return 0
    try:
        return max(0, min(100, int(raw)))
    except (TypeError, ValueError):
        return 0


def _extract_plan_and_budget(raw: Any) -> tuple[list[Any], int | float | None]:
    if isinstance(raw, list):
        return raw, None
    if isinstance(raw, dict):
        result = raw.get("result")
        if isinstance(result, list):
            b = raw.get("budget")
            return result, b if isinstance(b, (int, float)) else None
    raise TypeError('Plan JSON must be an array or object with "result" array.')


def _extract_guide_fields(raw: Any) -> tuple[int, float]:
    """
    Pull workingHours/salary from a stdin plan payload. Defaults to (0, 0).
    """
    if not isinstance(raw, dict):
        return 0, 0.0
    try:
        hours = int(round(float(raw.get("workingHours", 0))))
    except (TypeError, ValueError):
        hours = 0
    try:
        salary = float(raw.get("salary", 0))
    except (TypeError, ValueError):
        salary = 0.0
    return max(0, hours), max(0.0, salary)


def run_check_revise_loop(
    user_path: Path,
    plan_path: Path,
    check_json: Path,
    revise_in: Path,
    revise_out: Path,
    *,
    pass_score: int = 80,
    max_rounds: int = 3,
) -> int:
    if not user_path.is_file():
        print(f"Missing user file: {user_path}", file=sys.stderr)
        return 2
    if not plan_path.is_file():
        print(f"Missing plan file: {plan_path}", file=sys.stderr)
        return 2
    if not CHECK_PY.is_file() or not REVISE_PY.is_file():
        print("Missing run_check.py or revise_run.py", file=sys.stderr)
        return 2

    trip_request_obj = TripRequest.model_validate_json(
        user_path.read_text(encoding="utf-8")
    )
    trip_request = trip_request_obj.model_dump(mode="json", by_alias=True)
    is_need_guide = int(trip_request_obj.is_need_guide or 0)
    guide_hourly_rate = read_guide_hourly_rate()
    plan_payload = load_travel_plan_payload(plan_path.read_text(encoding="utf-8"))
    current = plan_payload["result"]
    budget = plan_payload["budget"]
    working_hours = int(plan_payload["workingHours"] or 0)
    salary = float(plan_payload["salary"] or 0)
    if not current:
        print('travel_plan_result.json "result" must be a non-empty JSON array.', file=sys.stderr)
        return 3

    best_score = -1
    best_plan: list[Any] = copy.deepcopy(current)
    round_logs: list[dict[str, Any]] = []

    for i in range(max_rounds):
        plan_file_payload: dict[str, Any] = {"result": current}
        if budget is not None:
            plan_file_payload["budget"] = budget
        plan_file_payload = normalize_guide_compensation(
            {**plan_file_payload, "workingHours": working_hours, "salary": salary},
            is_need_guide,
            guide_hourly_rate,
        )
        plan_path.write_text(
            json.dumps(plan_file_payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(
            f"check_revise_loop: check round {i + 1}/{max_rounds}",
            file=sys.stderr,
        )
        rc = _run(
            [
                PY,
                str(CHECK_PY),
                "--plan",
                str(plan_path),
                "--request",
                str(user_path),
                "--json-out",
                str(check_json),
            ],
            suppress_stdout=True,
        )
        if rc not in (0, 1):
            print(f"run_check.py exited {rc}", file=sys.stderr)
            return rc

        if not check_json.is_file():
            print(f"Expected {check_json}", file=sys.stderr)
            return 4

        check_data = PlanCheckResultFile.model_validate_json(
            check_json.read_text(encoding="utf-8")
        )
        sc = _score_from_check(check_data)
        round_entry: dict[str, Any] = {
            "roundIndex": i + 1,
            "score": sc,
            "passed": bool(check_data.passed),
            "checkResult": check_data.model_dump(mode="json"),
            "planSnapshot": copy.deepcopy(current),
        }
        if sc > best_score:
            best_score = sc
            best_plan = copy.deepcopy(current)

        if sc >= pass_score:
            out_payload: dict[str, Any] = {"result": current}
            if budget is not None:
                out_payload["budget"] = budget
            out_payload = normalize_guide_compensation(
                {**out_payload, "workingHours": working_hours, "salary": salary},
                is_need_guide,
                guide_hourly_rate,
            )
            round_logs.append(round_entry)
            out_payload["bestScore"] = best_score
            out_payload["roundLogs"] = round_logs
            out_txt = json.dumps(out_payload, ensure_ascii=False, indent=2) + "\n"
            revise_out.write_text(out_txt, encoding="utf-8")
            print(
                f"check_revise_loop: pass (score={sc} ≥ {pass_score}), wrote {revise_out}",
                file=sys.stderr,
            )
            sys.stdout.write(out_txt)
            sys.stdout.flush()
            return 0

        if i == max_rounds - 1:
            break

        history_for_revise = copy.deepcopy(round_logs)
        history_for_revise.append(copy.deepcopy(round_entry))
        payload = build_revise_input_payload(
            current,
            trip_request,
            check_data.model_dump(mode="json"),
            revise_in,
            history_entries=history_for_revise,
        )
        prior_feedback = ""
        prior_research = ""
        if revise_in.is_file():
            try:
                old_payload = json.loads(revise_in.read_text(encoding="utf-8"))
                if isinstance(old_payload.get("feedback"), str):
                    prior_feedback = old_payload["feedback"]
                if isinstance(old_payload.get("research_summary"), str):
                    prior_research = old_payload["research_summary"]
            except (json.JSONDecodeError, OSError):
                pass
        round_entry["priorFeedback"] = prior_feedback
        round_entry["priorResearchSummary"] = prior_research
        round_entry["feedbackAccumulated"] = payload.get("feedback", "")
        revise_in.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"check_revise_loop: revise_run → {revise_out}", file=sys.stderr)
        rc = _run([PY, str(REVISE_PY)], stdin_path=revise_in, stdout_path=revise_out)
        if rc != 0:
            print(f"revise_run.py exited {rc}", file=sys.stderr)
            return rc
        current, _ = load_revised_plan_text(revise_out.read_text(encoding="utf-8"))
        round_entry["revisedPlanSnapshot"] = copy.deepcopy(current)
        round_logs.append(round_entry)

    out_payload = {"result": best_plan}
    if budget is not None:
        out_payload["budget"] = budget
    out_payload = normalize_guide_compensation(
        {**out_payload, "workingHours": working_hours, "salary": salary},
        is_need_guide,
        guide_hourly_rate,
    )
    out_payload["bestScore"] = best_score
    out_payload["roundLogs"] = round_logs
    out_txt = json.dumps(out_payload, ensure_ascii=False, indent=2) + "\n"
    revise_out.write_text(out_txt, encoding="utf-8")
    print(
        f"check_revise_loop: no round reached {pass_score}; best score was {best_score}, "
        f"wrote that plan to {revise_out}",
        file=sys.stderr,
    )
    sys.stdout.write(out_txt)
    sys.stdout.flush()
    return 0


def main() -> None:
    _env_default_rounds = read_check_revise_max_rounds()
    ap = argparse.ArgumentParser(
        description="run_check + revise_run loop (max rounds from .env or CLI, default 3)",
    )
    ap.add_argument(
        "--stdin",
        action="store_true",
        help='Read one JSON object from stdin: {"trip_request": {...}, "plan": [...]}; print final plan JSON to stdout.',
    )
    ap.add_argument("--user", type=Path, default=ROOT / "user_trip_request.json")
    ap.add_argument("--plan", type=Path, default=ROOT / "travel_plan_result.json")
    ap.add_argument(
        "--check-json",
        type=Path,
        default=ROOT / "redBlueTeamExercise" / "plan_check_result.json",
    )
    ap.add_argument("--revise-in", type=Path, default=ROOT / "revise_input.json")
    ap.add_argument("--revise-out", type=Path, default=ROOT / "travel_plan_result_rev.json")
    ap.add_argument("--pass-score", type=int, default=80, help="Stop when score >= this (0-100)")
    ap.add_argument(
        "--max-rounds",
        type=int,
        default=_env_default_rounds,
        help=(
            "Maximum run_check invocations (1–10); default from "
            "ITINERARY_AI_CHECK_REVISE_MAX_ROUNDS in itineraryAI/.env if set, else 3"
        ),
    )
    args = ap.parse_args()

    if args.stdin:
        raw = sys.stdin.read()
        if not raw.strip():
            print("Expected JSON on stdin with trip_request and plan keys.", file=sys.stderr)
            sys.exit(2)
        try:
            bundle = CheckReviseStdinBundle.model_validate_json(raw)
        except Exception as e:
            print(f"Invalid stdin JSON: {e}", file=sys.stderr)
            sys.exit(2)
        trip_request = bundle.trip_request.model_dump(mode="json", by_alias=True)
        plan = bundle.plan
        budget = bundle.budget
        try:
            plan_arr, extracted_budget = _extract_plan_and_budget(plan)
        except TypeError as e:
            print(str(e), file=sys.stderr)
            sys.exit(2)
        if not plan_arr:
            print('Missing or invalid non-empty "plan/result" array.', file=sys.stderr)
            sys.exit(2)
        if extracted_budget is not None:
            budget = extracted_budget
        bundle_hours, bundle_salary = _extract_guide_fields(plan)
        with tempfile.TemporaryDirectory() as td:
            tdp = Path(td)
            user_p = tdp / "user_trip_request.json"
            plan_p = tdp / "travel_plan_result.json"
            check_p = tdp / "plan_check_result.json"
            rev_in = tdp / "revise_input.json"
            rev_out = tdp / "travel_plan_result_rev.json"
            user_p.write_text(
                json.dumps(trip_request, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            plan_payload: dict[str, Any] = {"result": plan_arr}
            if isinstance(budget, (int, float)):
                plan_payload["budget"] = budget
            plan_payload["workingHours"] = bundle_hours
            plan_payload["salary"] = bundle_salary
            plan_p.write_text(json.dumps(plan_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            rc = run_check_revise_loop(
                user_p,
                plan_p,
                check_p,
                rev_in,
                rev_out,
                pass_score=args.pass_score,
                max_rounds=max(1, min(10, args.max_rounds)),
            )
        sys.exit(rc)

    rc = run_check_revise_loop(
        args.user,
        args.plan,
        args.check_json,
        args.revise_in,
        args.revise_out,
        pass_score=args.pass_score,
        max_rounds=max(1, min(10, args.max_rounds)),
    )
    sys.exit(rc)


if __name__ == "__main__":
    main()
