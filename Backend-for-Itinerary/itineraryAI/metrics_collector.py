"""
Per-task Maps API + Gemini-retry counter for the Node-side hourly metrics
aggregator.

`run.py` accepts `--metrics-out FILE` and writes the snapshot below at exit;
the parent Node process then `$inc`s those counters into the current UTC
hour's bucket via services/metricsRecorder.js::mergeMapsSummary.

Snapshot shape:
```
{
  "googleMaps": {
    "geocode":        { "count", "ok", "fail", "capExceeded", "totalMs" },
    "nearby":         { ... },
    "placeDetails":   { ... },
    "distanceMatrix": { ... }
  },
  "retries": { "gemini5xx": N }
}
```

Importantly: the collector is process-local. Each `run.py` child has its own
counters, and the parent merges them — this avoids needing a Mongo
connection from Python.
"""

from __future__ import annotations

import json
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

_API_KEYS = ("geocode", "nearby", "placeDetails", "distanceMatrix")


def _zero_api() -> dict[str, int]:
    return {"count": 0, "ok": 0, "fail": 0, "capExceeded": 0, "totalMs": 0}


_metrics: dict[str, dict[str, int] | dict[str, dict[str, int]]] = {
    "googleMaps": {k: _zero_api() for k in _API_KEYS},
    "retries": {"gemini5xx": 0},
}


@contextmanager
def time_maps_call(api_key: str) -> Iterator[dict[str, bool]]:
    """
    Context manager that records timing + success for one Maps API call.

    Usage:
        with time_maps_call("geocode") as ctx:
            res = maps.geocode_new_zealand(...)
            ctx["ok"] = bool(res.get("ok"))   # explicit success flag
            # ctx["capExceeded"] = True       # set when MapsBudgetExceeded

    The wrapper looks at `ctx["ok"]` and `ctx["capExceeded"]` after the block
    exits to update the per-API counters atomically (single-threaded child
    process — no lock needed).
    """
    if api_key not in _API_KEYS:
        raise ValueError(f"unknown api_key {api_key!r}")
    ctx: dict[str, bool] = {"ok": False, "capExceeded": False}
    t0 = time.monotonic()
    try:
        yield ctx
    finally:
        ms = int((time.monotonic() - t0) * 1000)
        bucket = _metrics["googleMaps"][api_key]  # type: ignore[index]
        bucket["count"] += 1
        bucket["totalMs"] += ms
        if ctx.get("ok"):
            bucket["ok"] += 1
        else:
            bucket["fail"] += 1
        if ctx.get("capExceeded"):
            bucket["capExceeded"] += 1


def record_gemini_5xx_retry() -> None:
    _metrics["retries"]["gemini5xx"] += 1  # type: ignore[index]


def snapshot() -> dict:
    """Return a deep-ish copy of the current counters."""
    return {
        "googleMaps": {
            k: dict(_metrics["googleMaps"][k])  # type: ignore[index]
            for k in _API_KEYS
        },
        "retries": dict(_metrics["retries"]),  # type: ignore[arg-type]
    }


def write_snapshot_to(path: Path | str | None) -> None:
    """Write the current snapshot to `path` as JSON. No-op when path is None."""
    if not path:
        return
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(snapshot(), ensure_ascii=False, indent=2), encoding="utf-8")
