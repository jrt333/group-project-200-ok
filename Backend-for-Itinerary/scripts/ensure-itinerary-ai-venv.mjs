#!/usr/bin/env node
/**
 * Creates itineraryAI/.venv if missing and pip-installs requirements.txt
 * (google-genai, httpx, pydantic, etc.). Run: npm run setup-itinerary-ai
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const AI = join(__dirname, "..", "itineraryAI");
const ROOT = join(__dirname, "..");
const MIGRATE_SCRIPT = join(__dirname, "migrate-trip-itinerary-json.mjs");
const win = process.platform === "win32";

const venvCandidates = win
  ? [
      join(AI, ".venv", "Scripts", "python.exe"),
      join(AI, ".venv", "Scripts", "python3.exe"),
    ]
  : [join(AI, ".venv", "bin", "python3"), join(AI, ".venv", "bin", "python")];

function pickVenvPython() {
  for (const p of venvCandidates) {
    if (existsSync(p)) {
      return p;
    }
  }
  return null;
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.error) {
    console.error(r.error);
    process.exit(1);
  }
  if (r.status !== 0) {
    process.exit(r.status ?? 1);
  }
}

let py = pickVenvPython();
if (!py) {
  console.log("Creating itineraryAI/.venv …");
  if (win) {
    run("py", ["-3", "-m", "venv", join(AI, ".venv")], { cwd: AI });
  } else {
    run("python3", ["-m", "venv", join(AI, ".venv")], { cwd: AI });
  }
  py = pickVenvPython();
  if (!py) {
    console.error("Could not find Python after creating .venv");
    process.exit(1);
  }
}

console.log("pip install -r itineraryAI/requirements.txt …");
run(py, ["-m", "pip", "install", "-r", join(AI, "requirements.txt")], { cwd: AI });

const check = spawnSync(
  py,
  ["-c", "from google import genai; import httpx; import pydantic; print('itineraryAI venv OK')"],
  { encoding: "utf8", cwd: AI }
);
if (check.status !== 0) {
  console.error(check.stderr || "import check failed");
  process.exit(1);
}
console.log(check.stdout.trim());

// Keep one command for setup + data-shape migration.
console.log("Migrating legacy Trip.itineraryJson format …");
run("node", [MIGRATE_SCRIPT], { cwd: ROOT });
