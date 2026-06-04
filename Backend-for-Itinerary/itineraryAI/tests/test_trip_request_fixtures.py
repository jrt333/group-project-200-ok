"""Contract tests: fixture JSON ↔ Pydantic TripRequest (no live LLM / Maps)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError
from schemas import TripRequest

_FIXTURES = Path(__file__).parent / "fixtures"


def test_minimal_trip_request_fixture_roundtrip() -> None:
    raw = json.loads((_FIXTURES / "minimal_trip_request.json").read_text(encoding="utf-8"))
    m = TripRequest.model_validate(raw)
    assert m.landing_airport == "Christchurch"
    assert m.budget == 3000
    dumped = m.model_dump(mode="json", by_alias=True)
    again = TripRequest.model_validate(dumped)
    assert again.landing_airport == m.landing_airport


def test_invalid_fixture_rejected() -> None:
    raw = json.loads(
        (_FIXTURES / "invalid_trip_request_missing_end.json").read_text(encoding="utf-8")
    )
    with pytest.raises(ValidationError):
        TripRequest.model_validate(raw)
