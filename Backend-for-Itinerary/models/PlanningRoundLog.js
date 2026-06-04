import mongoose from "mongoose";

const planningRoundLogSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Trip",
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    traceId: { type: String, default: "", index: true },
    roundIndex: { type: Number, required: true },
    score: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
    bestScoreAtCompletion: { type: Number, default: null },
    checkResult: { type: mongoose.Schema.Types.Mixed, default: null },
    tripRequestSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    planSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    revisedPlanSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    priorFeedback: { type: String, default: "" },
    priorResearchSummary: { type: String, default: "" },
    feedbackAccumulated: { type: String, default: "" },
  },
  { timestamps: true, collection: "planning_round_logs" }
);

planningRoundLogSchema.index({ tripId: 1, roundIndex: 1 }, { unique: true });
planningRoundLogSchema.index({ createdAt: -1 });
planningRoundLogSchema.index({ score: -1 });

export default mongoose.model("PlanningRoundLog", planningRoundLogSchema);
