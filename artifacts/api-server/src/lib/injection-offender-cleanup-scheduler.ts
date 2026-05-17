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

// ── Spike detection ──────────────────────────────────────────────────────────

/** How many recent passes to include in the rolling average. */
export const OFFENDER_CLEANUP_SPIKE_WINDOW = 20;

/**
 * Alert multiplier: emit a WARN when deletedCount ≥ avg × multiplier.
 * 5× means "this pass deleted 5 times the usual amount".
 */
export const OFFENDER_CLEANUP_SPIKE_MULTIPLIER = 5;

/**
 * Pure spike-detection predicate.  Returns true when `deletedCount` is at
 * least `multiplier` times the mean of `recentCounts`.
 *
 * Returns false when:
 *   - `recentCounts` is empty (no baseline to compare against)
 *   - `deletedCount` is 0 (nothing deleted — never a spike)
 *   - the rolling average is 0 (all-zero history — no meaningful baseline)
 */
export function detectCleanupSpike(
  deletedCount: number,
  recentCounts: number[],
  multiplier: number = OFFENDER_CLEANUP_SPIKE_MULTIPLIER,
): boolean {
  if (recentCounts.length === 0 || deletedCount === 0) return false;
  const avg = recentCounts.reduce((a, b) => a + b, 0) / recentCounts.length;
  if (avg === 0) return false;
  return deletedCount >= avg * multiplier;
}

/**
 * Fetch the `deleted_count` values for the most recent passes from
 * `offender_cleanup_log`, newest-first.
 *
 * Called before `insertLog` so the current pass is not yet in the history
 * and does not inflate the rolling average.
 *
 * This is the production default passed to `startOffenderCleanupScheduler`.
 */
export async function defaultFetchOffenderCleanupHistory(
  limit: number = OFFENDER_CLEANUP_SPIKE_WINDOW,
): Promise<number[]> {
  const result = await pool.query<{ deleted_count: number }>(
    `SELECT deleted_count FROM offender_cleanup_log ORDER BY recorded_at DESC LIMIT $1`,
    [String(limit)],
  );
  return result.rows.map((r) => r.deleted_count);
}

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
 * @param cleanup      - Optional replacement for the real DB query (for tests).
 * @param insertLog    - Optional hook called after a successful pass to persist
 *                       the result to `offender_cleanup_log`. Pass
 *                       `defaultOffenderCleanupInsertLog` for production use.
 *                       When omitted or undefined, no DB row is written.
 *                       Errors are caught and logged — they never abort the pass.
 * @param fetchHistory - Optional hook to retrieve recent `deletedCount` values
 *                       from `offender_cleanup_log` for spike detection.  Called
 *                       before `insertLog` so the current pass is not yet in the
 *                       DB and does not skew the rolling average.  Pass
 *                       `defaultFetchOffenderCleanupHistory` for production use.
 *                       When omitted, spike detection is skipped entirely.
 *                       Errors are caught and logged — they never abort the pass.
 */
export async function runOffenderCleanupOnce(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredOffenders,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
  fetchHistory?: (limit?: number) => Promise<number[]>,
): Promise<{ deletedCount: number }> {
  const start = Date.now();
  const { deletedCount } = await cleanup();
  const durationMs = Date.now() - start;

  // Fetch spike-detection baseline BEFORE inserting the current pass so the
  // current pass does not inflate the rolling average.
  let recentCounts: number[] = [];
  if (fetchHistory) {
    try {
      recentCounts = await fetchHistory();
    } catch (err) {
      logger.error(
        { err },
        "offender-cleanup: failed to fetch history for spike check — alert skipped",
      );
    }
  }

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

  if (fetchHistory && recentCounts.length > 0 && detectCleanupSpike(deletedCount, recentCounts)) {
    const rollingAvg = recentCounts.reduce((a, b) => a + b, 0) / recentCounts.length;
    logger.warn(
      {
        deletedCount,
        rollingAvg: Math.round(rollingAvg * 100) / 100,
        ratio: Math.round((deletedCount / rollingAvg) * 10) / 10,
        spikeMultiplier: OFFENDER_CLEANUP_SPIKE_MULTIPLIER,
        historyWindow: recentCounts.length,
      },
      `offender-cleanup: spike detected — deleted ${deletedCount} rows (${(deletedCount / rollingAvg).toFixed(1)}× rolling avg of ${rollingAvg.toFixed(1)})`,
    );
  }

  return { deletedCount };
}

function scheduleCleanup(
  delayMs: number,
  cleanup: (now?: number) => Promise<{ deletedCount: number }>,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
  fetchHistory?: (limit?: number) => Promise<number[]>,
): void {
  setTimeout(() => {
    runOffenderCleanupOnce(cleanup, insertLog, fetchHistory)
      .catch((err: unknown) => {
        logger.error({ err }, "offender-cleanup: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCleanup(OFFENDER_CLEANUP_INTERVAL_MS, cleanup, insertLog, fetchHistory);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first pass 5 minutes after boot, then repeats every 24 hours.
 *
 * @param cleanup      - Replacement cleanup implementation for tests.
 * @param insertLog    - Hook to persist each pass result to `offender_cleanup_log`.
 *                       Pass `defaultOffenderCleanupInsertLog` in production.
 *                       Omit in tests to skip DB writes.
 * @param fetchHistory - Hook to fetch recent history for spike detection.
 *                       Pass `defaultFetchOffenderCleanupHistory` in production.
 *                       Omit in tests to skip spike detection.
 */
export function startOffenderCleanupScheduler(
  cleanup: (now?: number) => Promise<{ deletedCount: number }> = cleanupExpiredOffenders,
  insertLog?: (row: { deletedCount: number; durationMs: number }) => Promise<void>,
  fetchHistory?: (limit?: number) => Promise<number[]>,
): void {
  logger.info(
    { nextRunIn: "5m", interval: "24h", retentionDays: 7 },
    "offender-cleanup: scheduler registered",
  );
  scheduleCleanup(OFFENDER_CLEANUP_BOOT_DELAY_MS, cleanup, insertLog, fetchHistory);
}
