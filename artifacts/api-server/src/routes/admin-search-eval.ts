/**
 * GET /api/admin/search-eval
 *
 * Runs every labeled case in src/search/eval/cases.ts through the pure
 * merge() function and returns pass/fail results as JSON.
 *
 * No database or network connection required — all layer outputs are
 * supplied synthetically by the eval cases.
 *
 * Response shape:
 *   summary  – { passed, failed, total }
 *   weights  – derived weight snapshot (live merge() probes, never drifts)
 *   cases    – per-case result: description, scenario, pass, ranked list
 *
 * Protected by requireAdmin — callers must be listed in ADMIN_USER_IDS.
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { merge } from "../search/merge";
import { EVAL_CASES } from "../search/eval/cases";
import type { StructuredRow } from "../search/layers/structured";
import type { QueryPlan } from "../search/classify";

const router = Router();

// ── Weight derivation via one-shot merge() probes ─────────────────────────────
// Same technique as harness.ts — infers effective weights from live merge()
// output so the values here update automatically when merge.ts changes.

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

function deriveWeights() {
  const ftsOnlyScore =
    merge([probeRow()], [{ songId: 1, ftsScore: 1.0 }], [], [], simplePlan({ useFts: true }))[0]
      ?.score ?? NaN;

  const tagOnlyScore =
    merge(
      [probeRow()],
      [],
      [{ songId: 1, tagScore: 1.0 }],
      [],
      simplePlan({ useTag: true, residual: "" }),
    )[0]?.score ?? NaN;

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

  const vecOnlyScore =
    merge(
      [probeRow()],
      [],
      [],
      [{ songId: 1, vectorScore: 1.0 }],
      simplePlan({ useVector: true }),
    )[0]?.score ?? NaN;

  const ftsAndVecScore =
    merge(
      [probeRow()],
      [{ songId: 1, ftsScore: 1.0 }],
      [],
      [{ songId: 1, vectorScore: 1.0 }],
      simplePlan({ useFts: true, useVector: true }),
    )[0]?.score ?? NaN;

  const ftsWithVecScore = ftsAndVecScore - vecOnlyScore;

  return {
    ftsWithoutVector: round2(ftsOnlyScore),
    tagWeight: round2(tagOnlyScore),
    ftsWithVector: round2(ftsWithVecScore),
    vectorWeight: round2(vecOnlyScore),
    starBonus: round2(starBonus),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── Route ─────────────────────────────────────────────────────────────────────

router.get("/admin/search-eval", requireAdmin, (_req, res) => {
  const weights = deriveWeights();

  let passed = 0;
  let failed = 0;

  const cases = EVAL_CASES.map((tc) => {
    const results = merge(tc.structured, tc.fts, tc.tag, tc.vector, tc.plan);
    const actualTopId = results[0]?.songId ?? -1;
    const pass = actualTopId === tc.expectedTopId;

    if (pass) passed++;
    else failed++;

    return {
      id: tc.id,
      description: tc.description,
      scenario: tc.scenario,
      rationale: tc.rationale,
      pass,
      expectedTopId: tc.expectedTopId,
      actualTopId,
      results: results.map((r) => ({
        songId: r.songId,
        score: Math.round(r.score * 10000) / 10000,
      })),
    };
  });

  res.json({
    summary: { passed, failed, total: EVAL_CASES.length },
    weights,
    cases,
  });
});

export default router;
