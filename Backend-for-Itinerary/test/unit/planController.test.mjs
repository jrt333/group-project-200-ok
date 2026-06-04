import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  getUserTrips,
  toggleFavourite,
} from "../../controllers/planController.js";
import Invitation from "../../models/Invitation.js";
import Review from "../../models/Review.js";
import Trip from "../../models/Trip.js";

const originalTripFind = Trip.find;
const originalTripFindOne = Trip.findOne;
const originalInvitationFindOne = Invitation.findOne;
const originalReviewFindOne = Review.findOne;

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

function mockInvitationFindOne(handler) {
  Invitation.findOne = (query) => ({
    populate(path, fields) {
      assert.equal(path, "guideId");
      assert.equal(fields, "username");
      return {
        lean: async () => handler(query),
      };
    },
  });
}

afterEach(() => {
  Trip.find = originalTripFind;
  Trip.findOne = originalTripFindOne;
  Invitation.findOne = originalInvitationFindOne;
  Review.findOne = originalReviewFindOne;
});

describe("planController.getUserTrips", () => {
  it("returns 401 when req.user is missing", async () => {
    const res = createMockResponse();

    await getUserTrips({}, res);

    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { message: "Unauthorized" });
  });

  it("returns only the current tourist trips in frontend history shape", async () => {
    const user = { _id: "tourist-1", role: "tourist" };
    const startDate = new Date("2026-06-01T10:00:00.000Z");
    const endDate = new Date("2026-06-04T18:00:00.000Z");

    mockTripFind(
      { userId: user._id },
      [
        {
          _id: "trip-1",
          userId: user._id,
          title: "Queenstown Adventure",
          destination: "Queenstown",
          startDate,
          endDate,
          preferences: {
            groupSize: 3,
            transport: "car",
            budget: 2500,
          },
          isFavourited: true,
          state: "completed",
        },
      ]
    );

    mockInvitationFindOne((query) => {
      assert.deepEqual(query, { tripId: "trip-1", status: "completed" });
      return null;
    });

    const res = createMockResponse();
    await getUserTrips({ user }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
      items: [
        {
          taskId: "trip-1",
          startTime: startDate.toISOString(),
          endTime: endDate.toISOString(),
          travelers: 3,
          travelMode: "car",
          budget: "2500",
          region: "Queenstown",
          title: "Queenstown Adventure",
          isFavorite: true,
          state: "completed",
          remark: "",
          guideReview: null,
        },
      ],
    });
  });

  it("includes guide review metadata when a completed invitation exists", async () => {
    const user = { _id: "tourist-1", role: "tourist" };

    mockTripFind(
      { userId: user._id },
      [
        {
          _id: "trip-2",
          title: "Wanaka Trip",
          destination: "Wanaka",
          startDate: null,
          endDate: null,
          preferences: {},
          isFavourited: false,
          state: "completed",
        },
      ]
    );

    mockInvitationFindOne(() => ({
      _id: "invitation-1",
      guideId: { _id: "guide-1", username: "Mia Guide" },
    }));

    Review.findOne = (query) => {
      assert.deepEqual(query, { invitationId: "invitation-1" });
      return {
        lean: async () => ({
          overallRating: 4.5,
          ratings: {
            serviceAttitude: 5,
            professionalExplanation: 4,
            itineraryControl: 4,
            professionalism: 5,
          },
          comment: "Great guide.",
        }),
      };
    };

    const res = createMockResponse();
    await getUserTrips({ user }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.items[0].guideReview, {
      invitationId: "invitation-1",
      guideId: "guide-1",
      name: "Mia Guide",
      reviewed: true,
      review: {
        overall: 4.5,
        attitude: 5,
        explanation: 4,
        control: 4,
        professionalism: 5,
      },
      reviewText: "Great guide.",
    });
  });

  it("uses an unrestricted query for non-tourist users", async () => {
    const user = { _id: "guide-1", role: "guide" };
    mockTripFind({}, []);
    mockInvitationFindOne(() => null);

    const res = createMockResponse();
    await getUserTrips({ user }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { items: [] });
  });

  it("returns 500 when trip lookup fails", async () => {
    Trip.find = () => ({
      sort: () => ({
        lean: async () => {
          throw new Error("trip query failed");
        },
      }),
    });

    const res = createMockResponse();
    await getUserTrips({ user: { _id: "tourist-1", role: "tourist" } }, res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "Failed to fetch trips");
    assert.equal(res.body.error, "trip query failed");
  });
});

describe("planController.toggleFavourite", () => {
  it("toggles the favourite flag for the current user's trip", async () => {
    const savedTrip = {
      isFavourited: false,
      async save() {
        this.saved = true;
      },
    };

    Trip.findOne = async (query) => {
      assert.deepEqual(query, { _id: "trip-1", userId: "tourist-1" });
      return savedTrip;
    };

    const req = {
      params: { tripId: "trip-1" },
      user: { _id: "tourist-1" },
    };
    const res = createMockResponse();

    await toggleFavourite(req, res);

    assert.equal(savedTrip.isFavourited, true);
    assert.equal(savedTrip.saved, true);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { isFavourited: true });
  });

  it("returns 404 when the trip does not belong to the current user", async () => {
    Trip.findOne = async () => null;

    const req = {
      params: { tripId: "someone-elses-trip" },
      user: { _id: "tourist-1" },
    };
    const res = createMockResponse();

    await toggleFavourite(req, res);

    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.body, { message: "Trip not found" });
  });

  it("returns 500 when saving the favourite state fails", async () => {
    Trip.findOne = async () => ({
      isFavourited: false,
      async save() {
        throw new Error("save failed");
      },
    });

    const req = {
      params: { tripId: "trip-1" },
      user: { _id: "tourist-1" },
    };
    const res = createMockResponse();

    await toggleFavourite(req, res);

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { message: "save failed" });
  });
});
