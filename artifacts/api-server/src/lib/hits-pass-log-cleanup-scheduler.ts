/**
 * hits_cleanup_log retention scheduler.
 *
 * Background
 * ----------
 * `hits_cleanup_log` records one row per completed hits-cleanup pass
 * (~1 h cadence in production).  Without a retention policy the table grows
 * without bound — ~8 760 rows/year.  This scheduler prunes rows older than
 * HITS_PASS_LOG_RETENTION_DAYS days once per day so the table stays lean
 * while preserving enough recent history for trend analysis.
 *
 * Cadence
 * -------
 * First run 5 minutes after the server starts (to let DB migrations and the
 * connection pool warm up), then once every 24 hours.
 *
 * Pass log persistence
 * --------------------
 * After each pass, `runHitsPassLogCleanupOnce` calls an optional `insertLog`
 * function to write a row to `hits_pass_log_cleanup_log`.  The production
 * default (`defaultHitsPassLogCleanupInsertLog`) uses a dynamic import of
 * @workspace/db so that the scheduler file itself does not pull the DB client
 * into the module graph at import time — matching the indexer-worker pattern.
 * Failures in `insertLog` are caught and logged; they never abort the pass.
 *
 * Error policy
 * ------------
 * Failures are caught and logged as errors.  They do NOT crash the server
 * or prevent the next scheduled run from firing.
 */

import { pool } from "@workspace/db";
import { logger } from "./logger";

export const HITS_PASS_LOG_CLEANUP_BOOT_DELAY_MS = 5 * 60 * 1000; // 5 min after startup
export const HITS_PASS_LOG_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const HITS_PASS_LOG_RETENTION_DAYS = 90;
export const HITS_PASS_LOG_RETENTION_MS = HITS_PASS_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export interface HitsPassLogCleanupStats {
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
export function getHitsPassLogCleanupStats(): HitsPassLogCleanupStats {
  return { lastRunAt, lastDeletedCount, deletedTotal };
}

/**
 * Reset stats to their initial state.
 * Exported for use in tests that need a clean slate between runs.
 */
export function resetHitsPassLogCleanupStats(): void {
  lastRunAt = null;
  lastDeletedCount = 0;
  deletedTotal = 0;
}

/**
 * Delete rows from `hits_cleanup_log` whose `recorded_at` is older than
 * `now - HITS_PASS_LOG_RETENTION_MS`.
 *
 * Uses a CTE so the deleted count is returned atomically without a
 * second COUNT query.
 */
export async function cleanupOldHitsPassLogs(
  now: number = Date.now(),
): Promise<{ deletedCount: number }> {
  const cutoff = new Date(now - HITS_PASS_LOG_RETENTION_MS).toISOString();
  const result = await pool.query<{ count: string }>(
    `WITH deleted AS (
       DELETE FROM hits_cleanup_log
       WHERE recorded_at < $1
       RETURNING id
     )
     SELECT COUNT(*) AS count FROM deleted`,
    [cutoff],
  );
  const deletedCount = Number(result.rows[0]!.count);
  return { deletedCount };
}

/**
 * Write a single row to `hits_pass_log_cleanup_log`.
 * Uses a dynamic import of @workspace/db to keep the module graph clean
 * (same pattern as the indexer worker's recordPassStats).
 * This is the production default passed to startHitsPassLogCleanupScheduler.
 */
export async function defaultHitsPassLogCleanupInsertLog(row: {
  deletedCount: number;
  durationMs: number;
}): Promise<void> {
  const { db, hitsPassLogCleanupLog } = await import("@workspace/db");
  await db.insert(hitsPassLogCleanupLog).values({
    deletedCount: row.deletedCount,
    durationMs: row.durationMs,
  });
}

/**
 * Run one cleanup pass, log the outcome (including the retention window),
 * and return the deleted count.
 * Exported so tests can invoke the business logic directly without going
 * through the scheduler's setTimeout chain.
 *
 * @param cleanup   - Optional replacement for the real DB query (for tests).
 * @param insertLog - Optional hook called after a successful pass to persist
 *                    the result to `hits_pass_log_cleanup_log`. Pass
 *                    `defaultHitsPassLogCleanupInsertLog` for production use.
 *                    When omitted or undefined, no DB row is written.
 *                    Errors are caught and logged — they never abort the pass.
 */
export async function runHitsPassLogCleanupOnce(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupOldHitsPassLogs,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
): Promise<{ deletedCount: number }> {
  const start = Date.now();
  const { deletedCount } = await cleanup();
  const durationMs = Date.now() - start;

  lastRunAt = new Date();
  lastDeletedCount = deletedCount;
  deletedTotal += deletedCount;

  logger.info(
    { deletedCount, durationMs, retentionDays: HITS_PASS_LOG_RETENTION_DAYS },
    deletedCount > 0
      ? `hits-pass-log-cleanup: removed ${deletedCount} old pass log row(s)`
      : "hits-pass-log-cleanup: no old pass log rows found",
  );

  if (insertLog) {
    try {
      await insertLog({ deletedCount, durationMs });
    } catch (err) {
      logger.error({ err }, "hits-pass-log-cleanup: failed to persist pass log — DB write skipped");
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
    runHitsPassLogCleanupOnce(cleanup, insertLog)
      .catch((err: unknown) => {
        logger.error({ err }, "hits-pass-log-cleanup: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCleanup(HITS_PASS_LOG_CLEANUP_INTERVAL_MS, cleanup, insertLog);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first pass 5 minutes after boot, then repeats every 24 hours.
 *
 * @param cleanup   - Replacement cleanup implementation for tests.
 * @param insertLog - Hook to persist each pass result to
 *                    `hits_pass_log_cleanup_log`. Pass
 *                    `defaultHitsPassLogCleanupInsertLog` in production.
 *                    Omit in tests to skip DB writes.
 */
export function startHitsPassLogCleanupScheduler(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupOldHitsPassLogs,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
): void {
  logger.info(
    {
      nextRunIn: "5m",
      interval: "24h",
      retentionDays: HITS_PASS_LOG_RETENTION_DAYS,
    },
    "hits-pass-log-cleanup: scheduler registered",
  );
  scheduleCleanup(HITS_PASS_LOG_CLEANUP_BOOT_DELAY_MS, cleanup, insertLog);
}
