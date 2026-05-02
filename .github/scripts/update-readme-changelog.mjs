#!/usr/bin/env node
/**
 * Update the "Recent Changes" section of README.md with commits made
 * since the last changelog update.
 *
 * Algorithm:
 *  - Loop guard #1: if the only file changed in the current push
 *    (PUSH_BEFORE..PUSH_AFTER) is README.md, skip entirely.
 *  - Anchor: the most recent commit that modified README.md (i.e. the
 *    last changelog-touching commit). If README.md has no prior history,
 *    fall back to the full repo history up to HEAD.
 *  - Collect commits in `<anchor>..HEAD` (or all of HEAD on first run),
 *    drop any commit whose subject contains "[skip ci]".
 *  - Prepend a single dated entry (`### YYYY-MM-DD`) listing each new
 *    commit as `- <shortSha> <subject>` inside the markers, then cap the
 *    total number of commit bullet lines across all dated sections at 50
 *    (oldest commits roll off; empty dated sections are pruned).
 *  - Sets the `changed` step output to "true" only when README.md content
 *    actually changes.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";

const README_PATH = "README.md";
const START = "<!-- CHANGELOG:START -->";
const END = "<!-- CHANGELOG:END -->";
const MAX_COMMIT_ENTRIES = 50;
const ZERO_SHA = "0000000000000000000000000000000000000000";

function setOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (file) appendFileSync(file, `${name}=${value}\n`);
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function gitSafe(args) {
  try {
    return git(args);
  } catch {
    return "";
  }
}

const before = process.env.PUSH_BEFORE || "";
const after = process.env.PUSH_AFTER || "HEAD";

// Loop guard: README-only pushes never trigger another changelog update.
if (before && before !== ZERO_SHA && after && after !== ZERO_SHA) {
  const pushChanged = gitSafe(["diff", "--name-only", `${before}..${after}`])
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (pushChanged.length > 0 && pushChanged.every((f) => f === README_PATH)) {
    console.log("Only README.md changed in this push; skipping changelog update.");
    setOutput("changed", "false");
    process.exit(0);
  }
}

// Anchor on the last commit that touched README.md.
const anchor = gitSafe(["log", "-n", "1", "--pretty=%H", "--", README_PATH]);
const range = anchor ? [`${anchor}..${after}`] : [after];

const log = gitSafe(["log", "--no-merges", "--pretty=format:%h%x09%s", ...range]);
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
  console.log("No qualifying commits since last changelog update; nothing to add.");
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

const headBlock = readme.slice(0, startIdx + START.length);
const tailBlock = readme.slice(endIdx);
const inner = readme.slice(startIdx + START.length, endIdx).trim();

const today = new Date().toISOString().slice(0, 10);
const newEntryLines = [`### ${today}`, "", ...commits.map((c) => `- ${c.sha} ${c.subject}`)];
const newEntry = newEntryLines.join("\n");

const existingEntries = inner.length > 0 ? inner.split(/\n(?=### \d{4}-\d{2}-\d{2})/) : [];

// Cap on commit bullet lines (not on dated sections).
const sections = [newEntry, ...existingEntries];
const kept = [];
let bulletCount = 0;
for (const section of sections) {
  const lines = section.split("\n");
  const headerIdx = lines.findIndex((l) => /^### \d{4}-\d{2}-\d{2}$/.test(l.trim()));
  if (headerIdx === -1) continue;
  const header = lines[headerIdx];
  const bullets = lines.slice(headerIdx + 1).filter((l) => l.trim().startsWith("- "));
  const remaining = MAX_COMMIT_ENTRIES - bulletCount;
  if (remaining <= 0) break;
  const trimmed = bullets.slice(0, remaining);
  if (trimmed.length === 0) continue;
  kept.push([header, "", ...trimmed].join("\n"));
  bulletCount += trimmed.length;
}

const newInner = kept.join("\n\n");
const updated = `${headBlock}\n${newInner}\n${tailBlock}`;

if (updated === readme) {
  console.log("README content unchanged; nothing to commit.");
  setOutput("changed", "false");
  process.exit(0);
}

writeFileSync(README_PATH, updated);
console.log(
  `Added ${commits.length} commit(s) to README changelog (total bullets: ${bulletCount}).`,
);
setOutput("changed", "true");
