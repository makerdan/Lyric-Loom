/* eslint-disable no-console */
/**
 * Search-ranking evaluation harness
 *
 * Runs every labeled test case in eval/cases.ts through the pure merge()
 * function and prints a ranked result table plus a pass/fail summary.
 *
 * Usage (from the workspace root):
 *   npx tsx artifacts/api-server/src/search/eval/harness.ts
 *
 * No database or network connection required — all layer outputs are
 * supplied synthetically by the test cases.
 *
 * Exit code: 0 if all cases pass, 1 if any case fails.
 *
 * Weight snapshot section: derives effective weight values dynamically by
 * running one-shot probes through merge(), so the display never drifts
 * when constants in merge.ts are updated.
 */

import { merge } from "../merge.js";
import { EVAL_CASES } from "./cases.js";
import type { StructuredRow } from "../layers/structured.js";
import type { QueryPlan } from "../classify.js";

// ── ANSI colour helpers ───────────────────────────────────────────────────────

const NO_COLOR = Boolean(process.env.NO_COLOR);
const green = (s: string) => (NO_COLOR ? s : `\x1b[32m${s}\x1b[0m`);
const red = (s: string) => (NO_COLOR ? s : `\x1b[31m${s}\x1b[0m`);
const bold = (s: string) => (NO_COLOR ? s : `\x1b[1m${s}\x1b[0m`);
const dim = (s: string) => (NO_COLOR ? s : `\x1b[2m${s}\x1b[0m`);

// ── Weight derivation via one-shot merge() probes ─────────────────────────────
// Rather than hardcoding constants (which would drift as merge.ts is updated),
// we infer the effective weights by observing merge() output for known inputs.
// Any future weight change will automatically appear here when the harness reruns.

function probeRow(songId = 1, isStarred = false): StructuredRow {
  return { songId, isStarred, lastOpenedAt: null, createdAt: new Date() };
}

function simplePlan(overrides: Partial<QueryPlan>): QueryPlan {
  return {
    filters: {},
    quotedPhrases: [],
    tags: [],
    residual: "x",
    filterOnly: false,
    useFts: false,
    useVector: false,
    useTag: false,
    ...overrides,
  };
}

// fts-only (without vector): score = WEIGHTS_WITHOUT_VECTOR.fts * 1.0
const ftsOnlyScore =
  merge([probeRow()], [{ songId: 1, ftsScore: 1.0 }], [], [], simplePlan({ useFts: true }))[0]
    ?.score ?? NaN;

// tag-only (without vector): score = WEIGHTS_WITHOUT_VECTOR.tag * 1.0
const tagOnlyScore =
  merge(
    [probeRow()],
    [],
    [{ songId: 1, tagScore: 1.0 }],
    [],
    simplePlan({ useTag: true, residual: "" }),
  )[0]?.score ?? NaN;

// star bonus: difference between starred and unstarred in filterOnly mode
const starProbeResults = merge(
  [probeRow(1, false), probeRow(2, true)],
  [],
  [],
  [],
  simplePlan({ filterOnly: true, residual: "" }),
);
const starBonus =
  (starProbeResults.find((r) => r.songId === 2)?.score ?? NaN) -
  (starProbeResults.find((r) => r.songId === 1)?.score ?? NaN);

// vector-only score (with vector): score = WEIGHTS_WITH_VECTOR.vector * 1.0
const vecOnlyScore =
  merge([probeRow()], [], [], [{ songId: 1, vectorScore: 1.0 }], simplePlan({ useVector: true }))[0]
    ?.score ?? NaN;

// fts + vector (both = 1.0): score = fts_w * 1 + vec_w * 1
const ftsAndVecScore =
  merge(
    [probeRow()],
    [{ songId: 1, ftsScore: 1.0 }],
    [],
    [{ songId: 1, vectorScore: 1.0 }],
    simplePlan({ useFts: true, useVector: true }),
  )[0]?.score ?? NaN;

const ftsWithVecScore = ftsAndVecScore - vecOnlyScore; // WEIGHTS_WITH_VECTOR.fts * 1.0

// ── Report header ─────────────────────────────────────────────────────────────

console.log();
console.log(bold("╔══════════════════════════════════════════════════════════╗"));
console.log(bold("║         Search Ranking — Evaluation Harness              ║"));
console.log(bold("╚══════════════════════════════════════════════════════════╝"));
console.log();

// ── Run every case ────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

for (const tc of EVAL_CASES) {
  const results = merge(tc.structured, tc.fts, tc.tag, tc.vector, tc.plan);

  const topId = results[0]?.songId ?? -1;
  const ok = topId === tc.expectedTopId;

  if (ok) passed++;
  else failed++;

  const status = ok ? green("✔ PASS") : red("✘ FAIL");
  console.log(`${status}  ${bold(`Case ${tc.id}`)}: ${tc.description}`);
  console.log(`       ${dim(tc.scenario)}`);

  if (results.length === 0) {
    console.log(`       ${dim("(no results — threshold filtered all candidates)")}`);
  } else {
    const tableWidth = 48;
    console.log(`       ${"Rank".padEnd(6)}${"SongID".padEnd(10)}${"Score".padEnd(12)}Bar`);
    console.log(`       ${"-".repeat(tableWidth)}`);

    for (let i = 0; i < results.length; i++) {
      const r = results[i]!;
      const bar = "█".repeat(Math.round(r.score * 20));
      const rankLabel = i === 0 ? `#${i + 1} ►` : `#${i + 1}  `;
      const highlight = r.songId === tc.expectedTopId ? green : (x: string) => x;
      console.log(
        `       ${highlight(rankLabel.padEnd(6))}${highlight(String(r.songId).padEnd(10))}${highlight(r.score.toFixed(4).padEnd(12))}${highlight(bar)}`,
      );
    }
  }

  if (!ok) {
    console.log(`       ${red(`Expected top id: ${tc.expectedTopId}, got: ${topId}`)}`);
  }

  console.log(`       ${dim("Rationale: " + tc.rationale)}`);
  console.log();
}

// ── Summary ───────────────────────────────────────────────────────────────────

const total = EVAL_CASES.length;
console.log(bold("━".repeat(62)));
console.log(
  bold(`Result: ${passed}/${total} passed`) +
    (failed > 0 ? `  ${red(`(${failed} failed)`)}` : `  ${green("All cases pass ✓")}`),
);
console.log();

// ── Derived weight snapshot ───────────────────────────────────────────────────
// Values are computed from live merge() probes above — they update automatically
// whenever constants in merge.ts change.  No manual sync needed.

console.log(dim("Derived weight snapshot (always current — sourced from live merge() probes):"));
console.log(dim(`  WEIGHTS_WITHOUT_VECTOR.fts  ≈ ${ftsOnlyScore.toFixed(2)}`));
console.log(dim(`  WEIGHTS_WITHOUT_VECTOR.tag  ≈ ${tagOnlyScore.toFixed(2)}`));
console.log(dim(`  WEIGHTS_WITH_VECTOR.fts     ≈ ${ftsWithVecScore.toFixed(2)}`));
console.log(dim(`  WEIGHTS_WITH_VECTOR.vector  ≈ ${vecOnlyScore.toFixed(2)}`));
console.log(dim(`  STAR_BONUS                  ≈ ${starBonus.toFixed(2)}`));
console.log();

// ── Real-feedback mode ────────────────────────────────────────────────────────
// Pass --real-feedback (and optionally --days N) to append a live P@1 / MRR
// report sourced from the search_feedback table.  Without the flag the harness
// exits here with the synthetic pass/fail code so the existing CI behaviour is
// unchanged.
//
// Requires DATABASE_URL to be set.  Exit code stays tied to the synthetic
// results so CI never fails on account of low feedback volume.

const useRealFeedback = process.argv.includes("--real-feedback");

if (!useRealFeedback) {
  process.exit(failed > 0 ? 1 : 0);
}

if (!process.env.DATABASE_URL) {
  console.error(
    red(
      "--real-feedback requires DATABASE_URL to be set. " + "Running only the synthetic harness.",
    ),
  );
  process.exit(failed > 0 ? 1 : 0);
}

// Lazily import DB pool and pure metric functions — no connection is opened
// unless --real-feedback was passed.
const { pool: feedbackPool } = await import("@workspace/db");
const { computePrecisionAtK, computeMRR, buildPositionHistogram } =
  await import("./feedback-metrics.js");

const rfDays = (() => {
  const i = process.argv.indexOf("--days");
  if (i < 0) return 30;
  const n = parseInt(process.argv[i + 1] ?? "30", 10);
  return Number.isFinite(n) && n >= 1 && n <= 90 ? n : 30;
})();

const cyan = (s: string) => (NO_COLOR ? s : `\x1b[36m${s}\x1b[0m`);

console.log();
console.log(bold("╔══════════════════════════════════════════════════════════╗"));
console.log(bold("║     Real-Feedback Report (search_feedback table)         ║"));
console.log(bold("╚══════════════════════════════════════════════════════════╝"));
console.log(dim(`  Window: last ${rfDays} day${rfDays === 1 ? "" : "s"}`));
console.log();

const totalRes = await feedbackPool.query<{ total: string }>(
  `SELECT COUNT(*) AS total
     FROM search_event
    WHERE created_at >= NOW() - ($1 || ' days')::interval`,
  [rfDays],
);
const totalSessions = parseInt(totalRes.rows[0]?.total ?? "0", 10);

const feedbackRes = await feedbackPool.query<{ min_rank: string }>(
  `SELECT MIN(f.rank) AS min_rank
     FROM search_feedback f
     JOIN search_event e ON e.id = f.search_event_id
    WHERE e.created_at >= NOW() - ($1 || ' days')::interval
    GROUP BY e.id`,
  [rfDays],
);

const rfRows = feedbackRes.rows.map((r) => ({
  minClickedPosition: parseInt(r.min_rank, 10),
}));
const rfCount = rfRows.length;
const coverage = totalSessions > 0 ? rfCount / totalSessions : 0;

console.log(cyan("── Overview ──────────────────────────────────────────────"));
console.log(`  Total search sessions : ${bold(String(totalSessions))}`);
console.log(
  `  Sessions with feedback: ${bold(String(rfCount))}` +
    dim(` (coverage ${(coverage * 100).toFixed(1)}%)`),
);
console.log();

if (rfCount === 0) {
  console.log(dim("  No feedback rows yet — run some searches, open results, and try again."));
} else {
  const p1 = computePrecisionAtK(rfRows, 1);
  const p3 = computePrecisionAtK(rfRows, 3);
  const mrr = computeMRR(rfRows);

  console.log(cyan("── Ranking Metrics ───────────────────────────────────────"));
  console.log(
    `  Precision@1 : ${(p1 * 100).toFixed(1).padEnd(8)}%  ${dim("(top result clicked)")}`,
  );
  console.log(
    `  Precision@3 : ${(p3 * 100).toFixed(1).padEnd(8)}%  ${dim("(top-3 result clicked)")}`,
  );
  console.log(`  MRR         : ${mrr.toFixed(4).padEnd(10)}   ${dim("(mean reciprocal rank)")}`);
  console.log();

  console.log(cyan("── Click-position Histogram ──────────────────────────────"));
  const hist = buildPositionHistogram(rfRows, 10);
  const maxCount = Math.max(...hist.map((b) => b.count));
  const MAX_BAR = 24;
  for (const { position, count } of hist) {
    const label = position === "+" ? "#10+" : `#${Number(position) + 1}  `;
    const bar = "█".repeat(Math.round((count / maxCount) * MAX_BAR));
    const pct = ((count / rfCount) * 100).toFixed(1) + "%";
    console.log(
      `  ${label.padEnd(5)} ${bar.padEnd(MAX_BAR + 1)} ${String(count).padStart(5)} ${dim(pct)}`,
    );
  }
}

console.log();
console.log(bold("━".repeat(62)));
console.log();

await feedbackPool.end();
process.exit(failed > 0 ? 1 : 0);
