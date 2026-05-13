/**
 * indexer_pass_log retention scheduler.
 *
 * Background
 * ----------
 * `indexer_pass_log` records one row per completed indexer pass (~10 s cadence
 * when songs need indexing).  Without a retention policy the table grows
 * without bound.  This scheduler prunes rows older than
 * PASS_LOG_RETENTION_DAYS days once per day so the table stays lean while
 * preserving enough recent history for trend analysis.
 *
 * Cadence
 * -------
 * First run 5 minutes after the server starts (to let DB migrations and the
 * connection pool warm up), then once every 24 hours.
 *
 * Error policy
 * ------------
 * Failures are caught and logged as errors.  They do NOT crash the server
 * or prevent the next scheduled run from firing.
 */

import { pool } from "@workspace/db";
import { logger } from "./logger";

export const PASS_LOG_CLEANUP_BOOT_DELAY_MS = 5 * 60 * 1000; // 5 min after startup
export const PASS_LOG_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const PASS_LOG_RETENTION_DAYS = 30;
export const PASS_LOG_RETENTION_MS = PASS_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export interface PassLogCleanupStats {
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
export function getPassLogCleanupStats(): PassLogCleanupStats {
  return { lastRunAt, lastDeletedCount, deletedTotal };
}

/**
 * Reset stats to their initial state.
 * Exported for use in tests that need a clean slate between runs.
 */
export function resetPassLogCleanupStats(): void {
  lastRunAt = null;
  lastDeletedCount = 0;
  deletedTotal = 0;
}

/**
 * Delete rows from `indexer_pass_log` whose `recorded_at` is older than
 * `now - PASS_LOG_RETENTION_MS`.
 *
 * Uses a CTE so the deleted count is returned atomically without a
 * second COUNT query.
 */
export async function cleanupOldPassLogs(
  now: number = Date.now(),
): Promise<{ deletedCount: number }> {
  const cutoff = new Date(now - PASS_LOG_RETENTION_MS).toISOString();
  const result = await pool.query<{ count: string }>(
    `WITH deleted AS (
       DELETE FROM indexer_pass_log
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
 * Run one cleanup pass, log the outcome (including the retention window),
 * and return the deleted count.
 * Exported so tests can invoke the business logic directly without going
 * through the scheduler's setTimeout chain.
 */
export async function runPassLogCleanupOnce(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupOldPassLogs,
): Promise<{ deletedCount: number }> {
  const start = Date.now();
  const { deletedCount } = await cleanup();
  const durationMs = Date.now() - start;

  lastRunAt = new Date();
  lastDeletedCount = deletedCount;
  deletedTotal += deletedCount;

  logger.info(
    { deletedCount, durationMs, retentionDays: PASS_LOG_RETENTION_DAYS },
    deletedCount > 0
      ? `pass-log-cleanup: removed ${deletedCount} old pass log row(s)`
      : "pass-log-cleanup: no old pass log rows found",
  );

  return { deletedCount };
}

function scheduleCleanup(
  delayMs: number,
  cleanup: (now?: number) => Promise<{ deletedCount: number }>,
): void {
  setTimeout(() => {
    runPassLogCleanupOnce(cleanup)
      .catch((err: unknown) => {
        logger.error({ err }, "pass-log-cleanup: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCleanup(PASS_LOG_CLEANUP_INTERVAL_MS, cleanup);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first pass 5 minutes after boot, then repeats every 24 hours.
 *
 * The optional `cleanup` parameter lets tests inject a fake implementation
 * without touching the real database.
 */
export function startPassLogCleanupScheduler(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupOldPassLogs,
): void {
  logger.info(
    { nextRunIn: "5m", interval: "24h", retentionDays: PASS_LOG_RETENTION_DAYS },
    "pass-log-cleanup: scheduler registered",
  );
  scheduleCleanup(PASS_LOG_CLEANUP_BOOT_DELAY_MS, cleanup);
}
