import mongoose from "mongoose";
import PlanningSession from "../models/PlanningSession.js";

function ttlMs() {
  const n = Number(process.env.PLANNING_SESSION_TTL_MS);
  return Number.isFinite(n) && n > 0 ? n : 30 * 60 * 1000;
}

function nextExpiry() {
  return new Date(Date.now() + ttlMs());
}

function maxStoredMessages() {
  const n = Number(process.env.PLANNING_SESSION_MAX_MESSAGES);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 200) : 20;
}

function toTripObjectId(tripId) {
  if (tripId instanceof mongoose.Types.ObjectId) {
    return tripId;
  }
  const s = String(tripId);
  if (!mongoose.Types.ObjectId.isValid(s) || s.length !== 24) {
    return null;
  }
  return new mongoose.Types.ObjectId(s);
}

function clonePayload(seedPayload) {
  if (seedPayload == null) {
    return {};
  }
  try {
    return JSON.parse(JSON.stringify(seedPayload));
  } catch {
    return { _raw: String(seedPayload) };
  }
}

/**
 * One active session per user: create or update tripId, token policy, recent inputs, user message.
 * @param {string} currentToken - Bearer secret without "Bearer " prefix
 */
export async function ensurePlanningSessionForTrip(
  userId,
  tripId,
  seedPayload,
  planningTaskId,
  currentToken
) {
  const tripOid = toTripObjectId(tripId);
  const taskOid = toTripObjectId(planningTaskId);
  if (!tripOid || !taskOid) {
    return;
  }

  const text =
    typeof seedPayload === "string"
      ? seedPayload
      : JSON.stringify(seedPayload, null, 2);

  const token = String(currentToken ?? "");
  const recentEntry = { taskId: taskOid, payload: clonePayload(seedPayload) };

  let session = await PlanningSession.findOne({ userId, status: "active" });

  if (!session) {
    await PlanningSession.create({
      userId,
      tripId: tripOid,
      status: "active",
      sessionToken: token,
      recentUserInputs: [recentEntry],
      messages: [
        {
          role: "user",
          content: text.slice(0, 32000),
          createdAt: new Date(),
        },
      ],
      lastActivityAt: new Date(),
      expiresAt: nextExpiry(),
    });
    return;
  }

  const prev = session.sessionToken || "";
  if (prev !== token) {
    session.sessionToken = token;
    session.contextSummary = "";
  }
  session.tripId = tripOid;
  const prevRecent = Array.isArray(session.recentUserInputs)
    ? session.recentUserInputs
    : [];
  session.recentUserInputs = [...prevRecent, recentEntry].slice(-5);
  session.messages.push({
    role: "user",
    content: text.slice(0, 32000),
    createdAt: new Date(),
  });
  const cap = maxStoredMessages();
  if (session.messages.length > cap) {
    session.messages = session.messages.slice(-cap);
  }
  session.lastActivityAt = new Date();
  session.expiresAt = nextExpiry();
  await session.save();
}

/**
 * Appends one message to the active planning session for this trip (if any).
 */
export async function appendPlanningSessionMessageForTrip(tripId, role, content) {
  if (!["user", "assistant", "system"].includes(role)) {
    return;
  }
  const tripOid = toTripObjectId(tripId);
  if (!tripOid) {
    return;
  }

  const body = String(content ?? "").slice(0, 32000);
  if (!body) {
    return;
  }

  const session = await PlanningSession.findOne({
    tripId: tripOid,
    status: "active",
  });
  if (!session) {
    return;
  }

  session.messages.push({
    role,
    content: body,
    createdAt: new Date(),
  });
  const cap = maxStoredMessages();
  if (session.messages.length > cap) {
    session.messages = session.messages.slice(-cap);
  }
  session.lastActivityAt = new Date();
  session.expiresAt = nextExpiry();
  await session.save();
}

/**
 * Writes DeepSeek-derived summaries onto the active planning session for this trip.
 */
export async function updatePlanningSessionSummariesForTrip(tripId, summaries) {
  const tripOid = toTripObjectId(tripId);
  if (!tripOid) {
    return;
  }
  const ctx = String(summaries?.contextSummary ?? "").slice(0, 64000);
  const pref = String(summaries?.preferenceSummary ?? "").slice(0, 64000);
  await PlanningSession.findOneAndUpdate(
    { tripId: tripOid, status: "active" },
    {
      $set: {
        contextSummary: ctx,
        preferenceSummary: pref,
        lastActivityAt: new Date(),
        expiresAt: nextExpiry(),
      },
    }
  );
}

function normalizeRecentForPlanner(arr) {
  if (!Array.isArray(arr)) {
    return [];
  }
  return arr
    .map((x) => ({
      taskId:
        x.taskId != null && x.taskId.toString
          ? x.taskId.toString()
          : String(x.taskId ?? ""),
      payload:
        x.payload != null && typeof x.payload === "object"
          ? x.payload
          : {},
    }))
    .filter((x) => x.taskId && String(x.taskId).length === 24)
    .slice(-5);
}

/**
 * Before run.py: if active session for user exists and token differs from current, update token and clear contextSummary.
 * Returns hints for run.py (contextSummary, preferenceSummary, recent_user_inputs).
 */
export async function preparePlannerSessionHints(userId, currentToken) {
  const token = String(currentToken ?? "");
  const session = await PlanningSession.findOne({
    userId,
    status: "active",
  });
  if (!session) {
    return {
      contextSummary: "",
      preferenceSummary: "",
      recentUserInputs: [],
    };
  }

  const prev = session.sessionToken || "";
  if (prev !== token) {
    session.sessionToken = token;
    session.contextSummary = "";
    session.lastActivityAt = new Date();
    session.expiresAt = nextExpiry();
    await session.save();
  }

  const fresh = await PlanningSession.findById(session._id).lean();
  if (!fresh) {
    return {
      contextSummary: "",
      preferenceSummary: "",
      recentUserInputs: [],
    };
  }
  return {
    contextSummary: String(fresh.contextSummary ?? ""),
    preferenceSummary: String(fresh.preferenceSummary ?? ""),
    recentUserInputs: normalizeRecentForPlanner(fresh.recentUserInputs),
  };
}
