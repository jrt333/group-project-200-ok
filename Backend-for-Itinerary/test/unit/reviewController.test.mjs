import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  createTaskReview,
  getTaskReview,
  getGuideReviews,
} from "../../controllers/reviewController.js";
import Invitation from "../../models/Invitation.js";
import Review from "../../models/Review.js";
import User from "../../models/User.js";

// ─── Valid test IDs (24-char hex MongoDB ObjectIds) ───────────────────────────
const VALID_TASK_ID    = "507f1f77bcf86cd799439011";
const VALID_GUIDE_ID   = "507f1f77bcf86cd799439012";
const VALID_TOURIST_ID = "507f1f77bcf86cd799439013";

// ─── Save originals so we can restore after each test ────────────────────────
const originalInvitationFindById = Invitation.findById;
const originalReviewFindOne      = Review.findOne;
const originalReviewCreate       = Review.create;
const originalReviewFind         = Review.find;
const originalReviewAggregate    = Review.aggregate;
const originalUserFindById       = User.findById;

// ─── Helper: fake res object ─────────────────────────────────────────────────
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

// ─── Restore all mocks after every test ──────────────────────────────────────
afterEach(() => {
  Invitation.findById  = originalInvitationFindById;
  Review.findOne       = originalReviewFindOne;
  Review.create        = originalReviewCreate;
  Review.find          = originalReviewFind;
  Review.aggregate     = originalReviewAggregate;
  User.findById        = originalUserFindById;
});

// ─── createTaskReview ─────────────────────────────────────────────────────────

describe("reviewController.createTaskReview", () => {

  it("returns 404 when the invitation does not exist", async () => {
    Invitation.findById = async () => null;

    const req = {
      params: { taskId: VALID_TASK_ID },
      body: {
        serviceAttitude: 5,
        professionalExplanation: 4,
        itineraryControl: 5,
        professionalism: 5,
      },
      user: { _id: VALID_TOURIST_ID },
    };
    const res = createMockResponse();

    await createTaskReview(req, res);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.code, 404);
  });

  it("returns 403 when the user is not the owner of the invitation", async () => {
    Invitation.findById = async () => ({
      touristId: { toString: () => "a-different-tourist-id" },
      status: "completed",
      guideId: VALID_GUIDE_ID,
    });

    const req = {
      params: { taskId: VALID_TASK_ID },
      body: {
        serviceAttitude: 5,
        professionalExplanation: 4,
        itineraryControl: 5,
        professionalism: 5,
      },
      user: { _id: { toString: () => VALID_TOURIST_ID } },
    };
    const res = createMockResponse();

    await createTaskReview(req, res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 403);
  });

  it("returns 403 when the invitation is not completed", async () => {
    Invitation.findById = async () => ({
      touristId: { toString: () => VALID_TOURIST_ID },
      status: "pending",
      guideId: VALID_GUIDE_ID,
    });

    const req = {
      params: { taskId: VALID_TASK_ID },
      body: {
        serviceAttitude: 5,
        professionalExplanation: 4,
        itineraryControl: 5,
        professionalism: 5,
      },
      user: { _id: { toString: () => VALID_TOURIST_ID } },
    };
    const res = createMockResponse();

    await createTaskReview(req, res);

    assert.equal(res.statusCode, 403);
    assert.match(res.body.msg, /completed/);
  });

  it("returns 409 when a review for this invitation already exists", async () => {
    Invitation.findById = async () => ({
      touristId: { toString: () => VALID_TOURIST_ID },
      status: "completed",
      guideId: VALID_GUIDE_ID,
    });
    Review.findOne = async () => ({ _id: "existing-review-id" });

    const req = {
      params: { taskId: VALID_TASK_ID },
      body: {
        serviceAttitude: 5,
        professionalExplanation: 4,
        itineraryControl: 5,
        professionalism: 5,
      },
      user: { _id: { toString: () => VALID_TOURIST_ID } },
    };
    const res = createMockResponse();

    await createTaskReview(req, res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 409);
  });

  it("returns 201 with review data when everything is valid", async () => {
    const createdAt = new Date("2026-03-25T10:00:00Z");

    Invitation.findById = async () => ({
      touristId: { toString: () => VALID_TOURIST_ID },
      status: "completed",
      guideId: VALID_GUIDE_ID,
      tripId: "trip-abc",
    });
    Review.findOne = async () => null;
    Review.create  = async () => ({
      _id: "rev_001",
      overallRating: 4.75,
      createdAt,
    });
    User.findById = (id) => ({
      select: async () =>
        id.toString() === VALID_GUIDE_ID
          ? { username: "Chris Wang", avatarUrl: null }
          : { username: "Olivia", avatarUrl: null },
    });

    const req = {
      params: { taskId: VALID_TASK_ID },
      body: {
        serviceAttitude: 5,
        professionalExplanation: 4,
        itineraryControl: 5,
        professionalism: 5,
        comment: "Highly recommended!",
      },
      user: { _id: { toString: () => VALID_TOURIST_ID } },
    };
    const res = createMockResponse();

    await createTaskReview(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.reviewId, "rev_001");
    assert.equal(res.body.taskId, VALID_TASK_ID);
    assert.equal(res.body.guideDisplayName, "Chris Wang");
    assert.equal(res.body.reviewerDisplayName, "Olivia");
    assert.equal(res.body.overallRating, 4.75);
  });

  it("returns 500 when the database throws an unexpected error", async () => {
    Invitation.findById = async () => { throw new Error("db failure"); };

    const req = {
      params: { taskId: VALID_TASK_ID },
      body: {
        serviceAttitude: 5,
        professionalExplanation: 4,
        itineraryControl: 5,
        professionalism: 5,
      },
      user: { _id: VALID_TOURIST_ID },
    };
    const res = createMockResponse();

    await createTaskReview(req, res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.code, 500);
  });
});

// ─── getTaskReview ────────────────────────────────────────────────────────────

describe("reviewController.getTaskReview", () => {

  it("returns 404 when no review exists for the given task", async () => {
    Review.findOne = () => ({
      populate: () => ({
        populate: async () => null,
      }),
    });

    const req = { params: { taskId: VALID_TASK_ID }, user: { _id: VALID_TOURIST_ID } };
    const res = createMockResponse();

    await getTaskReview(req, res);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.code, 404);
  });

  it("returns 200 with full review details when a review exists", async () => {
    const reviewDoc = {
      _id: "rev_001",
      touristId: { _id: VALID_TOURIST_ID, username: "Olivia",    photo: null },
      guideId:   { _id: VALID_GUIDE_ID,   username: "Chris Wang", photo: null },
      ratings: {
        serviceAttitude: 5,
        professionalExplanation: 4,
        itineraryControl: 5,
        professionalism: 5,
      },
      overallRating: 4.75,
      comment: "Highly recommended!",
      createdAt: new Date("2026-03-25T10:00:00Z"),
    };

    Review.findOne = () => ({
      populate: () => ({
        populate: async () => reviewDoc,
      }),
    });

    const req = { params: { taskId: VALID_TASK_ID }, user: { _id: VALID_TOURIST_ID } };
    const res = createMockResponse();

    await getTaskReview(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.reviewId, "rev_001");
    assert.equal(res.body.overallRating, 4.75);
    assert.equal(res.body.guide.username, "Chris Wang");
    assert.equal(res.body.tourist.username, "Olivia");
    assert.deepEqual(res.body.ratings, reviewDoc.ratings);
  });

  it("returns 500 when the database query throws", async () => {
    Review.findOne = () => ({
      populate: () => ({
        populate: async () => { throw new Error("db error"); },
      }),
    });

    const req = { params: { taskId: VALID_TASK_ID }, user: { _id: VALID_TOURIST_ID } };
    const res = createMockResponse();

    await getTaskReview(req, res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.code, 500);
  });
});

// ─── getGuideReviews ──────────────────────────────────────────────────────────

describe("reviewController.getGuideReviews", () => {

  it("returns 404 when the guide does not exist", async () => {
    User.findById = () => ({ select: async () => null });

    const req = {
      params: { guide_id: VALID_GUIDE_ID },
      query: { page: 1, limit: 20 },
      user: { _id: VALID_TOURIST_ID },
    };
    const res = createMockResponse();

    await getGuideReviews(req, res);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.code, 404);
  });

  it("returns 200 with aggregated ratings and paginated reviews", async () => {
    User.findById = () => ({
      select: async () => ({ _id: VALID_GUIDE_ID, username: "Chris Wang", avatarUrl: null }),
    });
    Review.aggregate = async () => [
      {
        totalCount: 2,
        averageRating: 4.8,
        avgServiceAttitude: 5,
        avgProfessionalExplanation: 5,
        avgItineraryControl: 4.5,
        avgProfessionalism: 4.8,
      },
    ];
    Review.find = () => ({
      sort: () => ({
        skip: () => ({
          limit: () => ({
            populate: async () => [
              {
                _id: "rev_001",
                touristId: { username: "Olivia", avatarUrl: null },
                overallRating: 5,
                comment: "Very patient guide.",
                createdAt: new Date("2026-06-01T10:00:00Z"),
              },
            ],
          }),
        }),
      }),
    });

    const req = {
      params: { guide_id: VALID_GUIDE_ID },
      query: { page: 1, limit: 20 },
      user: { _id: VALID_TOURIST_ID },
    };
    const res = createMockResponse();

    await getGuideReviews(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.guide.displayName, "Chris Wang");
    assert.equal(res.body.guide.overallRating, 4.8);
    assert.equal(res.body.reviews.length, 1);
    assert.equal(res.body.reviews[0].reviewerDisplayName, "Olivia");
    assert.equal(res.body.pagination.totalCount, 2);
    assert.equal(res.body.pagination.hasNext, true);
  });

  it("returns zero ratings and empty list when the guide has no reviews yet", async () => {
    User.findById = () => ({
      select: async () => ({ _id: VALID_GUIDE_ID, username: "New Guide", avatarUrl: null }),
    });
    Review.aggregate = async () => [];
    Review.find = () => ({
      sort: () => ({
        skip: () => ({
          limit: () => ({
            populate: async () => [],
          }),
        }),
      }),
    });

    const req = {
      params: { guide_id: VALID_GUIDE_ID },
      query: { page: 1, limit: 20 },
      user: { _id: VALID_TOURIST_ID },
    };
    const res = createMockResponse();

    await getGuideReviews(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.guide.overallRating, 0);
    assert.equal(res.body.reviews.length, 0);
    assert.equal(res.body.pagination.totalCount, 0);
  });

  it("returns 500 when an unexpected error occurs", async () => {
    User.findById = () => ({
      select: async () => { throw new Error("db failure"); },
    });

    const req = {
      params: { guide_id: VALID_GUIDE_ID },
      query: { page: 1, limit: 20 },
      user: { _id: VALID_TOURIST_ID },
    };
    const res = createMockResponse();

    await getGuideReviews(req, res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.code, 500);
  });
});
