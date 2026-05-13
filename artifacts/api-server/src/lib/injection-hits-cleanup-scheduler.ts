/**
 * Injection hits cleanup scheduler.
 *
 * Background
 * ----------
 * The `injection_hits` table accrues one row per injection hit (key +
 * timestamp).  `PostgresOffenderStore.recordHit` prunes expired rows for the
 * specific key being recorded on every request, so active callers keep their
 * slice of the table tidy.  But callers who go quiet — no new requests — never
 * trigger another prune, and their old hit rows linger indefinitely.
 *
 * Cleanup query
 * -------------
 * DELETE rows whose `hit_time_ms` is older than `now - HITS_CLEANUP_RETENTION_MS`.
 * The retention window is intentionally a little wider than the per-key
 * sliding window (WINDOW_MS = 60 s) to avoid racing with the per-request
 * pruning path.
 *
 * Cadence
 * -------
 * First run 5 minutes after the server starts, then once every hour.
 *
 * Error policy
 * ------------
 * Failures are caught and logged as errors.  They do NOT crash the server
 * or prevent the next scheduled run from firing.
 */

import { pool } from "@workspace/db";
import { logger } from "./logger";

export const HITS_CLEANUP_BOOT_DELAY_MS = 5 * 60 * 1000; // 5 min after startup
export const HITS_CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
export const HITS_CLEANUP_RETENTION_MS = 2 * 60 * 1000; // 2 min (wider than the 60 s window)

export interface HitsCleanupStats {
  lastRunAt: Date | null;
  lastDeletedCount: number;
  deletedTotal: number;
}

let lastRunAt: Date | null = null;
let lastDeletedCount = 0;
let deletedTotal = 0;

/**
 * Returns a snapshot of the scheduler's in-memory counters.
 * Useful for integration tests and a future metrics endpoint.
 */
export function getHitsCleanupStats(): HitsCleanupStats {
  return { lastRunAt, lastDeletedCount, deletedTotal };
}

/**
 * Reset stats to their initial state.
 * Exported for use in tests that need a clean slate between runs.
 */
export function resetHitsCleanupStats(): void {
  lastRunAt = null;
  lastDeletedCount = 0;
  deletedTotal = 0;
}

/**
 * Delete stale rows from `injection_hits`.
 *
 * A row is considered stale when its `hit_time_ms` is older than
 * `now - HITS_CLEANUP_RETENTION_MS`.
 */
export async function cleanupExpiredHits(
  now: number = Date.now(),
): Promise<{ deletedCount: number }> {
  const cutoff = now - HITS_CLEANUP_RETENTION_MS;
  const result = await pool.query<{ count: string }>(
    `WITH deleted AS (
       DELETE FROM injection_hits
       WHERE hit_time_ms < $1
       RETURNING key
     )
     SELECT COUNT(*) AS count FROM deleted`,
    [String(cutoff)],
  );
  const deletedCount = Number(result.rows[0]!.count);
  return { deletedCount };
}

/**
 * Run one cleanup pass, log the outcome, and return the deleted count.
 * Exported so tests can invoke the business logic directly without going
 * through the scheduler's setTimeout chain.
 */
export async function runHitsCleanupOnce(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredHits,
): Promise<{ deletedCount: number }> {
  const start = Date.now();
  const { deletedCount } = await cleanup();
  const durationMs = Date.now() - start;

  lastRunAt = new Date();
  lastDeletedCount = deletedCount;
  deletedTotal += deletedCount;

  logger.info(
    { deletedCount, durationMs },
    deletedCount > 0
      ? `hits-cleanup: removed ${deletedCount} stale hit row(s)`
      : "hits-cleanup: no stale hit rows found",
  );

  return { deletedCount };
}

function scheduleCleanup(
  delayMs: number,
  cleanup: (now?: number) => Promise<{ deletedCount: number }>,
): void {
  setTimeout(() => {
    runHitsCleanupOnce(cleanup)
      .catch((err: unknown) => {
        logger.error({ err }, "hits-cleanup: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCleanup(HITS_CLEANUP_INTERVAL_MS, cleanup);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first pass 5 minutes after boot, then repeats every hour.
 *
 * The optional `cleanup` parameter lets tests inject a fake implementation
 * without touching the real database.
 */
export function startHitsCleanupScheduler(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredHits,
): void {
  logger.info(
    { nextRunIn: "5m", interval: "1h", retentionMs: HITS_CLEANUP_RETENTION_MS },
    "hits-cleanup: scheduler registered",
  );
  scheduleCleanup(HITS_CLEANUP_BOOT_DELAY_MS, cleanup);
}
