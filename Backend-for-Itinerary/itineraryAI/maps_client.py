"""Google Maps: Geocoding, Places (New) nearby + details + photo URL, Distance Matrix."""

from __future__ import annotations

import logging
import time
import urllib.parse
from dataclasses import dataclass, field
from typing import Any, Literal

import httpx

from config import Settings

NearbyCategory = Literal["lodging", "restaurant", "tourist_attraction"]
TravelMode = Literal["driving", "walking", "bicycling", "transit"]
_LOG = logging.getLogger("trip_planner")


class MapsBudgetExceeded(RuntimeError):
    pass


@dataclass
class MapsBudget:
    limits: Settings = field(repr=False)
    geocode: int = 0
    nearby: int = 0
    place_details: int = 0
    photo_urls: int = 0
    matrix_elements_used: int = 0

    def add_geocode(self) -> None:
        self.geocode += 1
        if self.geocode > self.limits.max_geocode_calls:
            raise MapsBudgetExceeded("geocode cap exceeded")

    def add_nearby(self) -> None:
        self.nearby += 1
        if self.nearby > self.limits.max_nearby_search_calls:
            raise MapsBudgetExceeded("nearby search cap exceeded")

    def add_place_details(self) -> None:
        self.place_details += 1
        if self.place_details > self.limits.max_place_details_calls:
            raise MapsBudgetExceeded("place details cap exceeded")

    def add_photo_url(self) -> None:
        self.photo_urls += 1
        if self.photo_urls > self.limits.max_place_photo_urls_resolved:
            raise MapsBudgetExceeded("photo URL cap exceeded")

    def add_matrix_elements(self, n: int) -> None:
        self.matrix_elements_used += n
        if self.matrix_elements_used > self.limits.max_distance_matrix_elements_total:
            raise MapsBudgetExceeded("distance matrix elements cap exceeded")


class GoogleMapsClient:
    def __init__(self, settings: Settings, budget: MapsBudget) -> None:
        self._s = settings
        self._b = budget
        self._http = httpx.Client(timeout=self._s.maps_http_timeout_seconds)

    def close(self) -> None:
        self._http.close()

    def _place_resource(self, place_id_or_name: str) -> str:
        p = place_id_or_name.strip()
        if p.startswith("places/"):
            return p
        return f"places/{p}"

    @staticmethod
    def _place_id_for_url(place_id_or_name: str) -> str:
        p = place_id_or_name.strip()
        return p[7:] if p.startswith("places/") else p

    @staticmethod
    def _is_retryable_status(code: int | None) -> bool:
        return code in (408, 429, 500, 502, 503, 504)

    def _request_with_retry(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        attempts = self._s.maps_http_max_retries + 1
        backoff_s = self._s.maps_http_retry_backoff_ms / 1000.0
        last_exc: Exception | None = None
        for i in range(attempts):
            try:
                r = self._http.request(method, url, **kwargs)
                if r.status_code >= 400 and not self._is_retryable_status(r.status_code):
                    r.raise_for_status()
                if r.status_code >= 400 and self._is_retryable_status(r.status_code):
                    raise httpx.HTTPStatusError(
                        f"Retryable Maps HTTP {r.status_code}",
                        request=r.request,
                        response=r,
                    )
                return r
            except (httpx.TimeoutException, httpx.RequestError, httpx.HTTPStatusError) as exc:
                retryable = True
                if isinstance(exc, httpx.HTTPStatusError):
                    retryable = self._is_retryable_status(
                        exc.response.status_code if exc.response is not None else None
                    )
                if not retryable or i >= attempts - 1:
                    last_exc = exc
                    break
                wait_s = backoff_s * (2**i)
                _LOG.warning(
                    "maps_request_retry method=%s url=%s attempt=%s/%s wait_s=%.2f error=%s",
                    method,
                    url,
                    i + 1,
                    attempts,
                    wait_s,
                    str(exc)[:200],
                )
                time.sleep(wait_s)
        if last_exc:
            raise last_exc
        raise RuntimeError("Maps request failed without a captured exception.")

    def geocode_new_zealand(self, address: str) -> dict[str, Any]:
        """Resolve a place name or address to coordinates, restricted to New Zealand."""
        self._b.add_geocode()
        params = {
            "address": address,
            "components": f"country:{self._s.default_country_code}",
            "region": "nz",
            "key": self._s.google_maps_api_key,
        }
        r = self._request_with_retry(
            "GET",
            "https://maps.googleapis.com/maps/api/geocode/json",
            params=params,
        )
        r.raise_for_status()
        data = r.json()
        if data.get("status") != "OK" or not data.get("results"):
            return {
                "ok": False,
                "status": data.get("status"),
                "error_message": data.get("error_message"),
            }
        loc = data["results"][0]["geometry"]["location"]
        return {
            "ok": True,
            "formatted_address": data["results"][0].get("formatted_address"),
            "latitude": loc["lat"],
            "longitude": loc["lng"],
            "place_id": data["results"][0].get("place_id"),
        }

    def nearby_search(
        self,
        latitude: float,
        longitude: float,
        category: NearbyCategory,
    ) -> dict[str, Any]:
        """Up to PLACES_NEARBY_RESULTS_PER_CATEGORY POIs near a point (NZ context via coordinates)."""
        self._b.add_nearby()
        body = {
            "includedTypes": [category],
            "maxResultCount": self._s.places_nearby_results_per_category,
            "locationRestriction": {
                "circle": {
                    "center": {"latitude": latitude, "longitude": longitude},
                    "radius": float(self._s.places_nearby_radius_meters),
                }
            },
        }
        url = "https://places.googleapis.com/v1/places:searchNearby"
        headers = {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": self._s.google_maps_api_key,
            "X-Goog-FieldMask": "places.name,places.id,places.displayName,places.formattedAddress,places.location",
        }
        r = self._request_with_retry("POST", url, headers=headers, json=body)
        r.raise_for_status()
        raw = r.json()
        out: list[dict[str, Any]] = []
        for pl in raw.get("places") or []:
            dn = pl.get("displayName") or {}
            loc = (pl.get("location") or {})
            out.append(
                {
                    "name": pl.get("name"),
                    "short_id": pl.get("id"),
                    "display_name": dn.get("text"),
                    "formatted_address": pl.get("formattedAddress"),
                    "latitude": loc.get("latitude"),
                    "longitude": loc.get("longitude"),
                }
            )
        return {"ok": True, "category": category, "results": out}

    def fetch_place_details_with_photo_url(self, place_resource_name: str) -> dict[str, Any]:
        """
        First photo as Places API (New) media URL (loads billable photo when accessed).
        place_resource_name: e.g. places/ChIJ...
        """
        self._b.add_place_details()
        pid = self._place_id_for_url(place_resource_name)
        enc = urllib.parse.quote(pid, safe="")
        url = f"https://places.googleapis.com/v1/places/{enc}"
        headers = {
            "X-Goog-Api-Key": self._s.google_maps_api_key,
            "X-Goog-FieldMask": "name,id,displayName,formattedAddress,photos",
        }
        r = self._request_with_retry("GET", url, headers=headers)
        r.raise_for_status()
        data = r.json()
        photos = data.get("photos") or []
        photo_url: str | None = None
        if photos:
            self._b.add_photo_url()
            photo_name = photos[0].get("name")
            if photo_name:
                media_url = f"https://places.googleapis.com/v1/{photo_name}/media"
                q = {
                    "maxHeightPx": self._s.places_photo_max_px,
                    "maxWidthPx": self._s.places_photo_max_px,
                    "skipHttpRedirect": "true",
                    "key": self._s.google_maps_api_key,
                }
                try:
                    media_resp = self._request_with_retry("GET", media_url, params=q)
                    media_resp.raise_for_status()
                    media_data = media_resp.json()
                    # Prefer key-free direct photoUri that clients can open directly.
                    photo_url = media_data.get("photoUri")
                except Exception:
                    # Fallback to media endpoint URL if photoUri fetch fails.
                    q.pop("skipHttpRedirect", None)
                    photo_url = f"{media_url}?{urllib.parse.urlencode(q)}"
        dn = data.get("displayName") or {}
        return {
            "ok": True,
            "name": data.get("name"),
            "display_name": dn.get("text"),
            "formatted_address": data.get("formattedAddress"),
            "photo_url": photo_url,
        }

    def distance_matrix(
        self,
        origins: list[str],
        destinations: list[str],
        mode: TravelMode,
    ) -> dict[str, Any]:
        """Distances and durations; each origin-destination pair counts as one matrix element."""
        if not origins or not destinations:
            return {"ok": False, "error": "origins and destinations required"}
        elements = len(origins) * len(destinations)
        self._b.add_matrix_elements(elements)
        params = {
            "origins": "|".join(origins),
            "destinations": "|".join(destinations),
            "mode": mode,
            "key": self._s.google_maps_api_key,
        }
        r = self._request_with_retry(
            "GET",
            "https://maps.googleapis.com/maps/api/distancematrix/json",
            params=params,
        )
        r.raise_for_status()
        data = r.json()
        if data.get("status") != "OK":
            return {
                "ok": False,
                "status": data.get("status"),
                "error_message": data.get("error_message"),
            }
        rows_out: list[dict[str, Any]] = []
        for i, row in enumerate(data.get("rows") or []):
            elems: list[dict[str, Any]] = []
            for j, el in enumerate(row.get("elements") or []):
                elems.append(
                    {
                        "origin_index": i,
                        "destination_index": j,
                        "status": el.get("status"),
                        "distance_text": (el.get("distance") or {}).get("text"),
                        "distance_meters": (el.get("distance") or {}).get("value"),
                        "duration_text": (el.get("duration") or {}).get("text"),
                        "duration_seconds": (el.get("duration") or {}).get("value"),
                    }
                )
            rows_out.append({"elements": elems})
        return {
            "ok": True,
            "origin_addresses": data.get("origin_addresses"),
            "destination_addresses": data.get("destination_addresses"),
            "rows": rows_out,
        }
