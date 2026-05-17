/* eslint-disable no-console */
/**
 * Real-feedback evaluation script
 *
 * Reads actual user click feedback from the existing `search_event` +
 * `search_event_click` telemetry tables and reports Precision@1 and MRR.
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
 * No separate feedback table is needed: every time a user opens a song from
 * a search result the frontend calls POST /api/search/click with
 *   { searchEventId, songId, action: "open", position }
 * where `position` is the 0-indexed rank of the song in that result set.
 * This row is written to `search_event_click`.  Per search session the
 * minimum clicked `position` is taken as the feedback signal (the
 * highest-ranked result the user found relevant).
 *
 * ── Metrics ────────────────────────────────────────────────────────────────
 * Precision@1  Fraction of sessions where the user's first click was the
 *              top result (position = 0).  A perfect ranker scores 1.0.
 *
 * Precision@3  Fraction of sessions where the user clicked a top-3 result.
 *
 * MRR          Mean Reciprocal Rank across sessions with at least one open
 *              click: mean(1 / (min_position + 1)).
 *
 * Coverage     Fraction of search sessions that generated at least one "open"
 *              click.  Low coverage may indicate users giving up or a library
 *              too small to generate signal.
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

// ── 2. Per-session minimum clicked position (action='open') ──────────────────

const feedbackRes = await pool.query<{ min_clicked_position: string }>(
  `SELECT MIN(c.position) AS min_clicked_position
     FROM search_event e
     JOIN search_event_click c ON c.search_event_id = e.id
    WHERE c.action      = 'open'
      AND c.position    IS NOT NULL
      AND e.created_at >= NOW() - ($1 || ' days')::interval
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
