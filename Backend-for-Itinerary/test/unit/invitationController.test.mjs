import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  issueInvitation,
  listTouristInvitations,
  revokeInvitation,
  searchGuides,
} from "../../controllers/invitationController.js";
import GuideProfile from "../../models/GuideProfile.js";
import Invitation from "../../models/Invitation.js";
import Review from "../../models/Review.js";
import Trip from "../../models/Trip.js";
import User from "../../models/User.js";

const TOURIST_ID = "507f1f77bcf86cd799439011";
const TRIP_ID = "507f1f77bcf86cd799439012";
const GUIDE_ID = "507f1f77bcf86cd799439013";
const INVITATION_ID = "507f1f77bcf86cd799439014";

const originalGuideProfileCountDocuments = GuideProfile.countDocuments;
const originalGuideProfileFind = GuideProfile.find;
const originalGuideProfileFindOne = GuideProfile.findOne;
const originalInvitationCountDocuments = Invitation.countDocuments;
const originalInvitationCreate = Invitation.create;
const originalInvitationFind = Invitation.find;
const originalInvitationFindById = Invitation.findById;
const originalInvitationFindOne = Invitation.findOne;
const originalReviewFind = Review.find;
const originalTripFindOne = Trip.findOne;
const originalUserFind = User.find;
const originalUserFindOne = User.findOne;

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

function leanResult(doc) {
  return {
    lean: async () => doc,
  };
}

function createInvitationPopulateQuery(doc, expectedId = INVITATION_ID) {
  const populateCalls = [];
  const query = {
    populate(path, fields) {
      populateCalls.push([path, fields]);
      return this;
    },
    lean: async () => doc,
    populateCalls,
  };

  Invitation.findById = (id) => {
    assert.equal(id, expectedId);
    return query;
  };

  return query;
}

afterEach(() => {
  GuideProfile.countDocuments = originalGuideProfileCountDocuments;
  GuideProfile.find = originalGuideProfileFind;
  GuideProfile.findOne = originalGuideProfileFindOne;
  Invitation.countDocuments = originalInvitationCountDocuments;
  Invitation.create = originalInvitationCreate;
  Invitation.find = originalInvitationFind;
  Invitation.findById = originalInvitationFindById;
  Invitation.findOne = originalInvitationFindOne;
  Review.find = originalReviewFind;
  Trip.findOne = originalTripFindOne;
  User.find = originalUserFind;
  User.findOne = originalUserFindOne;
});

describe("invitationController.issueInvitation", () => {
  it("creates a public invitation for the current tourist trip", async () => {
    const message = "Need a patient guide";

    Trip.findOne = (query) => {
      assert.deepEqual(query, { _id: TRIP_ID, userId: TOURIST_ID });
      return leanResult({ _id: TRIP_ID, title: "Queenstown Trip" });
    };

    const findOneQueries = [];
    Invitation.findOne = async (query) => {
      findOneQueries.push(query);
      return null;
    };

    Invitation.create = async (payload) => {
      assert.deepEqual(payload, {
        touristId: TOURIST_ID,
        guideId: null,
        tripId: TRIP_ID,
        type: "public",
        message,
        status: "pending",
      });
      return { _id: INVITATION_ID };
    };

    const populateQuery = createInvitationPopulateQuery({
      _id: INVITATION_ID,
      touristId: TOURIST_ID,
      guideId: null,
      tripId: { _id: TRIP_ID, title: "Queenstown Trip", destination: "Queenstown" },
      type: "public",
      message,
      status: "pending",
    });

    const req = {
      user: { _id: TOURIST_ID, role: "tourist" },
      body: { tripId: TRIP_ID, message },
    };
    const res = createMockResponse();

    await issueInvitation(req, res);

    assert.deepEqual(findOneQueries, [
      { touristId: TOURIST_ID, tripId: TRIP_ID, status: "active" },
      { touristId: TOURIST_ID, tripId: TRIP_ID, status: "pending" },
    ]);
    assert.deepEqual(populateQuery.populateCalls, [
      ["guideId", "username email phone photo"],
      ["tripId", "title destination"],
    ]);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.message, "Invitation created successfully");
    assert.deepEqual(res.body.invitation, {
      _id: INVITATION_ID,
      id: INVITATION_ID,
      touristId: TOURIST_ID,
      guideId: null,
      guideName: "",
      guideEmail: "",
      guidePhone: "",
      guidePhoto: "",
      tripId: TRIP_ID,
      tripTitle: "Queenstown Trip",
      region: "Queenstown",
      type: "public",
      message,
      status: "pending",
      acceptedAt: undefined,
      completedAt: undefined,
      createdAt: undefined,
      updatedAt: undefined,
    });
  });

  it("updates an existing pending invitation to a specific guide", async () => {
    const pendingInvitation = {
      _id: INVITATION_ID,
      guideId: null,
      type: "public",
      message: "old message",
      saved: false,
      async save() {
        this.saved = true;
      },
    };

    Trip.findOne = () => leanResult({ _id: TRIP_ID });
    User.findOne = (query) => {
      assert.deepEqual(query, { _id: GUIDE_ID, role: "guide" });
      return leanResult({ _id: GUIDE_ID, username: "Mia Guide" });
    };
    GuideProfile.findOne = (query) => {
      assert.deepEqual(query, { userId: GUIDE_ID });
      return leanResult({ userId: GUIDE_ID });
    };

    let invitationLookupCount = 0;
    Invitation.findOne = async () => {
      invitationLookupCount += 1;
      return invitationLookupCount === 1 ? null : pendingInvitation;
    };

    createInvitationPopulateQuery({
      _id: INVITATION_ID,
      touristId: TOURIST_ID,
      guideId: {
        _id: GUIDE_ID,
        username: "Mia Guide",
        email: "mia@example.test",
        phone: "021000000",
        photo: "mia.jpg",
      },
      tripId: { _id: TRIP_ID, title: "Wanaka Trip", destination: "Wanaka" },
      type: "specific",
      message: "Please guide my Wanaka trip",
      status: "pending",
    });

    const req = {
      user: { _id: TOURIST_ID, role: "tourist" },
      body: {
        tripId: TRIP_ID,
        guideId: GUIDE_ID,
        message: "Please guide my Wanaka trip",
      },
    };
    const res = createMockResponse();

    await issueInvitation(req, res);

    assert.equal(pendingInvitation.guideId, GUIDE_ID);
    assert.equal(pendingInvitation.type, "specific");
    assert.equal(pendingInvitation.message, "Please guide my Wanaka trip");
    assert.equal(pendingInvitation.saved, true);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.message, "Invitation updated successfully");
    assert.equal(res.body.invitation.guideName, "Mia Guide");
    assert.equal(res.body.invitation.guideEmail, "mia@example.test");
  });

  it("rejects a trip that already has an active invitation", async () => {
    Trip.findOne = () => leanResult({ _id: TRIP_ID });
    Invitation.findOne = async (query) => {
      assert.deepEqual(query, {
        touristId: TOURIST_ID,
        tripId: TRIP_ID,
        status: "active",
      });
      return { _id: "active-invitation" };
    };

    const res = createMockResponse();
    await issueInvitation(
      {
        user: { _id: TOURIST_ID, role: "tourist" },
        body: { tripId: TRIP_ID },
      },
      res
    );

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.msg, "This trip already has an accepted guide invitation");
  });

  it("returns 403 when a non-tourist tries to publish an invitation", async () => {
    const res = createMockResponse();

    await issueInvitation(
      {
        user: { _id: GUIDE_ID, role: "guide" },
        body: { tripId: TRIP_ID },
      },
      res
    );

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.msg, "Only tourists can publish invitations");
  });
});

describe("invitationController.revokeInvitation", () => {
  it("withdraws a pending invitation owned by the current tourist", async () => {
    const invitation = {
      _id: INVITATION_ID,
      touristId: TOURIST_ID,
      guideId: GUIDE_ID,
      tripId: TRIP_ID,
      type: "specific",
      message: "Changed plans",
      status: "pending",
      saved: false,
      async save() {
        this.saved = true;
      },
      toObject() {
        return {
          _id: this._id,
          touristId: this.touristId,
          guideId: this.guideId,
          tripId: this.tripId,
          type: this.type,
          message: this.message,
          status: this.status,
        };
      },
    };

    Invitation.findOne = async (query) => {
      assert.deepEqual(query, { _id: INVITATION_ID, touristId: TOURIST_ID });
      return invitation;
    };

    const res = createMockResponse();
    await revokeInvitation(
      {
        user: { _id: TOURIST_ID },
        params: { id: INVITATION_ID },
      },
      res
    );

    assert.equal(invitation.status, "withdrawn");
    assert.equal(invitation.saved, true);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.invitation.status, "withdrawn");
  });

  it("returns 409 when a non-pending invitation is withdrawn", async () => {
    Invitation.findOne = async () => ({ status: "active" });

    const res = createMockResponse();
    await revokeInvitation(
      {
        user: { _id: TOURIST_ID },
        params: { id: INVITATION_ID },
      },
      res
    );

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.msg, "Only pending invitations can be withdrawn");
  });
});

describe("invitationController.listTouristInvitations", () => {
  it("returns filtered invitations with pagination metadata", async () => {
    const expectedFilter = {
      touristId: TOURIST_ID,
      tripId: TRIP_ID,
      status: "pending",
    };

    Invitation.countDocuments = async (filter) => {
      assert.deepEqual(filter, expectedFilter);
      return 5;
    };

    Invitation.find = (filter) => {
      assert.deepEqual(filter, expectedFilter);
      return {
        populate(path, fields) {
          assert.ok(
            (path === "guideId" && fields === "username email phone photo") ||
              (path === "tripId" && fields === "title destination")
          );
          return this;
        },
        sort(sortArg) {
          assert.deepEqual(sortArg, { createdAt: -1 });
          return this;
        },
        skip(skipCount) {
          assert.equal(skipCount, 2);
          return this;
        },
        limit(limitCount) {
          assert.equal(limitCount, 2);
          return this;
        },
        lean: async () => [
          {
            _id: INVITATION_ID,
            touristId: TOURIST_ID,
            guideId: { _id: GUIDE_ID, username: "Mia Guide" },
            tripId: { _id: TRIP_ID, title: "Wanaka Trip", destination: "Wanaka" },
            type: "specific",
            message: "Please guide me",
            status: "pending",
          },
          {
            _id: "507f1f77bcf86cd799439015",
            touristId: TOURIST_ID,
            guideId: null,
            tripId: { _id: TRIP_ID, title: "Wanaka Trip", destination: "Wanaka" },
            type: "public",
            message: "",
            status: "pending",
          },
        ],
      };
    };

    const res = createMockResponse();
    await listTouristInvitations(
      {
        user: { _id: TOURIST_ID },
        query: { page: "2", limit: "2", tripId: TRIP_ID, status: "pending" },
      },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.invitations.length, 2);
    assert.equal(res.body.invitations[0].guideName, "Mia Guide");
    assert.deepEqual(res.body.pagination, {
      totalCount: 5,
      page: 2,
      limit: 2,
      hasNext: true,
      hasPrev: true,
      hasMore: true,
    });
  });
});

describe("invitationController.searchGuides", () => {
  it("filters guides by escaped keyword and rating, then maps reviews", async () => {
    const profile = {
      userId: {
        _id: GUIDE_ID,
        username: "Mia.* Guide",
        email: "mia@example.test",
        phone: "021000000",
        photo: "photo.jpg",
      },
      avatarUrl: "",
      region: "Wanaka",
      languages: ["English", "Mandarin"],
      totalReviews: 7,
      averageRating: 4.8,
      isAvailable: true,
      subRatingAverages: {
        serviceAttitude: 5,
        professionalExplanation: 4.5,
        itineraryControl: 4.7,
        professionalism: 5,
      },
    };

    User.find = (query) => {
      assert.equal(query.role, "guide");
      assert.equal(query.username.test("Mia.* Guide"), true);
      assert.equal(query.username.test("Miazz Guide"), false);
      return {
        select(fields) {
          assert.equal(fields, "_id");
          return {
            lean: async () => [{ _id: GUIDE_ID }],
          };
        },
      };
    };

    const assertProfileQuery = (query) => {
      assert.deepEqual(query.averageRating, { $gte: 4.5 });
      assert.equal(query.$or.length, 3);
      assert.deepEqual(query.$or[0], { userId: { $in: [GUIDE_ID] } });
      assert.equal(query.$or[1].region.test("Wanaka"), false);
      assert.equal(query.$or[1].region.test("Mia.* Guide"), true);
    };

    GuideProfile.countDocuments = async (query) => {
      assertProfileQuery(query);
      return 1;
    };

    GuideProfile.find = (query) => {
      assertProfileQuery(query);
      return {
        populate(path, fields) {
          assert.equal(path, "userId");
          assert.equal(fields, "username email phone photo");
          return this;
        },
        sort(sortArg) {
          assert.deepEqual(sortArg, {
            averageRating: -1,
            totalReviews: -1,
            updatedAt: -1,
          });
          return this;
        },
        skip(skipCount) {
          assert.equal(skipCount, 0);
          return this;
        },
        limit(limitCount) {
          assert.equal(limitCount, 20);
          return this;
        },
        lean: async () => [profile],
      };
    };

    Review.find = (query) => {
      assert.deepEqual(query, { guideId: GUIDE_ID });
      return {
        populate(path, fields) {
          assert.equal(path, "touristId");
          assert.equal(fields, "username photo");
          return this;
        },
        sort(sortArg) {
          assert.deepEqual(sortArg, { createdAt: -1 });
          return this;
        },
        limit(limitCount) {
          assert.equal(limitCount, 10);
          return this;
        },
        lean: async () => [
          {
            touristId: { username: "Ava Tourist", photo: "" },
            overallRating: 5,
            comment: "Wonderful guide.",
            createdAt: undefined,
          },
        ],
      };
    };

    const res = createMockResponse();
    await searchGuides(
      {
        query: { keyword: "Mia.*", minRating: "4.5" },
      },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.guides[0], {
      id: GUIDE_ID,
      _id: GUIDE_ID,
      name: "Mia.* Guide",
      displayName: "Mia.* Guide",
      email: "mia@example.test",
      phone: "021000000",
      avatarUrl: "photo.jpg",
      region: "Wanaka",
      tags: ["English", "Mandarin"],
      languages: ["English", "Mandarin"],
      totalReviews: 7,
      overallRating: 4.8,
      isAvailable: true,
      review: {
        overall: 4.8,
        attitude: 5,
        explanation: 4.5,
        control: 4.7,
        professionalism: 5,
      },
      reviewList: [
        {
          user: "Ava Tourist",
          score: 5,
          comment: "Wonderful guide.",
          avatarUrl: "",
          createdAt: undefined,
        },
      ],
    });
    assert.deepEqual(res.body.pagination, {
      totalCount: 1,
      page: 1,
      limit: 20,
      hasNext: false,
      hasPrev: false,
      hasMore: false,
    });
  });
});
