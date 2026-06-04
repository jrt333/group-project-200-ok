import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ["user", "assistant", "system"],
      required: true,
    },
    content: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const recentUserInputSchema = new mongoose.Schema(
  {
    taskId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { _id: false }
);

/**
 * Per-user planning chat context (messages + optional AI summaries).
 * Stored in MongoDB collection "planning_sessions".
 */
const planningSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Trip",
      default: null,
    },
    status: {
      type: String,
      enum: ["active", "archived", "expired"],
      default: "active",
      index: true,
    },
    /** Last Bearer token (without "Bearer " prefix) used for this session; mismatch clears contextSummary before planner. */
    sessionToken: { type: String, default: "" },
    /** Up to 5 most recent planning task payloads with task (trip) ids. */
    recentUserInputs: { type: [recentUserInputSchema], default: [] },
    /** Rolling AI summary of the conversation for model context */
    contextSummary: { type: String, default: "" },
    /** Optional distilled preferences from this session */
    preferenceSummary: { type: String, default: "" },
    messages: { type: [messageSchema], default: [] },
    lastActivityAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "planning_sessions" }
);

planningSessionSchema.index({ userId: 1, updatedAt: -1 });
planningSessionSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: "active" } }
);

export default mongoose.model("PlanningSession", planningSessionSchema);
