/**
 * Stage-6 Query Router — Tag Layer
 *
 * Queries songs whose search_tags array overlaps with the canonical tags
 * resolved from the query.  Score = overlap_count / max(query_tag_count, 1).
 *
 * `user_id = $1` is always the first predicate.
 */

import { pool } from "@workspace/db";

export interface TagRow {
  songId: number;
  /** Overlap score in (0, 1] */
  tagScore: number;
}

/**
 * Run the tag layer.
 *
 * @param userId Authenticated user — always the first WHERE predicate.
 * @param tags   Canonical tag strings resolved by the classifier.
 */
export async function runTagLayer(userId: string, tags: string[]): Promise<TagRow[]> {
  if (tags.length === 0) return [];

  // $1 = userId, $2 = tags array, $3 = query_tag_count
  const params: unknown[] = [userId, tags, tags.length];

  const querySql = `
    SELECT
      id                                                             AS song_id,
      (
        SELECT COUNT(*)::float
          FROM unnest(search_tags) t
         WHERE t = ANY($2::text[])
      ) / GREATEST($3::int, 1)                                       AS tag_score
    FROM saved_songs
   WHERE (user_id = $1)
     AND (is_deleted = false)
     AND (search_tags && $2::text[])
   ORDER BY tag_score DESC
   LIMIT 100
  `;

  const res = await pool.query<{ song_id: number; tag_score: number }>(querySql, params);

  return res.rows.map((r) => ({
    songId: r.song_id,
    tagScore: Number(r.tag_score),
  }));
}
