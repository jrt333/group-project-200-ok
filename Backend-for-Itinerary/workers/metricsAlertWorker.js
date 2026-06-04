import { evaluatePreviousBucket } from "../services/alertEvaluator.js";
import { readMetricsWorkerIntervalMs } from "../services/metricsRecorder.js";

function isEnabled() {
  return String(process.env.METRICS_ENABLED ?? "true").toLowerCase() !== "false";
}

/**
 * Start the periodic alert worker.
 *
 * Tick period: `readMetricsWorkerIntervalMs()` — `METRICS_PERIOD_MS` if set,
 * else `METRICS_INTERVAL_MS`, else same as bucket size.
 *
 * On every tick we evaluate the *previous* finished bucket (so all in-flight
 * trips for that window have settled). The cooldown lock in alertEvaluator
 * dedupes concurrent ticks across multiple Node instances — every instance
 * runs setInterval, but at most one will actually send the email per
 * (bucket, cooldown-window) combination.
 */
export function startMetricsAlertWorker(opts = {}) {
  if (!isEnabled()) {
    console.log("[metrics-alert] METRICS_ENABLED=false, worker disabled");
    return null;
  }
  const everyMs = opts.intervalMs ?? readMetricsWorkerIntervalMs();
  let running = false;

  const runOnce = async () => {
    if (running) return;
    running = true;
    try {
      const result = await evaluatePreviousBucket();
      if (result.status === "sent" || result.status === "failed") {
        console.log(
          `[metrics-alert] bucket=${result.bucketKey} status=${result.status} ` +
            `breaches=${result.breaches.length}` +
            (result.error ? ` error="${result.error}"` : "")
        );
      } else if (result.breaches.length > 0) {
        console.log(
          `[metrics-alert] bucket=${result.bucketKey} status=${result.status} ` +
            `breaches=${result.breaches.length} (no email sent)`
        );
      }
    } catch (err) {
      console.warn("[metrics-alert] tick failed:", err?.message || err);
    } finally {
      running = false;
    }
  };

  // fire once on startup so freshly-restarted instances surface any breach in
  // the previous bucket without waiting a full interval.
  void runOnce();
  return setInterval(() => {
    void runOnce();
  }, everyMs);
}
