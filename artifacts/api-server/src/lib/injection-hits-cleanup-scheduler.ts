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
 * Pass log persistence
 * --------------------
 * After each pass, `runHitsCleanupOnce` calls an optional `insertLog`
 * function to write a row to `hits_cleanup_log`.  The production default
 * (`defaultHitsCleanupInsertLog`) uses a dynamic import of @workspace/db
 * so that the scheduler file itself does not pull the DB client into the
 * module graph at import time — matching the offender-cleanup pattern.
 * Failures in `insertLog` are caught and logged; they never abort the pass.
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
 * Write a single row to `hits_cleanup_log`.
 * Uses a dynamic import of @workspace/db to keep the module graph clean
 * (same pattern as the offender-cleanup scheduler's defaultOffenderCleanupInsertLog).
 * This is the production default passed to startHitsCleanupScheduler.
 */
export async function defaultHitsCleanupInsertLog(row: {
  deletedCount: number;
  durationMs: number;
}): Promise<void> {
  const { db, hitsCleanupLog } = await import("@workspace/db");
  await db.insert(hitsCleanupLog).values({
    deletedCount: row.deletedCount,
    durationMs: row.durationMs,
  });
}

/**
 * Run one cleanup pass, log the outcome, and return the deleted count.
 * Exported so tests can invoke the business logic directly without going
 * through the scheduler's setTimeout chain.
 *
 * @param cleanup   - Optional replacement for the real DB query (for tests).
 * @param insertLog - Optional hook called after a successful pass to persist
 *                    the result to `hits_cleanup_log`. Pass
 *                    `defaultHitsCleanupInsertLog` for production use.
 *                    When omitted or undefined, no DB row is written.
 *                    Errors are caught and logged — they never abort the pass.
 */
export async function runHitsCleanupOnce(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredHits,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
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

  if (insertLog) {
    try {
      await insertLog({ deletedCount, durationMs });
    } catch (err) {
      logger.error({ err }, "hits-cleanup: failed to persist pass log — DB write skipped");
    }
  }

  return { deletedCount };
}

function scheduleCleanup(
  delayMs: number,
  cleanup: (now?: number) => Promise<{ deletedCount: number }>,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
): void {
  setTimeout(() => {
    runHitsCleanupOnce(cleanup, insertLog)
      .catch((err: unknown) => {
        logger.error({ err }, "hits-cleanup: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCleanup(HITS_CLEANUP_INTERVAL_MS, cleanup, insertLog);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first pass 5 minutes after boot, then repeats every hour.
 *
 * @param cleanup   - Replacement cleanup implementation for tests.
 * @param insertLog - Hook to persist each pass result to `hits_cleanup_log`.
 *                    Pass `defaultHitsCleanupInsertLog` in production.
 *                    Omit in tests to skip DB writes.
 */
export function startHitsCleanupScheduler(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredHits,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
): void {
  logger.info(
    { nextRunIn: "5m", interval: "1h", retentionMs: HITS_CLEANUP_RETENTION_MS },
    "hits-cleanup: scheduler registered",
  );
  scheduleCleanup(HITS_CLEANUP_BOOT_DELAY_MS, cleanup, insertLog);
}
