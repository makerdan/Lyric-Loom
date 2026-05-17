/**
 * Pure metric functions for search-ranking feedback analysis.
 *
 * No database dependency — safe to import from tests.
 * Consumed by real-feedback-eval.ts (the CLI script).
 */

// ── Types ─────────────────────────────────────────────────────────────────────

/** One aggregated row from the feedback dataset (one row per search session). */
export interface FeedbackRow {
  /**
   * The 0-indexed position of the highest-ranked result the user opened in
   * this search session.  position=0 means the user's first click was the
   * top result.
   */
  minClickedPosition: number;
}

// ── Metric functions ──────────────────────────────────────────────────────────

/**
 * Precision@K — fraction of sessions where the user's first click was one of
 * the top K results (positions 0 … K-1).  Returns 0 for an empty dataset.
 */
export function computePrecisionAtK(rows: FeedbackRow[], k: number): number {
  if (rows.length === 0) return 0;
  const hits = rows.filter((r) => r.minClickedPosition < k).length;
  return hits / rows.length;
}

/**
 * Mean Reciprocal Rank — mean of 1/(min_clicked_position + 1) across all
 * feedback sessions.  Returns 0 for an empty dataset.
 *
 * A perfect ranker (everyone clicked rank 1) scores 1.0.
 * A ranker where everyone clicked rank 2 scores 0.5.
 */
export function computeMRR(rows: FeedbackRow[]): number {
  if (rows.length === 0) return 0;
  const sum = rows.reduce((acc, r) => acc + 1 / (r.minClickedPosition + 1), 0);
  return sum / rows.length;
}

/**
 * Build a histogram mapping clicked position → session count.
 *
 * Positions ≥ maxBuckets are clamped into the last bucket.  The last bucket
 * gets a `"+"` position label when any row was clamped into it.
 */
export function buildPositionHistogram(
  rows: FeedbackRow[],
  maxBuckets = 10,
): { position: number | "+"; count: number }[] {
  if (rows.length === 0) return [];

  const overflow = maxBuckets - 1; // last bucket index
  const counts = new Map<number, number>();
  let anyClamped = false;

  for (const { minClickedPosition } of rows) {
    const b = Math.min(minClickedPosition, overflow);
    if (b === overflow && minClickedPosition > overflow) anyClamped = true;
    counts.set(b, (counts.get(b) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort(([a], [b]) => a - b)
    .map(([pos, count]) => ({
      position: (pos === overflow && anyClamped ? "+" : pos) as number | "+",
      count,
    }));
}
