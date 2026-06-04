import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getActivities } from "../../controllers/activityController.js";
import Activity from "../../models/Activity.js";

const originalActivityFind = Activity.find;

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
  Activity.find = originalActivityFind;
});

describe("activityController.getActivities", () => {
  it("returns activities mapped to the frontend card shape", async () => {
    const docs = [
      {
        _id: "activity-1",
        name: "Milford Sound Cruise",
        imageUrl: "https://example.test/milford.jpg",
        region: "Milford Sound",
        category: "nature",
        description: "Cruise through the fiord.",
        rating: 4.8,
        tags: ["cruise", "views"],
        duration: 120,
        estimatedCost: 99,
        physicalLevel: "easy",
        bestTimeOfDay: "morning",
        location: { address: "Milford Sound" },
      },
    ];

    Activity.find = () => ({
      sort(sortArg) {
        assert.deepEqual(sortArg, { region: 1, name: 1 });
        return {
          lean: async () => docs,
        };
      },
    });

    const res = createMockResponse();
    await getActivities({}, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
      items: [
        {
          id: "activity-1",
          title: "Milford Sound Cruise",
          imageUrl: "https://example.test/milford.jpg",
          region: "Milford Sound",
          category: "nature",
          description: "Cruise through the fiord.",
          rating: 4.8,
          tags: ["cruise", "views"],
          duration: 120,
          estimatedCost: 99,
          physicalLevel: "easy",
          bestTimeOfDay: "morning",
          location: { address: "Milford Sound" },
          type: "image",
        },
      ],
    });
  });

  it("uses an empty imageUrl when an activity has no image", async () => {
    Activity.find = () => ({
      sort: () => ({
        lean: async () => [
          {
            _id: "activity-2",
            name: "City Walk",
            region: "Christchurch",
            category: "culture",
            description: "Walk around the city center.",
            rating: 4.2,
            tags: [],
            duration: 90,
            estimatedCost: 0,
            physicalLevel: "easy",
            bestTimeOfDay: "afternoon",
            location: { address: "Christchurch" },
          },
        ],
      }),
    });

    const res = createMockResponse();
    await getActivities({}, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.items[0].imageUrl, "");
    assert.equal(res.body.items[0].title, "City Walk");
  });

  it("returns 500 when the database query fails", async () => {
    Activity.find = () => ({
      sort: () => ({
        lean: async () => {
          throw new Error("database unavailable");
        },
      }),
    });

    const res = createMockResponse();
    await getActivities({}, res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "Failed to fetch activities");
    assert.equal(res.body.error, "database unavailable");
  });
});
