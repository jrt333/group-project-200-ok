#!/usr/bin/env node
/**
 * One-time migration:
 * Trip.itineraryJson old format (array) -> unified object { budget, result }.
 *
 * Usage:
 *   node scripts/migrate-trip-itinerary-json.mjs
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import Trip from "../models/Trip.js";

dotenv.config();

const uri = process.env.MONGO_URI?.trim();
if (!uri) {
  console.warn(
    "MONGO_URI is missing — skipping Trip.itineraryJson migration (expected in CI without DB; use .env or export MONGO_URI locally to run it)."
  );
  process.exit(0);
}

async function main() {
  await mongoose.connect(uri, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });

  let scanned = 0;
  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  const cursor = Trip.find({ state: "completed" }).cursor();
  for await (const trip of cursor) {
    scanned += 1;
    try {
      const raw = trip.itineraryJson || "";
      if (!raw.trim()) {
        skipped += 1;
        continue;
      }
      const parsed = JSON.parse(raw);

      // Already unified
      if (
        parsed &&
        typeof parsed === "object" &&
        typeof parsed.budget === "number" &&
        Array.isArray(parsed.result)
      ) {
        skipped += 1;
        continue;
      }

      // Legacy array -> wrap
      if (Array.isArray(parsed)) {
        const budget =
          typeof trip?.preferences?.budget === "number" && Number.isFinite(trip.preferences.budget)
            ? trip.preferences.budget
            : 3000;
        trip.itineraryJson = JSON.stringify({ budget, result: parsed });
        await trip.save();
        migrated += 1;
        continue;
      }

      // Unknown shape
      skipped += 1;
    } catch {
      failed += 1;
    }
  }

  console.log(
    JSON.stringify(
      {
        scanned,
        migrated,
        skipped,
        failed,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
