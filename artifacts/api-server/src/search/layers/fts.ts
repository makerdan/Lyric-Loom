/**
 * Stage-6 Query Router — FTS Layer
 *
 * Runs a full-text search against the `fts_vector` column.
 *
 * - Free-text residual  → plainto_tsquery('english', residual)
 * - Quoted phrases       → phraseto_tsquery('english', phrase) — required
 *                          AND-filter on top of the residual query
 * - Score normalised as raw / (raw + 1)  → [0, 1)
 *
 * `user_id = $1` is always the first predicate.
 */

import { pool } from "@workspace/db";

export interface FtsRow {
  songId: number;
  /** Normalised score in [0, 1) via raw / (raw + 1) */
  ftsScore: number;
}

/**
 * Run the FTS layer.
 *
 * @param userId        Authenticated user — always the first WHERE predicate.
 * @param residual      Free-text residual (may be empty string).
 * @param quotedPhrases Exact phrases extracted by the classifier.
 */
export async function runFtsLayer(
  userId: string,
  residual: string,
  quotedPhrases: string[],
): Promise<FtsRow[]> {
  if (!residual && quotedPhrases.length === 0) return [];

  // $1 = userId (first predicate, always)
  const params: unknown[] = [userId];
  let pIdx = 2;

  // Build individual tsquery expressions
  const tsqueryParts: string[] = [];

  if (residual) {
    params.push(residual);
    tsqueryParts.push(`plainto_tsquery('english', $${pIdx++})`);
  }

  for (const phrase of quotedPhrases) {
    params.push(phrase);
    tsqueryParts.push(`phraseto_tsquery('english', $${pIdx++})`);
  }

  // Combine with AND (&&) — every part must match
  const tsqueryExpr = tsqueryParts.join(" && ");

  const querySql = `
    SELECT id                                                          AS song_id,
           ts_rank_cd(fts_vector, (${tsqueryExpr}), 1)                AS raw_score
      FROM saved_songs
     WHERE (user_id = $1)
       AND (is_deleted = false)
       AND (fts_vector @@ (${tsqueryExpr}))
     ORDER BY raw_score DESC
     LIMIT 100
  `;

  const res = await pool.query<{ song_id: number; raw_score: number }>(querySql, params);

  if (res.rows.length > 0) {
    return res.rows.map((r) => ({
      songId: r.song_id,
      // raw / (raw + 1) normalisation — maps [0, ∞) → [0, 1)
      ftsScore: r.raw_score / (r.raw_score + 1),
    }));
  }

  // ── Trigram fallback ──────────────────────────────────────────────────────
  // When the tsquery returns zero results (e.g. the query term is too short,
  // misspelled, or not yet indexed), fall back to a pg_trgm similarity search
  // on song_title.  Requires the pg_trgm extension and idx_songs_title_trgm.
  // Only use the residual / first quoted phrase as the similarity target to
  // keep the result meaningful.
  const trigramTarget = residual || quotedPhrases[0] || "";
  if (!trigramTarget) return [];

  const trgmParams: unknown[] = [userId, trigramTarget];
  const trgmSql = `
    SELECT id                              AS song_id,
           similarity(song_title, $2)      AS raw_score
      FROM saved_songs
     WHERE (user_id = $1)
       AND (is_deleted = false)
       AND (song_title % $2)
     ORDER BY raw_score DESC
     LIMIT 50
  `;

  const trgmRes = await pool.query<{ song_id: number; raw_score: number }>(trgmSql, trgmParams);

  return trgmRes.rows.map((r) => ({
    songId: r.song_id,
    // Trigram similarity is already in [0, 1]; apply same normalisation for
    // consistency with the FTS score so the merge weights remain valid.
    ftsScore: r.raw_score / (r.raw_score + 1),
  }));
}
