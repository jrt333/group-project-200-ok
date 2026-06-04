import express from "express";
import jwt from "jsonwebtoken";
import User from "../../models/User.js";

export const TEST_JWT_SECRET = "test-secret";
export const TEST_USER_ID = "507f1f77bcf86cd799439011";

export function createJsonApp(mountPath, route) {
  const app = express();
  app.use(express.json());
  app.use(mountPath, route);
  return app;
}

export function makeToken(payload = {}) {
  return jwt.sign(
    { _id: TEST_USER_ID, role: "tourist", ...payload },
    TEST_JWT_SECRET,
    { expiresIn: "1h" }
  );
}

export function mockVerifiedUser(user = {}) {
  User.findById = async (id) => ({
    _id: id,
    role: "tourist",
    username: "Test Tourist",
    ...user,
  });
}

export async function requestJson(app, method, path, options = {}) {
  const server = app.listen(0);
  try {
    const address = server.address();
    const url = `http://127.0.0.1:${address.port}${path}`;
    const headers = { ...(options.headers || {}) };
    let body;

    if (options.body !== undefined) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
      body = JSON.stringify(options.body);
    }

    const response = await fetch(url, {
      method,
      headers,
      body,
    });
    const text = await response.text();
    const json = text ? JSON.parse(text) : null;
    return { status: response.status, body: json };
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}
