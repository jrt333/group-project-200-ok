import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import MetricsBucket from "../../models/MetricsBucket.js";
import {
  bucketKeyFor,
  mergeMapsSummary,
  previousBucketKeyFor,
  readBucketMs,
  readMetricAlertCooldownMs,
  readMetricsWorkerIntervalMs,
  readUnifiedMetricsPeriodMs,
  recordTripCompleted,
  recordTripFailed,
  recordTripTerminated,
} from "../../services/metricsRecorder.js";

const origUpdateOne = MetricsBucket.updateOne;
const origFindById = MetricsBucket.findById;

let captured = [];

beforeEach(() => {
  captured = [];
  MetricsBucket.updateOne = async (filter, update, options) => {
    captured.push({ filter, update, options });
    return { acknowledged: true, modifiedCount: 1, upsertedCount: 0 };
  };
});

afterEach(() => {
  MetricsBucket.updateOne = origUpdateOne;
  MetricsBucket.findById = origFindById;
});

describe("metricsRecorder.METRICS_PERIOD_MS (unified timing)", () => {
  const saved = {};

  beforeEach(() => {
    for (const k of [
      "METRICS_PERIOD_MS",
      "METRICS_BUCKET_MS",
      "METRICS_INTERVAL_MS",
      "METRIC_ALERT_COOLDOWN_MS",
    ]) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("readUnifiedMetricsPeriodMs returns null when unset", () => {
    assert.equal(readUnifiedMetricsPeriodMs(), null);
  });

  it("drives bucket, worker interval, and cooldown together", () => {
    process.env.METRICS_PERIOD_MS = "123456";
    assert.equal(readUnifiedMetricsPeriodMs(), 123456);
    assert.equal(readBucketMs(), 123456);
    assert.equal(readMetricsWorkerIntervalMs(), 123456);
    assert.equal(readMetricAlertCooldownMs(), 123456);
  });

  it("does not use METRICS_BUCKET_MS when unified is set", () => {
    process.env.METRICS_PERIOD_MS = "111";
    process.env.METRICS_BUCKET_MS = "999999";
    assert.equal(readBucketMs(), 111);
  });
});

describe("metricsRecorder.bucketKeyFor", () => {
  it("formats the 1h bucket as YYYY-MM-DDTHH:MM:SS at hour boundary", () => {
    const d = new Date(Date.UTC(2026, 4, 10, 17, 23, 11));
    assert.equal(bucketKeyFor(d, 3600000), "2026-05-10T17:00:00");
  });

  it("supports a 5min bucket (floors minute to nearest multiple of 5)", () => {
    const d = new Date(Date.UTC(2026, 4, 10, 17, 23, 11));
    assert.equal(bucketKeyFor(d, 5 * 60 * 1000), "2026-05-10T17:20:00");
  });

  it("rolls back exactly one bucket for previousBucketKeyFor", () => {
    const d = new Date(Date.UTC(2026, 4, 10, 0, 30, 0));
    assert.equal(previousBucketKeyFor(d, 3600000), "2026-05-09T23:00:00");
  });
});

describe("metricsRecorder.recordTripCompleted", () => {
  it("$inc's tripsTotal/completed/samples/totalMs", async () => {
    await recordTripCompleted({ totalMs: 12345 });
    assert.equal(captured.length, 1);
    const [{ filter, update, options }] = captured;
    assert.equal(filter._id, bucketKeyFor());
    assert.deepEqual(update.$inc, {
      tripsTotal: 1,
      completed: 1,
      samples: 1,
      totalMs: 12345,
    });
    assert.equal(options.upsert, true);
  });

  it("counts a fallback-to-draft completion", async () => {
    await recordTripCompleted({ totalMs: 5000, fallbackToDraft: true });
    assert.equal(captured[0].update.$inc.fallbackToDraft, 1);
  });

  it("clamps negative or NaN totalMs to 0", async () => {
    await recordTripCompleted({ totalMs: -42 });
    assert.equal(captured[0].update.$inc.totalMs, 0);
    captured.length = 0;
    await recordTripCompleted({ totalMs: Number.NaN });
    assert.equal(captured[0].update.$inc.totalMs, 0);
  });
});

describe("metricsRecorder.recordTripFailed", () => {
  it("$inc's tripsTotal+failed only when totalMs is missing", async () => {
    await recordTripFailed({});
    assert.deepEqual(captured[0].update.$inc, { tripsTotal: 1, failed: 1 });
  });

  it("includes samples+totalMs when totalMs is provided", async () => {
    await recordTripFailed({ totalMs: 7000 });
    assert.deepEqual(captured[0].update.$inc, {
      tripsTotal: 1,
      failed: 1,
      samples: 1,
      totalMs: 7000,
    });
  });
});

describe("metricsRecorder.recordTripTerminated", () => {
  it("$inc's tripsTotal+terminated only", async () => {
    await recordTripTerminated();
    assert.deepEqual(captured[0].update.$inc, {
      tripsTotal: 1,
      terminated: 1,
    });
  });
});

describe("metricsRecorder.mergeMapsSummary", () => {
  it("translates a Python-side snapshot into nested $inc operators", async () => {
    await mergeMapsSummary({
      googleMaps: {
        geocode: { count: 3, ok: 3, fail: 0, capExceeded: 0, totalMs: 600 },
        nearby: { count: 5, ok: 4, fail: 1, capExceeded: 0, totalMs: 1500 },
      },
      retries: { gemini5xx: 2 },
    });
    assert.equal(captured.length, 1);
    const inc = captured[0].update.$inc;
    assert.equal(inc["googleMaps.geocode.count"], 3);
    assert.equal(inc["googleMaps.geocode.ok"], 3);
    assert.equal(inc["googleMaps.geocode.totalMs"], 600);
    assert.equal(inc["googleMaps.geocode.tasksUsing"], 1);
    assert.equal(inc["googleMaps.nearby.fail"], 1);
    assert.equal(inc["retries.gemini5xx"], 2);
  });

  it("is a no-op when the snapshot has no Maps activity", async () => {
    await mergeMapsSummary({ googleMaps: {}, retries: { gemini5xx: 0 } });
    assert.equal(captured.length, 0);
  });

  it("ignores APIs whose count is zero", async () => {
    await mergeMapsSummary({
      googleMaps: {
        geocode: { count: 0, ok: 0, fail: 0, capExceeded: 0, totalMs: 0 },
        nearby: { count: 1, ok: 1, fail: 0, capExceeded: 0, totalMs: 100 },
      },
    });
    const inc = captured[0].update.$inc;
    assert.equal(inc["googleMaps.geocode.count"], undefined);
    assert.equal(inc["googleMaps.nearby.count"], 1);
  });
});
