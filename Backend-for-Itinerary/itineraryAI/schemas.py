"""Pydantic models: user request and strict travel-plan JSON."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from typing import Any, Literal
from zoneinfo import ZoneInfo

from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    Field,
    RootModel,
    ValidationError,
    field_validator,
    model_validator,
)


_NZ = ZoneInfo("Pacific/Auckland")


def _utc_z(dt: datetime) -> str:
    if dt.tzinfo is None:
        raise ValueError("internal: datetime must be timezone-aware")
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _normalize_instant(raw: str, *, end_of_day: bool) -> str:
    """
    Normalize to UTC ...Z for storage.

    - YYYY-MM-DD only: that calendar day in **New Zealand local** (start or end of day).
    - Full datetime with ``Z`` or with a numeric offset (+12:00): parse as given, convert to Z.
    - Full datetime **without** timezone: treat wall time as **New Zealand local** (Pacific/Auckland), then convert to Z.
    """
    s = raw.strip()
    if len(s) == 10 and s[4] == "-" and s[7] == "-":
        d_only = date.fromisoformat(s)
        h, mi, se = (23, 59, 59) if end_of_day else (0, 0, 0)
        dt_nz = datetime(d_only.year, d_only.month, d_only.day, h, mi, se, tzinfo=_NZ)
        return _utc_z(dt_nz)
    if "T" not in s:
        return s
    if s.endswith("Z"):
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return _utc_z(dt)
    dt = datetime.fromisoformat(s)
    if dt.tzinfo is not None:
        return _utc_z(dt)
    dt_nz = dt.replace(tzinfo=_NZ)
    return _utc_z(dt_nz)


class TripRequest(BaseModel):
    """One-shot user payload (English API, camelCase in JSON)."""

    model_config = ConfigDict(populate_by_name=True)

    landing_airport: str = Field(
        min_length=1,
        validation_alias=AliasChoices("landingAirport", "landing_airport"),
        serialization_alias="landingAirport",
        description="City or airport name where the user lands (e.g. Christchurch).",
    )
    landing_time: str = Field(
        validation_alias=AliasChoices(
            "landingTime",
            "landing_time",
            "startTime",
            "start_time",
            "start_date",
            "开始时间",
        ),
        serialization_alias="landingTime",
        description=(
            "ISO-8601 landing instant. With explicit Z or ±offset: that timezone. "
            "Without timezone: interpreted as New Zealand local (Pacific/Auckland), then stored as UTC Z."
        ),
    )
    end_time: str = Field(
        validation_alias=AliasChoices("endTime", "end_time", "end_date", "结束时间"),
        serialization_alias="endTime",
        description=(
            "Last instant for tourism/sightseeing. Same NZ-local rule as landingTime when time zone is omitted."
        ),
    )
    departure_airport: str = Field(
        default="",
        validation_alias=AliasChoices("departureAirport", "departure_airport"),
        serialization_alias="departureAirport",
        description="Outbound airport/city; empty = do not plan travel-to-airport for leaving NZ.",
    )
    departure_time: str = Field(
        default="",
        validation_alias=AliasChoices("departureTime", "departure_time"),
        serialization_alias="departureTime",
        description=(
            "Outbound flight instant; empty with empty airport = skip outbound. "
            "Same NZ-local rule as landingTime when time zone is omitted."
        ),
    )
    budget: int | float = Field(
        validation_alias=AliasChoices("budget", "预算"),
        serialization_alias="budget",
    )
    activity: str | None = Field(
        default=None,
        validation_alias=AliasChoices(
            "activity",
            "activity_id",
            "travel_focus",
            "activities_hint",
            "旅游项目",
        ),
        serialization_alias="activity",
        description='Trip theme string only, e.g. "Mountain Trip".',
    )
    travellers: int = Field(
        default=2,
        ge=1,
        validation_alias=AliasChoices("travellers", "party_size", "人数"),
        serialization_alias="travellers",
    )
    travel_mode: str = Field(
        default="mixed",
        validation_alias=AliasChoices("travelMode", "travel_mode", "transport_mode", "出行方式"),
        serialization_alias="travelMode",
    )
    is_need_guide: int = Field(
        default=0,
        ge=0,
        le=1,
        validation_alias=AliasChoices("isNeedGuide", "is_need_guide", "需要导游"),
        serialization_alias="isNeedGuide",
        description="1 = the trip needs a tour guide (workingHours/salary must be > 0); 0 = no guide.",
    )
    remark: str = Field(
        default="",
        validation_alias=AliasChoices("remark", "notes", "备注"),
        serialization_alias="remark",
    )

    @model_validator(mode="before")
    @classmethod
    def _legacy_start_without_airport(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        d = dict(data)
        if "landingTime" not in d and "landing_time" not in d:
            for k in ("startTime", "start_time", "start_date", "开始时间"):
                if k in d:
                    d["landingTime"] = d[k]
                    break
        if "landingAirport" not in d and "landing_airport" not in d:
            d["landingAirport"] = "Unspecified"
        if "activityId" in d:
            raise ValueError(
                'Field "activityId" is not supported. Use only "activity": "<string theme>" '
                '(e.g. "Mountain Trip").'
            )
        return d

    @field_validator("activity", mode="before")
    @classmethod
    def _activity_optional_str(cls, v: object) -> object:
        if v is None:
            return None
        if isinstance(v, str):
            s = v.strip()
            return s if s else None
        raise ValueError('activity must be a non-empty string or omitted, e.g. "Mountain Trip"')

    @field_validator("landing_time", mode="before")
    @classmethod
    def _landing_instant(cls, v: object) -> object:
        if isinstance(v, str):
            return _normalize_instant(v, end_of_day=False)
        return v

    @field_validator("end_time", mode="before")
    @classmethod
    def _end_instant(cls, v: object) -> object:
        if isinstance(v, str):
            return _normalize_instant(v, end_of_day=True)
        return v

    @field_validator("departure_airport", mode="before")
    @classmethod
    def _departure_airport_clean(cls, v: object) -> object:
        if v is None:
            return ""
        if isinstance(v, str):
            return v.strip()
        return str(v)

    @field_validator("departure_time", mode="before")
    @classmethod
    def _departure_instant(cls, v: object) -> object:
        if v is None:
            return ""
        if isinstance(v, str) and not v.strip():
            return ""
        if isinstance(v, str):
            return _normalize_instant(v.strip(), end_of_day=True)
        return v

    @property
    def outbound_departure_configured(self) -> bool:
        return bool(self.departure_airport.strip() and self.departure_time.strip())

    @property
    def planning_start_date(self) -> str:
        """Calendar date in New Zealand (wall date of landing instant)."""
        s = self.landing_time.replace("Z", "+00:00")
        return datetime.fromisoformat(s).astimezone(_NZ).date().isoformat()

    @property
    def planning_end_date(self) -> str:
        s = self.end_time.replace("Z", "+00:00")
        return datetime.fromisoformat(s).astimezone(_NZ).date().isoformat()

    @property
    def planning_departure_date(self) -> str | None:
        if not self.outbound_departure_configured:
            return None
        s = self.departure_time.replace("Z", "+00:00")
        return datetime.fromisoformat(s).astimezone(_NZ).date().isoformat()

    @property
    def planning_calendar_end_date(self) -> str:
        """Last calendar day that may need a day row (tourism buffer or departure day)."""
        end_d = self.planning_end_date
        dep_d = self.planning_departure_date
        if dep_d is None:
            return end_d
        return max(end_d, dep_d)

    def schedule_constraint_blurb(self) -> str:
        lines = [
            "User-entered times without a timezone were interpreted as New Zealand local (Pacific/Auckland) "
            f"and appear below as UTC (Z). Plan event times on the 12-hour clock in New Zealand local time. "
            f"endTime ({self.end_time} UTC instant) is the cutoff for tourism, sightseeing, and discretionary excursions.",
        ]
        if self.outbound_departure_configured:
            lines.append(
                f"From endTime until departureTime ({self.departure_time}), do not schedule tourism; only rest, "
                f"packing, and surface travel to departureAirport ({self.departure_airport}) for the outbound leg."
            )
        else:
            lines.append(
                "departureAirport and departureTime are empty: do not add outbound airport transfer, "
                "flight check-in, or airside departure procedures."
            )
        return " ".join(lines)

    def activity_priority_banner(self) -> str:
        """Short block to prepend to model prompts. Empty when no activity theme."""
        s = (self.activity or "").strip()
        if not s:
            return ""
        return (
            "=== HIGHEST PRIORITY (mandatory — satisfy before all stylistic demo habits) ===\n"
            f'User activity theme: "{s}"\n'
            "Reflect this theme clearly across the trip (e.g. mountain days, alpine driving). It is acceptable to "
            "mix in light city or recovery days if pacing is sensible — not every calendar day must repeat the theme.\n"
            "=== end mandatory theme ===\n"
        )

    def dump_for_prompt(self) -> dict[str, Any]:
        """CamelCase JSON-friendly dict for Gemini (excludes derived properties)."""
        return self.model_dump(mode="json", by_alias=True, exclude_none=True)


class ActivityNestedEvent(BaseModel):
    sortId: float
    title: str
    description: str = ""
    imageUrl: str | None = None
    type: Literal["photo", "activity"]

    @field_validator("imageUrl", mode="before")
    @classmethod
    def blank_image_url_to_none(cls, v: object) -> object:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class DayEvent(BaseModel):
    sortId: float
    title: str
    type: Literal["transportation", "meal", "accommodation", "activity", "business"]
    startTime: str
    endTime: str
    preparation: str | None = None
    origin: str | None = None
    destination: str | None = None
    place: str | None = None
    description: str | None = None
    recommendedDishes: list[str] | None = None
    events: list[ActivityNestedEvent] | None = None


class DayPlan(BaseModel):
    date: str
    events: list[DayEvent]

    @field_validator("date", mode="before")
    @classmethod
    def normalize_day_date(cls, v: object) -> object:
        """
        Accept ISO day strings and common English month spellings from model output.
        Always normalize to YYYY-MM-DD so downstream comparisons are chronologically correct.
        """
        if not isinstance(v, str):
            return v
        s = v.strip()
        if not s:
            return s
        try:
            return date.fromisoformat(s).isoformat()
        except ValueError:
            pass
        for pat in ("%B %d, %Y", "%b %d, %Y", "%B %d %Y", "%b %d %Y"):
            try:
                return datetime.strptime(s, pat).date().isoformat()
            except ValueError:
                continue
        raise ValueError(
            f'Day "date" must be an ISO calendar date (YYYY-MM-DD), got {v!r}'
        )

    @model_validator(mode="after")
    def first_event_must_have_preparation(self) -> DayPlan:
        if not self.events:
            raise ValueError(f"Day {self.date}: \"events\" must be non-empty")
        p = self.events[0].preparation
        if p is None or not str(p).strip():
            raise ValueError(
                f"Day {self.date}: the FIRST item in \"events\" must include a non-empty "
                f"\"preparation\" string (demo contract), sortId={self.events[0].sortId}."
            )
        return self


class TravelPlanJson(RootModel[list[DayPlan]]):
    """Top-level JSON array matching your API contract."""

    root: list[DayPlan]


class TravelPlanResultPayload(BaseModel):
    """API-facing payload: put budget inside result payload."""

    budget: int | float = Field(description="Model-estimated total trip budget in NZD.")
    # NOTE: Do not use Pydantic ``ge=0`` here. This model is also handed to
    # ``google-genai`` as a structured-output ``response_schema``; when Pydantic
    # emits ``minimum`` for a ``int | float`` union, ``types.Schema`` rejects it
    # ("Extra inputs are not permitted"). Negative values are clamped to 0
    # downstream by ``normalize_guide_compensation`` and ``applyGuideCompensation``.
    workingHours: int = Field(
        default=0,
        description=(
            "Estimated tour-guide working hours across the whole trip. "
            "Must be 0 when isNeedGuide=0; must be > 0 when isNeedGuide=1."
        ),
    )
    salary: int | float = Field(
        default=0,
        description=(
            "Tour-guide salary in NZD. Must equal workingHours * GUIDE_HOURLY_RATE "
            "when isNeedGuide=1; must be 0 when isNeedGuide=0."
        ),
    )
    result: list[DayPlan]


class RevisePayload(BaseModel):
    """stdin JSON for revise_run.py: anchor every revision to the original trip_request."""

    trip_request: TripRequest
    current_plan: list[Any]
    feedback: str = Field(min_length=1)
    research_summary: str = ""

    @model_validator(mode="after")
    def current_plan_valid(self) -> RevisePayload:
        TravelPlanJson.model_validate(self.current_plan)
        return self


# --- AI model JSON (DeepSeek / Gemini text) — strict Pydantic after extraction ---


def parse_ai_json_text(text: str, model: type[BaseModel]) -> BaseModel:
    """
    Strip optional ```json fences, then model_validate_json (strict shape, extra keys rejected).
    Raises ValueError on empty content or ValidationError-wrapped failures.
    """
    s = (text or "").strip()
    if not s:
        raise ValueError("empty model content")
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", s, flags=re.IGNORECASE)
    if fence:
        s = fence.group(1).strip()
    try:
        return model.model_validate_json(s)
    except ValidationError as e:
        raise ValueError(str(e)) from e


class UserInputAiJson(BaseModel):
    """DeepSeek response for userInputValidation (json_object)."""

    model_config = ConfigDict(extra="forbid")

    valid: bool
    reason: str = ""

    @model_validator(mode="before")
    @classmethod
    def _reasons_alias(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        d = dict(data)
        if "reason" not in d and "reasons" in d:
            rs = d.get("reasons")
            if isinstance(rs, list):
                d["reason"] = " ".join(str(x).strip() for x in rs if str(x).strip())
            elif rs is not None:
                d["reason"] = str(rs).strip()
            d.pop("reasons", None)
        return d


class ContextSummaryAiJson(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contextSummary: str = Field(default="", max_length=1200)


class PreferenceSummaryAiJson(BaseModel):
    model_config = ConfigDict(extra="forbid")

    preferenceSummary: str = Field(default="", max_length=1200)
    likes: list[str] = Field(default_factory=list, max_length=20)
    dislikes: list[str] = Field(default_factory=list, max_length=20)
    constraints: list[str] = Field(default_factory=list, max_length=20)


class PlanReviewAiJson(BaseModel):
    """DeepSeek response for redBlueTeamExercise plan_checker."""

    model_config = ConfigDict(extra="forbid")

    reason: str = ""
    score: int | None = Field(default=None, ge=0, le=100)
    passed: bool = Field(validation_alias=AliasChoices("pass", "passed"))

    @field_validator("score", mode="before")
    @classmethod
    def _coerce_score(cls, v: object) -> object:
        if v is None or v == "":
            return None
        if isinstance(v, bool):
            return None
        if isinstance(v, (int, float)):
            return int(round(float(v)))
        if isinstance(v, str):
            t = v.strip()
            if not t:
                return None
            return int(round(float(t)))
        return v


class PlanCheckResultFile(BaseModel):
    """Emitted by redBlueTeamExercise/run_check.py into plan_check_result.json."""

    model_config = ConfigDict(extra="forbid")

    passed: bool
    score: int | None = Field(default=None, ge=0, le=100)
    reason: str = ""
    error: str | None = None


class PlannerSessionBlock(BaseModel):
    """Optional session block on run.py stdin envelope."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    context_summary: str = Field(
        default="",
        validation_alias="contextSummary",
        serialization_alias="contextSummary",
    )
    preference_summary: str = Field(
        default="",
        validation_alias="preferenceSummary",
        serialization_alias="preferenceSummary",
    )
    recent_user_inputs: list[Any] = Field(
        default_factory=list,
        validation_alias="recentUserInputs",
        serialization_alias="recentUserInputs",
    )


class PlannerStdinEnvelope(BaseModel):
    """run.py stdin: { trip_request, session? }."""

    model_config = ConfigDict(extra="forbid")

    trip_request: TripRequest
    session: PlannerSessionBlock = Field(default_factory=PlannerSessionBlock)


class CheckReviseStdinBundle(BaseModel):
    """check_revise_loop.py --stdin bundle."""

    model_config = ConfigDict(extra="forbid")

    trip_request: TripRequest
    plan: list[Any] | dict[str, Any]
    budget: int | float | None = None


def load_travel_plan_payload(text: str) -> dict[str, Any]:
    """
    Parse run.py / check_revise_loop.py output into a normalized dict
    {result, budget, workingHours, salary}.

    Accepts either ``{"budget", "workingHours"?, "salary"?, "result": [...]}``
    or a bare top-level day array (legacy). Missing workingHours/salary
    default to 0; missing budget stays as None for the caller to decide.
    """
    t = (text or "").strip()
    try:
        payload = TravelPlanResultPayload.model_validate_json(t)
        rows = [d.model_dump(mode="json", exclude_none=True) for d in payload.result]
        return {
            "result": rows,
            "budget": payload.budget,
            "workingHours": int(payload.workingHours or 0),
            "salary": float(payload.salary or 0),
        }
    except ValidationError:
        pass
    arr = TravelPlanJson.model_validate_json(t)
    rows = [d.model_dump(mode="json", exclude_none=True) for d in arr.root]
    return {"result": rows, "budget": None, "workingHours": 0, "salary": 0}


def load_travel_plan_from_json_text(text: str) -> tuple[list[dict[str, Any]], int | float | None]:
    """
    Backwards-compatible 2-tuple variant kept for legacy callers that only
    care about ``(result_rows, budget)``. New code should prefer
    :func:`load_travel_plan_payload` to also receive workingHours/salary.
    """
    payload = load_travel_plan_payload(text)
    return payload["result"], payload["budget"]


def load_revised_plan_text(text: str) -> tuple[list[dict[str, Any]], int | float | None]:
    """revise_run.py stdout: bare day array or {budget, result}."""
    return load_travel_plan_from_json_text(text)
