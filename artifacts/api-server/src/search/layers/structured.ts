/**
 * Stage-6 Query Router — Structured Layer
 *
 * Applies all hard filter tokens from the QueryPlan and returns every
 * saved_songs row that passes.  Uses a raw SQL recursive CTE for
 * folder-name expansion so all descendant folders are included.
 *
 * `user_id = $1` is always the first predicate — cross-user leakage
 * is structurally impossible because the parameter is injected before
 * any other condition.
 */

import { pool } from "@workspace/db";
import type { QueryPlan } from "../classify";

export interface StructuredRow {
  songId: number;
  isStarred: boolean;
  /** Used by the merge step for recency decay */
  createdAt: Date;
  /** Used by the merge step for last-opened recency boost; null if never opened */
  lastOpenedAt: Date | null;
}

/**
 * Parse a "last:" period string into a cutoff Date.
 * Supported units: d (days), w (weeks), m (months), y (years).
 */
function parseLast(period: string): Date {
  const m = period.match(/^(\d+)([dwmy])$/);
  if (!m) return new Date(0);
  const n = parseInt(m[1]!, 10);
  const unit = m[2]!;
  const now = new Date();
  switch (unit) {
    case "d":
      return new Date(now.getTime() - n * 86_400_000);
    case "w":
      return new Date(now.getTime() - n * 7 * 86_400_000);
    case "m": {
      const d = new Date(now);
      d.setMonth(d.getMonth() - n);
      return d;
    }
    case "y": {
      const d = new Date(now);
      d.setFullYear(d.getFullYear() - n);
      return d;
    }
    default:
      return new Date(0);
  }
}

/**
 * Run the structured (hard-filter) layer.
 *
 * Always filters by user_id first.  All other predicates are additive.
 * Returns { songId, isStarred, createdAt } for every qualifying song.
 */
export async function runStructuredLayer(
  userId: string,
  plan: QueryPlan,
): Promise<StructuredRow[]> {
  const { filters } = plan;

  // $1 is always userId — never re-bindable
  const params: unknown[] = [userId];
  let pIdx = 2;

  const whereClauses: string[] = [
    // user_id = $1  ← first predicate, always present
    `s.user_id = $1`,
    // Default to active songs; is:trash flips to deleted
    `s.is_deleted = ${filters.isTrash === true ? "true" : "false"}`,
  ];

  if (filters.isStarred) {
    whereClauses.push(`s.is_starred = true`);
  }

  // is:exported — songs that have been pushed to Suno (have a suno_url)
  if (filters.isExported) {
    whereClauses.push(`s.suno_url IS NOT NULL`);
  }

  // is:unfinished — songs with no lyrics yet
  if (filters.isUnfinished) {
    whereClauses.push(`s.lyrics = ''`);
  }

  // is:idea — lightweight idea notes only
  if (filters.isIdea) {
    whereClauses.push(`s.is_idea = true`);
  }

  // is:song — full songs only (not idea notes)
  if (filters.isSong) {
    whereClauses.push(`s.is_idea = false`);
  }

  // after: / before: date range on created_at
  if (filters.after) {
    params.push(filters.after);
    whereClauses.push(`s.created_at >= $${pIdx++}`);
  }
  if (filters.before) {
    params.push(filters.before);
    whereClauses.push(`s.created_at < $${pIdx++}`);
  }

  // last: relative window — converts to an after: cutoff
  if (filters.last) {
    const since = parseLast(filters.last);
    params.push(since);
    whereClauses.push(`s.created_at >= $${pIdx++}`);
  }

  // model: — restrict to songs whose first generation used the given model
  let modelJoin = "";
  if (filters.model) {
    params.push(filters.model);
    modelJoin = `
      INNER JOIN (
        SELECT DISTINCT song_id
          FROM generation_records
         WHERE user_id = $1
           AND model   = $${pIdx++}
           AND song_id IS NOT NULL
      ) gr ON gr.song_id = s.id`;
  }

  // folder: — recursive CTE to include the named folder and all descendants
  let folderCte = "";
  let folderJoin = "";
  if (filters.folderName !== undefined) {
    params.push(filters.folderName);
    const folderNameParam = pIdx++;

    folderCte = `
WITH RECURSIVE folder_tree AS (
  -- Anchor: top-level folders whose name matches (case-insensitive)
  SELECT id
    FROM folders
   WHERE user_id = $1
     AND LOWER(name) = LOWER($${folderNameParam})
  UNION ALL
  -- Recursive: include all descendant folders
  SELECT f.id
    FROM folders f
    INNER JOIN folder_tree ft ON f.parent_id = ft.id
   WHERE f.user_id = $1
)`;

    folderJoin = `INNER JOIN folder_tree ON folder_tree.id = s.folder_id`;
  }

  const whereStr = whereClauses.map((c) => `(${c})`).join(" AND ");

  const querySql = `
    ${folderCte}
    SELECT s.id             AS song_id,
           s.is_starred     AS is_starred,
           s.created_at     AS created_at,
           s.last_opened_at AS last_opened_at
      FROM saved_songs s
      ${modelJoin}
      ${folderJoin}
     WHERE ${whereStr}
     ORDER BY s.id
  `;

  const res = await pool.query<{
    song_id: number;
    is_starred: boolean;
    created_at: Date;
    last_opened_at: Date | null;
  }>(querySql, params);

  return res.rows.map((r) => ({
    songId: r.song_id,
    isStarred: r.is_starred,
    createdAt: r.created_at,
    lastOpenedAt: r.last_opened_at,
  }));
}
