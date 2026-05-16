/**
 * Stage-6 Query Router — Merge & Re-rank
 *
 * Combines results from the four retrieval layers into a single ranked list.
 *
 * Weight sets (labeled as starting values for Stage 9 calibration):
 *   With vector:    FTS 0.35, vector 0.55, tag 0.25
 *   Without vector: FTS 0.60, vector 0.00, tag 0.25
 *
 * Additional adjustments (all labeled as starting values):
 *   Starring bonus:  +0.10 added to final score
 *   Recency decay:   up to 10% reduction over the first year of age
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

// ── Starting weights — adjust in Stage 9 calibration ──────────────────────────

/** Weights when the plan includes the vector layer */
const WEIGHTS_WITH_VECTOR = {
  fts: 0.35, // starting value
  vector: 0.55, // starting value
  tag: 0.25, // starting value
} as const;

/** Weights when the plan does not include the vector layer */
const WEIGHTS_WITHOUT_VECTOR = {
  fts: 0.6, // starting value
  vector: 0.0,
  tag: 0.25, // starting value
} as const;

/** Flat bonus added to the final score for starred songs — starting value */
const STAR_BONUS = 0.1; // starting value

/** Maximum fractional recency decay applied over the first year — starting value */
const RECENCY_DECAY_RATE = 0.1; // starting value

/**
 * Half-life (days) for the last-opened recency boost.
 * A song opened today gets the full cap; one opened 30 days ago gets half.
 */
const OPEN_RECENCY_HALF_LIFE_DAYS = 30; // starting value

/** Maximum additive boost for recently-opened songs — starting value */
const OPEN_RECENCY_BOOST_CAP = 0.05; // starting value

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
