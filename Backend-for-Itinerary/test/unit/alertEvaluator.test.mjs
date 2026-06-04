import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import MetricAlert from "../../models/MetricAlert.js";
import {
  __deps,
  evaluateAndAlertForBucket,
  evaluateBucket,
  renderAlertEmail,
  tryClaimAlertSlot,
} from "../../services/alertEvaluator.js";

const origFindOneAndUpdate = MetricAlert.findOneAndUpdate;
const origUpdateOne = MetricAlert.updateOne;
const origGetBucketMetrics = __deps.getBucketMetrics;
const origSendAlertEmail = __deps.sendAlertEmail;
const savedEnv = {};
const ENV_KEYS = [
  "METRIC_TH_SUCCESS_RATE_BELOW",
  "METRIC_TH_FAILURE_RATE_ABOVE",
  "METRIC_TH_FALLBACK_RATE_ABOVE",
  "METRIC_TH_AVG_TOTAL_MS_ABOVE",
  "METRIC_TH_MAPS_GEOCODE_SUCCESS_RATE_BELOW",
  "METRIC_TH_MAPS_GEOCODE_AVG_MS_ABOVE",
  "METRIC_TH_MAPS_GEOCODE_CALLS_PER_TASK_ABOVE",
  "METRICS_PERIOD_MS",
  "METRIC_ALERT_COOLDOWN_MS",
];

beforeEach(() => {
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  MetricAlert.findOneAndUpdate = origFindOneAndUpdate;
  MetricAlert.updateOne = origUpdateOne;
  __deps.getBucketMetrics = origGetBucketMetrics;
  __deps.sendAlertEmail = origSendAlertEmail;
});

/* ================================================================
   evaluateBucket — pure threshold logic
   ================================================================ */
describe("alertEvaluator.evaluateBucket", () => {
  it("returns no breaches when all metrics are healthy", () => {
    process.env.METRIC_TH_FAILURE_RATE_ABOVE = "0.5";
    const breaches = evaluateBucket({
      tripsTotal: 10,
      completed: 10,
      failed: 0,
      fallbackToDraft: 0,
      totalMs: 100000,
      samples: 10,
    });
    assert.deepEqual(breaches, []);
  });

  it("flags failure_rate when above threshold", () => {
    process.env.METRIC_TH_FAILURE_RATE_ABOVE = "0.20";
    const breaches = evaluateBucket({
      tripsTotal: 10,
      completed: 7,
      failed: 3,
    });
    const ids = breaches.map((b) => b.id);
    assert.ok(ids.includes("failure_rate"), `expected failure_rate, got ${ids}`);
  });

  it("flags success_rate when below threshold (direction=below)", () => {
    process.env.METRIC_TH_SUCCESS_RATE_BELOW = "0.95";
    const breaches = evaluateBucket({
      tripsTotal: 10,
      completed: 8,
      failed: 2,
    });
    assert.equal(breaches[0].id, "success_rate");
    assert.equal(breaches[0].direction, "below");
  });

  it("returns no breach when threshold env var is unset (metric disabled)", () => {
    const breaches = evaluateBucket({ tripsTotal: 10, completed: 5, failed: 5 });
    assert.deepEqual(breaches, []);
  });

  it("handles zero-sample buckets without crashing on NaN", () => {
    process.env.METRIC_TH_FAILURE_RATE_ABOVE = "0.5";
    const breaches = evaluateBucket({ tripsTotal: 0, completed: 0, failed: 0 });
    assert.deepEqual(breaches, []);
  });

  it("evaluates Maps API thresholds", () => {
    process.env.METRIC_TH_MAPS_GEOCODE_AVG_MS_ABOVE = "1000";
    process.env.METRIC_TH_MAPS_GEOCODE_CALLS_PER_TASK_ABOVE = "10";
    const breaches = evaluateBucket({
      tripsTotal: 5,
      completed: 5,
      failed: 0,
      googleMaps: {
        geocode: { count: 100, ok: 100, fail: 0, capExceeded: 0, totalMs: 200000 },
      },
    });
    const ids = breaches.map((b) => b.id);
    assert.ok(ids.includes("maps_geocode_avg_ms"));
    assert.ok(ids.includes("maps_geocode_calls_per_task"));
  });
});

/* ================================================================
   tryClaimAlertSlot — distributed lock semantics
   ================================================================ */
describe("alertEvaluator.tryClaimAlertSlot", () => {
  it("returns true when findOneAndUpdate returns a document (won)", async () => {
    MetricAlert.findOneAndUpdate = async () => ({ key: "x", lastSentAt: new Date() });
    assert.equal(await tryClaimAlertSlot("x", 60000), true);
  });

  it("returns false on duplicate-key error (E11000 = lost the race)", async () => {
    MetricAlert.findOneAndUpdate = async () => {
      const err = new Error("E11000 duplicate key");
      err.code = 11000;
      throw err;
    };
    assert.equal(await tryClaimAlertSlot("x", 60000), false);
  });

  it("propagates other errors (e.g. connection drop)", async () => {
    MetricAlert.findOneAndUpdate = async () => {
      throw new Error("connection lost");
    };
    await assert.rejects(() => tryClaimAlertSlot("x", 60000), /connection lost/);
  });
});

/* ================================================================
   renderAlertEmail — subject/body shape with dynamic window
   ================================================================ */
describe("alertEvaluator.renderAlertEmail", () => {
  const sampleBreaches = [
    {
      id: "failure_rate",
      label: "Overall failure rate",
      direction: "above",
      value: 0.3,
      threshold: 0.15,
      formatted: "30.0%",
      formattedThreshold: "15.0%",
    },
  ];

  it("renders a 1h window when bucketMs=3600000", () => {
    const { subject, text, html } = renderAlertEmail({
      bucketKey: "2026-05-10T17:00:00",
      breaches: sampleBreaches,
      metrics: { tripsTotal: 10, completed: 7, failed: 3, fallbackToDraft: 0 },
      bucketMs: 60 * 60 * 1000,
    });
    assert.match(subject, /2026-05-10T17:00:00Z \(1h\)/);
    assert.match(subject, /1 metric breached/);
    assert.match(text, /2026-05-10 17:00 UTC – 2026-05-10 18:00 UTC \(1h\)/);
    assert.match(text, /Overall failure rate: 30\.0% > threshold 15\.0%/);
    assert.match(text, /NZ/);
    assert.match(html, /<li>/);
  });

  it("renders a 5min window when bucketMs=300000", () => {
    const { subject, text } = renderAlertEmail({
      bucketKey: "2026-05-10T17:25:00",
      breaches: sampleBreaches,
      metrics: { tripsTotal: 10, completed: 7, failed: 3, fallbackToDraft: 0 },
      bucketMs: 5 * 60 * 1000,
    });
    assert.match(subject, /\(5min\)/);
    assert.match(text, /2026-05-10 17:25 UTC – 2026-05-10 17:30 UTC \(5min\)/);
  });
});

/* ================================================================
   evaluateAndAlertForBucket — end-to-end integration
   ================================================================ */
describe("alertEvaluator.evaluateAndAlertForBucket", () => {
  it("returns 'no-data' when the bucket has zero trips", async () => {
    __deps.getBucketMetrics = async () => ({ tripsTotal: 0 });
    const result = await evaluateAndAlertForBucket("2026-05-10T17:00:00");
    assert.equal(result.status, "no-data");
  });

  it("returns 'ok' when there are trips but no breaches", async () => {
    __deps.getBucketMetrics = async () => ({
      tripsTotal: 10,
      completed: 10,
      failed: 0,
    });
    const result = await evaluateAndAlertForBucket("2026-05-10T17:00:00");
    assert.equal(result.status, "ok");
  });

  it("returns 'lock-lost' when another instance already claimed the slot", async () => {
    process.env.METRIC_TH_FAILURE_RATE_ABOVE = "0.10";
    __deps.getBucketMetrics = async () => ({
      tripsTotal: 10,
      completed: 5,
      failed: 5,
    });
    MetricAlert.findOneAndUpdate = async () => {
      const err = new Error("dup");
      err.code = 11000;
      throw err;
    };
    const result = await evaluateAndAlertForBucket("2026-05-10T17:00:00");
    assert.equal(result.status, "lock-lost");
    assert.ok(result.breaches.length > 0);
  });

  it("sends the email and persists sendStatus when claimed", async () => {
    process.env.METRIC_TH_FAILURE_RATE_ABOVE = "0.10";
    __deps.getBucketMetrics = async () => ({
      tripsTotal: 10,
      completed: 5,
      failed: 5,
      googleMaps: {},
    });
    MetricAlert.findOneAndUpdate = async () => ({ key: "ok" });
    let updatedStatus = null;
    MetricAlert.updateOne = async (_filter, update) => {
      updatedStatus = update?.$set?.sendStatus;
      return { acknowledged: true };
    };
    let mailed = null;
    __deps.sendAlertEmail = async ({ subject }) => {
      mailed = subject;
      return { sent: true, info: { messageId: "x" } };
    };
    const result = await evaluateAndAlertForBucket("2026-05-10T17:00:00");
    assert.equal(result.status, "sent");
    assert.match(mailed, /Itinerary AI/);
    assert.equal(updatedStatus, "sent");
  });

  it("records sendStatus=failed when SMTP throws", async () => {
    process.env.METRIC_TH_FAILURE_RATE_ABOVE = "0.10";
    __deps.getBucketMetrics = async () => ({
      tripsTotal: 10,
      completed: 5,
      failed: 5,
      googleMaps: {},
    });
    MetricAlert.findOneAndUpdate = async () => ({ key: "ok" });
    let updatedStatus = null;
    let updatedError = null;
    MetricAlert.updateOne = async (_filter, update) => {
      updatedStatus = update?.$set?.sendStatus;
      updatedError = update?.$set?.lastError;
      return { acknowledged: true };
    };
    __deps.sendAlertEmail = async () => {
      throw new Error("smtp down");
    };
    const result = await evaluateAndAlertForBucket("2026-05-10T17:00:00");
    assert.equal(result.status, "failed");
    assert.equal(updatedStatus, "failed");
    assert.match(updatedError, /smtp down/);
  });
});
