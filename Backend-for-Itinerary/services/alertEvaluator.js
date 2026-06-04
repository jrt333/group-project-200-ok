import os from "node:os";
import MetricAlert from "../models/MetricAlert.js";
import {
  getBucketMetrics,
  previousBucketKeyFor,
  readBucketMs,
  readMetricAlertCooldownMs,
} from "./metricsRecorder.js";
import { sendAlertEmail } from "./mailer.js";

/**
 * Test seam: indirection layer so unit tests can swap these out without
 * relying on ESM namespace mutation (which is forbidden by the Node loader).
 *
 * Production code never reaches into __deps directly — it just calls the
 * exported functions which themselves dispatch through __deps.
 */
export const __deps = {
  getBucketMetrics,
  sendAlertEmail,
};

const INSTANCE_ID = `${os.hostname()}-${process.pid}`;

const NZ_TZ = "Pacific/Auckland";

const MAPS_API_LABELS = {
  geocode: "Maps.geocode",
  nearby: "Maps.nearby",
  placeDetails: "Maps.placeDetails",
  distanceMatrix: "Maps.distanceMatrix",
};

function readNumEnv(name) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || String(raw).trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function ratio(num, den) {
  if (!den || den <= 0) return null;
  return num / den;
}

function avg(total, count) {
  if (!count || count <= 0) return null;
  return total / count;
}

function fmtPct(v) {
  return v == null ? "n/a" : `${(v * 100).toFixed(1)}%`;
}

function fmtMs(v) {
  return v == null ? "n/a" : `${Math.round(v)}ms`;
}

function fmtNum(v, digits = 2) {
  return v == null ? "n/a" : Number(v).toFixed(digits);
}

/**
 * Compare an observed value to a threshold and return a breach record when it
 * trips. `direction` is either "below" (good metrics that should stay above)
 * or "above" (bad metrics that should stay below).
 *
 * Returns null when:
 *   - the threshold env var is unset (metric disabled),
 *   - the observed value is null (denominator was 0).
 */
function compare({ id, label, value, threshold, direction, format }) {
  if (threshold == null) return null;
  if (value == null) return null;
  const tripped =
    direction === "below" ? value < threshold : value > threshold;
  if (!tripped) return null;
  return {
    id,
    label,
    direction,
    value,
    threshold,
    formatted: format ? format(value) : String(value),
    formattedThreshold: format ? format(threshold) : String(threshold),
  };
}

/**
 * Evaluate a single bucket against all thresholds, returning a list of
 * breach records (possibly empty).
 */
export function evaluateBucket(metrics) {
  if (!metrics) return [];
  const breaches = [];

  const completed = Number(metrics.completed) || 0;
  const failed = Number(metrics.failed) || 0;
  const fallback = Number(metrics.fallbackToDraft) || 0;
  const total = Number(metrics.tripsTotal) || 0;
  const samples = Number(metrics.samples) || 0;
  const totalMs = Number(metrics.totalMs) || 0;

  const successRate = ratio(completed, total);
  const failureRate = ratio(failed, total);
  const fallbackRate = ratio(fallback, total);
  const avgTotalMs = avg(totalMs, samples);

  breaches.push(
    compare({
      id: "success_rate",
      label: "Overall success rate",
      value: successRate,
      threshold: readNumEnv("METRIC_TH_SUCCESS_RATE_BELOW"),
      direction: "below",
      format: fmtPct,
    })
  );
  breaches.push(
    compare({
      id: "failure_rate",
      label: "Overall failure rate",
      value: failureRate,
      threshold: readNumEnv("METRIC_TH_FAILURE_RATE_ABOVE"),
      direction: "above",
      format: fmtPct,
    })
  );
  breaches.push(
    compare({
      id: "fallback_rate",
      label: "Draft-fallback rate",
      value: fallbackRate,
      threshold: readNumEnv("METRIC_TH_FALLBACK_RATE_ABOVE"),
      direction: "above",
      format: fmtPct,
    })
  );
  breaches.push(
    compare({
      id: "avg_total_ms",
      label: "Avg pipeline latency",
      value: avgTotalMs,
      threshold: readNumEnv("METRIC_TH_AVG_TOTAL_MS_ABOVE"),
      direction: "above",
      format: fmtMs,
    })
  );

  // Maps APIs: success rate / avg ms / calls per task (using `completed` as
  // the denominator for "calls per task" is the cleanest approximation —
  // tasksUsing.<api> and completed both increment once per finishing trip).
  const maps = metrics.googleMaps || {};
  for (const [key, label] of Object.entries(MAPS_API_LABELS)) {
    const m = maps[key];
    if (!m) continue;
    const count = Number(m.count) || 0;
    if (count === 0) continue;
    const successRateApi = ratio(Number(m.ok) || 0, count);
    const avgMsApi = avg(Number(m.totalMs) || 0, count);
    const callsPerTask = avg(count, completed);

    const upper = key.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase();
    breaches.push(
      compare({
        id: `maps_${key}_success_rate`,
        label: `${label} success rate`,
        value: successRateApi,
        threshold: readNumEnv(`METRIC_TH_MAPS_${upper}_SUCCESS_RATE_BELOW`),
        direction: "below",
        format: fmtPct,
      })
    );
    breaches.push(
      compare({
        id: `maps_${key}_avg_ms`,
        label: `${label} avg latency`,
        value: avgMsApi,
        threshold: readNumEnv(`METRIC_TH_MAPS_${upper}_AVG_MS_ABOVE`),
        direction: "above",
        format: fmtMs,
      })
    );
    breaches.push(
      compare({
        id: `maps_${key}_calls_per_task`,
        label: `${label} calls / task`,
        value: callsPerTask,
        threshold: readNumEnv(`METRIC_TH_MAPS_${upper}_CALLS_PER_TASK_ABOVE`),
        direction: "above",
        format: (v) => fmtNum(v, 2),
      })
    );
  }

  return breaches.filter(Boolean);
}

/**
 * Atomic cooldown-lock claim. Returns true iff THIS instance owns the right
 * to send the alert email for `key`. See models/MetricAlert.js for a longer
 * explanation of how the unique-index + filter combination prevents duplicate
 * sends across multiple Node instances.
 */
export async function tryClaimAlertSlot(key, cooldownMs) {
  const cutoff = new Date(Date.now() - cooldownMs);
  try {
    const doc = await MetricAlert.findOneAndUpdate(
      {
        key,
        $or: [
          { lastSentAt: { $exists: false } },
          { lastSentAt: null },
          { lastSentAt: { $lt: cutoff } },
        ],
      },
      {
        $set: { holderId: INSTANCE_ID, lastSentAt: new Date() },
        $inc: { sendCount: 1 },
        $setOnInsert: { key, createdAt: new Date() },
      },
      { upsert: true, new: true }
    );
    return Boolean(doc);
  } catch (err) {
    if (err && err.code === 11000) return false;
    throw err;
  }
}

function fmtMinutes(ms) {
  const minutes = ms / 60000;
  if (minutes >= 60 && Number.isInteger(minutes / 60)) {
    return `${minutes / 60}h`;
  }
  if (Number.isInteger(minutes)) {
    return `${minutes}min`;
  }
  return `${minutes.toFixed(1)}min`;
}

/**
 * Render the alert email body. Includes both UTC and NZ time so the user
 * doesn't have to mentally convert. Window length is computed from the
 * runtime bucket size so the wording stays accurate when the operator
 * changes `METRICS_PERIOD_MS` or `METRICS_BUCKET_MS`.
 */
export function renderAlertEmail({ bucketKey, breaches, metrics, bucketMs }) {
  const start = new Date(`${bucketKey}Z`);
  const end = new Date(start.getTime() + bucketMs);
  const fmtNz = (d) =>
    d.toLocaleString("en-NZ", {
      timeZone: NZ_TZ,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  const fmtUtc = (d) =>
    d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const windowLabel = fmtMinutes(bucketMs);
  const subject = `[Itinerary AI] Alert ${bucketKey}Z (${windowLabel}) — ${breaches.length} metric${
    breaches.length === 1 ? "" : "s"
  } breached`;

  const lines = [];
  lines.push(`Window: ${fmtUtc(start)} – ${fmtUtc(end)} (${windowLabel})`);
  lines.push(`        (= NZ ${fmtNz(start)} – ${fmtNz(end)})`);
  lines.push("");
  lines.push(
    `Trips: total=${metrics?.tripsTotal ?? 0}, completed=${metrics?.completed ?? 0}, failed=${metrics?.failed ?? 0}, fallback=${metrics?.fallbackToDraft ?? 0}`
  );
  lines.push("");
  lines.push("Breaches:");
  for (const b of breaches) {
    const arrow = b.direction === "below" ? "<" : ">";
    lines.push(
      `  • ${b.label}: ${b.formatted} ${arrow} threshold ${b.formattedThreshold}`
    );
  }
  const text = lines.join("\n");

  const htmlRows = breaches
    .map(
      (b) =>
        `<li><b>${b.label}</b>: <code>${b.formatted}</code> ${
          b.direction === "below" ? "&lt;" : "&gt;"
        } threshold <code>${b.formattedThreshold}</code></li>`
    )
    .join("");
  const html = `
    <p><b>Window:</b> ${fmtUtc(start)} – ${fmtUtc(end)} (${windowLabel})<br/>
       <span style="color:#666">(= NZ ${fmtNz(start)} – ${fmtNz(end)})</span></p>
    <p><b>Trips:</b> total=${metrics?.tripsTotal ?? 0}, completed=${metrics?.completed ?? 0}, failed=${metrics?.failed ?? 0}, fallback=${metrics?.fallbackToDraft ?? 0}</p>
    <p><b>Breaches:</b></p>
    <ul>${htmlRows}</ul>
  `;
  return { subject, text, html };
}

/**
 * Evaluate a specific bucket end-to-end:
 *   1. Read metrics from MongoDB.
 *   2. Compute breaches.
 *   3. Atomically claim the cooldown lock.
 *   4. Send (or log, if SMTP disabled) the alert email.
 *   5. Persist sendStatus / lastError on the lock row for traceability.
 *
 * Designed to be safely re-entered by multiple instances within the same
 * cooldown window: at most one instance will actually send.
 */
export async function evaluateAndAlertForBucket(bucketKey, opts = {}) {
  const cooldownMs = Number(
    opts.cooldownMs ?? readMetricAlertCooldownMs()
  );
  const bucketMs = opts.bucketMs ?? readBucketMs();
  const metrics = await __deps.getBucketMetrics(bucketKey);
  if (!metrics || (Number(metrics.tripsTotal) || 0) === 0) {
    return { bucketKey, status: "no-data", breaches: [] };
  }
  const breaches = evaluateBucket(metrics);
  if (breaches.length === 0) {
    return { bucketKey, status: "ok", breaches: [] };
  }
  const lockKey = `bucket-eval@${bucketKey}`;
  const claimed = await tryClaimAlertSlot(lockKey, cooldownMs);
  if (!claimed) {
    return { bucketKey, status: "lock-lost", breaches };
  }
  const { subject, text, html } = renderAlertEmail({
    bucketKey,
    breaches,
    metrics,
    bucketMs,
  });
  try {
    const result = await __deps.sendAlertEmail({ subject, text, html });
    await MetricAlert.updateOne(
      { key: lockKey },
      {
        $set: {
          sendStatus: result.sent ? "sent" : result.reason || "skipped",
          lastError: null,
          payload: { bucketKey, breachIds: breaches.map((b) => b.id) },
        },
      }
    );
    return {
      bucketKey,
      status: result.sent ? "sent" : result.reason || "skipped",
      breaches,
    };
  } catch (err) {
    const errMsg = String(err?.message || err).slice(0, 1000);
    await MetricAlert.updateOne(
      { key: lockKey },
      {
        $set: {
          sendStatus: "failed",
          lastError: errMsg,
          payload: { bucketKey, breachIds: breaches.map((b) => b.id) },
        },
      }
    );
    console.error(`[metrics-alert] send failed for ${bucketKey}:`, errMsg);
    return { bucketKey, status: "failed", breaches, error: errMsg };
  }
}

/**
 * Convenience: evaluate the most recently completed bucket relative to `now`.
 */
export async function evaluatePreviousBucket(now = new Date(), opts = {}) {
  const bucketMs = opts.bucketMs ?? readBucketMs();
  return evaluateAndAlertForBucket(previousBucketKeyFor(now, bucketMs), {
    ...opts,
    bucketMs,
  });
}
