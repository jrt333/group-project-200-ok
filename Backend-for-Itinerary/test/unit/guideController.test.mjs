import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  getPendingInvitations,
  acceptInvitation,
  getActiveTrips,
  completeTrip,
  getCompletedTrips,
} from "../../controllers/guideController.js";
import Invitation from "../../models/Invitation.js";
import Review from "../../models/Review.js";

// Shared test IDs 
const GUIDE_ID    = "507f1f77bcf86cd799439011";
const TOURIST_ID  = "507f1f77bcf86cd799439012";
const TRIP_ID     = "507f1f77bcf86cd799439013";
const INVITE_ID   = "507f1f77bcf86cd799439014";

// Save originals so we can restore after each test
const originalInvitationFind             = Invitation.find;
const originalInvitationFindOneAndUpdate = Invitation.findOneAndUpdate;
const originalReviewFind                 = Review.find;

// Helpers 

/** Standard mock Express response object */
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

/** Fake guide request — req.user._id is what getGuideId() reads */
function guideReq(extra = {}) {
  return { user: { _id: GUIDE_ID }, ...extra };
}

/**
 * Build a realistic invitation document with populated touristId and tripId.
 * The formatInvitation() helper in guideController reads these fields.
 */
function makeInvitation(overrides = {}) {
  return {
    _id:       INVITE_ID,
    status:    "pending",
    type:      "public",
    guideId:   null,
    message:   "Looking for a guide",
    touristId: { _id: TOURIST_ID, username: "Alice Tourist", photo: "alice.jpg" },
    tripId: {
      _id:         TRIP_ID,
      title:       "Queenstown Adventure",
      destination: "Queenstown",
      startDate:   new Date("2026-07-01"),
      endDate:     new Date("2026-07-07"),
      preferences: { groupSize: 2, transport: "driving trip", budget: 5000 },
    },
    ...overrides,
  };
}

/**
 * Returns a chainable Mongoose query stub that resolves to `docs`.
 * Covers .populate().populate().sort() chains used in every guide controller.
 */
function makePopulateChain(docs) {
  const query = {
    populate() { return this; },
    sort()     { return this; },
    // make it thenable so `await Invitation.find(...)...` works
    then(resolve) { return Promise.resolve(docs).then(resolve); },
  };
  return query;
}

// Restore mocks after every test 
afterEach(() => {
  Invitation.find             = originalInvitationFind;
  Invitation.findOneAndUpdate = originalInvitationFindOneAndUpdate;
  Review.find                 = originalReviewFind;
});


// getPendingInvitations
describe("guideController.getPendingInvitations", () => {

  it("returns pending public and specific invitations for the guide", async () => {
    const inv = makeInvitation();

    Invitation.find = (query) => {
      // must filter by status: pending
      assert.equal(query.status, "pending");
      // must include both public (no guideId) and specific (this guide)
      assert.ok(Array.isArray(query.$or));
      assert.equal(query.$or.length, 2);
      return makePopulateChain([inv]);
    };

    const res = createMockResponse();
    await getPendingInvitations(guideReq(), res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 1);

    const result = res.body[0];
    assert.equal(result._id,          INVITE_ID);
    assert.equal(result.touristName,   "Alice Tourist");
    assert.equal(result.region,        "Queenstown");
    assert.equal(result.status,        "pending");
    assert.equal(result.travelers,     2);
    assert.equal(result.budget,        5000);
  });

  it("returns an empty array when there are no pending invitations", async () => {
    Invitation.find = () => makePopulateChain([]);

    const res = createMockResponse();
    await getPendingInvitations(guideReq(), res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, []);
  });

  it("returns 500 when the database throws", async () => {
    Invitation.find = () => { throw new Error("DB connection lost"); };

    const res = createMockResponse();
    await getPendingInvitations(guideReq(), res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "DB connection lost");
  });

});


// acceptInvitation
describe("guideController.acceptInvitation", () => {

  it("accepts a public pending invitation and sets status to active", async () => {
    const updated = makeInvitation({ status: "active", guideId: GUIDE_ID });

    Invitation.findOneAndUpdate = (filter, update, opts) => {
      // must target the right invitation id
      assert.equal(filter._id, INVITE_ID);
      assert.equal(filter.status, "pending");
      // must set status to active and assign the guide
      assert.equal(update.$set.status, "active");
      assert.equal(String(update.$set.guideId), GUIDE_ID);
      assert.ok(update.$set.acceptedAt instanceof Date);
      assert.equal(opts.new, true);
      return makePopulateChain(updated);
    };

    const res = createMockResponse();
    await acceptInvitation(guideReq({ params: { id: INVITE_ID } }), res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.message, "Invitation accepted — trip is now active");
    assert.equal(res.body.invitation.status, "active");
    assert.equal(res.body.invitation._id, INVITE_ID);
  });

  it("returns 409 when the invitation is already taken or not found", async () => {
    // findOneAndUpdate returns null when no document matches the filter
    Invitation.findOneAndUpdate = () => makePopulateChain(null);

    const res = createMockResponse();
    await acceptInvitation(guideReq({ params: { id: INVITE_ID } }), res);

    assert.equal(res.statusCode, 409);
    assert.ok(res.body.message.includes("not available"));
  });

  it("returns 500 when the database throws", async () => {
    Invitation.findOneAndUpdate = () => { throw new Error("Timeout"); };

    const res = createMockResponse();
    await acceptInvitation(guideReq({ params: { id: INVITE_ID } }), res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "Timeout");
  });

});


// getActiveTrips
describe("guideController.getActiveTrips", () => {

  it("returns active trips assigned to the guide", async () => {
    const inv = makeInvitation({ status: "active", guideId: GUIDE_ID });

    Invitation.find = (query) => {
      assert.equal(String(query.guideId), GUIDE_ID);
      assert.equal(query.status, "active");
      return makePopulateChain([inv]);
    };

    const res = createMockResponse();
    await getActiveTrips(guideReq(), res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].status, "active");
    assert.equal(res.body[0].region, "Queenstown");
  });

  it("returns an empty array when the guide has no active trips", async () => {
    Invitation.find = () => makePopulateChain([]);

    const res = createMockResponse();
    await getActiveTrips(guideReq(), res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, []);
  });

  it("returns 500 when the database throws", async () => {
    Invitation.find = () => { throw new Error("Query failed"); };

    const res = createMockResponse();
    await getActiveTrips(guideReq(), res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "Query failed");
  });

});



// completeTrip
describe("guideController.completeTrip", () => {

  it("marks an active trip as completed", async () => {
    const completed = makeInvitation({ status: "completed", guideId: GUIDE_ID });

    Invitation.findOneAndUpdate = (filter, update, opts) => {
      assert.equal(filter._id,    INVITE_ID);
      assert.equal(String(filter.guideId), GUIDE_ID);
      assert.equal(filter.status, "active");
      assert.equal(update.$set.status, "completed");
      assert.ok(update.$set.completedAt instanceof Date);
      assert.equal(opts.new, true);
      return makePopulateChain(completed);
    };

    const res = createMockResponse();
    await completeTrip(guideReq({ params: { id: INVITE_ID } }), res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.message, "Trip marked as completed");
    assert.equal(res.body.invitation.status, "completed");
  });

  it("returns 404 when the trip is not found or not assigned to this guide", async () => {
    Invitation.findOneAndUpdate = () => makePopulateChain(null);

    const res = createMockResponse();
    await completeTrip(guideReq({ params: { id: INVITE_ID } }), res);

    assert.equal(res.statusCode, 404);
    assert.ok(res.body.message.includes("not found"));
  });

  it("returns 500 when the database throws", async () => {
    Invitation.findOneAndUpdate = () => { throw new Error("Write error"); };

    const res = createMockResponse();
    await completeTrip(guideReq({ params: { id: INVITE_ID } }), res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "Write error");
  });

});


// getCompletedTrips
describe("guideController.getCompletedTrips", () => {

  it("returns all completed trips for the guide", async () => {
    const inv = makeInvitation({ status: "completed", guideId: GUIDE_ID });

    Invitation.find = (query) => {
      assert.equal(String(query.guideId), GUIDE_ID);
      assert.equal(query.status, "completed");
      return makePopulateChain([inv]);
    };

    Review.find = () => ({
      select() {
        return {
          lean: async () => [],
        };
      },
    });

    const res = createMockResponse();
    await getCompletedTrips(guideReq(), res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].status, "completed");
    assert.equal(res.body[0].touristName, "Alice Tourist");
    assert.equal(res.body[0].hasReview, false);
  });

  it("sets hasReview true when a review exists for the invitation", async () => {
    const inv = makeInvitation({ status: "completed", guideId: GUIDE_ID });

    Invitation.find = () => makePopulateChain([inv]);

    Review.find = () => ({
      select() {
        return {
          lean: async () => [{ invitationId: INVITE_ID }],
        };
      },
    });

    const res = createMockResponse();
    await getCompletedTrips(guideReq(), res);

    assert.equal(res.body[0].hasReview, true);
  });

  it("returns an empty array when the guide has no completed trips", async () => {
    Invitation.find = () => makePopulateChain([]);

    const res = createMockResponse();
    await getCompletedTrips(guideReq(), res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, []);
  });

  it("returns 500 when the database throws", async () => {
    Invitation.find = () => { throw new Error("Read error"); };

    const res = createMockResponse();
    await getCompletedTrips(guideReq(), res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "Read error");
  });

});
