#!/usr/bin/env node
/**
 * Regenerates lib/rhyme-data/src/__snapshots__/top-1000-words.snap.json
 * from the current word-freq-index.json.
 *
 * Run this deliberately after an intentional update to word-freq-index.json:
 *
 *   node lib/rhyme-data/src/__snapshots__/update-top-1000-snapshot.js
 *
 * Then commit both files together so the snapshot stays in sync.
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../../../..");

const wordFreqPath = path.join(ROOT, "artifacts/lyric-assistant/src/lib/word-freq-index.json");
const snapshotPath = path.join(__dirname, "top-1000-words.snap.json");

const index = JSON.parse(fs.readFileSync(wordFreqPath, "utf8"));

const words = Object.entries(index)
  .sort((a, b) => b[1] - a[1])
  .filter(([w]) => w.length >= 3)
  .slice(500, 1000)
  .map(([w]) => w);

const snapshot = {
  generatedAt: new Date().toISOString(),
  source: "artifacts/lyric-assistant/src/lib/word-freq-index.json",
  description:
    "Words ranked 501-1000 (length >= 3) by frequency score. " +
    "Commit this file alongside phoneme-coverage.test.ts. " +
    "To regenerate after an intentional word-freq-index change, run: " +
    "node lib/rhyme-data/src/__snapshots__/update-top-1000-snapshot.js",
  words,
};

fs.writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2) + "\n");

console.log(`Snapshot updated: ${words.length} words written to`);
console.log(`  ${path.relative(ROOT, snapshotPath)}`);
console.log();
console.log("Next steps:");
console.log("  1. Run the coverage test to check new 501-1000 words have phoneme coverage:");
console.log("       pnpm vitest run lib/rhyme-data/src/phoneme-coverage.test.ts");
console.log(
  "  2. If any words are missing, add them to the CMU dictionary or KNOWN_GAPS_501_1000.",
);
console.log("  3. Commit both word-freq-index.json and top-1000-words.snap.json.");
