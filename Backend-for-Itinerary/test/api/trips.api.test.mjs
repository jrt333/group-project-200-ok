import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import planRoute from "../../route/plan.js";
import Invitation from "../../models/Invitation.js";
import Review from "../../models/Review.js";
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
const originalTripFind = Trip.find;
const originalTripFindOne = Trip.findOne;
const originalInvitationFindOne = Invitation.findOne;
const originalReviewFindOne = Review.findOne;

function authHeaders() {
  return { Authorization: `Bearer ${makeToken()}` };
}

function mockTripFind(expectedQuery, docs) {
  Trip.find = (query) => {
    assert.deepEqual(query, expectedQuery);
    return {
      sort(sortArg) {
        assert.deepEqual(sortArg, { createdAt: -1 });
        return {
          lean: async () => docs,
        };
      },
    };
  };
}

function mockNoCompletedInvitation() {
  Invitation.findOne = () => ({
    populate: () => ({
      lean: async () => null,
    }),
  });
}

beforeEach(() => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  mockVerifiedUser();
});

afterEach(() => {
  User.findById = originalUserFindById;
  Trip.find = originalTripFind;
  Trip.findOne = originalTripFindOne;
  Invitation.findOne = originalInvitationFindOne;
  Review.findOne = originalReviewFindOne;
});

describe("Trips API", () => {
  it("GET /api/v1/trips requires a bearer token", async () => {
    const app = createJsonApp("/api/v1/trips", planRoute);
    const res = await requestJson(app, "GET", "/api/v1/trips");

    assert.equal(res.status, 401);
    assert.equal(res.body.message, "No token provided");
  });

  it("GET /api/v1/trips returns the current tourist trip history", async () => {
    const startDate = new Date("2026-06-01T10:00:00.000Z");
    const endDate = new Date("2026-06-04T18:00:00.000Z");

    mockTripFind(
      { userId: TEST_USER_ID },
      [
        {
          _id: "trip-1",
          title: "Queenstown Adventure",
          destination: "Queenstown",
          startDate,
          endDate,
          preferences: {
            groupSize: 2,
            transport: "car",
            budget: 2500,
          },
          isFavourited: false,
          state: "completed",
        },
      ]
    );
    mockNoCompletedInvitation();

    const app = createJsonApp("/api/v1/trips", planRoute);
    const res = await requestJson(app, "GET", "/api/v1/trips", {
      headers: authHeaders(),
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items, [
      {
        taskId: "trip-1",
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
        travelers: 2,
        travelMode: "car",
        budget: "2500",
        region: "Queenstown",
        title: "Queenstown Adventure",
        isFavorite: false,
        state: "completed",
        remark: "",
        guideReview: null,
      },
    ]);
  });

  it("PATCH /api/v1/trips/:tripId/favourite toggles favourite for the owner", async () => {
    const trip = {
      isFavourited: false,
      async save() {
        this.saved = true;
      },
    };

    Trip.findOne = async (query) => {
      assert.deepEqual(query, { _id: "trip-1", userId: TEST_USER_ID });
      return trip;
    };

    const app = createJsonApp("/api/v1/trips", planRoute);
    const res = await requestJson(app, "PATCH", "/api/v1/trips/trip-1/favourite", {
      headers: authHeaders(),
    });

    assert.equal(res.status, 200);
    assert.equal(trip.saved, true);
    assert.deepEqual(res.body, { isFavourited: true });
  });

  it("PATCH /api/v1/trips/:tripId/favourite returns 404 for a missing trip", async () => {
    Trip.findOne = async () => null;

    const app = createJsonApp("/api/v1/trips", planRoute);
    const res = await requestJson(app, "PATCH", "/api/v1/trips/missing/favourite", {
      headers: authHeaders(),
    });

    assert.equal(res.status, 404);
    assert.equal(res.body.message, "Trip not found");
  });
});
