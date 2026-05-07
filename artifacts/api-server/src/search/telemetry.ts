import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

export interface LogSearchEventParams {
  userId: string;
  rawQuery: string;
  normalizedQuery: string;
  resultCount: number;
  latencyMs: number;
  layersHit: string[];
  queryMode?: "search" | "more_like_this";
  seedSongId?: number | null;
  /** Stage-9 A/B experiment bucket label.  null = no experiment active. */
  abBucket?: string | null;
}

export interface LogSearchClickParams {
  searchEventId: bigint;
  userId: string;
  songId: number;
  action: "open" | "star" | "branch" | "export";
  position?: number | null;
}

/**
 * Inserts a search_event row and returns its id.
 * Errors are swallowed — the search response must never fail because of
 * telemetry.  Returns 0n on failure.
 */
export async function logSearchEvent(params: LogSearchEventParams): Promise<bigint> {
  try {
    const rows = await db.execute(sql`
      INSERT INTO search_event
        (user_id, raw_query, normalized_query, result_count, latency_ms, layers_hit,
         query_mode, seed_song_id, ab_bucket)
      VALUES
        (
          ${params.userId},
          ${params.rawQuery},
          ${params.normalizedQuery},
          ${params.resultCount},
          ${params.latencyMs},
          ${params.layersHit}::text[],
          ${params.queryMode ?? "search"},
          ${params.seedSongId ?? null},
          ${params.abBucket ?? null}
        )
      RETURNING id
    `);
    const row = (rows as unknown as { rows: { id: string | bigint }[] }).rows[0];
    if (!row) return 0n;
    return BigInt(row.id);
  } catch (err) {
    process.stderr.write(`[telemetry] logSearchEvent failed: ${String(err)}\n`);
    return 0n;
  }
}

/**
 * Inserts a search_event_click row.
 * Errors are swallowed — click tracking must never break the UI action.
 */
export async function logSearchClick(params: LogSearchClickParams): Promise<void> {
  if (params.searchEventId === 0n) return;
  try {
    await db.execute(sql`
      INSERT INTO search_event_click
        (search_event_id, song_id, action, position)
      SELECT
        ${params.searchEventId.toString()}::bigint,
        ${params.songId},
        ${params.action},
        ${params.position ?? null}
      FROM search_event
      WHERE id      = ${params.searchEventId.toString()}::bigint
        AND user_id = ${params.userId}
    `);
  } catch (err) {
    process.stderr.write(`[telemetry] logSearchClick failed: ${String(err)}\n`);
  }
}
