#!/usr/bin/env node
/**
 * Cross-platform Newman runner.
 *
 * Discovers every `*.postman_collection.json` under test/postman/ and runs
 * them sequentially against `local.postman_environment.json`. Exits with
 * a non-zero code if any collection has a failed assertion, so it works
 * cleanly in CI on macOS, Linux, and Windows.
 *
 * Why a Node script instead of a shell one-liner?
 *   `for f in test/postman/*.json; do newman run …; done` only works in
 *   bash. Windows cmd/PowerShell can't run that. Node is already a
 *   dependency, so this is portable everywhere.
 */
import { readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import newman from "newman";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");
const postmanDir = join(projectRoot, "test", "postman");
// NEWMAN_ENV_FILE allows CI to point at a different environment (e.g. production URL).
const envFile = process.env.NEWMAN_ENV_FILE ?? join(postmanDir, "local.postman_environment.json");

const collections = readdirSync(postmanDir)
  .filter((name) => name.endsWith(".postman_collection.json"))
  .sort()
  .map((name) => join(postmanDir, name));

if (collections.length === 0) {
  console.error("No *.postman_collection.json files found in test/postman/");
  process.exit(1);
}

console.log(`Found ${collections.length} collection(s):`);
for (const c of collections) console.log(`  - ${c}`);
console.log("");

let totalFailures = 0;

for (const collection of collections) {
  await new Promise((resolve) => {
    newman.run(
      {
        collection,
        environment: envFile,
        reporters: ["cli"],
      },
      (err, summary) => {
        if (err) {
          console.error(`newman crashed on ${collection}:`, err);
          totalFailures += 1;
        } else if (summary?.run?.failures?.length) {
          totalFailures += summary.run.failures.length;
        }
        resolve();
      }
    );
  });
}

if (totalFailures > 0) {
  console.error(`\nNewman: ${totalFailures} assertion failure(s) total.`);
  process.exit(1);
}
console.log("\nNewman: all collections passed.");
