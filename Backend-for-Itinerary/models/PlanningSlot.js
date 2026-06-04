import mongoose from "mongoose";

const PlanningSlotSchema = new mongoose.Schema(
  {
    slotIndex: { type: Number, required: true, unique: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Trip",
      default: null,
      index: true,
    },
    traceId: { type: String, default: "" },
    startedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "planning_slots" }
);

PlanningSlotSchema.index({ userId: 1, tripId: 1 }, { sparse: true });

export default mongoose.model("PlanningSlot", PlanningSlotSchema);
