import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  getCurrentUser,
  updateCurrentUser,
  changePassword,
  getCurrentGuideProfile,
  updateCurrentGuideProfile,
} from "../../controllers/userController.js";
import User from "../../models/User.js";
import GuideProfile from "../../models/GuideProfile.js";

const originalUserFindById = User.findById;
const originalUserFindByIdAndUpdate = User.findByIdAndUpdate;
const originalGuideProfileFindOne = GuideProfile.findOne;
const originalGuideProfileFindOneAndUpdate = GuideProfile.findOneAndUpdate;
const originalGuideProfileCreate = GuideProfile.create;

// Pre-computed bcrypt hash for "Password123" (saltRounds=10)
const HASHED_PASSWORD =
  "$2b$10$EBSMONIdpj/Zu0d.rEMrJuOATcPdxj5TUXKl2zd7BY5jGJR6amqJO";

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

afterEach(() => {
  User.findById = originalUserFindById;
  User.findByIdAndUpdate = originalUserFindByIdAndUpdate;
  GuideProfile.findOne = originalGuideProfileFindOne;
  GuideProfile.findOneAndUpdate = originalGuideProfileFindOneAndUpdate;
  GuideProfile.create = originalGuideProfileCreate;
});

/* ================================================================
   Get / Update Current User (Profile page)
   ================================================================ */
describe("userController.getCurrentUser", () => {
  it("returns current user without password field", async () => {
    const userDoc = {
      _id: "user-1",
      username: "TestTourist",
      email: "test@test.com",
      role: "tourist",
      password: "should-be-hidden",
    };
    User.findById = () => ({
      select: () => Promise.resolve(userDoc),
    });

    const req = { user: { _id: "user-1" } };
    const res = createMockResponse();
    await getCurrentUser(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data._id, "user-1");
    assert.equal(res.body.data.password, "should-be-hidden");
  });

  it("returns 404 when user not found", async () => {
    User.findById = () => ({
      select: () => Promise.resolve(null),
    });

    const req = { user: { _id: "missing-user" } };
    const res = createMockResponse();
    await getCurrentUser(req, res);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, "User not found");
  });
});

describe("userController.updateCurrentUser", () => {
  it("updates allowed fields for current user", async () => {
    const updatedDoc = {
      _id: "user-1",
      username: "TestTourist",
      email: "test@test.com",
      role: "tourist",
      bio: "I love NZ",
      phone: "0210000001",
      age: 25,
    };
    User.findByIdAndUpdate = () => ({
      select: () => Promise.resolve(updatedDoc),
    });

    const req = {
      user: { _id: "user-1" },
      body: {
        bio: "I love NZ",
        phone: "0210000001",
        age: 25,
        hackerField: "should-be-ignored",
      },
    };
    const res = createMockResponse();
    await updateCurrentUser(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.bio, "I love NZ");
    assert.equal(res.body.data.phone, "0210000001");
    assert.equal(res.body.data.age, 25);
    assert.equal(res.body.data.hackerField, undefined);
  });

  it("returns 404 when user to update does not exist", async () => {
    User.findByIdAndUpdate = () => ({
      select: () => Promise.resolve(null),
    });

    const req = {
      user: { _id: "missing-user" },
      body: { bio: "New bio" },
    };
    const res = createMockResponse();
    await updateCurrentUser(req, res);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.message, "User not found");
  });
});

/* ================================================================
   Change Password
   ================================================================ */
describe("userController.changePassword", () => {
  it("changes password with correct current password", async () => {
    let savedPassword = null;
    const userDoc = {
      _id: "user-1",
      password: HASHED_PASSWORD,
      async save() {
        savedPassword = this.password;
      },
    };
    User.findById = async () => userDoc;

    const req = {
      user: { _id: "user-1" },
      body: { currentPassword: "Password123", newPassword: "NewPass123" },
    };
    const res = createMockResponse();
    await changePassword(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.message, "Password changed");
    assert.ok(savedPassword.startsWith("$2"));
    assert.notEqual(savedPassword, HASHED_PASSWORD);
  });

  it("returns 404 when user not found", async () => {
    User.findById = async () => null;

    const req = {
      user: { _id: "missing-user" },
      body: { currentPassword: "Password123", newPassword: "NewPass123" },
    };
    const res = createMockResponse();
    await changePassword(req, res);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.message, "User not found");
  });

  it("returns 400 when current password is wrong", async () => {
    const userDoc = {
      _id: "user-1",
      password: HASHED_PASSWORD,
      async save() {},
    };
    User.findById = async () => userDoc;

    const req = {
      user: { _id: "user-1" },
      body: { currentPassword: "WrongPass", newPassword: "NewPass123" },
    };
    const res = createMockResponse();
    await changePassword(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "Current password is wrong");
  });
});

/* ================================================================
   Guide Profile
   ================================================================ */
describe("userController.getCurrentGuideProfile", () => {
  it("returns existing guide profile", async () => {
    const profile = {
      _id: "profile-1",
      userId: "guide-1",
      bio: "Expert guide",
      region: "Queenstown",
      isAvailable: true,
      averageRating: 4.5,
    };
    GuideProfile.findOne = async () => profile;

    const req = { user: { _id: "guide-1" } };
    const res = createMockResponse();
    await getCurrentGuideProfile(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.userId, "guide-1");
    assert.equal(res.body.data.averageRating, 4.5);
  });

  it("auto-creates guide profile when none exists", async () => {
    GuideProfile.findOne = async () => null;
    let createdProfile = null;
    GuideProfile.create = async (data) => {
      createdProfile = data;
      return { _id: "new-profile", ...data };
    };

    const req = { user: { _id: "guide-2", photo: "https://pic.com/avatar.jpg" } };
    const res = createMockResponse();
    await getCurrentGuideProfile(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(createdProfile.userId, "guide-2");
    assert.equal(createdProfile.avatarUrl, "https://pic.com/avatar.jpg");
    assert.equal(createdProfile.isAvailable, true);
  });
});

describe("userController.updateCurrentGuideProfile", () => {
  it("updates allowed fields for guide profile", async () => {
    const updated = {
      _id: "profile-1",
      userId: "guide-1",
      bio: "Mountain expert",
      region: "Wanaka",
      languages: ["English", "Chinese"],
      isAvailable: false,
    };
    GuideProfile.findOneAndUpdate = async () => updated;

    const req = {
      user: { _id: "guide-1" },
      body: {
        bio: "Mountain expert",
        region: "Wanaka",
        languages: ["English", "Chinese"],
        isAvailable: false,
        hackerField: "ignored",
      },
    };
    const res = createMockResponse();
    await updateCurrentGuideProfile(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.bio, "Mountain expert");
    assert.equal(res.body.data.region, "Wanaka");
    assert.deepEqual(res.body.data.languages, ["English", "Chinese"]);
    assert.equal(res.body.data.isAvailable, false);
    assert.equal(res.body.data.hackerField, undefined);
  });

  it("auto-creates guide profile when none exists on update", async () => {
    GuideProfile.findOneAndUpdate = async () => null;
    let createdProfile = null;
    GuideProfile.create = async (data) => {
      createdProfile = data;
      return { _id: "new-profile", ...data };
    };

    const req = {
      user: { _id: "guide-2", photo: "" },
      body: {
        bio: "New guide",
        region: "Queenstown",
        languages: ["Māori"],
      },
    };
    const res = createMockResponse();
    await updateCurrentGuideProfile(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(createdProfile.userId, "guide-2");
    assert.equal(createdProfile.region, "Queenstown");
    assert.deepEqual(createdProfile.languages, ["Māori"]);
    assert.equal(createdProfile.isAvailable, true);
  });
});
