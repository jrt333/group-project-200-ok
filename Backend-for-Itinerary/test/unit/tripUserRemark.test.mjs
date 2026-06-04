import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readTripPlannerRemark } from "../../utils/tripUserRemark.js";

describe("readTripPlannerRemark", () => {
  it("prefers preferences.userNote over itineraryJson.remark", () => {
    const trip = {
      preferences: { userNote: "  Prefer walking  " },
      itineraryJson: JSON.stringify({ remark: "ignored", result: [] }),
    };
    assert.equal(readTripPlannerRemark(trip), "Prefer walking");
  });

  it("reads remark from itineraryJson when userNote is empty", () => {
    const trip = {
      preferences: { budget: 100 },
      itineraryJson: JSON.stringify({ remark: " No rush ", result: [{ date: "2026-01-01", events: [] }] }),
    };
    assert.equal(readTripPlannerRemark(trip), "No rush");
  });

  it("returns empty string for invalid input", () => {
    assert.equal(readTripPlannerRemark(null), "");
    assert.equal(readTripPlannerRemark(undefined), "");
  });
});
