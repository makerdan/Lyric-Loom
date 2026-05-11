/**
 * Autosave orphan cleanup scheduler.
 *
 * Background
 * ----------
 * `cleanupOrphanedAutosaves()` deletes studio_autosave rows whose userId
 * no longer has any matching row in saved_songs.  Before this scheduler,
 * the cleanup only ran when an admin manually called
 *   POST /api/autosave/admin/cleanup-orphaned
 * Without an automatic cadence, orphan rows accumulate silently between
 * manual runs.
 *
 * Cadence
 * -------
 * First run 2 minutes after the server starts (enough time for DB migrations
 * and the connection pool to warm up), then once every 24 hours.
 *
 * Error policy
 * ------------
 * Failures are caught and logged as errors.  They do NOT crash the server
 * or prevent the next scheduled run from firing.
 */

import { logger } from "./logger";
import { cleanupOrphanedAutosaves } from "../routes/autosave";

export const CLEANUP_BOOT_DELAY_MS = 2 * 60 * 1000; // 2 min after startup
export const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface CleanupStats {
  lastRunAt: Date | null;
  lastDeletedCount: number;
  deletedTotal: number;
}

let lastRunAt: Date | null = null;
let lastDeletedCount = 0;
let deletedTotal = 0;

/**
 * Returns a snapshot of the scheduler's in-memory counters.
 * Useful for integration tests and a future metrics endpoint to verify
 * the scheduler has fired and report how many rows it has removed.
 */
export function getCleanupStats(): CleanupStats {
  return { lastRunAt, lastDeletedCount, deletedTotal };
}

/**
 * Reset stats to their initial state.
 * Exported for use in tests that need a clean slate between runs.
 */
export function resetCleanupStats(): void {
  lastRunAt = null;
  lastDeletedCount = 0;
  deletedTotal = 0;
}

/**
 * Run one cleanup pass, log the outcome, and return the deleted count.
 * Exported so tests can invoke the business logic directly without going
 * through the scheduler's setTimeout chain.
 */
export async function runAutosaveCleanupOnce(
  cleanup: () => Promise<{ deletedCount: number }> = cleanupOrphanedAutosaves,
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
      ? `autosave-cleanup: removed ${deletedCount} orphaned row(s)`
      : "autosave-cleanup: no orphaned rows found",
  );

  return { deletedCount };
}

function scheduleCleanup(delayMs: number, cleanup: () => Promise<{ deletedCount: number }>): void {
  setTimeout(() => {
    runAutosaveCleanupOnce(cleanup)
      .catch((err: unknown) => {
        logger.error({ err }, "autosave-cleanup: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCleanup(CLEANUP_INTERVAL_MS, cleanup);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first pass 2 minutes after boot, then repeats every 24 hours.
 *
 * The optional `cleanup` parameter lets tests inject a fake implementation
 * without touching the real database.
 */
export function startAutosaveCleanupScheduler(
  cleanup: () => Promise<{ deletedCount: number }> = cleanupOrphanedAutosaves,
): void {
  logger.info({ nextRunIn: "2m", interval: "24h" }, "autosave-cleanup: scheduler registered");
  scheduleCleanup(CLEANUP_BOOT_DELAY_MS, cleanup);
}
