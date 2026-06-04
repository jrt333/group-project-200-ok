#!/usr/bin/env node
/**
 * Read-only diagnostic: which bucket is "current" / "previous", what data
 * is in Mongo for those buckets, would the alert worker fire right now,
 * and has it already fired (cooldown lock check).
 *
 * No emails are sent — purely observational.
 */
import "dotenv/config";
import mongoose from "mongoose";
import MetricsBucket from "../models/MetricsBucket.js";
import MetricAlert from "../models/MetricAlert.js";
import {
  bucketKeyFor,
  previousBucketKeyFor,
  readBucketMs,
  readMetricAlertCooldownMs,
  readMetricsWorkerIntervalMs,
} from "../services/metricsRecorder.js";
import { evaluateBucket } from "../services/alertEvaluator.js";

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error("MONGO_URI not set");
  process.exit(1);
}
await mongoose.connect(uri);

const now = new Date();
const bucketMs = readBucketMs();
const cur = bucketKeyFor(now, bucketMs);
const prev = previousBucketKeyFor(now, bucketMs);

console.log("=== Configuration ===");
console.log(`now (UTC):       ${now.toISOString()}`);
console.log(`bucketMs:        ${bucketMs}ms (${bucketMs / 60000}min)`);
console.log(`current bucket:  ${cur}  (still filling, NOT evaluated yet)`);
console.log(`previous bucket: ${prev}  (this is what the worker would judge)`);
console.log("");

console.log("=== All buckets in collection (most recent 10) ===");
const docs = await MetricsBucket.find({}).sort({ _id: -1 }).limit(10).lean();
if (docs.length === 0) {
  console.log("  (collection is empty)");
} else {
  for (const d of docs) {
    const tag =
      d._id === cur ? " [CURRENT]" : d._id === prev ? " [PREVIOUS]" : "";
    console.log(
      `  ${d._id}${tag}  total=${d.tripsTotal} completed=${d.completed} ` +
        `failed=${d.failed} fallback=${d.fallbackToDraft} ` +
        `terminated=${d.terminated} samples=${d.samples} totalMs=${d.totalMs}`
    );
  }
}
console.log("");

console.log("=== Evaluating PREVIOUS bucket against thresholds ===");
const prevDoc = docs.find((d) => d._id === prev);
if (!prevDoc) {
  console.log(`  bucket ${prev} has no data → status='no-data', NO email`);
} else if ((Number(prevDoc.tripsTotal) || 0) === 0) {
  console.log(`  bucket ${prev} has tripsTotal=0 → status='no-data', NO email`);
} else {
  const breaches = evaluateBucket(prevDoc);
  if (breaches.length === 0) {
    console.log(`  bucket ${prev}: all thresholds OK → status='ok', NO email`);
  } else {
    console.log(`  bucket ${prev}: ${breaches.length} breach(es):`);
    for (const b of breaches) {
      const arrow = b.direction === "below" ? "<" : ">";
      console.log(
        `    • ${b.label}: ${b.formatted} ${arrow} threshold ${b.formattedThreshold}`
      );
    }
  }
}
console.log("");

console.log("=== Alert lock state for the previous bucket ===");
const lockKey = `bucket-eval@${prev}`;
const lock = await MetricAlert.findOne({ key: lockKey }).lean();
if (!lock) {
  console.log(`  no lock row for "${lockKey}" → email has NOT been sent yet`);
} else {
  const ageMs = Date.now() - new Date(lock.lastSentAt).getTime();
  console.log(`  lock found:`);
  console.log(`    key:         ${lock.key}`);
  console.log(`    lastSentAt:  ${lock.lastSentAt?.toISOString?.() ?? lock.lastSentAt}`);
  console.log(`    ageMs:       ${ageMs}ms (cooldown is ${readMetricAlertCooldownMs()}ms)`);
  console.log(`    sendStatus:  ${lock.sendStatus}`);
  console.log(`    sendCount:   ${lock.sendCount}`);
  if (lock.lastError) console.log(`    lastError:   ${lock.lastError}`);
  if (lock.payload) console.log(`    payload:     ${JSON.stringify(lock.payload)}`);
}
console.log("");

console.log("=== Worker timing ===");
const intervalMs = readMetricsWorkerIntervalMs();
console.log(`  worker tick:        every ${intervalMs}ms (${intervalMs / 60000}min)`);
console.log(`  on each tick it evaluates the *previous* finished bucket`);
console.log(`  if your backend isn't running, NO ticks happen and NO email goes out`);

await mongoose.disconnect();
