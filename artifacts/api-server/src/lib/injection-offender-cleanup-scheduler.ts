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
 * Run one cleanup pass, log the outcome, and return the deleted count.
 * Exported so tests can invoke the business logic directly without going
 * through the scheduler's setTimeout chain.
 */
export async function runOffenderCleanupOnce(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredOffenders,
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

  return { deletedCount };
}

function scheduleCleanup(
  delayMs: number,
  cleanup: (now?: number) => Promise<{ deletedCount: number }>,
): void {
  setTimeout(() => {
    runOffenderCleanupOnce(cleanup)
      .catch((err: unknown) => {
        logger.error({ err }, "offender-cleanup: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCleanup(OFFENDER_CLEANUP_INTERVAL_MS, cleanup);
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
export function startOffenderCleanupScheduler(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredOffenders,
): void {
  logger.info(
    { nextRunIn: "5m", interval: "24h", retentionDays: 7 },
    "offender-cleanup: scheduler registered",
  );
  scheduleCleanup(OFFENDER_CLEANUP_BOOT_DELAY_MS, cleanup);
}
