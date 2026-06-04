import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import PlanningSlot from "../models/PlanningSlot.js";
import Trip from "../models/Trip.js";
import { tripRequestForPython } from "./tripRequestForPython.js";

function activeSlotFilter(maxSlots) {
  return { slotIndex: { $gte: 0, $lt: maxSlots } };
}

/** 0 or unset = unlimited concurrent planning (legacy behaviour). */
export function readPlanningMaxConcurrent() {
  const raw = String(process.env.PLANNING_MAX_CONCURRENT ?? "").trim();
  if (raw === "") return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

/** 0 or unset = unlimited queued(idle) tasks. */
export function readPlanningMaxQueue() {
  const raw = String(process.env.PLANNING_MAX_QUEUE ?? "").trim();
  if (raw === "") return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

/** Slots older than this with a non-null tripId are cleared (crash recovery). 0 disables reclaim. */
export function readPlanningSlotStaleMs() {
  const raw = String(process.env.PLANNING_SLOT_STALE_MS ?? "").trim();
  if (raw === "") return 2 * 60 * 60 * 1000;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 2 * 60 * 60 * 1000;
  return Math.floor(n);
}

/** Reconcile interval for slot cleanup (default 30 minutes). 0 disables periodic reconcile. */
export function readPlanningReconcileMs() {
  const raw = String(process.env.PLANNING_RECONCILE_MS ?? "").trim();
  if (raw === "") return 30 * 60 * 1000;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 30 * 60 * 1000;
  return Math.floor(n);
}

const ACTIVE_PIPELINE_STATES = new Set([
  "generating",
  "userInputValidation",
  "draft",
]);
const FINAL_ALLOWED_STATES = new Set(["completed", "terminated"]);

/** Slots older than this are reclaimed when linked trip is still not completed. Default 30 minutes. */
export function readPlanningNonCompletedDirtyMs() {
  const raw = String(process.env.PLANNING_NON_COMPLETED_DIRTY_MS ?? "").trim();
  if (raw === "") return 30 * 60 * 1000;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 30 * 60 * 1000;
  return Math.floor(n);
}

/**
 * Free slots that still reference a trip which is no longer running the AI pipeline
 * (e.g. completed/failed/idle, or deleted). Fixes stuck `idle` tasks when slots leaked.
 */
export async function reclaimPlanningSlotsForFinishedTrips() {
  const withTrip = await PlanningSlot.find({ tripId: { $ne: null } })
    .select("tripId")
    .lean();
  if (!withTrip.length) {
    return;
  }

  const idStrs = [
    ...new Set(
      withTrip
        .map((s) => String(s.tripId))
        .filter((id) => mongoose.Types.ObjectId.isValid(id) && id.length === 24)
    ),
  ];
  if (!idStrs.length) {
    return;
  }

  const oids = idStrs.map((id) => new mongoose.Types.ObjectId(id));
  const trips = await Trip.find({ _id: { $in: oids } }).select("_id state").lean();
  const stateById = new Map(trips.map((t) => [String(t._id), t.state]));

  const releaseOids = [];
  for (const id of idStrs) {
    const st = stateById.get(id);
    if (st == null || !ACTIVE_PIPELINE_STATES.has(st)) {
      releaseOids.push(new mongoose.Types.ObjectId(id));
    }
  }
  if (releaseOids.length) {
    await PlanningSlot.updateMany(
      { tripId: { $in: releaseOids } },
      { $set: { userId: null, tripId: null, traceId: "", startedAt: null } }
    );
  }

  // Hard guardrail: if a slot has been occupied for >30 minutes and the trip
  // still isn't completed, treat it as dirty and reclaim it.
  const overdueCutoff = new Date(Date.now() - readPlanningNonCompletedDirtyMs());
  const overdueSlots = withTrip.filter((s) => {
    if (!s?.startedAt) return false;
    const started = new Date(s.startedAt);
    if (Number.isNaN(started.getTime())) return false;
    if (started >= overdueCutoff) return false;
    const st = stateById.get(String(s.tripId));
    return st !== "completed";
  });
  if (overdueSlots.length) {
    const overdueTripIds = [
      ...new Set(
        overdueSlots
          .map((s) => String(s.tripId))
          .filter((id) => mongoose.Types.ObjectId.isValid(id) && id.length === 24)
      ),
    ].map((id) => new mongoose.Types.ObjectId(id));
    await PlanningSlot.updateMany(
      { tripId: { $in: overdueTripIds } },
      { $set: { userId: null, tripId: null, traceId: "", startedAt: null } }
    );
  }
}

/** Periodic, idempotent cleanup for stale/invalid slot occupancy. */
export async function reconcilePlanningSlots() {
  const max = readPlanningMaxConcurrent();
  const dirtyMs = readPlanningNonCompletedDirtyMs();
  if (dirtyMs > 0) {
    const cutoff = new Date(Date.now() - dirtyMs);
    const dirtyTrips = await Trip.find({
      updatedAt: { $lt: cutoff },
      state: { $nin: Array.from(FINAL_ALLOWED_STATES) },
    })
      .select("_id")
      .lean();

    if (dirtyTrips.length) {
      const dirtyIds = dirtyTrips.map((t) => t._id);
      await PlanningSlot.updateMany(
        { tripId: { $in: dirtyIds } },
        { $set: { userId: null, tripId: null, traceId: "", startedAt: null } }
      );
      await Trip.deleteMany({ _id: { $in: dirtyIds } });
    }
  }

  if (!max || max <= 0) {
    return;
  }
  await ensurePlanningSlots(max);
  await reclaimStalePlanningSlots(readPlanningSlotStaleMs(), max);
  await reclaimPlanningSlotsForFinishedTrips();
}

export function startPlanningSlotReconciler() {
  const everyMs = readPlanningReconcileMs();
  if (!everyMs || everyMs <= 0) {
    return null;
  }
  let running = false;
  const runOnce = async () => {
    if (running) return;
    running = true;
    try {
      await reconcilePlanningSlots();
    } catch (err) {
      console.warn("[planning_slot] periodic reconcile failed", err?.message || err);
    } finally {
      running = false;
    }
  };
  // fire once on startup, then interval
  void runOnce();
  return setInterval(() => {
    void runOnce();
  }, everyMs);
}

export async function ensurePlanningSlots(max) {
  if (!max || max <= 0) return;
  const ops = [];
  for (let i = 0; i < max; i++) {
    ops.push({
      updateOne: {
        filter: { slotIndex: i },
        update: {
          $setOnInsert: {
            slotIndex: i,
            userId: null,
            tripId: null,
            traceId: "",
            startedAt: null,
          },
        },
        upsert: true,
      },
    });
  }
  if (ops.length) {
    await PlanningSlot.bulkWrite(ops, { ordered: false });
  }
  // If max decreased (e.g. 2 -> 1), clear out-of-range occupied slots to avoid
  // accidental over-cap execution.
  await PlanningSlot.updateMany(
    { slotIndex: { $gte: max } },
    { $set: { userId: null, tripId: null, traceId: "", startedAt: null } }
  );
}

export async function reclaimStalePlanningSlots(staleMs, maxSlots) {
  if (!maxSlots || maxSlots <= 0 || !staleMs || staleMs <= 0) return;
  const cutoff = new Date(Date.now() - staleMs);
  await PlanningSlot.updateMany(
    {
      tripId: { $ne: null },
      startedAt: { $lt: cutoff },
    },
    { $set: { userId: null, tripId: null, traceId: "", startedAt: null } }
  );
}

export async function acquirePlanningSlot(tripId, traceId, userId, maxSlots) {
  const s = String(tripId);
  if (!mongoose.Types.ObjectId.isValid(s) || s.length !== 24) {
    return false;
  }
  const cap = Number(maxSlots);
  if (!Number.isFinite(cap) || cap <= 0) {
    return false;
  }
  const tid = new mongoose.Types.ObjectId(s);
  let uid = null;
  const us = String(userId ?? "");
  if (mongoose.Types.ObjectId.isValid(us) && us.length === 24) {
    uid = new mongoose.Types.ObjectId(us);
  }
  const now = new Date();
  const slot = await PlanningSlot.findOneAndUpdate(
    { ...activeSlotFilter(cap), tripId: null },
    {
      $set: {
        userId: uid,
        tripId: tid,
        traceId: String(traceId ?? ""),
        startedAt: now,
      },
    },
    { new: true, sort: { slotIndex: 1 } }
  );
  return slot != null;
}

export async function releasePlanningSlot(tripId) {
  const s = String(tripId);
  if (!mongoose.Types.ObjectId.isValid(s) || s.length !== 24) {
    return;
  }
  const tid = new mongoose.Types.ObjectId(s);
  await PlanningSlot.updateMany(
    { tripId: tid },
    { $set: { userId: null, tripId: null, traceId: "", startedAt: null } }
  );
}

export async function isPlanningSlotActiveForTrip(tripId, userId) {
  const ts = String(tripId ?? "");
  if (!mongoose.Types.ObjectId.isValid(ts) || ts.length !== 24) {
    return false;
  }
  const tid = new mongoose.Types.ObjectId(ts);
  const us = String(userId ?? "");
  const filter = { tripId: tid };
  if (mongoose.Types.ObjectId.isValid(us) && us.length === 24) {
    filter.$or = [{ userId: new mongoose.Types.ObjectId(us) }, { userId: null }];
  }
  const slot = await PlanningSlot.findOne(filter).select("_id").lean();
  return slot != null;
}

/**
 * Promote FIFO idle trips when slots are free.
 * @param {(tripId: string, payload: object, userId: import("mongoose").Types.ObjectId, token: string, traceId: string) => void} schedulePipeline
 */
export async function drainIdlePlanningQueue(schedulePipeline) {
  const max = readPlanningMaxConcurrent();
  if (!max || max <= 0) return;

  await reclaimPlanningSlotsForFinishedTrips();

  for (;;) {
    const busy = await PlanningSlot.countDocuments({
      ...activeSlotFilter(max),
      tripId: { $ne: null },
    });
    if (busy >= max) return;

    const t = await Trip.findOne({ state: "idle" }).sort({ createdAt: 1 }).lean();
    if (!t) return;

    const traceId = randomUUID();
    let acquired = await acquirePlanningSlot(t._id.toString(), traceId, t.userId, max);
    if (!acquired) {
      await reclaimPlanningSlotsForFinishedTrips();
      acquired = await acquirePlanningSlot(t._id.toString(), traceId, t.userId, max);
    }
    if (!acquired) return;

    const updated = await Trip.findOneAndUpdate(
      { _id: t._id, state: "idle" },
      { $set: { state: "generating" } },
      { new: true }
    );

    if (!updated) {
      await releasePlanningSlot(t._id.toString());
      continue;
    }

    let stored;
    try {
      stored = JSON.parse(updated.itineraryJson || "{}");
    } catch {
      stored = {};
    }
    const pythonPayload = tripRequestForPython(stored);

    schedulePipeline(
      updated._id.toString(),
      pythonPayload,
      updated.userId,
      "",
      traceId
    );
  }
}
