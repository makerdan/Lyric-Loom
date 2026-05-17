/**
 * Stage-6 Query Router — Merge & Re-rank
 *
 * Combines results from the four retrieval layers into a single ranked list.
 *
 * Weight sets (calibrated in Stage 9 — see src/search/eval/ for harness):
 *   With vector:    FTS 0.40, vector 0.50, tag 0.30
 *   Without vector: FTS 0.65, vector 0.00, tag 0.30
 *
 * Calibration rationale (run eval/harness.ts to verify):
 *   - FTS boosted 0.35→0.40 (with vector) / 0.60→0.65 (without) so that exact
 *     title matches are not diluted by strong-but-off-topic vector neighbours.
 *   - Vector reduced 0.55→0.50 to prevent pure semantic drift from overriding
 *     strong textual relevance when both layers fire.
 *   - Tag weight raised 0.25→0.30 across both sets; style keywords are a primary
 *     intent signal in a music-creation context.
 *   - STAR_BONUS raised 0.10→0.12: starring is a deliberate user-curation act
 *     and should carry slightly more weight than the initial guess.
 *   - RECENCY_DECAY_RATE reduced 0.10→0.08: 10 % was slightly aggressive; older
 *     songs are still highly relevant and should not be punished too hard.
 *   - OPEN_RECENCY_BOOST_CAP raised 0.05→0.07: the "working set" boost is the
 *     most actionable recency signal and benefits from a stronger nudge.
 *
 * Threshold: results with finalScore < 0.05 are dropped unless filterOnly=true.
 * Slice: top 20 results returned.
 */

import type { StructuredRow } from "./layers/structured";
import type { FtsRow } from "./layers/fts";
import type { TagRow } from "./layers/tag";
import type { VectorRow } from "./layers/vector";
import type { QueryPlan } from "./classify";

export interface MergedResult {
  songId: number;
  score: number;
}

// ── Calibrated weights (Stage 9) — verified by src/search/eval/harness.ts ────

/** Weights when the plan includes the vector layer */
const WEIGHTS_WITH_VECTOR = {
  fts: 0.4, // ↑ from 0.35 — preserves strong textual signal alongside vector
  vector: 0.5, // ↓ from 0.55 — prevents semantic drift from overriding exact matches
  tag: 0.3, // ↑ from 0.25 — style keywords are primary intent in a music context
} as const;

/** Weights when the plan does not include the vector layer */
const WEIGHTS_WITHOUT_VECTOR = {
  fts: 0.65, // ↑ from 0.60 — FTS is sole text signal here; proportional boost
  vector: 0.0,
  tag: 0.3, // ↑ from 0.25 — same proportional boost as with-vector set
} as const;

/** Flat bonus added to the final score for starred songs */
const STAR_BONUS = 0.12; // ↑ from 0.10 — starring is a deliberate curation signal

/** Maximum fractional recency decay applied over the first year */
const RECENCY_DECAY_RATE = 0.08; // ↓ from 0.10 — milder penalty; old songs stay discoverable

/**
 * Half-life (days) for the last-opened recency boost.
 * A song opened today gets the full cap; one opened 30 days ago gets half.
 */
const OPEN_RECENCY_HALF_LIFE_DAYS = 30;

/** Maximum additive boost for recently-opened songs */
const OPEN_RECENCY_BOOST_CAP = 0.07; // ↑ from 0.05 — stronger "working set" nudge

const SCORE_THRESHOLD = 0.05;
const MAX_RESULTS = 20;

/**
 * Merge retrieval layer results into a ranked list of at most 20 songs.
 *
 * @param structured  All songs passing the hard-filter (gate) layer.
 * @param fts         FTS-scored songs.
 * @param tag         Tag-scored songs.
 * @param vector      Vector-scored songs.
 * @param plan        The QueryPlan controlling weights and filterOnly mode.
 */
export function merge(
  structured: StructuredRow[],
  fts: FtsRow[],
  tag: TagRow[],
  vector: VectorRow[],
  plan: QueryPlan,
): MergedResult[] {
  if (structured.length === 0) return [];

  // Build lookup maps
  const structuredMap = new Map<number, StructuredRow>(structured.map((r) => [r.songId, r]));
  const ftsMap = new Map<number, number>(fts.map((r) => [r.songId, r.ftsScore]));
  const tagMap = new Map<number, number>(tag.map((r) => [r.songId, r.tagScore]));
  const vectorMap = new Map<number, number>(vector.map((r) => [r.songId, r.vectorScore]));

  const weights = plan.useVector ? WEIGHTS_WITH_VECTOR : WEIGHTS_WITHOUT_VECTOR;

  // Collect the set of songIds to score:
  //   filterOnly → all structured results
  //   otherwise  → only songs that have at least one text-layer score
  //                AND appear in the structured (hard-filter) set
  const idsToScore: Set<number> = plan.filterOnly
    ? new Set(structuredMap.keys())
    : (() => {
        const s = new Set<number>();
        for (const { songId } of fts) if (structuredMap.has(songId)) s.add(songId);
        for (const { songId } of tag) if (structuredMap.has(songId)) s.add(songId);
        for (const { songId } of vector) if (structuredMap.has(songId)) s.add(songId);
        return s;
      })();

  const now = Date.now();
  const results: MergedResult[] = [];

  for (const songId of idsToScore) {
    const s = structuredMap.get(songId);
    if (!s) continue;

    const ftsScore = ftsMap.get(songId) ?? 0;
    const tagScore = tagMap.get(songId) ?? 0;
    const vectorScore = vectorMap.get(songId) ?? 0;

    // Weighted raw score
    const rawScore = weights.fts * ftsScore + weights.vector * vectorScore + weights.tag * tagScore;

    // Recency decay: at most RECENCY_DECAY_RATE over first year — starting value
    const ageInDays = (now - s.createdAt.getTime()) / 86_400_000;
    const recencyFactor = 1 - RECENCY_DECAY_RATE * Math.min(ageInDays / 365, 1);

    // Last-opened recency boost: exponential decay with 30-day half-life,
    // capped at OPEN_RECENCY_BOOST_CAP.  Songs never opened get no boost.
    let openBoost = 0;
    if (s.lastOpenedAt !== null) {
      const daysSinceOpened = (now - s.lastOpenedAt.getTime()) / 86_400_000;
      openBoost = Math.min(
        OPEN_RECENCY_BOOST_CAP * Math.pow(0.5, daysSinceOpened / OPEN_RECENCY_HALF_LIFE_DAYS),
        OPEN_RECENCY_BOOST_CAP,
      );
    }

    // Starring bonus — starting value
    const starBonus = s.isStarred ? STAR_BONUS : 0;

    const finalScore = rawScore * recencyFactor + starBonus + openBoost;

    // Drop low-scoring results unless filterOnly
    if (!plan.filterOnly && finalScore < SCORE_THRESHOLD) continue;

    results.push({ songId, score: finalScore });
  }

  // Stable sort: score descending, then songId ascending for determinism
  results.sort((a, b) => b.score - a.score || a.songId - b.songId);

  return results.slice(0, MAX_RESULTS);
}
