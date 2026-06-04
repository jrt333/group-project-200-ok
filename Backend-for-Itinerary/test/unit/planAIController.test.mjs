import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  applyGuideCompensation,
  buildTripFromRequest,
  createPlanningTask,
  friendlyPipelineErrorMessage,
  getMyRunningPlanningTaskCount,
  getPlanningTaskStatus,
  readGuideHourlyRate,
  terminatePlanningTask,
} from "../../controllers/planAIController.js";
import Trip from "../../models/Trip.js";
import PlanningSlot from "../../models/PlanningSlot.js";

const originalTripFindById = Trip.findById;
const originalTripFindOneAndUpdate = Trip.findOneAndUpdate;
const originalTripFindByIdAndUpdate = Trip.findByIdAndUpdate;
const originalTripCountDocuments = Trip.countDocuments;
const originalTripCreate = Trip.create;
const originalPlanningSlotUpdateMany = PlanningSlot.updateMany;

const originalMaxConcurrent = process.env.PLANNING_MAX_CONCURRENT;
const originalMaxQueue = process.env.PLANNING_MAX_QUEUE;

function createMockResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

const userId = "507f1f77bcf86cd799439011";
const validTaskId = "64b7f1a2c1d2e3f4a5b6c7d8";
const validBody = {
  landingTime: "2025-06-01T10:00:00.000Z",
  endTime: "2025-06-05T18:00:00.000Z",
  landingAirport: "Queenstown",
};

beforeEach(() => {
  // Disable concurrency-cap branches so handlers don't try to acquire slots
  // or reclaim stale ones during these tests.
  process.env.PLANNING_MAX_CONCURRENT = "0";
  process.env.PLANNING_MAX_QUEUE = "0";
  // Default: PlanningSlot writes are no-ops (releasePlanningSlot calls this).
  PlanningSlot.updateMany = async () => ({ acknowledged: true, modifiedCount: 0 });
});

afterEach(() => {
  Trip.findById = originalTripFindById;
  Trip.findOneAndUpdate = originalTripFindOneAndUpdate;
  Trip.findByIdAndUpdate = originalTripFindByIdAndUpdate;
  Trip.countDocuments = originalTripCountDocuments;
  Trip.create = originalTripCreate;
  PlanningSlot.updateMany = originalPlanningSlotUpdateMany;
  process.env.PLANNING_MAX_CONCURRENT = originalMaxConcurrent ?? "";
  process.env.PLANNING_MAX_QUEUE = originalMaxQueue ?? "";
});

/* ================================================================
   Pure helper: buildTripFromRequest
   ================================================================ */
describe("planAIController.buildTripFromRequest", () => {
  it("maps integer budget 1-5 to thousands (NZD scale)", () => {
    const t = buildTripFromRequest({ ...validBody, budget: 4 }, userId);
    assert.equal(t.preferences.budget, 4000);
  });

  it("uses numeric budget as amount when not an integer 1-5", () => {
    const t = buildTripFromRequest({ ...validBody, budget: 2500 }, userId);
    assert.equal(t.preferences.budget, 2500);
  });

  it("defaults budget to 3000 when missing or invalid", () => {
    const a = buildTripFromRequest({ ...validBody }, userId);
    const b = buildTripFromRequest({ ...validBody, budget: "x" }, userId);
    assert.equal(a.preferences.budget, 3000);
    assert.equal(b.preferences.budget, 3000);
  });

  it("accepts startTime as alias for landingTime, region as alias for landingAirport", () => {
    const t = buildTripFromRequest(
      {
        startTime: validBody.landingTime,
        endTime: validBody.endTime,
        region: "Wanaka",
      },
      userId
    );
    assert.equal(t.destination, "Wanaka");
    assert.ok(t.startDate instanceof Date);
  });

  it("sets title from activity string and trims whitespace", () => {
    const t = buildTripFromRequest(
      { ...validBody, activity: " Hiking, Lakes " },
      userId
    );
    assert.equal(t.title, "Hiking, Lakes");
  });

  it("derives categories from first activity segment (comma-separated)", () => {
    const t = buildTripFromRequest(
      { ...validBody, activity: "Food, Nature" },
      userId
    );
    assert.deepEqual(t.preferences.categories, ["food"]);
  });

  it("computes duration in whole days >= 1", () => {
    const t = buildTripFromRequest(validBody, userId);
    assert.ok(t.duration >= 1);
    assert.equal(typeof t.duration, "number");
  });

  it("throws 400 when both landingTime and startTime are missing", () => {
    assert.throws(
      () =>
        buildTripFromRequest(
          { endTime: validBody.endTime, landingAirport: "ZQN" },
          userId
        ),
      (err) =>
        err.statusCode === 400 &&
        /landingTime|startTime|endTime/.test(err.message)
    );
  });

  it("throws 400 when endTime is missing", () => {
    assert.throws(
      () =>
        buildTripFromRequest(
          { landingTime: validBody.landingTime, landingAirport: "ZQN" },
          userId
        ),
      (err) => err.statusCode === 400
    );
  });

  it("throws 400 when destination is missing", () => {
    assert.throws(
      () =>
        buildTripFromRequest(
          { landingTime: validBody.landingTime, endTime: validBody.endTime },
          userId
        ),
      (err) =>
        err.statusCode === 400 && err.message.includes("landingAirport")
    );
  });

  it("throws 400 when dates are invalid", () => {
    assert.throws(
      () =>
        buildTripFromRequest(
          {
            landingTime: "not-a-date",
            endTime: validBody.endTime,
            landingAirport: "ZQN",
          },
          userId
        ),
      (err) => err.statusCode === 400 && err.message.includes("Invalid date")
    );
  });

  it("throws 400 when endTime is not after landingTime", () => {
    assert.throws(
      () =>
        buildTripFromRequest(
          {
            landingTime: "2025-06-10T10:00:00.000Z",
            endTime: "2025-06-01T10:00:00.000Z",
            landingAirport: "ZQN",
          },
          userId
        ),
      (err) => err.statusCode === 400 && err.message.includes("after")
    );
  });

  it("persists isNeedGuide=1 inside the stored request when the body asks for a guide", () => {
    const t = buildTripFromRequest({ ...validBody, isNeedGuide: 1 }, userId);
    const stored = JSON.parse(t.itineraryJson);
    assert.equal(stored.isNeedGuide, 1);
  });

  it("normalizes any non-1 isNeedGuide value (including missing) to 0", () => {
    const cases = [{}, { isNeedGuide: 0 }, { isNeedGuide: "yes" }, { isNeedGuide: 2 }];
    for (const extra of cases) {
      const stored = JSON.parse(
        buildTripFromRequest({ ...validBody, ...extra }, userId).itineraryJson
      );
      assert.equal(stored.isNeedGuide, 0);
    }
  });
});

/* ================================================================
   Pure helper: applyGuideCompensation
   ================================================================ */
describe("planAIController.applyGuideCompensation", () => {
  it("forces workingHours and salary to 0 when isNeedGuide=0", () => {
    const out = applyGuideCompensation(
      { result: [], budget: 1000, workingHours: 10, salary: 500 },
      0,
      50
    );
    assert.equal(out.workingHours, 0);
    assert.equal(out.salary, 0);
    assert.equal(out.budget, 1000);
  });

  it("recomputes salary as workingHours * hourlyRate when isNeedGuide=1", () => {
    const out = applyGuideCompensation(
      { result: [], workingHours: 12, salary: 0 },
      1,
      50
    );
    assert.equal(out.workingHours, 12);
    assert.equal(out.salary, 600);
  });

  it("rounds workingHours to integer and salary to 2dp", () => {
    const out = applyGuideCompensation(
      { workingHours: 8.6, salary: 9999 },
      1,
      33.33
    );
    assert.equal(out.workingHours, 9);
    assert.equal(out.salary, 299.97);
  });

  it("treats negative or missing workingHours as 0 when isNeedGuide=1", () => {
    const a = applyGuideCompensation({}, 1, 50);
    const b = applyGuideCompensation({ workingHours: -3 }, 1, 50);
    assert.equal(a.workingHours, 0);
    assert.equal(a.salary, 0);
    assert.equal(b.workingHours, 0);
    assert.equal(b.salary, 0);
  });

  it("returns a new object instead of mutating the input", () => {
    const input = { result: [], workingHours: 10, salary: 500 };
    const out = applyGuideCompensation(input, 0, 50);
    assert.notStrictEqual(out, input);
    assert.equal(input.workingHours, 10);
    assert.equal(input.salary, 500);
  });
});

/* ================================================================
   Pure helper: readGuideHourlyRate
   ================================================================ */
describe("planAIController.readGuideHourlyRate", () => {
  const originalRate = process.env.GUIDE_HOURLY_RATE;

  afterEach(() => {
    if (originalRate === undefined) {
      delete process.env.GUIDE_HOURLY_RATE;
    } else {
      process.env.GUIDE_HOURLY_RATE = originalRate;
    }
  });

  it("reads the env value when valid", () => {
    process.env.GUIDE_HOURLY_RATE = "75";
    assert.equal(readGuideHourlyRate(), 75);
  });

  it("falls back to 50 when the env is missing or invalid", () => {
    delete process.env.GUIDE_HOURLY_RATE;
    assert.equal(readGuideHourlyRate(), 50);
    process.env.GUIDE_HOURLY_RATE = "not-a-number";
    assert.equal(readGuideHourlyRate(), 50);
    process.env.GUIDE_HOURLY_RATE = "0";
    assert.equal(readGuideHourlyRate(), 50);
  });
});

/* ================================================================
   Pure helper: friendlyPipelineErrorMessage
   ================================================================ */
describe("planAIController.friendlyPipelineErrorMessage", () => {
  it("maps API cap messages to user-facing text", () => {
    assert.match(friendlyPipelineErrorMessage("Geocode cap exceeded"), /Location lookup/);
    assert.match(friendlyPipelineErrorMessage("nearby search cap exceeded"), /Nearby places/);
    assert.match(friendlyPipelineErrorMessage("place details cap exceeded"), /Place details/);
    assert.match(friendlyPipelineErrorMessage("photo url cap exceeded"), /Photo lookup/);
    assert.match(
      friendlyPipelineErrorMessage("distance matrix elements cap exceeded"),
      /Route calculation/
    );
  });

  it("maps timeout to a 'too long' message", () => {
    assert.match(friendlyPipelineErrorMessage("read TIMEOUT"), /too long/);
  });

  it("maps missing API keys to a configuration message", () => {
    assert.match(friendlyPipelineErrorMessage("gemini_api_key is missing"), /configuration/);
    assert.match(friendlyPipelineErrorMessage("GOOGLE_MAPS_API_KEY is missing"), /configuration/);
  });

  it("maps invalid trip request format", () => {
    assert.match(
      friendlyPipelineErrorMessage("TripRequest schema mismatch"),
      /format is invalid/
    );
  });

  it("maps planner-returned-bad-JSON cases", () => {
    assert.match(friendlyPipelineErrorMessage("empty stdout"), /invalid response/);
    assert.match(
      friendlyPipelineErrorMessage(
        "JSONDecodeError: Expecting property name enclosed in double quotes"
      ),
      /invalid response/
    );
  });

  it("returns generic message for unknown errors", () => {
    assert.equal(
      friendlyPipelineErrorMessage("some random failure"),
      "Planning failed due to a temporary service issue. Please try again."
    );
  });
});

/* ================================================================
   Handler: getMyRunningPlanningTaskCount
   ================================================================ */
describe("planAIController.getMyRunningPlanningTaskCount", () => {
  it("returns 401 when no authenticated user", async () => {
    const req = { user: null };
    const res = createMockResponse();
    await getMyRunningPlanningTaskCount(req, res);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, "Authentication required");
  });

  it("returns count and active states for the user", async () => {
    let receivedFilter = null;
    Trip.countDocuments = async (filter) => {
      receivedFilter = filter;
      return 2;
    };

    const req = { user: { _id: userId } };
    const res = createMockResponse();
    await getMyRunningPlanningTaskCount(req, res);

    assert.deepEqual(receivedFilter, {
      userId,
      state: { $in: ["generating", "userInputValidation", "draft"] },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.runningCount, 2);
    assert.deepEqual(res.body.activeStates, [
      "generating",
      "userInputValidation",
      "draft",
    ]);
  });

  it("returns 500 when the database query fails", async () => {
    Trip.countDocuments = async () => {
      throw new Error("db down");
    };
    const req = { user: { _id: userId } };
    const res = createMockResponse();
    await getMyRunningPlanningTaskCount(req, res);
    assert.equal(res.statusCode, 500);
  });
});

/* ================================================================
   Handler: getPlanningTaskStatus
   ================================================================ */
describe("planAIController.getPlanningTaskStatus", () => {
  function withLeanTrip(trip) {
    Trip.findById = () => ({
      lean: async () => trip,
    });
  }

  it("returns 'not found' payload when taskId is not a 24-char ObjectId", async () => {
    const req = { params: { taskId: "not-an-id" } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.status, 5);
    assert.equal(res.body.message, "Planning task not found");
  });

  it("maps state=generating -> status 1 (validating)", async () => {
    withLeanTrip({
      _id: { toString: () => validTaskId },
      state: "generating",
      preferences: { budget: 1500, groupSize: 2 },
    });
    const req = { params: { taskId: validTaskId } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.body.taskId, validTaskId);
    assert.equal(res.body.status, 1);
    assert.equal(res.body.message, "validating");
    assert.equal(res.body.budget, 3000);
  });

  it("maps state=draft -> status 3 (refining plan)", async () => {
    withLeanTrip({
      _id: { toString: () => validTaskId },
      state: "draft",
      preferences: { budget: 1000, groupSize: 1 },
    });
    const req = { params: { taskId: validTaskId } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.body.status, 3);
    assert.equal(res.body.message, "refining plan");
  });

  it("maps state=terminated -> status 5 with terminated message", async () => {
    withLeanTrip({
      _id: { toString: () => validTaskId },
      state: "terminated",
      preferences: { budget: 1000, groupSize: 1 },
    });
    const req = { params: { taskId: validTaskId } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.body.status, 5);
    assert.equal(res.body.message, "Task has been terminated.");
  });

  it("maps state=failed and surfaces the friendly error message from itineraryJson", async () => {
    withLeanTrip({
      _id: { toString: () => validTaskId },
      state: "failed",
      preferences: { budget: 1000, groupSize: 1 },
      itineraryJson: JSON.stringify({
        _error: true,
        message: "Service is temporarily unavailable",
      }),
    });
    const req = { params: { taskId: validTaskId } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.body.status, 5);
    assert.equal(res.body.message, "Service is temporarily unavailable");
  });

  it("maps state=userInputValidation with valid=false -> status 5 with reason", async () => {
    withLeanTrip({
      _id: { toString: () => validTaskId },
      state: "userInputValidation",
      preferences: { budget: 1000, groupSize: 1 },
      itineraryJson: JSON.stringify({
        valid: false,
        reason: "Destination unsupported",
      }),
    });
    const req = { params: { taskId: validTaskId } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.body.status, 5);
    assert.equal(res.body.message, "Destination unsupported");
  });

  it("maps state=completed with parsed result -> status 4 success", async () => {
    const parsedItinerary = { result: [{ day: 1, items: [] }], budget: 4242 };
    withLeanTrip({
      _id: { toString: () => validTaskId },
      state: "completed",
      preferences: { budget: 1000, groupSize: 1 },
      itineraryJson: JSON.stringify(parsedItinerary),
    });
    const req = { params: { taskId: validTaskId } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.body.status, 4);
    assert.equal(res.body.message, "success");
    assert.equal(res.body.budget, 4242);
    assert.deepEqual(res.body.result, parsedItinerary.result);
    assert.equal(res.body.workingHours, 0);
    assert.equal(res.body.salary, 0);
  });

  it("surfaces guide workingHours and salary on completed responses", async () => {
    const parsedItinerary = {
      result: [{ day: 1, items: [] }],
      budget: 5000,
      workingHours: 12,
      salary: 600,
    };
    withLeanTrip({
      _id: { toString: () => validTaskId },
      state: "completed",
      preferences: { budget: 1000, groupSize: 1 },
      itineraryJson: JSON.stringify(parsedItinerary),
    });
    const req = { params: { taskId: validTaskId } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.body.status, 4);
    assert.equal(res.body.workingHours, 12);
    assert.equal(res.body.salary, 600);
  });

  it("returns 500 on unexpected DB errors", async () => {
    Trip.findById = () => ({
      lean: async () => {
        throw new Error("boom");
      },
    });
    const req = { params: { taskId: validTaskId } };
    const res = createMockResponse();
    await getPlanningTaskStatus(req, res);
    assert.equal(res.statusCode, 500);
  });
});

/* ================================================================
   Handler: terminatePlanningTask
   ================================================================ */
describe("planAIController.terminatePlanningTask", () => {
  it("returns 401 without auth", async () => {
    const req = { params: { taskId: validTaskId }, user: null };
    const res = createMockResponse();
    await terminatePlanningTask(req, res);
    assert.equal(res.statusCode, 401);
  });

  it("returns 400 for invalid taskId", async () => {
    const req = { params: { taskId: "not-an-id" }, user: { _id: userId } };
    const res = createMockResponse();
    await terminatePlanningTask(req, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "Invalid taskId");
  });

  it("returns 404 when trip doesn't exist", async () => {
    Trip.findById = () => ({ lean: async () => null });
    const req = { params: { taskId: validTaskId }, user: { _id: userId } };
    const res = createMockResponse();
    await terminatePlanningTask(req, res);
    assert.equal(res.statusCode, 404);
  });

  it("returns 403 when trip belongs to another user", async () => {
    Trip.findById = () => ({
      lean: async () => ({
        _id: validTaskId,
        userId: "999999999999999999999999",
        state: "generating",
      }),
    });
    const req = { params: { taskId: validTaskId }, user: { _id: userId } };
    const res = createMockResponse();
    await terminatePlanningTask(req, res);
    assert.equal(res.statusCode, 403);
  });

  it("is a no-op when trip is already completed", async () => {
    Trip.findById = () => ({
      lean: async () => ({
        _id: validTaskId,
        userId,
        state: "completed",
      }),
    });
    let updateCalled = false;
    Trip.findByIdAndUpdate = async () => {
      updateCalled = true;
      return {};
    };
    const req = { params: { taskId: validTaskId }, user: { _id: userId } };
    const res = createMockResponse();
    await terminatePlanningTask(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.terminated, false);
    assert.equal(res.body.message, "Task already completed");
    assert.equal(updateCalled, false);
  });

  it("transitions a generating trip to terminated and releases the slot", async () => {
    Trip.findById = () => ({
      lean: async () => ({
        _id: validTaskId,
        userId,
        state: "generating",
      }),
    });
    let updateArgs = null;
    Trip.findByIdAndUpdate = async (id, update) => {
      updateArgs = { id, update };
      return {};
    };
    let slotUpdateCalled = false;
    PlanningSlot.updateMany = async () => {
      slotUpdateCalled = true;
      return { acknowledged: true, modifiedCount: 1 };
    };

    const req = { params: { taskId: validTaskId }, user: { _id: userId } };
    const res = createMockResponse();
    await terminatePlanningTask(req, res);

    assert.equal(updateArgs.id, validTaskId);
    assert.equal(updateArgs.update.state, "terminated");
    assert.equal(slotUpdateCalled, true);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.terminated, true);
    assert.equal(res.body.message, "Task has been terminated.");
  });
});

/* ================================================================
   Handler: createPlanningTask
   ================================================================ */
describe("planAIController.createPlanningTask", () => {
  it("returns 401 without auth", async () => {
    const req = { body: validBody, user: null, headers: {} };
    const res = createMockResponse();
    await createPlanningTask(req, res);
    assert.equal(res.statusCode, 401);
  });

  it("returns 503 when the queue is full", async () => {
    process.env.PLANNING_MAX_QUEUE = "1";
    Trip.countDocuments = async () => 5;
    const req = { body: validBody, user: { _id: userId }, headers: {} };
    const res = createMockResponse();
    await createPlanningTask(req, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.queueLimit, 1);
  });

  it("returns 400 when buildTripFromRequest throws (invalid body)", async () => {
    const req = {
      body: { landingAirport: "ZQN" },
      user: { _id: userId },
      headers: {},
    };
    const res = createMockResponse();
    await createPlanningTask(req, res);
    assert.equal(res.statusCode, 400);
  });

  it("returns 202 with taskId for a valid request", async () => {
    Trip.create = async () => ({
      _id: { toString: () => validTaskId },
      createdAt: new Date("2025-06-01T00:00:00Z"),
    });
    // Make the background pipeline a quick no-op: the handler responds 202
    // first, then promotes idle->generating. If that promotion returns null,
    // the background work returns immediately without invoking any AI code.
    Trip.findOneAndUpdate = async () => null;

    const req = {
      body: validBody,
      user: { _id: userId },
      headers: { authorization: "Bearer fake-token" },
    };
    const res = createMockResponse();
    await createPlanningTask(req, res);

    assert.equal(res.statusCode, 202);
    assert.equal(res.body.taskId, validTaskId);
    assert.equal(res.body.state, "idle");
    assert.equal(res.body.status, 0);
    assert.equal(res.body.schedulingPending, true);
  });
});
