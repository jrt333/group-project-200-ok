# itineraryAI — file guide

This folder holds **Python subprocesses** invoked by the **Node planning pipeline**: validate the trip request → (optional) summaries → **Gemini + Google Maps** to produce itinerary JSON → **DeepSeek** quality checks and multi-round revision. Below is what each file / subfolder does.

---

## Root CLI entrypoints

| File | Purpose |
|------|--------|
| **`run.py`** | Main planner CLI: reads a `TripRequest` (or an envelope with `trip_request` + `session`) from stdin or `--input`, calls `planner.run_planning`, writes `travel_plan_result.json` (or `--plan-out`), prints the result JSON on stdout. Optional `--metrics-out` for a Maps/Gemini metrics snapshot. Does **not** run the check/revise loop. |
| **`check_revise_loop.py`** | Check + revise loop: repeatedly runs `redBlueTeamExercise/run_check.py` and `revise_run.py` until the score passes or max rounds; emits the revised plan JSON. |
| **`pipeline_plan_revise.py`** | High-level orchestration: chains `run.py` and `check_revise_loop` via subprocesses for a one-shot “plan → check → revise” run. |
| **`revise_run.py`** | Revision CLI: stdin is a `RevisePayload` (`trip_request`, `current_plan`, `feedback`, etc.); calls `planner.run_plan_revise`; prints revised plan JSON on stdout. |

---

## Core library modules (imported by the CLIs above)

| File | Purpose |
|------|--------|
| **`planner.py`** | **Gemini** chat, **Maps** tools, parse/validate model output; `run_planning` (first pass) and `run_plan_revise` (revision), guide hours/fee normalization, etc. |
| **`schemas.py`** | **Pydantic** models: `TripRequest`, day/event shapes, `TravelPlanResultPayload`, `RevisePayload`, AI JSON for checks/summaries; NZ→UTC time normalization; helpers to parse stdin envelopes. |
| **`config.py`** | Builds `Settings` from env (Gemini/Maps keys, model name, API caps, timeouts, retries); loads `itineraryAI/.env` via `dotenv_compat` at import. |
| **`maps_client.py`** | **Google Maps** HTTP: Geocoding, Places (nearby / details / photo URLs), Distance Matrix; enforces per-run budgets via `MapsBudget` (`MapsBudgetExceeded` on cap). |
| **`plan_validation.py`** | Deterministic checks on **generated** plan JSON (theme, departure timing, photo URL shape, respect for `endTime`, etc.); used by `planner` before accepting output. |
| **`trip_log.py`** | Structured **logging** (user input summary, Gemini/Maps usage, optional full prompt/response to disk); harness env vars add labels to log records. |
| **`metrics_collector.py`** | In-process counters for Maps calls (count/latency/fail/cap) and Gemini 5xx retries; `run.py --metrics-out` writes JSON for Node `metricsRecorder` to merge. |
| **`dotenv_compat.py`** | Loads `itineraryAI/.env` when `python-dotenv` is available; helpers such as `read_check_revise_max_rounds()`. |

---

## `userInputValidation/` — trip request feasibility (DeepSeek)

| File | Purpose |
|------|--------|
| **`run_validate.py`** | CLI: trip JSON on stdin → `validator.validate_trip_request_input` → writes `validation_result.json` and prints validation JSON on stdout (`valid`, `reason`, `contextSummary`, `preferenceSummary`, etc.). |
| **`validator.py`** | Calls **DeepSeek** (OpenAI-compatible API) to sanity-check the request; structured JSON for Node to gate before `run.py`. |
| **`models.py`** | Re-exports `schemas.UserInputAiJson` for backward-compatible imports. |
| **`__init__.py`** | Package marker. |

---

## `contextSummary/` — trip context summary (LLM)

| File | Purpose |
|------|--------|
| **`run_context_summary.py`** | CLI: stdin trip JSON → stdout `{"contextSummary": "...", "error": ...}`; compresses the current request for session/downstream prompts. |
| **`__init__.py`** | Package marker. |

---

## `preferenceSummary/` — preference summary (LLM)

| File | Purpose |
|------|--------|
| **`run_preference_summary.py`** | CLI: stdin trip JSON → stdout structured preference JSON (likes, constraints, etc.) for planning session hints. |

---

## `redBlueTeamExercise/` — plan QA “red team” (DeepSeek)

| File | Purpose |
|------|--------|
| **`run_check.py`** | CLI: reads `travel_plan_result.json`, `user_trip_request.json`, `demoJson.json` (paths configurable), calls `plan_checker.review_travel_plan`, writes **`plan_check_result.json`** (score, pass/fail, reasons). |
| **`plan_checker.py`** | DeepSeek call: scores and critiques the plan against **user request + demo contract + candidate plan**. |
| **`plan_check_result.json`** | Default output from `run_check` (example or last run; you may gitignore if desired). |
| **`__init__.py`** | Package marker. |

---

## Config, dependencies, sample data

| File | Purpose |
|------|--------|
| **`requirements.txt`** | Runtime deps (Gemini SDK, httpx, pydantic, …). |
| **`requirements-dev.txt`** | Extra dev/test deps. |
| **`.env.example`** | Env template (API keys, model, Maps caps, …); copy to **`itineraryAI/.env`** for local runs. |
| **`.gitignore`** | Ignores `.env`, venvs, caches, generated artifacts, etc. |
| **`demoJson.json`** | **QA reference shape**: field hierarchy and demo rules (not literal copy-paste text); `run_check` uses it to judge structure. |

---

## Tests and harness

| Path | Purpose |
|------|--------|
| **`tests/`** | `pytest`: TripRequest fixtures, validation behavior, etc. |
| **`tests/conftest.py`** | Shared test fixtures. |
| **`tests/fixtures/*.json`** | Minimal valid / invalid trip JSON samples. |
| **`harness_stub_ok.py`** | For Node harness: read stdin, print fixed JSON, exit 0. |
| **`harness_stub_sleep.py`** | For timeout tests: infinite sleep loop until SIGTERM/SIGKILL. |

---

## Typical call order (aligned with Node)

1. **`userInputValidation/run_validate.py`** (optional gate)  
2. **`contextSummary/run_context_summary.py`** / **`preferenceSummary/run_preference_summary.py`** (session summaries)  
3. **`run.py`** → first `travel_plan_result.json`  
4. **`check_revise_loop.py`** → internally **`run_check.py`** + **`revise_run.py`** in a loop  
5. Node persists the final JSON to Mongo `Trip.itineraryJson`

For field-level and API contracts, see each file’s top docstring and **`schemas.py`**.
