"""Shared checks on generated travel JSON."""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from urllib.parse import unquote, urlparse
from zoneinfo import ZoneInfo

from schemas import TravelPlanJson, TripRequest

_NZ = ZoneInfo("Pacific/Auckland")

_FORBIDDEN_IN_URL = (
    "placeholder",
    "fake",
    "dummy",
    "example.com",
    "test_photo",
    "your_api_key",
)


def is_valid_places_photo_media_url(url: str) -> bool:
    """
    True only for URLs shaped like our maps_client output:
    https://places.googleapis.com/v1/places%2FChIJ...%2Fphotos%2FAw.../media?...&key=...
    Rejects model-hallucinated paths like .../v1/photos/placeholder_xxx/media
    """
    if not url or not isinstance(url, str):
        return False
    u = url.strip()
    low = u.lower()
    if "places.googleapis.com" not in low:
        return False
    for bad in _FORBIDDEN_IN_URL:
        if bad in low:
            return False
    if "key=" not in u:
        return False
    parsed = urlparse(u)
    if parsed.scheme != "https":
        return False
    path = unquote(parsed.path)
    parts = [p for p in path.split("/") if p]
    # /v1/places/<placeId>/photos/<photoRef>/media
    if len(parts) != 6:
        return False
    if parts[0] != "v1" or parts[1] != "places" or parts[3] != "photos" or parts[5] != "media":
        return False
    place_id, photo_ref = parts[2], parts[4]
    if len(place_id) < 8 or len(photo_ref) < 10:
        return False
    return True


def _parse_clock_on_nz_date(day_iso: str, clock: str) -> datetime:
    """Plan uses 12h clock on a calendar date; interpret on Pacific/Auckland."""
    s = " ".join(clock.split())
    d = date.fromisoformat(day_iso)
    for pat in ("%I:%M %p", "%I %p"):
        try:
            t = datetime.strptime(s, pat).time()
            return datetime(d.year, d.month, d.day, t.hour, t.minute, t.second, tzinfo=_NZ)
        except ValueError:
            continue
    raise ValueError(f"cannot parse time {clock!r} on {day_iso}")


def validate_tourism_respects_end_time(plan: TravelPlanJson, req: TripRequest) -> None:
    """
    Hard gate:
    - On the NZ calendar day of user endTime, tourism/discretionary items must not end after that instant.
    - If outbound departure is configured, buffer-window items after endTime are allowed
      (rest/packing/transfer only: accommodation/business/transportation).
    - When departure is not configured, no day row may appear after that calendar day.
    """
    end_utc = datetime.fromisoformat(req.end_time.replace("Z", "+00:00"))
    if end_utc.tzinfo is None:
        end_utc = end_utc.replace(tzinfo=timezone.utc)
    cutoff_nz = end_utc.astimezone(_NZ)
    end_day = req.planning_end_date
    last_day = req.planning_calendar_end_date if req.outbound_departure_configured else end_day

    for day in plan.root:
        if day.date > last_day:
            raise ValueError(
                f"Day {day.date} is after the last allowed calendar day {last_day} for this request "
                f"(tourism ends at endTime on {end_day})."
            )
        if day.date != end_day:
            continue
        for ev in day.events:
            try:
                ev_end = _parse_clock_on_nz_date(day.date, ev.endTime)
            except ValueError as e:
                raise ValueError(
                    f"Day {day.date} event sortId={ev.sortId}: invalid endTime {ev.endTime!r}"
                ) from e
            if ev_end > cutoff_nz:
                if req.outbound_departure_configured and ev.type in (
                    "accommodation",
                    "business",
                    "transportation",
                ):
                    # Allowed buffer-window events after tourism cutoff.
                    continue
                human = cutoff_nz.strftime("%Y-%m-%d %I:%M %p %Z")
                raise ValueError(
                    f"Day {day.date} event sortId={ev.sortId} ({ev.type}) ends {ev.endTime} NZ local, "
                    f"which is after user endTime ({human}, stored as {req.end_time}). "
                    "After endTime, only rest/packing/transfer events are allowed when departure is configured; "
                    "do not schedule tourism/discretionary activities."
                )


def validate_departure_airport_timing(plan: TravelPlanJson, req: TripRequest) -> None:
    """
    Hard gate: avoid unrealistically early airport waiting.
    For outbound departures, airport transfer/check-in should not be scheduled too early
    (default tolerance: >4 hours before departure is considered invalid).
    """
    if not req.outbound_departure_configured:
        return

    dep_utc = datetime.fromisoformat(req.departure_time.replace("Z", "+00:00"))
    if dep_utc.tzinfo is None:
        dep_utc = dep_utc.replace(tzinfo=timezone.utc)
    dep_nz = dep_utc.astimezone(_NZ)
    end_utc = datetime.fromisoformat(req.end_time.replace("Z", "+00:00"))
    if end_utc.tzinfo is None:
        end_utc = end_utc.replace(tzinfo=timezone.utc)
    end_nz = end_utc.astimezone(_NZ)
    dep_airport = (req.departure_airport or "").strip().lower()
    earliest_ok = dep_nz - timedelta(hours=4)

    for day in plan.root:
        for ev in day.events:
            try:
                ev_end = _parse_clock_on_nz_date(day.date, ev.endTime)
            except ValueError as e:
                raise ValueError(
                    f"Day {day.date} event sortId={ev.sortId}: invalid endTime {ev.endTime!r}"
                ) from e

            # This rule is only for outbound window; do not apply to arrival-day airport events.
            if ev_end < end_nz:
                continue

            text = " ".join(
                x for x in [ev.title, ev.description or "", ev.place or "", ev.origin or "", ev.destination or ""] if x
            ).lower()
            if "airport" not in text and dep_airport and dep_airport not in text:
                continue
            if ev.type not in ("transportation", "business"):
                continue
            if ev_end < earliest_ok:
                raise ValueError(
                    f"Airport-related event sortId={ev.sortId} on {day.date} is too early ({ev.endTime} NZ local) "
                    f"for departure at {dep_nz.strftime('%Y-%m-%d %I:%M %p %Z')}. "
                    "Do not send users to airport too early; keep overnight rest/accommodation and move airport transfer/check-in closer to departure."
                )


def validate_places_photo_nested(plan: TravelPlanJson) -> None:
    for day in plan.root:
        for ev in day.events:
            if not ev.events:
                continue
            for sub in ev.events:
                raw = (sub.imageUrl or "").strip()
                if not raw:
                    continue
                if not is_valid_places_photo_media_url(raw):
                    raise ValueError(
                        f"Nested event {sub.sortId} ({sub.type}): if imageUrl is set it must be a real "
                        f"Places Photo media URL from tools, not invented. Got: {raw[:100]}..."
                    )


_THEME_STOP = frozenset(
    {
        "trip",
        "tours",
        "tour",
        "day",
        "days",
        "visit",
        "visits",
        "the",
        "and",
        "for",
        "new",
        "zealand",
        "nz",
        "drive",
        "driving",
        "car",
        "self",
    }
)


def _plan_text_blob(plan: TravelPlanJson) -> str:
    parts: list[str] = []
    for day in plan.root:
        parts.append(day.date)
        for ev in day.events:
            parts.append(ev.title)
            parts.append(ev.description or "")
            if ev.place:
                parts.append(ev.place)
            if ev.origin:
                parts.append(ev.origin)
            if ev.destination:
                parts.append(ev.destination)
            for sub in ev.events or []:
                parts.append(sub.title)
                parts.append(sub.description or "")
    return " ".join(parts).lower()


def _mountain_theme_score(blob: str) -> int:
    score = 0
    for p in (
        "southern alps",
        "arthur's pass",
        "arthurs pass",
        "aoraki",
        "mt cook",
        "mount cook",
        "milford",
        "routeburn",
        "hooker valley",
        "tasman glacier",
        "coronet peak",
        "the remarkables",
        "remarkables",
        "treble cone",
        "craigieburn",
        "castle hill",
        "porters pass",
        "lewis pass",
        "haast pass",
        "fiordland",
        "mount aspiring",
        "westland",
        "paparoa",
        "abel tasman",
    ):
        if p in blob:
            score += 2
    for w in (
        "tramping",
        "tramp",
        "alpine",
        "summit",
        "ridge",
        "hiking",
        "trekking",
        "trailhead",
        "mountaineer",
        "chairlift",
        "gondola",
    ):
        if re.search(rf"\b{re.escape(w)}\b", blob):
            score += 1
    if re.search(r"\bmountains?\b", blob):
        score += 1
    return score


def _wine_theme_score(blob: str) -> int:
    score = 0
    for p in (
        "marlborough",
        "hawke's bay",
        "hawkes bay",
        "central otago",
        "martinborough",
        "waiheke",
        "vineyard",
        "winery",
        "wine tasting",
        "cellar door",
    ):
        if p in blob:
            score += 2
    for w in ("wine", "riesling", "pinot", "sauvignon", "chardonnay"):
        if re.search(rf"\b{re.escape(w)}\b", blob):
            score += 1
    return score


def validate_activity_theme(plan: TravelPlanJson, req: TripRequest) -> None:
    """Hard gate: activity theme string must show up in plan wording."""
    aid = (req.activity or "").strip()
    if not aid:
        return

    theme = aid.lower()
    blob = _plan_text_blob(plan)

    if any(
        x in theme
        for x in (
            "mountain",
            "alpine",
            "hike",
            "hiking",
            "tramp",
            "trek",
            "summit",
            "peak",
        )
    ):
        mscore = _mountain_theme_score(blob)
        if mscore < 3:
            raise ValueError(
                "Mandatory activity theme (mountain/outdoor) is not substantiated in the itinerary text "
                f"(mountain-indicator score {mscore}, need ≥3). "
                "Add named NZ alpine areas, passes, ranges, or day walks/tramps in titles, descriptions, or places."
            )
        return

    if any(x in theme for x in ("wine", "vineyard", "winery", "cellar")):
        wscore = _wine_theme_score(blob)
        if wscore < 3:
            raise ValueError(
                "Mandatory activity theme (wine) is not substantiated in the itinerary text "
                f"(wine-indicator score {wscore}, need ≥3). "
                "Add vineyards, wine regions, or tasting-focused venues in NZ."
            )
        return

    tokens = [t for t in re.findall(r"[a-zA-Z]{3,}", theme) if t not in _THEME_STOP]
    if not tokens:
        return
    missing = [t for t in tokens if not re.search(rf"\b{re.escape(t)}\b", blob)]
    if missing:
        raise ValueError(
            f"Mandatory activity theme {aid!r} is missing from itinerary wording "
            f"(terms not found: {', '.join(missing)}). "
            "Rewrite events so titles, descriptions, or places clearly reflect the theme."
        )
