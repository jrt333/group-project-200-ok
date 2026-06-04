import MetricsBucket from "../models/MetricsBucket.js";

const MAPS_KEYS = ["geocode", "nearby", "placeDetails", "distanceMatrix"];

/** Default bucket size when `METRICS_BUCKET_MS` is unset (1 hour). */
export const DEFAULT_BUCKET_MS = 60 * 60 * 1000;

const UNIFIED_PERIOD_ENV = "METRICS_PERIOD_MS";

/**
 * When set to a positive number (ms), drives bucket size, alert-worker tick,
 * and alert cooldown together. Unset = use `METRICS_BUCKET_MS`,
 * `METRICS_INTERVAL_MS`, and `METRIC_ALERT_COOLDOWN_MS` separately.
 */
export function readUnifiedMetricsPeriodMs() {
  const raw = Number(process.env[UNIFIED_PERIOD_ENV]);
  if (Number.isFinite(raw) && raw > 0) return raw;
  return null;
}

/**
 * Read the configured bucket size in ms.
 *
 * Bucket size = the time window each `planning_metrics_buckets` document
 * aggregates over. Independent of `METRICS_INTERVAL_MS`, which controls how
 * often the alert worker evaluates the *previous* finished bucket.
 */
export function readBucketMs() {
  const unified = readUnifiedMetricsPeriodMs();
  if (unified != null) return unified;
  const raw = Number(process.env.METRICS_BUCKET_MS);
  if (Number.isFinite(raw) && raw > 0) return raw;
  return DEFAULT_BUCKET_MS;
}

/** Alert worker `setInterval` period when `METRICS_INTERVAL_MS` is unset. */
export function readMetricsWorkerIntervalMs() {
  const unified = readUnifiedMetricsPeriodMs();
  if (unified != null) return unified;
  const raw = Number(process.env.METRICS_INTERVAL_MS);
  if (Number.isFinite(raw) && raw > 0) return raw;
  return readBucketMs();
}

/** Cooldown between emails for the same bucket key (multi-instance safe). */
export function readMetricAlertCooldownMs() {
  const unified = readUnifiedMetricsPeriodMs();
  if (unified != null) return unified;
  const raw = Number(process.env.METRIC_ALERT_COOLDOWN_MS);
  if (Number.isFinite(raw) && raw > 0) return raw;
  return 600000;
}

/**
 * Floor `date.getTime()` down to the nearest bucket boundary (in ms).
 */
export function bucketStartFor(date, bucketMs) {
  return new Date(Math.floor(date.getTime() / bucketMs) * bucketMs);
}

/**
 * Returns the bucket key — a UTC ISO timestamp truncated to seconds — for
 * the bucket that `date` falls into.
 *
 * Example for a 1h bucket: "2026-05-10T17:00:00"
 * Example for a 5min bucket: "2026-05-10T17:05:00"
 */
export function bucketKeyFor(date = new Date(), bucketMs = readBucketMs()) {
  return bucketStartFor(date, bucketMs).toISOString().slice(0, 19);
}

/**
 * Returns the bucket key immediately preceding the one for `date`. The
 * worker uses this so it always evaluates a *finished* bucket.
 */
export function previousBucketKeyFor(date = new Date(), bucketMs = readBucketMs()) {
  const start = bucketStartFor(date, bucketMs).getTime() - bucketMs;
  return new Date(start).toISOString().slice(0, 19);
}

function isMetricsEnabled() {
  return String(process.env.METRICS_ENABLED ?? "true").toLowerCase() !== "false";
}

async function safeUpdate(filter, update) {
  if (!isMetricsEnabled()) return;
  try {
    await MetricsBucket.updateOne(filter, update, { upsert: true });
  } catch (err) {
    console.warn("[metrics] write failed:", err?.message || err);
  }
}

/**
 * Record a trip whose pipeline finished successfully (state=completed).
 *
 * `fallbackToDraft` should be true when check_revise_loop fell back and the
 * draft was returned to the user.
 */
export async function recordTripCompleted({ totalMs, fallbackToDraft = false } = {}) {
  const inc = {
    tripsTotal: 1,
    completed: 1,
    samples: 1,
    totalMs: Math.max(0, Math.round(Number(totalMs) || 0)),
  };
  if (fallbackToDraft) inc.fallbackToDraft = 1;
  await safeUpdate(
    { _id: bucketKeyFor() },
    { $inc: inc, $setOnInsert: { createdAt: new Date() } }
  );
}

/**
 * Record a trip whose pipeline ended in failure (state=failed).
 *
 * Failed trips do NOT contribute to totalMs/samples — those are reserved for
 * pipelines that produced a final result (so avg-latency reflects working paths).
 */
export async function recordTripFailed({ totalMs } = {}) {
  const inc = { tripsTotal: 1, failed: 1 };
  if (typeof totalMs === "number" && totalMs > 0) {
    inc.samples = 1;
    inc.totalMs = Math.round(totalMs);
  }
  await safeUpdate(
    { _id: bucketKeyFor() },
    { $inc: inc, $setOnInsert: { createdAt: new Date() } }
  );
}

/**
 * Record a trip that was terminated by the user.
 */
export async function recordTripTerminated() {
  await safeUpdate(
    { _id: bucketKeyFor() },
    {
      $inc: { tripsTotal: 1, terminated: 1 },
      $setOnInsert: { createdAt: new Date() },
    }
  );
}

/**
 * Merge the per-task Maps summary emitted by run.py (--metrics-out FILE).
 *
 * Expected shape:
 * ```json
 * {
 *   "googleMaps": {
 *     "geocode":        { "count": N, "ok": N, "fail": N, "capExceeded": N, "totalMs": N },
 *     "nearby":         { ... },
 *     "placeDetails":   { ... },
 *     "distanceMatrix": { ... }
 *   },
 *   "retries": { "gemini5xx": N }
 * }
 * ```
 *
 * `tasksUsing.<api>` is incremented by 1 per task that issued at least one
 * call to that API, providing a denominator for "average calls per task".
 */
export async function mergeMapsSummary(summary) {
  if (!summary || typeof summary !== "object") return;
  const inc = {};
  const maps = summary.googleMaps || {};
  for (const key of MAPS_KEYS) {
    const m = maps[key];
    if (!m || typeof m !== "object") continue;
    const count = Number(m.count) || 0;
    if (count <= 0) continue;
    inc[`googleMaps.${key}.count`] = count;
    inc[`googleMaps.${key}.ok`] = Number(m.ok) || 0;
    inc[`googleMaps.${key}.fail`] = Number(m.fail) || 0;
    inc[`googleMaps.${key}.capExceeded`] = Number(m.capExceeded) || 0;
    inc[`googleMaps.${key}.totalMs`] = Math.max(0, Math.round(Number(m.totalMs) || 0));
    inc[`googleMaps.${key}.tasksUsing`] = 1;
  }
  const gemini5xx = Number(summary?.retries?.gemini5xx) || 0;
  if (gemini5xx > 0) inc["retries.gemini5xx"] = gemini5xx;

  if (Object.keys(inc).length === 0) return;
  await safeUpdate(
    { _id: bucketKeyFor() },
    { $inc: inc, $setOnInsert: { createdAt: new Date() } }
  );
}

/**
 * Read an aggregated bucket. Returns null if the bucket has no data yet.
 */
export async function getBucketMetrics(bucketKey) {
  if (!isMetricsEnabled()) return null;
  const doc = await MetricsBucket.findById(bucketKey).lean();
  return doc || null;
}
