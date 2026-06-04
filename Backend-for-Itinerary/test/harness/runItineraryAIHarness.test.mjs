import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { spawnItineraryAiPython } from "../../utils/runItineraryAI.js";

describe("runItineraryAI harness", () => {
  it("kills a stuck subprocess and marks timedOut", async () => {
    const res = await spawnItineraryAiPython(
      "harness_stub_sleep.py",
      [],
      "",
      {
        timeoutMs: 1500,
        trace: { tripId: "harness-test-sleep", phase: "stub_sleep" },
      }
    );
    assert.equal(res.timedOut, true);
    assert.ok(res.durationMs >= 1400);
  });

  it("completes fast script under timeout", async () => {
    const res = await spawnItineraryAiPython(
      "harness_stub_ok.py",
      [],
      "{}",
      {
        timeoutMs: 8000,
        trace: { tripId: "harness-test-ok", phase: "stub_ok" },
      }
    );
    assert.equal(res.timedOut, false);
    assert.equal(res.code, 0);
    const j = JSON.parse(res.stdout.trim());
    assert.equal(j.ok, true);
  });
});
