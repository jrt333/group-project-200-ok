import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import activityRoute from "../../route/activity.js";
import Activity from "../../models/Activity.js";
import { createJsonApp, requestJson } from "./apiTestUtils.js";

const originalActivityFind = Activity.find;

beforeEach(() => {
  process.env.JWT_SECRET = "test-secret";
});

afterEach(() => {
  Activity.find = originalActivityFind;
});

describe("GET /api/v1/activities", () => {
  it("returns activity catalogue items in the frontend API shape", async () => {
    Activity.find = () => ({
      sort(sortArg) {
        assert.deepEqual(sortArg, { region: 1, name: 1 });
        return {
          lean: async () => [
            {
              _id: "activity-1",
              name: "Milford Sound Cruise",
              imageUrl: "https://example.test/milford.jpg",
              region: "Milford Sound",
              category: "nature",
              description: "A scenic cruise.",
              rating: 4.8,
              tags: ["views"],
              duration: 120,
              estimatedCost: 99,
              physicalLevel: "easy",
              bestTimeOfDay: "morning",
              location: { address: "Milford Sound" },
            },
          ],
        };
      },
    });

    const app = createJsonApp("/api/v1/activities", activityRoute);
    const res = await requestJson(app, "GET", "/api/v1/activities");

    assert.equal(res.status, 200);
    assert.equal(res.body.items.length, 1);
    assert.deepEqual(res.body.items[0], {
      id: "activity-1",
      title: "Milford Sound Cruise",
      imageUrl: "https://example.test/milford.jpg",
      region: "Milford Sound",
      category: "nature",
      description: "A scenic cruise.",
      rating: 4.8,
      tags: ["views"],
      duration: 120,
      estimatedCost: 99,
      physicalLevel: "easy",
      bestTimeOfDay: "morning",
      location: { address: "Milford Sound" },
      type: "image",
    });
  });

  it("returns 500 when the activity query fails", async () => {
    Activity.find = () => ({
      sort: () => ({
        lean: async () => {
          throw new Error("activity query failed");
        },
      }),
    });

    const app = createJsonApp("/api/v1/activities", activityRoute);
    const res = await requestJson(app, "GET", "/api/v1/activities");

    assert.equal(res.status, 500);
    assert.equal(res.body.message, "Failed to fetch activities");
    assert.equal(res.body.error, "activity query failed");
  });
});
