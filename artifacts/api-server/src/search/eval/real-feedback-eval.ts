/* eslint-disable no-console */
/**
 * Real-feedback evaluation script
 *
 * Reads relevance feedback rows from the `search_feedback` table and reports
 * Precision@1, Precision@3, MRR, coverage, and a position histogram.
 * These metrics complement the synthetic harness (harness.ts) by grounding
 * weight-tuning decisions in observed user behaviour.
 *
 * Usage (from the workspace root):
 *   DATABASE_URL=<postgres-url> npx tsx \
 *     artifacts/api-server/src/search/eval/real-feedback-eval.ts [--days N]
 *
 * --days N   Look-back window in days (1–90, default: 30).
 *
 * ── How feedback is collected ──────────────────────────────────────────────
 * Every time a user opens a song from a search result the frontend calls
 * POST /api/search/feedback with { searchEventId, clickedSongId, rank }
 * where `rank` is the 0-indexed position of the song in that result set.
 * The backend authenticates the request, verifies the search_event belongs
 * to the requesting user, and writes one row to `search_feedback`.
 *
 * Per search session the minimum `rank` across all feedback rows is taken
 * as the relevance signal (the highest-ranked result the user found useful).
 *
 * ── Metrics ────────────────────────────────────────────────────────────────
 * Precision@1  Fraction of sessions where the user opened the top result
 *              (rank = 0).  A perfect ranker scores 1.0.
 *
 * Precision@3  Fraction of sessions where the user opened a top-3 result.
 *
 * MRR          Mean Reciprocal Rank across feedback sessions:
 *              mean(1 / (min_rank + 1)).
 *
 * Coverage     Fraction of search sessions that generated at least one
 *              feedback row.  Low coverage may mean users are giving up or
 *              the library is too small to produce signal.
 *
 * Exit code: 0 always — this is a reporting tool, not a pass/fail gate.
 */

import { pool } from "@workspace/db";
import { computePrecisionAtK, computeMRR, buildPositionHistogram } from "./feedback-metrics.js";

// ── Argument parsing ──────────────────────────────────────────────────────────

function parseArgs(): { days: number } {
  const args = process.argv.slice(2);
  let days = 30;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--days" && args[i + 1] !== undefined) {
      const n = parseInt(args[i + 1]!, 10);
      if (!Number.isFinite(n) || n < 1 || n > 90) {
        process.stderr.write("--days must be an integer between 1 and 90\n");
        process.exit(1);
      }
      days = n;
      i++;
    }
  }
  return { days };
}

// ── ANSI colour helpers ───────────────────────────────────────────────────────

const NO_COLOR = Boolean(process.env.NO_COLOR);
const green = (s: string) => (NO_COLOR ? s : `\x1b[32m${s}\x1b[0m`);
const yellow = (s: string) => (NO_COLOR ? s : `\x1b[33m${s}\x1b[0m`);
const bold = (s: string) => (NO_COLOR ? s : `\x1b[1m${s}\x1b[0m`);
const dim = (s: string) => (NO_COLOR ? s : `\x1b[2m${s}\x1b[0m`);
const cyan = (s: string) => (NO_COLOR ? s : `\x1b[36m${s}\x1b[0m`);

function fmtPct(n: number): string {
  return (n * 100).toFixed(1) + "%";
}

function metricColor(v: number, good: number, ok: number): (s: string) => string {
  if (v >= good) return green;
  if (v >= ok) return yellow;
  return (s: string) => s;
}

// ── Guards ────────────────────────────────────────────────────────────────────

if (!process.env.DATABASE_URL) {
  process.stderr.write("DATABASE_URL environment variable is required.\n");
  process.exit(1);
}

const { days } = parseArgs();

// ── Report header ─────────────────────────────────────────────────────────────

console.log();
console.log(bold("╔══════════════════════════════════════════════════════════╗"));
console.log(bold("║     Search Ranking — Real-Feedback Evaluation            ║"));
console.log(bold("╚══════════════════════════════════════════════════════════╝"));
console.log(dim(`  Window: last ${days} day${days === 1 ? "" : "s"}`));
console.log(dim("  Feedback signal: search_event_click WHERE action='open'"));
console.log();

// ── 1. Total search sessions in the window ───────────────────────────────────

const totalRes = await pool.query<{ total: string }>(
  `SELECT COUNT(*) AS total
     FROM search_event
    WHERE created_at >= NOW() - ($1 || ' days')::interval`,
  [days],
);
const totalSessions = parseInt(totalRes.rows[0]?.total ?? "0", 10);

// ── 2. Per-session minimum rank from search_feedback ─────────────────────────

const feedbackRes = await pool.query<{ min_clicked_position: string }>(
  `SELECT MIN(f.rank) AS min_clicked_position
     FROM search_feedback f
     JOIN search_event e ON e.id = f.search_event_id
    WHERE e.created_at >= NOW() - ($1 || ' days')::interval
    GROUP BY e.id`,
  [days],
);

const feedbackRows = feedbackRes.rows.map((r) => ({
  minClickedPosition: parseInt(r.min_clicked_position, 10),
}));

const feedbackCount = feedbackRows.length;
const coverage = totalSessions > 0 ? feedbackCount / totalSessions : 0;

// ── 3. Compute metrics ────────────────────────────────────────────────────────

const p1 = computePrecisionAtK(feedbackRows, 1);
const p3 = computePrecisionAtK(feedbackRows, 3);
const mrr = computeMRR(feedbackRows);

// ── 4. Print report ───────────────────────────────────────────────────────────

console.log(cyan("── Overview ────────────────────────────────────────────"));
console.log(`  Total search sessions : ${bold(String(totalSessions))}`);
console.log(
  `  Sessions with feedback: ${bold(String(feedbackCount))}` +
    dim(` (coverage ${fmtPct(coverage)})`),
);
console.log();

if (feedbackCount === 0) {
  console.log(
    yellow(
      "  No feedback data yet.  As users open songs from search results the\n" +
        "  click positions are recorded automatically via POST /api/search/click.\n" +
        "  Run this report again after collecting some traffic.",
    ),
  );
} else {
  console.log(cyan("── Ranking Metrics ─────────────────────────────────────"));
  console.log(
    `  Precision@1 : ${metricColor(p1, 0.6, 0.4)(fmtPct(p1).padEnd(8))}` +
      dim("(fraction where the top result was clicked)"),
  );
  console.log(
    `  Precision@3 : ${metricColor(p3, 0.75, 0.55)(fmtPct(p3).padEnd(8))}` +
      dim("(fraction where a top-3 result was clicked)"),
  );
  console.log(
    `  MRR         : ${metricColor(mrr, 0.6, 0.4)(mrr.toFixed(4).padEnd(8))}` +
      dim("(mean reciprocal rank; higher = better)"),
  );
  console.log();

  // ── 5. Clicked-position histogram ────────────────────────────────────────────

  console.log(cyan("── Clicked-Position Histogram ──────────────────────────"));
  console.log(dim("  (position 0 = top result; each row = one search session)"));

  const hist = buildPositionHistogram(feedbackRows, 10);
  const maxBucketCount = Math.max(...hist.map((b) => b.count));
  const MAX_BAR = 28;

  for (const { position, count } of hist) {
    const label = position === "+" ? "#10+" : `#${Number(position) + 1}  `;
    const barLen = Math.round((count / maxBucketCount) * MAX_BAR);
    const bar = "█".repeat(barLen);
    const pct = fmtPct(count / feedbackCount);
    console.log(
      `  ${label.padEnd(5)} ${bar.padEnd(MAX_BAR + 1)} ${String(count).padStart(5)} ${dim(pct)}`,
    );
  }
}

console.log();
console.log(bold("━".repeat(60)));
console.log(dim("Run periodically to track ranking quality over time."));
console.log(dim("Tune weights in merge.ts and compare before/after to validate changes."));
console.log();

await pool.end();
process.exit(0);
