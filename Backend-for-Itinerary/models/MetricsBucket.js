import mongoose from "mongoose";

const MapsApiSchema = new mongoose.Schema(
  {
    count: { type: Number, default: 0 },
    ok: { type: Number, default: 0 },
    fail: { type: Number, default: 0 },
    capExceeded: { type: Number, default: 0 },
    totalMs: { type: Number, default: 0 },
    tasksUsing: { type: Number, default: 0 },
  },
  { _id: false }
);

const GoogleMapsSchema = new mongoose.Schema(
  {
    geocode: { type: MapsApiSchema, default: () => ({}) },
    nearby: { type: MapsApiSchema, default: () => ({}) },
    placeDetails: { type: MapsApiSchema, default: () => ({}) },
    distanceMatrix: { type: MapsApiSchema, default: () => ({}) },
  },
  { _id: false }
);

const RetriesSchema = new mongoose.Schema(
  {
    gemini5xx: { type: Number, default: 0 },
  },
  { _id: false }
);

/**
 * Bucketed aggregation of planning-task metrics.
 *
 * `_id` is the bucket-start timestamp formatted as a sortable ISO string
 * truncated to seconds — e.g. "2026-05-10T17:00:00" for the 1h bucket
 * starting at 17:00 UTC, or "2026-05-10T17:05:00" for a 5min bucket. The
 * bucket size is controlled by env `METRICS_PERIOD_MS` (unified) or
 * `METRICS_BUCKET_MS` (default 1h) and is
 * NOT encoded in the document; if you change the bucket size, point the
 * worker at a fresh collection rather than mixing resolutions.
 *
 * All counters are mutated via $inc so concurrent writes from multiple Node
 * instances are race-free (single-document writes are atomic in MongoDB).
 */
const MetricsBucketSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    tripsTotal: { type: Number, default: 0 },
    completed: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    terminated: { type: Number, default: 0 },
    fallbackToDraft: { type: Number, default: 0 },
    totalMs: { type: Number, default: 0 },
    samples: { type: Number, default: 0 },
    googleMaps: { type: GoogleMapsSchema, default: () => ({}) },
    retries: { type: RetriesSchema, default: () => ({}) },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: "planning_metrics_buckets", versionKey: false }
);

const MetricsBucket =
  mongoose.models.MetricsBucket ||
  mongoose.model("MetricsBucket", MetricsBucketSchema);

export default MetricsBucket;
