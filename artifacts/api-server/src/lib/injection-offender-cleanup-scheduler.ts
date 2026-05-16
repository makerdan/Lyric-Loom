/**
 * Injection offender cleanup scheduler.
 *
 * Background
 * ----------
 * The `injection_offenders` table accrues one row per unique caller key
 * (userId or IP) the first time that caller is flagged as a repeat injection
 * offender.  Once `delayed_until_ms` lapses the row is inert — it no longer
 * throttles the caller — but it is never deleted.  Over time this causes
 * silent table bloat.
 *
 * Cleanup query
 * -------------
 * DELETE rows whose `delayed_until_ms` is older than OFFENDER_RETENTION_MS
 * ago.  This covers both:
 *   - Rows where `delayed_until_ms = 0` (cleared by `clearDelayedUntil` after
 *     the delay expired naturally on the next incoming request).
 *   - Rows where the delay timestamp has been expired for longer than the
 *     retention window (i.e. the offender never made another request to
 *     trigger the in-middleware clear).
 *
 * Pass log persistence
 * --------------------
 * After each pass, `runOffenderCleanupOnce` calls an optional `insertLog`
 * function to write a row to `offender_cleanup_log`.  The production default
 * (`defaultOffenderCleanupInsertLog`) uses a dynamic import of @workspace/db
 * so that the scheduler file itself does not pull the DB client into the
 * module graph at import time — matching the indexer-worker pattern.
 * Failures in `insertLog` are caught and logged; they never abort the pass.
 *
 * Cadence
 * -------
 * First run 5 minutes after the server starts, then once every 24 hours.
 *
 * Error policy
 * ------------
 * Failures are caught and logged as errors.  They do NOT crash the server
 * or prevent the next scheduled run from firing.
 */

import { pool } from "@workspace/db";
import { logger } from "./logger";

export const OFFENDER_CLEANUP_BOOT_DELAY_MS = 5 * 60 * 1000; // 5 min after startup
export const OFFENDER_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const OFFENDER_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface OffenderCleanupStats {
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
export function getOffenderCleanupStats(): OffenderCleanupStats {
  return { lastRunAt, lastDeletedCount, deletedTotal };
}

/**
 * Reset stats to their initial state.
 * Exported for use in tests that need a clean slate between runs.
 */
export function resetOffenderCleanupStats(): void {
  lastRunAt = null;
  lastDeletedCount = 0;
  deletedTotal = 0;
}

/**
 * Delete inert rows from `injection_offenders`.
 *
 * A row is considered inert when its `delayed_until_ms` is older than
 * `now - OFFENDER_RETENTION_MS`.  This includes rows that were explicitly
 * cleared (delayed_until_ms = 0) as well as rows whose delay window expired
 * more than OFFENDER_RETENTION_MS ago.
 */
export async function cleanupExpiredOffenders(
  now: number = Date.now(),
): Promise<{ deletedCount: number }> {
  const cutoff = now - OFFENDER_RETENTION_MS;
  const result = await pool.query<{ count: string }>(
    `WITH deleted AS (
       DELETE FROM injection_offenders
       WHERE delayed_until_ms < $1
       RETURNING key
     )
     SELECT COUNT(*) AS count FROM deleted`,
    [String(cutoff)],
  );
  const deletedCount = Number(result.rows[0]!.count);
  return { deletedCount };
}

/**
 * Write a single row to `offender_cleanup_log`.
 * Uses a dynamic import of @workspace/db to keep the module graph clean
 * (same pattern as the indexer worker's recordPassStats).
 * This is the production default passed to startOffenderCleanupScheduler.
 */
export async function defaultOffenderCleanupInsertLog(row: {
  deletedCount: number;
  durationMs: number;
}): Promise<void> {
  const { db, offenderCleanupLog } = await import("@workspace/db");
  await db.insert(offenderCleanupLog).values({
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
 *                    the result to `offender_cleanup_log`. Pass
 *                    `defaultOffenderCleanupInsertLog` for production use.
 *                    When omitted or undefined, no DB row is written.
 *                    Errors from `insertLog` are caught and logged — they
 *                    never abort the cleanup pass.
 */
export async function runOffenderCleanupOnce(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredOffenders,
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
      ? `offender-cleanup: removed ${deletedCount} expired offender row(s)`
      : "offender-cleanup: no expired offender rows found",
  );

  if (insertLog) {
    try {
      await insertLog({ deletedCount, durationMs });
    } catch (err) {
      logger.error({ err }, "offender-cleanup: failed to persist pass log — DB write skipped");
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
    runOffenderCleanupOnce(cleanup, insertLog)
      .catch((err: unknown) => {
        logger.error({ err }, "offender-cleanup: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCleanup(OFFENDER_CLEANUP_INTERVAL_MS, cleanup, insertLog);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first pass 5 minutes after boot, then repeats every 24 hours.
 *
 * @param cleanup   - Replacement cleanup implementation for tests.
 * @param insertLog - Hook to persist each pass result to `offender_cleanup_log`.
 *                    Pass `defaultOffenderCleanupInsertLog` in production.
 *                    Omit in tests to skip DB writes.
 */
export function startOffenderCleanupScheduler(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredOffenders,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
): void {
  logger.info(
    { nextRunIn: "5m", interval: "24h", retentionDays: 7 },
    "offender-cleanup: scheduler registered",
  );
  scheduleCleanup(OFFENDER_CLEANUP_BOOT_DELAY_MS, cleanup, insertLog);
}
