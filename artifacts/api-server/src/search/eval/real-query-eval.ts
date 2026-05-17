/* eslint-disable no-console */
/**
 * Real-query evaluation script
 *
 * Runs a fixed set of representative queries through the full search pipeline
 * (normalize → classify → structured → FTS → tag → merge) against a real user
 * library and prints ranked results.  Vector layer is skipped (it requires a
 * live OpenAI API key) so only WEIGHTS_WITHOUT_VECTOR applies here.
 *
 * Usage (from the workspace root):
 *   DATABASE_URL=<postgres-url> npx tsx \
 *     artifacts/api-server/src/search/eval/real-query-eval.ts <userId>
 *
 * Where <userId> is a Clerk user ID (e.g. "user_abc123") or the synthetic
 * test-user IDs used in integration tests.
 *
 * The output is a ranked result table for each query so you can compare
 * the ordering against your own ground-truth expectations and decide
 * whether weight adjustments are needed.
 *
 * ── Why this exists ──────────────────────────────────────────────────
 * The synthetic harness (harness.ts) verifies merge() arithmetic in
 * isolation.  This script runs the real retrieval layers (including live
 * PostgreSQL FTS and tag matching) so ranking can be validated against an
 * actual user's library rather than hand-authored scores.
 */

import { normalizeQuery } from "../normalize.js";
import { classify, computeResidual } from "../classify.js";
import { runStructuredLayer } from "../layers/structured.js";
import { runFtsLayer } from "../layers/fts.js";
import { runTagLayer } from "../layers/tag.js";
import { merge } from "../merge.js";
import { extractTagsFromQuery } from "../../vocabulary/resolve.js";
import { pool } from "@workspace/db";

// ── Fixed query set ──────────────────────────────────────────────────────────
//
// These 10 queries cover every query intent class and every retrieval layer.
// After running the script, inspect whether the top-ranked result matches your
// expectations.  Update the query labels below if you want to target specific
// content in your library.

const FIXED_QUERIES = [
  { label: "Exact title word", query: "neon" },
  { label: "Two-word phrase", query: "dark night" },
  { label: "Lyric snippet", query: "dancing in the rain" },
  { label: "Style keyword", query: "country" },
  { label: "Multiple style tags", query: "pop upbeat love" },
  { label: "is:starred filter", query: "is:starred" },
  { label: "is:idea filter", query: "is:idea" },
  { label: "is:song filter", query: "is:song" },
  { label: "last:7d recency", query: "last:7d" },
  { label: "Starred + text", query: "is:starred love" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

const NO_COLOR = Boolean(process.env.NO_COLOR);
const bold = (s: string) => (NO_COLOR ? s : `\x1b[1m${s}\x1b[0m`);
const dim = (s: string) => (NO_COLOR ? s : `\x1b[2m${s}\x1b[0m`);
const cyan = (s: string) => (NO_COLOR ? s : `\x1b[36m${s}\x1b[0m`);
const green = (s: string) => (NO_COLOR ? s : `\x1b[32m${s}\x1b[0m`);

/**
 * Fetch the song_title for each ranked song so we can print human-readable rows.
 */
async function fetchTitles(userId: string, songIds: number[]): Promise<Map<number, string>> {
  if (songIds.length === 0) return new Map();
  const res = await pool.query<{ id: number; song_title: string }>(
    `SELECT id, song_title FROM saved_songs WHERE id = ANY($1::int[]) AND user_id = $2`,
    [songIds, userId],
  );
  return new Map(res.rows.map((r) => [r.id, r.song_title]));
}

/**
 * Run one query through the full pipeline and return ranked song IDs + scores.
 */
async function runQuery(
  userId: string,
  rawQuery: string,
): Promise<{ songId: number; score: number }[]> {
  const normalized = normalizeQuery(rawQuery);
  const residualForTags = computeResidual(normalized);
  const resolvedTags =
    residualForTags.length > 0 ? await extractTagsFromQuery(residualForTags) : [];
  const plan = classify(normalized, resolvedTags);

  const [structured, fts, tag] = await Promise.all([
    runStructuredLayer(userId, plan),
    plan.useFts ? runFtsLayer(userId, plan.residual, plan.quotedPhrases) : Promise.resolve([]),
    plan.useTag ? runTagLayer(userId, plan.tags) : Promise.resolve([]),
  ]);

  // Vector layer is intentionally skipped (no embedding API key required).
  // Explicitly set useVector=false so merge() selects WEIGHTS_WITHOUT_VECTOR
  // rather than WEIGHTS_WITH_VECTOR with an empty vector array — otherwise
  // the score composition would be skewed even though vectorScore is 0 for all.
  const planNoVector = { ...plan, useVector: false as const };
  return merge(structured, fts, tag, [], planNoVector);
}

// ── Main ─────────────────────────────────────────────────────────────────────

const userId = process.argv[2];

if (!userId) {
  console.error("Usage: npx tsx real-query-eval.ts <userId>");
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL environment variable is required.");
  process.exit(1);
}

console.log();
console.log(bold("╔══════════════════════════════════════════════════════════╗"));
console.log(bold("║      Search Ranking — Real-Query Evaluation              ║"));
console.log(bold("╚══════════════════════════════════════════════════════════╝"));
console.log(dim(`  User: ${userId}`));
console.log(dim("  Vector layer: SKIPPED (no embedding API key required)"));
console.log(dim("  Active weights: WEIGHTS_WITHOUT_VECTOR (fts=0.65, tag=0.30)"));
console.log();

const DISPLAY_TOP = 5;

for (const { label, query } of FIXED_QUERIES) {
  console.log(cyan(`── ${label} ──────────────────────`));
  console.log(dim(`   Query: "${query}"`));

  try {
    const results = await runQuery(userId, query);

    if (results.length === 0) {
      console.log(dim("   (no results)"));
    } else {
      const topIds = results.slice(0, DISPLAY_TOP).map((r) => r.songId);
      const titles = await fetchTitles(userId, topIds);

      const tableWidth = 60;
      console.log(`   ${"Rank".padEnd(6)}${"SongID".padEnd(10)}${"Score".padEnd(9)}Title`);
      console.log(`   ${"-".repeat(tableWidth)}`);

      for (let i = 0; i < results.slice(0, DISPLAY_TOP).length; i++) {
        const r = results[i]!;
        const title = titles.get(r.songId) ?? "(unknown)";
        const rank = i === 0 ? green(`#${i + 1} ►`) : `#${i + 1}  `;
        const truncTitle = title.length > 32 ? title.slice(0, 29) + "…" : title;
        console.log(
          `   ${rank.padEnd(7)}${String(r.songId).padEnd(10)}${r.score.toFixed(4).padEnd(9)}${truncTitle}`,
        );
      }

      if (results.length > DISPLAY_TOP) {
        console.log(dim(`   … and ${results.length - DISPLAY_TOP} more`));
      }
    }
  } catch (err) {
    console.error(`   ERROR: ${(err as Error).message}`);
  }

  console.log();
}

console.log(dim("Run against your own library to validate ranking quality."));
console.log(dim("Adjust weights in merge.ts and re-run to compare before/after."));
console.log();

await pool.end();
process.exit(0);
