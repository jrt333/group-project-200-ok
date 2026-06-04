import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { mergeMapsSummary } from "../services/metricsRecorder.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ITINERARY_AI_ROOT = join(__dirname, "../itineraryAI");

let warnedMissingVenv = false;
let loggedPythonPath = false;

function readTimeoutMs(envKey, defaultMs) {
  const v = Number(process.env[envKey]);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : defaultMs;
}

/** Small scripts: validate + context + preference summaries */
const TIMEOUT_MS_VALIDATE = readTimeoutMs(
  "ITINERARY_AI_TIMEOUT_MS_VALIDATE",
  180000
);
/** run.py (Gemini + Maps tools) */
const TIMEOUT_MS_PLAN = readTimeoutMs("ITINERARY_AI_TIMEOUT_MS_PLAN", 900000);
/** check_revise_loop.py */
const TIMEOUT_MS_CHECK_REVISE = readTimeoutMs(
  "ITINERARY_AI_TIMEOUT_MS_CHECK_REVISE",
  600000
);

/** run_check invocations in check_revise_loop (1–10), from itineraryAI/.env */
function readCheckReviseMaxRounds() {
  const v = Number(process.env.ITINERARY_AI_CHECK_REVISE_MAX_ROUNDS);
  if (!Number.isFinite(v)) return 3;
  return Math.max(1, Math.min(10, Math.floor(v)));
}

/**
 * Prefer itineraryAI/.venv when present (has requirements.txt deps; PEP 668–safe),
 * then PYTHON_PATH, then python3.
 */
function resolvePythonExecutable() {
  const win = process.platform === "win32";
  const venvCandidates = win
    ? [
        join(ITINERARY_AI_ROOT, ".venv", "Scripts", "python.exe"),
        join(ITINERARY_AI_ROOT, ".venv", "Scripts", "python3.exe"),
      ]
    : [
        join(ITINERARY_AI_ROOT, ".venv", "bin", "python3"),
        join(ITINERARY_AI_ROOT, ".venv", "bin", "python"),
      ];
  for (const p of venvCandidates) {
    if (existsSync(p)) {
      return p;
    }
  }
  const fromEnv = process.env.PYTHON_PATH?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  return "python3";
}

function mergeAiEnv() {
  const envPath = join(ITINERARY_AI_ROOT, ".env");
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

function logHarnessSpan(payload) {
  try {
    console.info(
      JSON.stringify({
        itineraryAiHarnessSpan: true,
        ...payload,
      })
    );
  } catch {
    /* ignore */
  }
}

function logHarnessDetail(payload) {
  try {
    console.info(
      JSON.stringify({
        itineraryAiHarnessDetail: true,
        ...payload,
      })
    );
  } catch {
    /* ignore */
  }
}

/**
 * @typedef {object} HarnessTrace
 * @property {string} [tripId]
 * @property {string} [traceId]
 * @property {string} [phase]
 */

/**
 * @param {string} scriptRelativePath - e.g. "run.py" or "userInputValidation/run_validate.py"
 * @param {string[]} scriptArgs
 * @param {string} stdinStr
 * @param {{ timeoutMs?: number, trace?: HarnessTrace }} [options]
 * @returns {Promise<{ stdout: string, stderr: string, code: number | null, signal: NodeJS.Signals | null, timedOut: boolean, durationMs: number }>}
 */
async function spawnPython(scriptRelativePath, scriptArgs, stdinStr, options = {}) {
  const { timeoutMs = 0, trace = {} } = options;
  mergeAiEnv();
  const python = resolvePythonExecutable();
  if (python === "python3" && !warnedMissingVenv) {
    warnedMissingVenv = true;
    console.warn(
      "[runItineraryAI] itineraryAI/.venv not found; using system python3 (missing google-genai/httpx etc.). " +
        "Run: npm run setup-itinerary-ai (from Backend-for-Itinerary)"
    );
  }
  if (!loggedPythonPath) {
    loggedPythonPath = true;
    console.info("[runItineraryAI] Python:", python);
  }
  const scriptPath = join(ITINERARY_AI_ROOT, scriptRelativePath);

  const harnessEnv = { ...process.env };
  const tid = trace.tripId != null ? String(trace.tripId).trim() : "";
  const traceId = trace.traceId != null ? String(trace.traceId).trim() : "";
  if (tid) {
    harnessEnv.ITINERARY_AI_TRIP_ID = tid;
  }
  if (traceId) {
    harnessEnv.ITINERARY_AI_TRACE_ID = traceId;
  }
  if (trace.phase) {
    harnessEnv.ITINERARY_AI_HARNESS_PHASE = String(trace.phase);
  }
  harnessEnv.ITINERARY_AI_HARNESS_SCRIPT = scriptRelativePath;

  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(python, [scriptPath, ...scriptArgs], {
      cwd: ITINERARY_AI_ROOT,
      env: harnessEnv,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stderr = "";
    let stdout = "";
    let timer;
    let killedByHarness = false;
    let settled = false;

    const finish = (payload) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      const durationMs = Date.now() - started;
      logHarnessSpan({
        tripId: tid || null,
        traceId: traceId || null,
        phase: trace.phase || null,
        script: scriptRelativePath,
        durationMs,
        timedOut: payload.timedOut,
        exitCode: payload.code,
        signal: payload.signal,
      });
      resolve({ ...payload, durationMs });
    };

    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.stdout?.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.on("error", (err) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      reject(err);
    });

    if (stdinStr) {
      child.stdin?.write(stdinStr, "utf8");
    }
    child.stdin?.end();

    child.on("close", (code, signal) => {
      if (settled) {
        return;
      }
      const timedOut = killedByHarness;
      let extraStderr = stderr;
      if (timedOut) {
        const msg = `[runItineraryAI] TIMEOUT after ${timeoutMs}ms (${scriptRelativePath})`;
        console.error(msg);
        extraStderr = extraStderr ? `${extraStderr}\n${msg}` : msg;
      }
      finish({
        stdout,
        stderr: extraStderr,
        code,
        signal: signal ?? null,
        timedOut,
      });
    });

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        killedByHarness = true;
        try {
          child.kill("SIGTERM");
        } catch {
          /* ignore */
        }
        setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {
            /* ignore */
          }
        }, 1000);
      }, timeoutMs);
    }
  });
}

/**
 * Low-level spawn for tests and advanced callers (timeouts + trace env).
 * @param {string} scriptRelativePath
 * @param {string[]} scriptArgs
 * @param {string} stdinStr
 * @param {{ timeoutMs?: number, trace?: HarnessTrace }} [options]
 */
export async function spawnItineraryAiPython(
  scriptRelativePath,
  scriptArgs,
  stdinStr,
  options
) {
  return spawnPython(scriptRelativePath, scriptArgs, stdinStr, options ?? {});
}

function assertSpawnOk(res, label) {
  if (res.timedOut) {
    const err = new Error(
      `${label} timed out after subprocess limit (see ITINERARY_AI_TIMEOUT_MS_* env)`
    );
    err.code = "ETIMEDOUT";
    err.stderr = res.stderr;
    throw err;
  }
  if (res.code !== 0) {
    const err = new Error(res.stderr.trim() || `${label} exited with code ${res.code}`);
    err.code = "ESPAWN";
    err.exitCode = res.code;
    throw err;
  }
}

/**
 * @param {string} stdout
 * @param {string} [context] - for logs when parse fails
 */
function parseJsonStdout(stdout, context = "Python") {
  const t = stdout.trim();
  if (!t) {
    throw new Error(`Empty stdout from ${context}`);
  }
  try {
    return JSON.parse(t);
  } catch (err) {
    const max = 2500;
    const preview =
      t.length > max
        ? `${t.slice(0, 1600)}\n… (${t.length} chars total) …\n${t.slice(-600)}`
        : t;
    console.error(`[runItineraryAI] ${context}: JSON.parse failed:`, err?.message || err);
    console.error(`[runItineraryAI] ${context} raw stdout:\n`, preview);
    throw err;
  }
}

/**
 * Accepts either:
 * - array plan
 * - { budget?: number, workingHours?: number, salary?: number, result: array }
 * Returns normalized payload object that preserves guide-compensation fields
 * (workingHours / salary) alongside the legacy budget + result.
 */
function normalizePlanPayload(raw, context) {
  if (Array.isArray(raw)) {
    return { result: raw };
  }
  if (raw && typeof raw === "object" && Array.isArray(raw.result)) {
    const payload = { result: raw.result };
    if (typeof raw.budget === "number") {
      payload.budget = raw.budget;
    }
    if (typeof raw.workingHours === "number" && Number.isFinite(raw.workingHours)) {
      payload.workingHours = raw.workingHours;
    }
    if (typeof raw.salary === "number" && Number.isFinite(raw.salary)) {
      payload.salary = raw.salary;
    }
    return payload;
  }
  throw new Error(`${context} output is not a JSON array or { result: [...] } object`);
}

/**
 * check_revise_loop output:
 * - legacy: array or { result, budget? }
 * - extended: { result, budget?, bestScore?, roundLogs? }
 */
function normalizeCheckRevisePayload(raw, context) {
  const base = normalizePlanPayload(raw, context);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return base;
  }

  const payload = { ...base };
  if (typeof raw.bestScore === "number" && Number.isFinite(raw.bestScore)) {
    payload.bestScore = raw.bestScore;
  }
  if (Array.isArray(raw.roundLogs)) {
    payload.roundLogs = raw.roundLogs;
  }
  return payload;
}

/**
 * @param {Record<string, unknown>} userRequestObject - TripRequest-shaped (no activityId)
 * @param {string} [tripId] - Mongo trip id for harness trace + logs
 * @param {string} [traceId] - cross-stage trace id
 * @returns {Promise<Record<string, unknown>>}
 */
export async function runUserInputValidation(userRequestObject, tripId, traceId) {
  const trace = { tripId: tripId ?? "", traceId: traceId ?? "", phase: "" };
  const inputJson = `${JSON.stringify(userRequestObject)}\n`;
  const spawnOpts = (phase) => ({
    timeoutMs: TIMEOUT_MS_VALIDATE,
    trace: { ...trace, phase },
  });

  const [valRes, ctxRes, prefRes] = await Promise.all([
    spawnPython(
      "userInputValidation/run_validate.py",
      ["--no-write-file"],
      inputJson,
      spawnOpts("userInputValidation")
    ),
    spawnPython(
      "contextSummary/run_context_summary.py",
      ["--no-write-file"],
      inputJson,
      spawnOpts("contextSummary")
    ),
    spawnPython(
      "preferenceSummary/run_preference_summary.py",
      ["--no-write-file"],
      inputJson,
      spawnOpts("preferenceSummary")
    ),
  ]);

  assertSpawnOk(valRes, "run_validate.py");
  assertSpawnOk(ctxRes, "contextSummary/run_context_summary.py");
  assertSpawnOk(prefRes, "preferenceSummary/run_preference_summary.py");

  const validation = parseJsonStdout(valRes.stdout, "run_validate.py");
  const ctxOut = parseJsonStdout(
    ctxRes.stdout,
    "contextSummary/run_context_summary.py"
  );
  const prefOut = parseJsonStdout(
    prefRes.stdout,
    "preferenceSummary/run_preference_summary.py"
  );

  const errParts = [ctxOut.error, prefOut.error].filter(
    (e) => e != null && String(e).trim() !== ""
  );
  const summaryError = errParts.length ? errParts.join(" | ") : null;
  logHarnessDetail({
    tripId: tripId ?? null,
    traceId: traceId ?? null,
    phase: "userInputValidation",
    valid: validation?.valid ?? null,
    score: validation?.score ?? null,
    reasonPreview: String(validation?.reason ?? "").slice(0, 240),
    contextChars: String(ctxOut?.contextSummary ?? "").length,
    preferenceChars: String(prefOut?.preferenceSummary ?? "").length,
  });

  return {
    ...validation,
    contextSummary: ctxOut.contextSummary ?? "",
    preferenceSummary: prefOut.preferenceSummary ?? "",
    preferenceLikes: Array.isArray(prefOut.likes) ? prefOut.likes : [],
    preferenceDislikes: Array.isArray(prefOut.dislikes) ? prefOut.dislikes : [],
    preferenceConstraints: Array.isArray(prefOut.constraints)
      ? prefOut.constraints
      : [],
    summaryError,
  };
}

/**
 * @param {string} tripId
 * @param {Record<string, unknown>} userRequestObject
 * @param {{ contextSummary?: string; preferenceSummary?: string; recentUserInputs?: unknown[] }} [plannerHints]
 * @param {string} [traceId]
 * @returns {Promise<{result: unknown[], budget?: number}>}
 */
export async function runItineraryPlanner(
  tripId,
  userRequestObject,
  plannerHints,
  traceId
) {
  const outputDir = join(ITINERARY_AI_ROOT, "output");
  await mkdir(outputDir, { recursive: true });
  const planOut = join(outputDir, `${tripId}_plan.json`);
  // Per-task metrics snapshot (Maps API counters + Gemini retry count). Lives
  // in the OS tmp dir so it's automatically isolated from the project tree
  // and gets cleaned by the OS even if we crash before unlink.
  const metricsOut = join(
    tmpdir(),
    `itinerary_metrics_${tripId}_${Date.now()}.json`
  );
  const envelope = {
    trip_request: userRequestObject,
    session: {
      contextSummary: plannerHints?.contextSummary ?? "",
      preferenceSummary: plannerHints?.preferenceSummary ?? "",
      recent_user_inputs: Array.isArray(plannerHints?.recentUserInputs)
        ? plannerHints.recentUserInputs
        : [],
    },
  };
  const inputJson = `${JSON.stringify(envelope)}\n`;

  let spawnRes;
  try {
    spawnRes = await spawnPython(
      "run.py",
      ["--plan-out", planOut, "--metrics-out", metricsOut],
      inputJson,
      {
        timeoutMs: TIMEOUT_MS_PLAN,
        trace: { tripId, traceId: traceId ?? "", phase: "run.py" },
      }
    );
  } finally {
    // Always try to harvest the snapshot — Python writes it in `finally` so
    // it should exist even on Gemini/Maps errors. Failures here must NEVER
    // mask the underlying planner error.
    try {
      const text = await readFile(metricsOut, "utf8");
      const summary = JSON.parse(text);
      await mergeMapsSummary(summary);
    } catch (mergeErr) {
      if (mergeErr?.code !== "ENOENT") {
        console.warn(
          "[metrics] failed to merge run.py snapshot:",
          mergeErr?.message || mergeErr
        );
      }
    }
    try {
      await unlink(metricsOut);
    } catch {
      /* file may not exist; ignore */
    }
  }
  assertSpawnOk(spawnRes, "run.py");

  const text = await readFile(planOut, "utf8");
  const parsed = JSON.parse(text);
  logHarnessDetail({
    tripId: tripId ?? null,
    traceId: traceId ?? null,
    phase: "run.py",
    budget: parsed?.budget ?? null,
    resultDays: Array.isArray(parsed?.result) ? parsed.result.length : null,
  });
  return normalizePlanPayload(parsed, "run.py");
}

/**
 * @param {Record<string, unknown>} tripRequest
 * @param {{result: unknown[], budget?: number} | unknown[]} plan
 * @param {string} [tripId] - for harness trace
 * @param {string} [traceId] - cross-stage trace id
 * @returns {Promise<{result: unknown[], budget?: number}>}
 */
export async function runCheckReviseLoop(tripRequest, plan, tripId, traceId) {
  mergeAiEnv();
  const maxRounds = readCheckReviseMaxRounds();
  const planPayload = normalizePlanPayload(plan, "runCheckReviseLoop input");
  const bundlePlan = {
    ...planPayload,
    workingHours:
      typeof planPayload.workingHours === "number" ? planPayload.workingHours : 0,
    salary: typeof planPayload.salary === "number" ? planPayload.salary : 0,
  };
  const bundle = JSON.stringify({
    trip_request: tripRequest,
    budget: planPayload.budget,
    plan: bundlePlan,
  });
  const inputJson = `${bundle}\n`;

  const res = await spawnPython(
    "check_revise_loop.py",
    ["--stdin", "--pass-score", "80", "--max-rounds", String(maxRounds)],
    inputJson,
    {
      timeoutMs: TIMEOUT_MS_CHECK_REVISE,
      trace: {
        tripId: tripId ?? "",
        traceId: traceId ?? "",
        phase: "check_revise_loop",
      },
    }
  );
  assertSpawnOk(res, "check_revise_loop.py");

  const parsed = parseJsonStdout(res.stdout, "check_revise_loop.py");
  logHarnessDetail({
    tripId: tripId ?? null,
    traceId: traceId ?? null,
    phase: "check_revise_loop",
    bestScore:
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed.bestScore ?? null
        : null,
    roundLogs:
      parsed && typeof parsed === "object" && Array.isArray(parsed.roundLogs)
        ? parsed.roundLogs.length
        : 0,
  });
  return normalizeCheckRevisePayload(parsed, "check_revise_loop.py");
}
