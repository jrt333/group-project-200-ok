import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import PlanningRoundLog from "../models/PlanningRoundLog.js";
import Trip from "../models/Trip.js";
import {
  runCheckReviseLoop,
  runItineraryPlanner,
  runUserInputValidation,
} from "../utils/runItineraryAI.js";
import {
  appendPlanningSessionMessageForTrip,
  ensurePlanningSessionForTrip,
  preparePlannerSessionHints,
  updatePlanningSessionSummariesForTrip,
} from "../utils/planningSession.js";
import {
  acquirePlanningSlot,
  drainIdlePlanningQueue,
  ensurePlanningSlots,
  isPlanningSlotActiveForTrip,
  readPlanningMaxConcurrent,
  readPlanningMaxQueue,
  readPlanningSlotStaleMs,
  reclaimPlanningSlotsForFinishedTrips,
  reclaimStalePlanningSlots,
  releasePlanningSlot,
} from "../utils/planningConcurrency.js";
import { tripRequestForPython } from "../utils/tripRequestForPython.js";
import { readTripPlannerRemark } from "../utils/tripUserRemark.js";
import {
  recordTripCompleted,
  recordTripFailed,
  recordTripTerminated,
} from "../services/metricsRecorder.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Fallback demo when trip missing or unexpected shape */
const completedStatusDemo = JSON.parse(
  readFileSync(join(__dirname, "planningTaskDemo.json"), "utf8")
);
const TERMINATED_MESSAGE = "Task has been terminated.";
const IMMUTABLE_TERMINAL_STATES = ["terminated", "completed", "failed"];

/**
 * Read the configured tour-guide hourly rate (NZD/hour) from env.
 * Falls back to 50 NZD/hour when GUIDE_HOURLY_RATE is missing or invalid,
 * matching the constant used by the frontend tour-guide screens.
 */
function readGuideHourlyRate() {
  const raw = Number(process.env.GUIDE_HOURLY_RATE);
  if (Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  return 50;
}

/**
 * Normalize the workingHours / salary fields on a plan payload.
 * - When isNeedGuide !== 1: both fields are forced to 0.
 * - When isNeedGuide === 1: workingHours stays as the AI-estimated value (≥0)
 *   and salary is recomputed deterministically as workingHours * hourlyRate
 *   so the JS layer is the single source of truth even if the model drifted.
 * Always returns a new object; never mutates the input.
 */
function applyGuideCompensation(planPayload, isNeedGuide, hourlyRate) {
  const base =
    planPayload && typeof planPayload === "object" ? { ...planPayload } : {};
  const needGuide = Number(isNeedGuide) === 1;
  if (!needGuide) {
    base.workingHours = 0;
    base.salary = 0;
    return base;
  }
  const rate = Number.isFinite(hourlyRate) && hourlyRate > 0 ? hourlyRate : 0;
  const rawHours = Number(base.workingHours);
  const hours = Number.isFinite(rawHours) && rawHours > 0
    ? Math.round(rawHours)
    : 0;
  base.workingHours = hours;
  base.salary = Number((hours * rate).toFixed(2));
  return base;
}

function buildTripFromRequest(body, userId) {
  const landingTime = body.landingTime ?? body.startTime;
  const endTime = body.endTime;
  const destination = String(body.landingAirport ?? body.region ?? "").trim();

  if (!landingTime || !endTime) {
    const err = new Error("landingTime/startTime and endTime are required");
    err.statusCode = 400;
    throw err;
  }
  if (!destination) {
    const err = new Error("landingAirport (or region) is required");
    err.statusCode = 400;
    throw err;
  }

  const startDate = new Date(landingTime);
  const endDate = new Date(endTime);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    const err = new Error("Invalid date format for landingTime or endTime");
    err.statusCode = 400;
    throw err;
  }
  if (endDate <= startDate) {
    const err = new Error("endTime must be after landingTime");
    err.statusCode = 400;
    throw err;
  }

  const msPerDay = 86400000;
  const duration = Math.max(1, Math.ceil((endDate - startDate) / msPerDay));

  const budgetRaw = body.budget;
  let budgetAmount;
  if (
    typeof budgetRaw === "number" &&
    Number.isInteger(budgetRaw) &&
    budgetRaw >= 1 &&
    budgetRaw <= 5
  ) {
    budgetAmount = budgetRaw * 1000;
  } else {
    const n = Number(budgetRaw);
    budgetAmount = Number.isFinite(n) && n > 0 ? n : 3000;
  }

  let title = "Trip plan";
  if (body.activity != null && String(body.activity).trim()) {
    title = String(body.activity).trim();
  } else if (body.activityId != null) {
    title = `Trip plan #${body.activityId}`;
  }

  const groupSize = Number(body.travellers ?? body.travelers) || 1;
  const transport = String(body.travelMode ?? "").trim() || "unspecified";

  const activityStr = body.activity != null ? String(body.activity) : "";
  const categories = activityStr
    ? [activityStr.split(/[,，]/)[0].trim().toLowerCase().slice(0, 48)].filter(Boolean)
    : [];

  const isNeedGuide =
    Number(body.isNeedGuide ?? body.is_need_guide) === 1 ? 1 : 0;

  const remarkTrimmed = String(body.remark ?? "").trim().slice(0, 500);

  const storedRequest = {
    landingAirport: body.landingAirport ?? body.region ?? "",
    landingTime: body.landingTime ?? body.startTime,
    endTime: body.endTime,
    departureAirport: body.departureAirport ?? "",
    departureTime: body.departureTime ?? "",
    budget: body.budget,
    activity:
      body.activity != null && String(body.activity).trim()
        ? String(body.activity).trim()
        : body.activityId != null
          ? `Trip plan #${body.activityId}`
          : undefined,
    travellers: body.travellers ?? body.travelers,
    travelMode: body.travelMode,
    isNeedGuide,
    remark: remarkTrimmed,
  };

  return {
    userId,
    title,
    destination,
    startDate,
    endDate,
    duration,
    preferences: {
      budget: budgetAmount,
      groupSize,
      transport,
      categories,
      physicalLevel: "moderate",
      userNote: remarkTrimmed,
    },
    itineraryJson: JSON.stringify(storedRequest),
    state: "idle",
    isFavourited: false,
  };
}

function friendlyPipelineErrorMessage(rawError) {
  const raw = String(rawError ?? "").trim();
  const msg = raw.toLowerCase();

  if (msg.includes("geocode cap exceeded")) {
    return "Location lookup limit reached. Please try again in a few minutes.";
  }
  if (msg.includes("nearby search cap exceeded")) {
    return "Nearby places lookup limit reached. Please try again in a few minutes.";
  }
  if (msg.includes("place details cap exceeded")) {
    return "Place details lookup limit reached. Please try again in a few minutes.";
  }
  if (msg.includes("photo url cap exceeded")) {
    return "Photo lookup limit reached. Please try again in a few minutes.";
  }
  if (msg.includes("distance matrix elements cap exceeded")) {
    return "Route calculation limit reached. Please try again in a few minutes.";
  }
  if (msg.includes("timeout")) {
    return "Planning took too long. Please try again shortly.";
  }
  if (msg.includes("gemini_api_key is missing") || msg.includes("google_maps_api_key is missing")) {
    return "Service is temporarily unavailable due to server configuration.";
  }
  if (msg.includes("triprequest")) {
    return "Your trip request format is invalid. Please review the required fields and try again.";
  }
  if (
    msg.includes("empty stdout") ||
    msg.includes("json.parse") ||
    msg.includes("jsondecodeerror") ||
    msg.includes("expecting property name enclosed in double quotes")
  ) {
    return "Planner returned an invalid response. Please try again.";
  }
  return "Planning failed due to a temporary service issue. Please try again.";
}

function makeTaskTerminatedError() {
  const err = new Error(TERMINATED_MESSAGE);
  err.code = "TASK_TERMINATED";
  return err;
}

async function updateTripStateSafely(tripId, nextState, itineraryPayload) {
  const update = { state: nextState };
  if (itineraryPayload !== undefined) {
    update.itineraryJson =
      typeof itineraryPayload === "string"
        ? itineraryPayload
        : JSON.stringify(itineraryPayload);
  }
  return Trip.findOneAndUpdate(
    { _id: tripId, state: { $nin: IMMUTABLE_TERMINAL_STATES } },
    update,
    { new: true }
  );
}

async function ensureTaskNotTerminated(tripId, userId) {
  const cap = readPlanningMaxConcurrent();
  if (cap <= 0) {
    return;
  }
  const active = await isPlanningSlotActiveForTrip(tripId, userId);
  if (!active) {
    throw makeTaskTerminatedError();
  }
}

/**
 * Async pipeline: ensure planning_sessions → runUserInputValidation and run.py in parallel;
 * persist validation first; if invalid, discard run.py (no draft DB update); if valid, use run.py then check_revise_loop.
 * run.py uses preparePlannerSessionHints before validation finishes (session without this request’s new summaries yet).
 */
function logTiming(id, traceId, label, startMs) {
  const elapsed = ((Date.now() - startMs) / 1000).toFixed(1);
  console.log(`[pipeline:${id} trace:${traceId}] ${label} | +${elapsed}s from start`);
}

function persistPlanningRoundLogsAsync(
  tripId,
  userId,
  traceId,
  tripRequestSnapshot,
  finalPayload
) {
  const roundLogs = Array.isArray(finalPayload?.roundLogs)
    ? finalPayload.roundLogs
    : [];
  if (!roundLogs.length) {
    return;
  }

  const bestScore =
    typeof finalPayload?.bestScore === "number" &&
    Number.isFinite(finalPayload.bestScore)
      ? finalPayload.bestScore
      : null;

  setImmediate(() => {
    const docs = roundLogs
      .map((item, idx) => {
        const roundIndexRaw = Number(item?.roundIndex);
        const roundIndex = Number.isInteger(roundIndexRaw) && roundIndexRaw > 0
          ? roundIndexRaw
          : idx + 1;
        return {
          tripId,
          userId,
          traceId: traceId || "",
          roundIndex,
          score: Number.isFinite(Number(item?.score))
            ? Number(item.score)
            : 0,
          passed: Boolean(item?.passed),
          bestScoreAtCompletion: bestScore,
          checkResult: item?.checkResult ?? null,
          tripRequestSnapshot: tripRequestSnapshot ?? null,
          planSnapshot: item?.planSnapshot ?? null,
          revisedPlanSnapshot: item?.revisedPlanSnapshot ?? null,
          priorFeedback:
            typeof item?.priorFeedback === "string" ? item.priorFeedback : "",
          priorResearchSummary:
            typeof item?.priorResearchSummary === "string"
              ? item.priorResearchSummary
              : "",
          feedbackAccumulated:
            typeof item?.feedbackAccumulated === "string"
              ? item.feedbackAccumulated
              : "",
        };
      })
      .filter((d) => Number.isInteger(d.roundIndex) && d.roundIndex > 0);

    if (!docs.length) {
      return;
    }

    PlanningRoundLog.bulkWrite(
      docs.map((doc) => ({
        updateOne: {
          filter: { tripId: doc.tripId, roundIndex: doc.roundIndex },
          update: { $set: doc },
          upsert: true,
        },
      })),
      { ordered: false }
    ).catch((err) => {
      console.warn(
        "[planning_round_logs] async persist failed for trip",
        String(tripId),
        err?.message || err
      );
    });
  });
}

function scheduleTripAiPipeline(tripId, pythonPayload, userId, currentToken, traceId) {
  const id = String(tripId);
  const pipelineStart = Date.now();
  console.log(`[pipeline:${id} trace:${traceId}] START — task created`);

  (async () => {
    try {
      try {
        await ensurePlanningSessionForTrip(
          userId,
          id,
          pythonPayload,
          id,
          currentToken
        );
      } catch (e) {
        console.warn(
          "[planning_session] ensure failed for trip",
          id,
          e?.message || e
        );
      }

      try {
      await ensureTaskNotTerminated(id, userId);
      const plannerHints = await preparePlannerSessionHints(
        userId,
        currentToken
      );
      const validationP = runUserInputValidation(pythonPayload, id, traceId);
      const plannerP = runItineraryPlanner(id, pythonPayload, plannerHints, traceId).then(
        (payload) => ({ ok: true, payload }),
        (err) => ({ ok: false, err })
      );

      const validation = await validationP;
      await ensureTaskNotTerminated(id, userId);
      await updateTripStateSafely(id, "userInputValidation", validation);
      logTiming(id, traceId, "status 2 — userInputValidation done", pipelineStart);

      await updatePlanningSessionSummariesForTrip(id, {
        contextSummary: validation.contextSummary,
        preferenceSummary: validation.preferenceSummary,
      });

      await appendPlanningSessionMessageForTrip(
        id,
        "assistant",
        `[pipeline] userInputValidation: ${JSON.stringify({
          valid: validation.valid,
          reason: validation.reason ?? "",
        })}`
      );

      if (validation.valid === false) {
        const plannerResult = await plannerP;
        if (!plannerResult.ok) {
          console.warn(
            "[trip AI pipeline] run.py finished after failed validation (discarded)",
            id,
            plannerResult.err?.message || plannerResult.err
          );
        }
        return;
      }

      const plannerResult = await plannerP;
      await ensureTaskNotTerminated(id, userId);
      if (!plannerResult.ok) {
        throw plannerResult.err;
      }

      const isNeedGuide = Number(pythonPayload?.isNeedGuide) === 1 ? 1 : 0;
      const guideHourlyRate = readGuideHourlyRate();

      const planPayload = applyGuideCompensation(
        plannerResult.payload,
        isNeedGuide,
        guideHourlyRate
      );
      await updateTripStateSafely(id, "draft", planPayload);
      logTiming(id, traceId, "status 3 — draft generated", pipelineStart);

      await appendPlanningSessionMessageForTrip(
        id,
        "assistant",
        "[pipeline] draft itinerary generated"
      );

      let finalPayload;
      let fallbackToDraft = false;
      try {
        await ensureTaskNotTerminated(id, userId);
        finalPayload = await runCheckReviseLoop(pythonPayload, planPayload, id, traceId);
      } catch (refineErr) {
        fallbackToDraft = true;
        const detail = String(refineErr?.message || refineErr).slice(0, 2000);
        console.warn(
          "[trip AI pipeline] check_revise_loop failed, fallback to draft",
          id,
          detail
        );
        finalPayload = {
          ...planPayload,
          _fallback: {
            usedDraft: true,
            stage: "check_revise_loop",
            reason: "refine_failed",
            detail,
          },
        };
      }

      finalPayload = applyGuideCompensation(
        finalPayload,
        isNeedGuide,
        guideHourlyRate
      );
      const remarkForTrip = String(pythonPayload?.remark ?? "")
        .trim()
        .slice(0, 500);
      finalPayload = { ...finalPayload, remark: remarkForTrip };
      await updateTripStateSafely(id, "completed", finalPayload);
      persistPlanningRoundLogsAsync(id, userId, traceId, pythonPayload, finalPayload);
      const totalMsCompleted = Date.now() - pipelineStart;
      const totalSec = (totalMsCompleted / 1000).toFixed(1);
      logTiming(
        id,
        traceId,
        `status 4 — completed (total: ${totalSec}s)`,
        pipelineStart
      );
      await recordTripCompleted({
        totalMs: totalMsCompleted,
        fallbackToDraft,
      });

      await appendPlanningSessionMessageForTrip(
        id,
        "assistant",
        fallbackToDraft
          ? "[pipeline] planning completed (fallback to draft after refine failure)"
          : "[pipeline] planning completed"
      );
    } catch (err) {
      console.error("[trip AI pipeline] failed for trip", id, err);
      const raw = String(err?.message || err);
      const friendly = err?.code === "TASK_TERMINATED"
        ? TERMINATED_MESSAGE
        : friendlyPipelineErrorMessage(raw);
      if (err?.code === "TASK_TERMINATED") {
        await Trip.findByIdAndUpdate(id, {
          state: "terminated",
          itineraryJson: JSON.stringify({
            _error: true,
            message: friendly,
            detail: raw.slice(0, 8000),
          }),
        });
        await recordTripTerminated();
      } else {
        await updateTripStateSafely(id, "failed", {
          _error: true,
          message: friendly,
          detail: raw.slice(0, 8000),
        });
        await recordTripFailed({ totalMs: Date.now() - pipelineStart });
      }
      await appendPlanningSessionMessageForTrip(
        id,
        "assistant",
        `[pipeline] failed: ${friendly} | detail=${raw.slice(0, 8000)}`
      );
    }
    } finally {
      try {
        await releasePlanningSlot(id);
        const cap = readPlanningMaxConcurrent();
        if (cap > 0) {
          await reclaimStalePlanningSlots(
            readPlanningSlotStaleMs(),
            cap
          );
          await reclaimPlanningSlotsForFinishedTrips();
          await drainIdlePlanningQueue(scheduleTripAiPipeline);
        }
      } catch (e) {
        console.warn(
          "[planning_slot] finally cleanup failed",
          id,
          e?.message || e
        );
      }
    }
  })();
}

/** POST /api/v1/trips/planning-tasks — body: user_trip_request.json */
export const createPlanningTask = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const maxQueue = readPlanningMaxQueue();
    if (maxQueue > 0) {
      const idleCount = await Trip.countDocuments({ state: "idle" });
      if (idleCount >= maxQueue) {
        return res.status(503).json({
          message: "Service is busy. Please try again later.",
          queueLimit: maxQueue,
        });
      }
    }

    const pythonPayload = tripRequestForPython(req.body ?? {});
    const payload = buildTripFromRequest(req.body ?? {}, userId);
    const trip = await Trip.create(payload);

    const authHeader = req.headers.authorization?.trim() || "";
    const currentToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    const traceId = randomUUID();

    res.status(202).json({
      taskId: trip._id.toString(),
      traceId,
      state: "idle",
      status: 0,
      queued: false,
      schedulingPending: true,
      createdAt: trip.createdAt.toISOString(),
    });

    void (async () => {
      try {
        const maxConcurrent = readPlanningMaxConcurrent();

        if (maxConcurrent > 0) {
          await ensurePlanningSlots(maxConcurrent);
          await reclaimStalePlanningSlots(
            readPlanningSlotStaleMs(),
            maxConcurrent
          );
          await reclaimPlanningSlotsForFinishedTrips();
          let acquired = await acquirePlanningSlot(
            trip._id.toString(),
            traceId,
            userId,
            maxConcurrent
          );
          if (!acquired) {
            await reclaimPlanningSlotsForFinishedTrips();
            acquired = await acquirePlanningSlot(
              trip._id.toString(),
              traceId,
              userId,
              maxConcurrent
            );
          }
          if (!acquired) {
            console.warn(
              "[createPlanningTask] no free planning slot after reclaim; trip stays idle until a slot frees",
              trip._id.toString()
            );
            return;
          }
          const promoted = await Trip.findOneAndUpdate(
            { _id: trip._id, state: "idle" },
            { $set: { state: "generating" } },
            { new: true }
          );
          if (!promoted) {
            await releasePlanningSlot(trip._id.toString());
            return;
          }
          scheduleTripAiPipeline(
            trip._id.toString(),
            pythonPayload,
            userId,
            currentToken,
            traceId
          );
        } else {
          const promoted = await Trip.findOneAndUpdate(
            { _id: trip._id, state: "idle" },
            { $set: { state: "generating" } },
            { new: true }
          );
          if (!promoted) {
            return;
          }
          scheduleTripAiPipeline(
            trip._id.toString(),
            pythonPayload,
            userId,
            currentToken,
            traceId
          );
        }
      } catch (err) {
        console.error(
          "[createPlanningTask] background scheduling failed",
          trip._id?.toString(),
          err
        );
        try {
          await releasePlanningSlot(trip._id.toString());
        } catch {
          /* ignore */
        }
        try {
          await updateTripStateSafely(trip._id, "failed", {
            _error: true,
            message: "Could not start planning task.",
            detail: String(err?.message || err).slice(0, 2000),
          });
        } catch {
          /* ignore */
        }
      }
    })().catch((err) => {
      console.error("[createPlanningTask] background unhandled", err);
    });
  } catch (error) {
    const code = error.statusCode || 500;
    if (code === 400) {
      return res.status(400).json({ message: error.message });
    }
    console.error(error);
    return res.status(500).json({ message: "Failed to create planning task" });
  }
};

/** GET /api/v1/trips/planning-tasks/running/count */
export const getMyRunningPlanningTaskCount = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }
    const activeStates = ["generating", "userInputValidation", "draft"];
    const runningCount = await Trip.countDocuments({
      userId,
      state: { $in: activeStates },
    });
    return res.status(200).json({
      runningCount,
      activeStates,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Failed to get running planning task count" });
  }
};

/** POST /api/v1/trips/planning-tasks/:taskId/terminate */
export const terminatePlanningTask = async (req, res) => {
  const { taskId } = req.params;
  try {
    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }
    if (!mongoose.Types.ObjectId.isValid(taskId) || String(taskId).length !== 24) {
      return res.status(400).json({ message: "Invalid taskId" });
    }

    const trip = await Trip.findById(taskId).lean();
    if (!trip) {
      return res.status(404).json({ message: "Planning task not found" });
    }
    if (String(trip.userId) !== String(userId)) {
      return res.status(403).json({ message: "Forbidden" });
    }
    if (trip.state === "completed") {
      return res.status(200).json({ taskId, terminated: false, message: "Task already completed" });
    }
    if (trip.state === "failed") {
      return res.status(200).json({ taskId, terminated: false, message: "Task already finished" });
    }
    if (trip.state === "terminated") {
      return res.status(200).json({ taskId, terminated: false, message: "Task already terminated" });
    }

    await Trip.findByIdAndUpdate(taskId, {
      state: "terminated",
      itineraryJson: JSON.stringify({
        _error: true,
        message: TERMINATED_MESSAGE,
        detail: "terminated_by_user",
      }),
    });
    await releasePlanningSlot(taskId);

    const cap = readPlanningMaxConcurrent();
    if (cap > 0) {
      await reclaimStalePlanningSlots(readPlanningSlotStaleMs(), cap);
      await reclaimPlanningSlotsForFinishedTrips();
      await drainIdlePlanningQueue(scheduleTripAiPipeline);
    }

    return res.status(200).json({
      taskId,
      terminated: true,
      message: TERMINATED_MESSAGE,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Failed to terminate planning task" });
  }
};

/** GET /api/v1/trips/planning-tasks/:taskId */
export const getPlanningTaskStatus = async (req, res) => {
  const { taskId } = req.params;

  try {
    if (mongoose.Types.ObjectId.isValid(taskId) && String(taskId).length === 24) {
      const trip = await Trip.findById(taskId).lean();
      if (trip) {
        const perPersonBudget = trip.preferences?.budget ?? completedStatusDemo.budget;
        const budget = perPersonBudget * (trip.preferences?.groupSize ?? 1);
        const tid = trip._id.toString();
        const plannerRemark = readTripPlannerRemark(trip);

        if (trip.state === "terminated") {
          return res.status(200).json({
            taskId: tid,
            status: 5,
            message: TERMINATED_MESSAGE,
            budget,
            remark: plannerRemark,
          });
        }

        if (trip.state === "failed") {
          let msg = "Planning failed";
          try {
            const j = JSON.parse(trip.itineraryJson || "{}");
            if (j._error && j.message) {
              msg = j.message;
            }
          } catch {
            /* ignore */
          }
          return res.status(200).json({
            taskId: tid,
            status: 5,
            message: msg,
            budget,
            remark: plannerRemark,
          });
        }

        if (trip.state === "idle") {
          return res.status(200).json({
            taskId: tid,
            state: "idle",
            status: 0,
            message:
              "idle — not started yet, or queued waiting for a planning slot",
            budget,
            remark: plannerRemark,
          });
        }

        if (trip.state === "generating") {
          return res.status(200).json({
            taskId: tid,
            status: 1,
            message: "validating",
            budget,
            remark: plannerRemark,
          });
        }

        if (trip.state === "userInputValidation") {
          try {
            const j = JSON.parse(trip.itineraryJson || "{}");
            if (j.valid === false) {
              return res.status(200).json({
                taskId: tid,
                status: 5,
                message: j.reason || "Trip request did not pass validation.",
                budget,
                remark: plannerRemark,
              });
            }
          } catch {
            /* fall through */
          }
          return res.status(200).json({
            taskId: tid,
            status: 2,
            message: "generating draft plan",
            budget,
            remark: plannerRemark,
          });
        }

        if (trip.state === "draft") {
          return res.status(200).json({
            taskId: tid,
            status: 3,
            message: "refining plan",
            budget,
            remark: plannerRemark,
          });
        }

        if (trip.state === "completed" && trip.itineraryJson) {
          try {
            const parsed = JSON.parse(trip.itineraryJson);
            if (
              parsed &&
              typeof parsed === "object" &&
              Array.isArray(parsed.result)
            ) {
              const workingHours = Number.isFinite(Number(parsed.workingHours))
                ? Number(parsed.workingHours)
                : 0;
              const salary = Number.isFinite(Number(parsed.salary))
                ? Number(parsed.salary)
                : 0;
              return res.status(200).json({
                taskId: tid,
                status: 4,
                message: "success",
                budget: typeof parsed.budget === "number" ? parsed.budget : budget,
                workingHours,
                salary,
                remark: plannerRemark,
                result: parsed.result,
              });
            }
          } catch {
            /* fall through */
          }
        }

        return res.status(200).json({
          ...completedStatusDemo,
          taskId: tid,
          budget,
          remark: plannerRemark,
        });
      }
    }

    return res.status(200).json({
      taskId,
      status: 5,
      message: "Planning task not found",
      budget: completedStatusDemo.budget,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Failed to load planning task status" });
  }
};

export {
  applyGuideCompensation,
  buildTripFromRequest,
  friendlyPipelineErrorMessage,
  readGuideHourlyRate,
};
