#!/usr/bin/env python3
"""CLI: stdin = trip request JSON; writes validation_result.json in this package dir and prints JSON to stdout."""

from __future__ import annotations

import json
import sys
from pathlib import Path

_PKG_DIR = Path(__file__).resolve().parent
_ROOT = _PKG_DIR.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from pydantic import ValidationError

from dotenv_compat import load_itinerary_ai_dotenv
from schemas import TripRequest
from userInputValidation.validator import validate_trip_request_input

load_itinerary_ai_dotenv()

VALIDATION_RESULT_FILE = _PKG_DIR / "validation_result.json"


def main() -> None:
    import argparse

    ap = argparse.ArgumentParser(description="Validate trip request JSON (stdin → stdout)")
    ap.add_argument(
        "--input",
        "-i",
        type=Path,
        default=None,
        help="Read JSON from file instead of stdin.",
    )
    ap.add_argument(
        "--no-write-file",
        action="store_true",
        help="Do not write validation_result.json (stdout only; for server subprocess).",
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
        out = {
            "valid": True,
            "reason": "",
            "error": "No JSON on stdin.",
        }
    else:
        try:
            req = TripRequest.model_validate_json(raw)
            out = validate_trip_request_input(req.model_dump(mode="json", by_alias=True))
        except (json.JSONDecodeError, ValidationError, TypeError) as e:
            out = {
                "valid": True,
                "reason": "",
                "error": f"Invalid stdin JSON: {e!s}",
            }
    text = json.dumps(out, ensure_ascii=False, indent=2) + "\n"
    if not args.no_write_file:
        VALIDATION_RESULT_FILE.write_text(text, encoding="utf-8")
    sys.stdout.write(text)
    sys.stdout.flush()


if __name__ == "__main__":
    main()
