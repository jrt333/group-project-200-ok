import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  registerUser,
  loginUser,
  checkUserRoles,
} from "../../controllers/authController.js";
import User from "../../models/User.js";
import GuideProfile from "../../models/GuideProfile.js";

process.env.JWT_SECRET = "test-secret";

const originalUserFindOne = User.findOne;
const originalUserFind = User.find;
const originalUserPrototypeSave = User.prototype.save;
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
  User.findOne = originalUserFindOne;
  User.find = originalUserFind;
  User.prototype.save = originalUserPrototypeSave;
  GuideProfile.create = originalGuideProfileCreate;
});

/* ================================================================
   Register
   ================================================================ */
describe("authController.registerUser", () => {
  it("registers a new tourist successfully", async () => {
    User.findOne = async () => null;
    let savedUser = null;
    User.prototype.save = async function () {
      savedUser = this;
      this._id = "tourist-id-1";
      return this;
    };

    const req = {
      body: {
        username: "TestTourist",
        email: "tourist@test.com",
        password: "Password123",
        role: "tourist",
      },
    };
    const res = createMockResponse();
    await registerUser(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.message, "User registered successfully");
    assert.equal(savedUser.role, "tourist");
    assert.ok(savedUser.password.startsWith("$2"));
  });

  it("returns 400 when username already exists", async () => {
    User.findOne = async ({ username }) => (username ? { username } : null);

    const req = {
      body: {
        username: "ExistingUser",
        email: "new@test.com",
        password: "Password123",
        role: "tourist",
      },
    };
    const res = createMockResponse();
    await registerUser(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "Username already exists");
  });

  it("returns 400 when email+role already exists", async () => {
    User.findOne = async ({ username, email, role }) => {
      if (username) return null;
      if (email && role) return { email, role };
      return null;
    };

    const req = {
      body: {
        username: "NewUser",
        email: "exist@test.com",
        password: "Password123",
        role: "tourist",
      },
    };
    const res = createMockResponse();
    await registerUser(req, res);

    assert.equal(res.statusCode, 400);
    assert.ok(res.body.message.includes("already exists"));
  });

  it("auto-creates GuideProfile when registering a guide", async () => {
    User.findOne = async () => null;
    let savedUser = null;
    User.prototype.save = async function () {
      savedUser = this;
      this._id = "guide-id-1";
      return this;
    };
    let createdProfile = null;
    GuideProfile.create = async (data) => {
      createdProfile = data;
      return data;
    };

    const req = {
      body: {
        username: "TestGuide",
        email: "guide@test.com",
        password: "Password123",
        role: "guide",
      },
    };
    const res = createMockResponse();
    await registerUser(req, res);

    assert.equal(res.statusCode, 201);
    assert.ok(createdProfile.userId);
    assert.equal(createdProfile.isAvailable, true);
    assert.equal(createdProfile.averageRating, 0);
  });

  it("handles MongoDB duplicate key error gracefully", async () => {
    User.findOne = async () => null;
    const err = new Error("E11000 duplicate key");
    err.code = 11000;
    err.keyValue = { username: "DupUser" };
    User.prototype.save = async function () {
      throw err;
    };

    const req = {
      body: {
        username: "DupUser",
        email: "dup@test.com",
        password: "Password123",
        role: "tourist",
      },
    };
    const res = createMockResponse();
    await registerUser(req, res);

    assert.equal(res.statusCode, 400);
    assert.ok(res.body.message.includes("already exists"));
  });
});

/* ================================================================
   Login
   ================================================================ */
describe("authController.loginUser", () => {
  it("logs in a tourist and returns a JWT token", async () => {
    User.find = async () => [
      {
        _id: "user-1",
        username: "TestTourist",
        email: "tourist@test.com",
        password: HASHED_PASSWORD,
        role: "tourist",
        photo: "",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const req = {
      body: {
        email: "tourist@test.com",
        password: "Password123",
        role: "tourist",
      },
    };
    const res = createMockResponse();
    await loginUser(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.username, "TestTourist");
    assert.equal(res.body.role, "tourist");
    assert.ok(res.body.token);
    assert.ok(typeof res.body.token === "string");
  });

  it("logs in a guide and returns a JWT token", async () => {
    User.find = async () => [
      {
        _id: "user-2",
        username: "TestGuide",
        email: "guide@test.com",
        password: HASHED_PASSWORD,
        role: "guide",
        photo: "https://example.com/photo.jpg",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const req = {
      body: {
        email: "guide@test.com",
        password: "Password123",
        role: "guide",
      },
    };
    const res = createMockResponse();
    await loginUser(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.role, "guide");
    assert.equal(res.body.photo, "https://example.com/photo.jpg");
    assert.ok(res.body.token);
  });

  it("returns 404 when no user found", async () => {
    User.find = async () => [];

    const req = {
      body: {
        email: "nobody@test.com",
        password: "Password123",
        role: "tourist",
      },
    };
    const res = createMockResponse();
    await loginUser(req, res);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.message, "User not found");
  });

  it("returns multiRole info when multiple roles exist and role not specified", async () => {
    User.find = async () => [
      {
        _id: "user-1",
        username: "TouristAcc",
        email: "multi@test.com",
        password: HASHED_PASSWORD,
        role: "tourist",
        photo: "",
      },
      {
        _id: "user-2",
        username: "GuideAcc",
        email: "multi@test.com",
        password: HASHED_PASSWORD,
        role: "guide",
        photo: "",
      },
    ];

    const req = {
      body: { email: "multi@test.com", password: "Password123" },
    };
    const res = createMockResponse();
    await loginUser(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.multiRole, true);
    assert.equal(res.body.roles.length, 2);
  });

  it("returns 401 for wrong password", async () => {
    User.find = async () => [
      {
        _id: "user-1",
        username: "TestTourist",
        email: "tourist@test.com",
        password: HASHED_PASSWORD,
        role: "tourist",
        photo: "",
      },
    ];

    const req = {
      body: {
        email: "tourist@test.com",
        password: "WrongPassword",
        role: "tourist",
      },
    };
    const res = createMockResponse();
    await loginUser(req, res);

    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, "Password is incorrect");
  });

  it("returns 404 when role specified but not found for email", async () => {
    User.find = async () => [
      {
        _id: "user-1",
        username: "TestTourist",
        email: "only-tourist@test.com",
        password: HASHED_PASSWORD,
        role: "tourist",
        photo: "",
      },
    ];

    const req = {
      body: {
        email: "only-tourist@test.com",
        password: "Password123",
        role: "guide",
      },
    };
    const res = createMockResponse();
    await loginUser(req, res);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.message, "User not found");
  });
});

/* ================================================================
   Check Roles
   ================================================================ */
describe("authController.checkUserRoles", () => {
  it("returns existing roles for an email", async () => {
    User.find = () => ({
      select: async () => [
        { role: "tourist", username: "T1", photo: "" },
        { role: "guide", username: "G1", photo: "" },
      ],
    });

    const req = { body: { email: "check@test.com" } };
    const res = createMockResponse();
    await checkUserRoles(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.exists, true);
    assert.equal(res.body.roles.length, 2);
    assert.equal(res.body.roles[0].role, "tourist");
    assert.equal(res.body.roles[1].role, "guide");
  });

  it("returns exists=false for unknown email", async () => {
    User.find = () => ({
      select: async () => [],
    });

    const req = { body: { email: "unknown@test.com" } };
    const res = createMockResponse();
    await checkUserRoles(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.exists, false);
    assert.equal(res.body.roles.length, 0);
  });
});
