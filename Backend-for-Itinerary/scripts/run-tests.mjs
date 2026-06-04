#!/usr/bin/env node
/**
 * Cross-platform discovery + runner for node:test files.
 *
 * Usage: node scripts/run-tests.mjs <dir> [<dir> ...]
 *
 * For each directory, picks up every `*.test.mjs` directly inside it (no
 * recursion) and forwards them as explicit args to `node --test`. Globs in
 * package.json scripts don't work the same way across bash / cmd /
 * PowerShell, so we resolve files in Node and pass them by name.
 */
import { readdirSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");

const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error("Usage: node scripts/run-tests.mjs <dir> [<dir> ...]");
  process.exit(1);
}

const files = [];
for (const dirArg of dirs) {
  const dir = resolve(projectRoot, dirArg);
  let stat;
  try {
    stat = statSync(dir);
  } catch {
    console.error(`Directory not found: ${dir}`);
    process.exit(1);
  }
  if (!stat.isDirectory()) {
    console.error(`Not a directory: ${dir}`);
    process.exit(1);
  }
  const matched = readdirSync(dir)
    .filter((name) => name.endsWith(".test.mjs"))
    .sort()
    .map((name) => join(dir, name));
  files.push(...matched);
}

if (files.length === 0) {
  console.error(`No *.test.mjs files found in: ${dirs.join(", ")}`);
  process.exit(1);
}

console.log(`Running ${files.length} test file(s):`);
for (const f of files) console.log(`  - ${f}`);
console.log("");

const child = spawn(process.execPath, ["--test", ...files], {
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 1));
