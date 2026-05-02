#!/usr/bin/env node
/**
 * Update the "Recent Changes" section of README.md with commits introduced
 * by the current push.
 *
 * Behavior:
 *  - Reads commits between PUSH_BEFORE..PUSH_AFTER (falls back to the last
 *    commit when PUSH_BEFORE is missing or all-zeros, e.g. branch creation).
 *  - Skips entirely if the only file changed in the push is README.md, to
 *    avoid feedback loops with the auto-commit job.
 *  - Skips commits whose subject contains "[skip ci]".
 *  - Prepends a single dated entry (YYYY-MM-DD) listing each new commit as
 *    `- <shortSha> <subject>` inside the <!-- CHANGELOG:START --> /
 *    <!-- CHANGELOG:END --> markers.
 *  - Caps the changelog at the most recent 50 dated entries; older ones
 *    roll off.
 *  - Sets the `changed` step output to "true" only when README.md was
 *    actually modified.
 */

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";

const README_PATH = "README.md";
const START = "<!-- CHANGELOG:START -->";
const END = "<!-- CHANGELOG:END -->";
const MAX_ENTRIES = 50;
const ZERO_SHA = "0000000000000000000000000000000000000000";

function setOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (file) appendFileSync(file, `${name}=${value}\n`);
}

function sh(cmd) {
  return execSync(cmd, { encoding: "utf8" }).trim();
}

function shSafe(cmd) {
  try {
    return sh(cmd);
  } catch {
    return "";
  }
}

const before = process.env.PUSH_BEFORE || "";
const after = process.env.PUSH_AFTER || "HEAD";

let range;
if (!before || before === ZERO_SHA) {
  range = `${after}~1..${after}`;
} else {
  range = `${before}..${after}`;
}

const changedFiles = shSafe(`git diff --name-only ${range}`)
  .split("\n")
  .map((s) => s.trim())
  .filter(Boolean);

if (changedFiles.length > 0 && changedFiles.every((f) => f === README_PATH)) {
  console.log("Only README.md changed in this push; skipping changelog update.");
  setOutput("changed", "false");
  process.exit(0);
}

const log = shSafe(`git log --pretty=format:%h%x09%s ${range}`);
const commits = log
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => {
    const [sha, ...rest] = line.split("\t");
    return { sha, subject: rest.join("\t") };
  })
  .filter(({ subject }) => !subject.includes("[skip ci]"));

if (commits.length === 0) {
  console.log("No qualifying commits found; nothing to add.");
  setOutput("changed", "false");
  process.exit(0);
}

let readme;
try {
  readme = readFileSync(README_PATH, "utf8");
} catch {
  console.error(`README.md not found at ${README_PATH}; aborting.`);
  setOutput("changed", "false");
  process.exit(0);
}

const startIdx = readme.indexOf(START);
const endIdx = readme.indexOf(END);
if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
  console.error("Changelog markers not found in README.md; aborting.");
  setOutput("changed", "false");
  process.exit(0);
}

const before_block = readme.slice(0, startIdx + START.length);
const after_block = readme.slice(endIdx);
const inner = readme.slice(startIdx + START.length, endIdx).trim();

const today = new Date().toISOString().slice(0, 10);
const newEntryLines = [`### ${today}`, "", ...commits.map((c) => `- ${c.sha} ${c.subject}`)];
const newEntry = newEntryLines.join("\n");

const existingEntries = inner.length > 0 ? inner.split(/\n(?=### \d{4}-\d{2}-\d{2})/) : [];
const allEntries = [newEntry, ...existingEntries].slice(0, MAX_ENTRIES);
const newInner = allEntries.join("\n\n");

const updated = `${before_block}\n${newInner}\n${after_block}`;

if (updated === readme) {
  console.log("README content unchanged; nothing to commit.");
  setOutput("changed", "false");
  process.exit(0);
}

writeFileSync(README_PATH, updated);
console.log(`Added ${commits.length} commit(s) to README changelog.`);
setOutput("changed", "true");
