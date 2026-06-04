import mongoose from "mongoose";

/**
 * Per-breach alert record used as a distributed cooldown lock.
 *
 * The unique `key` is shaped as `<scope>@<hour>` (e.g. `hour-eval@2026-05-10T17`)
 * so each hourly evaluation has its own lock. Concurrent multi-instance
 * `findOneAndUpdate(..., {upsert:true})` requests collapse to exactly one
 * winner via the unique index; losers receive a duplicate-key error which the
 * caller treats as "another instance already claimed this slot".
 */
const MetricAlertSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    lastSentAt: { type: Date, default: null },
    holderId: { type: String, default: null },
    sendCount: { type: Number, default: 0 },
    sendStatus: {
      type: String,
      enum: ["sent", "failed", null],
      default: null,
    },
    lastError: { type: String, default: null },
    payload: { type: Object, default: null },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: "metric_alerts", versionKey: false }
);

MetricAlertSchema.index({ key: 1 }, { unique: true });

const MetricAlert =
  mongoose.models.MetricAlert ||
  mongoose.model("MetricAlert", MetricAlertSchema);

export default MetricAlert;
