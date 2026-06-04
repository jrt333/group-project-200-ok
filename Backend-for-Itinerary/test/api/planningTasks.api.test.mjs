import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import planRoute from "../../route/plan.js";
import PlanningSlot from "../../models/PlanningSlot.js";
import Trip from "../../models/Trip.js";
import User from "../../models/User.js";
import {
  createJsonApp,
  makeToken,
  mockVerifiedUser,
  requestJson,
  TEST_JWT_SECRET,
  TEST_USER_ID,
} from "./apiTestUtils.js";

const originalUserFindById = User.findById;
const originalTripCountDocuments = Trip.countDocuments;
const originalTripCreate = Trip.create;
const originalTripFindById = Trip.findById;
const originalTripFindByIdAndUpdate = Trip.findByIdAndUpdate;
const originalTripFindOneAndUpdate = Trip.findOneAndUpdate;
const originalPlanningSlotUpdateMany = PlanningSlot.updateMany;

const taskId = "507f1f77bcf86cd799439012";

function authHeaders() {
  return { Authorization: `Bearer ${makeToken()}` };
}

beforeEach(() => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.PLANNING_MAX_CONCURRENT = "";
  process.env.PLANNING_MAX_QUEUE = "";
  mockVerifiedUser();
});

afterEach(() => {
  User.findById = originalUserFindById;
  Trip.countDocuments = originalTripCountDocuments;
  Trip.create = originalTripCreate;
  Trip.findById = originalTripFindById;
  Trip.findByIdAndUpdate = originalTripFindByIdAndUpdate;
  Trip.findOneAndUpdate = originalTripFindOneAndUpdate;
  PlanningSlot.updateMany = originalPlanningSlotUpdateMany;
});

describe("Planning tasks API", () => {
  it("GET /api/v1/trips/planning-tasks/running/count returns current user's running count", async () => {
    Trip.countDocuments = async (query) => {
      assert.deepEqual(query, {
        userId: TEST_USER_ID,
        state: { $in: ["generating", "userInputValidation", "draft"] },
      });
      return 2;
    };

    const app = createJsonApp("/api/v1/trips", planRoute);
    const res = await requestJson(app, "GET", "/api/v1/trips/planning-tasks/running/count", {
      headers: authHeaders(),
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      runningCount: 2,
      activeStates: ["generating", "userInputValidation", "draft"],
    });
  });

  it("POST /api/v1/trips/planning-tasks rejects invalid task input", async () => {
    const app = createJsonApp("/api/v1/trips", planRoute);
    const res = await requestJson(app, "POST", "/api/v1/trips/planning-tasks", {
      headers: authHeaders(),
      body: {
        landingAirport: "Queenstown",
        landingTime: "2026-06-01T10:00:00.000Z",
      },
    });

    assert.equal(res.status, 400);
    assert.match(res.body.message, /endTime/);
  });

  it("GET /api/v1/trips/planning-tasks/:taskId returns completed task result", async () => {
    const result = [{ date: "2026-06-01", events: [{ title: "Arrive" }] }];

    Trip.findById = (id) => {
      assert.equal(id, taskId);
      return {
        lean: async () => ({
          _id: { toString: () => taskId },
          userId: TEST_USER_ID,
          state: "completed",
          preferences: { budget: 1200, groupSize: 2 },
          itineraryJson: JSON.stringify({ budget: 2400, result }),
        }),
      };
    };

    const app = createJsonApp("/api/v1/trips", planRoute);
    const res = await requestJson(app, "GET", `/api/v1/trips/planning-tasks/${taskId}`, {
      headers: authHeaders(),
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      taskId,
      status: 4,
      message: "success",
      budget: 2400,
      workingHours: 0,
      salary: 0,
      remark: "",
      result,
    });
  });

  it("POST /api/v1/trips/planning-tasks/:taskId/terminate marks an owned active task terminated", async () => {
    Trip.findById = (id) => {
      assert.equal(id, taskId);
      return {
        lean: async () => ({
          _id: taskId,
          userId: TEST_USER_ID,
          state: "generating",
        }),
      };
    };
    Trip.findByIdAndUpdate = async (id, update) => {
      assert.equal(id, taskId);
      assert.equal(update.state, "terminated");
      assert.match(update.itineraryJson, /terminated_by_user/);
      return {};
    };
    PlanningSlot.updateMany = async () => ({ modifiedCount: 1 });

    const app = createJsonApp("/api/v1/trips", planRoute);
    const res = await requestJson(app, "POST", `/api/v1/trips/planning-tasks/${taskId}/terminate`, {
      headers: authHeaders(),
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      taskId,
      terminated: true,
      message: "Task has been terminated.",
    });
  });
});
