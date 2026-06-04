#!/usr/bin/env python3
"""
Orchestration: run.py (plan only) → check_revise_loop (up to 3× run_check + revise).

Steps:
1) run.py < user_trip_request.json (writes travel_plan_result.json)
2) check_revise_loop.py — run_check + revise_run up to 3 times; stop at score≥80 else keep best score plan
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from dotenv_compat import read_check_revise_max_rounds
from schemas import PlanCheckResultFile, load_travel_plan_from_json_text

ROOT = Path(__file__).resolve().parent
PY = sys.executable

DEFAULT_USER = ROOT / "user_trip_request.json"
DEFAULT_PLAN = ROOT / "travel_plan_result.json"
DEFAULT_CHECK = ROOT / "redBlueTeamExercise" / "plan_check_result.json"
DEFAULT_REVISE_IN = ROOT / "revise_input.json"
DEFAULT_REVISE_OUT = ROOT / "travel_plan_result_rev.json"


def build_revise_input_payload(
    plan_data: list[Any],
    trip_request: dict[str, Any],
    check_data: dict[str, Any],
    revise_in: Path,
    history_entries: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Merge check JSON + optional prior revise_input into the payload revise_run expects."""
    check_text = json.dumps(check_data, ensure_ascii=False, indent=2)
    prior_feedback = ""
    prior_research = ""
    if revise_in.exists():
        try:
            old = json.loads(revise_in.read_text(encoding="utf-8"))
            if isinstance(old.get("feedback"), str):
                prior_feedback = old["feedback"].strip()
            if isinstance(old.get("research_summary"), str):
                prior_research = old["research_summary"].strip()
        except (json.JSONDecodeError, OSError):
            pass

    feedback_parts = [
        "Red-blue team exercise result (JSON):\n" + check_text,
    ]
    if prior_feedback:
        feedback_parts.append(
            "Additional notes (from previous revise_input.json):\n" + prior_feedback
        )
    if history_entries:
        history_text = json.dumps(history_entries, ensure_ascii=False, indent=2)
        feedback_parts.append("Full round history so far (JSON):\n" + history_text)
    feedback_parts.append(
        "Instructions: If passed is false, revise the itinerary to fix every issue described in reason "
        "while respecting user_trip_request and demo-style rules (daily first-event preparation, "
        "four core types across the trip; nested activity children when reasonable). If passed is true, keep the plan "
        "unless small edits improve consistency."
    )
    feedback = "\n\n".join(feedback_parts)
    return {
        "trip_request": trip_request,
        "current_plan": plan_data,
        "feedback": feedback,
        "research_summary": prior_research,
    }


def _run(
    cmd: list[str],
    *,
    stdin_path: Path | None = None,
    stdout_path: Path | None = None,
    suppress_stdout: bool = False,
) -> int:
    """Run subprocess. If stdout_path is set, child stdout goes there; elif suppress_stdout, discard;
    else inherit (so nested run_check JSON must not pollute a parent that only wants final plan on stdout).
    """
    stdin = open(stdin_path, encoding="utf-8") if stdin_path else None
    stdout_fh = None
    if stdout_path is not None:
        stdout_fh = open(stdout_path, "w", encoding="utf-8")
        stdout_arg = stdout_fh
    elif suppress_stdout:
        stdout_arg = subprocess.DEVNULL
    else:
        stdout_arg = None
    try:
        p = subprocess.run(cmd, cwd=ROOT, stdin=stdin, stdout=stdout_arg, check=False)
        return p.returncode
    finally:
        if stdin:
            stdin.close()
        if stdout_fh:
            stdout_fh.close()


def post_plan_checks_and_revise(
    plan_data: list[Any],
    trip_request: dict[str, Any],
    *,
    root: Path | None = None,
    plan_path: Path | None = None,
    request_path_for_check: Path | None = None,
    check_json: Path | None = None,
    revise_in: Path | None = None,
    revise_out: Path | None = None,
    check_py: Path | None = None,
    revise_py: Path | None = None,
    skip_revise: bool = False,
    log: bool = True,
) -> int:
    """
    After a plan exists: write travel_plan_result.json, run red-blue check, merge revise_input.json,
    optionally run revise_run.py. Returns 0 on success.

    If request_path_for_check is set and exists, it is passed to run_check as --request; otherwise a
    temp file is written from trip_request.
    """
    root = root or ROOT
    plan_path = plan_path or (root / "travel_plan_result.json")
    check_json = check_json or (root / "redBlueTeamExercise" / "plan_check_result.json")
    revise_in = revise_in or (root / "revise_input.json")
    revise_out = revise_out or (root / "travel_plan_result_rev.json")
    check_py = check_py or (root / "redBlueTeamExercise" / "run_check.py")
    revise_py = revise_py or (root / "revise_run.py")

    plan_path.write_text(
        json.dumps(plan_data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    req_path: Path
    tmp_name: str | None = None
    if request_path_for_check is not None and request_path_for_check.is_file():
        req_path = request_path_for_check
    else:
        fd, tmp_name = tempfile.mkstemp(suffix=".json", text=True)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(trip_request, f, ensure_ascii=False, indent=2)
        except Exception:
            if tmp_name:
                try:
                    os.unlink(tmp_name)
                except OSError:
                    pass
            raise
        req_path = Path(tmp_name)

    try:
        if log:
            print("redBlueTeamExercise/run_check.py → plan_check_result.json", file=sys.stderr)
        rc = _run(
            [PY, str(check_py), "--plan", str(plan_path), "--request", str(req_path)],
            suppress_stdout=True,
        )
        if rc not in (0, 1):
            return rc

        if not check_json.exists():
            print(f"Expected check output at {check_json}", file=sys.stderr)
            return 4

        check_data = PlanCheckResultFile.model_validate_json(
            check_json.read_text(encoding="utf-8")
        )
        revise_payload = build_revise_input_payload(
            plan_data, trip_request, check_data.model_dump(mode="json"), revise_in
        )
        revise_in.write_text(
            json.dumps(revise_payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        if log:
            print(f"wrote {revise_in}", file=sys.stderr)

        if skip_revise:
            return 0

        if log:
            print(f"revise_run.py → {revise_out}", file=sys.stderr)
        rc = _run([PY, str(revise_py)], stdin_path=revise_in, stdout_path=revise_out)
        if rc != 0:
            return rc
        return 0
    finally:
        if tmp_name is not None:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass


def main() -> None:
    ap = argparse.ArgumentParser(description="run.py → plan check → revise_input → revise_run.py")
    ap.add_argument("--user", type=Path, default=DEFAULT_USER)
    ap.add_argument("--plan", type=Path, default=DEFAULT_PLAN)
    ap.add_argument("--check-json", type=Path, default=DEFAULT_CHECK)
    ap.add_argument("--revise-in", type=Path, default=DEFAULT_REVISE_IN)
    ap.add_argument("--revise-out", type=Path, default=DEFAULT_REVISE_OUT)
    ap.add_argument(
        "--skip-revise",
        action="store_true",
        help="Stop after run.py (only travel_plan_result.json; no check_revise_loop).",
    )
    ap.add_argument(
        "--pass-score",
        type=int,
        default=80,
        help="Passed to check_revise_loop: stop when run_check score >= this (default 80).",
    )
    ap.add_argument(
        "--max-rounds",
        type=int,
        default=read_check_revise_max_rounds(),
        help=(
            "Passed to check_revise_loop: max run_check invocations (1–10); "
            "default from ITINERARY_AI_CHECK_REVISE_MAX_ROUNDS in itineraryAI/.env if set, else 3."
        ),
    )
    args = ap.parse_args()

    run_py = ROOT / "run.py"
    loop_py = ROOT / "check_revise_loop.py"
    check_py = ROOT / "redBlueTeamExercise" / "run_check.py"
    revise_py = ROOT / "revise_run.py"

    for p in (run_py, args.user):
        if not p.exists():
            print(f"Missing file: {p}", file=sys.stderr)
            sys.exit(2)
    if not args.skip_revise:
        for p in (loop_py, check_py, revise_py):
            if not p.exists():
                print(f"Missing file: {p}", file=sys.stderr)
                sys.exit(2)

    print("1/2 run.py → travel_plan_result.json", file=sys.stderr)
    rc = _run(
        [PY, str(run_py), "--plan-out", str(args.plan)],
        stdin_path=args.user,
    )
    if rc != 0:
        print(f"run.py exited {rc}", file=sys.stderr)
        sys.exit(rc)

    plan_data, _ = load_travel_plan_from_json_text(args.plan.read_text(encoding="utf-8"))
    if not plan_data:
        print("run.py produced an empty plan array.", file=sys.stderr)
        sys.exit(3)

    if args.skip_revise:
        print(
            "2/2 skipped check_revise_loop (--skip-revise): only travel_plan_result.json was written.",
            file=sys.stderr,
        )
        print("Done.", file=sys.stderr)
        return

    print(
        f"2/2 check_revise_loop.py (≤{args.max_rounds}× check+revise)",
        file=sys.stderr,
    )
    rc = _run(
        [
            PY,
            str(loop_py),
            "--user",
            str(args.user),
            "--plan",
            str(args.plan),
            "--check-json",
            str(args.check_json),
            "--revise-in",
            str(args.revise_in),
            "--revise-out",
            str(args.revise_out),
            "--pass-score",
            str(args.pass_score),
            "--max-rounds",
            str(args.max_rounds),
        ],
    )
    if rc != 0:
        print(f"check_revise_loop.py exited {rc}", file=sys.stderr)
        sys.exit(rc)
    print("Done.", file=sys.stderr)


if __name__ == "__main__":
    main()
