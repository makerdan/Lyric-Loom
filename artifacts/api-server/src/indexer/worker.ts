/**
 * Stage-5 background indexer worker.
 *
 * Polls `findStaleSongs(50)` every 10 seconds.  For each batch it calls
 * `batchIndexSongs`, which runs LLM tag extraction per-song and bundles all
 * embedding API calls for the entire batch into a single OpenAI request.
 *
 * Errors on individual songs are caught and logged — they never crash the
 * worker or the HTTP server.
 *
 * The worker runs in the same Node.js process as Express but uses
 * fire-and-forget setInterval so it never blocks the request/response cycle.
 *
 * Stuck-song detection
 * --------------------
 * Songs that fail per-song fallback indexing repeatedly are tracked in an
 * in-memory failure map.  When a song crosses STUCK_SONG_THRESHOLD
 * consecutive failures, a structured warning log is emitted (and an
 * optional `onStuckSong` hook is called) so that operators can surface the
 * issue before it becomes silent data loss.  The map is pruned every pass
 * to remove entries for songs that are no longer stale.
 *
 * Pass history persistence
 * ------------------------
 * At the end of every completed pass the worker writes a row to
 * `indexer_pass_log` so admins can view trends across server restarts.
 * DB write failures are caught and logged — they never crash the worker.
 */

import { logger } from "../lib/logger";
import {
  findStaleSongs as defaultFindStaleSongs,
  batchIndexSongs as defaultBatchIndexSongs,
  indexSong as defaultIndexSong,
} from "./index";

const POLL_INTERVAL_MS = 10_000;
const BATCH_LIMIT = 50;

// ── In-memory health stats ─────────────────────────────────────────────────

export interface IndexerHealthStats {
  lastPassDurationMs: number | null;
  totalTicksFired: number;
  totalTicksSkipped: number;
  staleSongCount: number | null;
}

const healthStats: IndexerHealthStats = {
  lastPassDurationMs: null,
  totalTicksFired: 0,
  totalTicksSkipped: 0,
  staleSongCount: null,
};

/** Returns a snapshot of the current in-memory indexer health stats. */
export function getIndexerHealthStats(): IndexerHealthStats {
  return { ...healthStats };
}

/** Reset health stats. Intended for tests / process lifecycle resets. */
export function _resetIndexerHealthStats(): void {
  healthStats.lastPassDurationMs = null;
  healthStats.totalTicksFired = 0;
  healthStats.totalTicksSkipped = 0;
  healthStats.staleSongCount = null;
}

/**
 * Number of consecutive per-song indexing failures before the worker
 * emits a "stuck song" warning. Reset on the next successful index pass
 * for that song.
 */
export const STUCK_SONG_THRESHOLD = 3;

export interface IndexerPassDeps {
  findStaleSongs: (limit: number) => Promise<number[]>;
  batchIndexSongs: (ids: number[], billedTo: "platform" | "byok") => Promise<void>;
  indexSong: (id: number, billedTo: "platform" | "byok") => Promise<void>;
  /**
   * In-memory map tracking per-song consecutive failure counts. Tests pass
   * a fresh Map to keep state isolated; the production worker keeps a
   * single module-level Map across passes.
   */
  failureCounts?: Map<number, number>;
  /**
   * Set of songs that have already been alerted on for the current stuck
   * episode. Pruned in lock-step with `failureCounts` so a song that
   * recovers and gets stuck again can re-alert (and so the set cannot
   * grow without bound across long-running worker lifetimes).
   */
  alertedSongs?: Set<number>;
  /**
   * Called once per song the first time it crosses the stuck threshold
   * within an episode. Production wiring emits a structured warn log;
   * tests can pass a spy.
   */
  onStuckSong?: (songId: number, failureCount: number) => void;
  /**
   * Called after a pass completes to persist stats to the database.
   * Production default writes a row to `indexer_pass_log`.
   * Tests can omit this (undefined → no DB write) or pass a spy.
   */
  recordPassStats?: (stats: {
    durationMs: number;
    staleSongCount: number;
    ticksSkipped: number;
  }) => Promise<void>;
}

/** Module-level production state — shared across passes. */
const productionFailureCounts = new Map<number, number>();
const productionAlertedSongs = new Set<number>();

async function defaultRecordPassStats(stats: {
  durationMs: number;
  staleSongCount: number;
  ticksSkipped: number;
}): Promise<void> {
  const { db, indexerPassLog } = await import("@workspace/db");
  await db.insert(indexerPassLog).values({
    durationMs: stats.durationMs,
    staleSongCount: stats.staleSongCount,
    ticksSkipped: stats.ticksSkipped,
  });
}

const defaultDeps: IndexerPassDeps = {
  findStaleSongs: defaultFindStaleSongs,
  batchIndexSongs: defaultBatchIndexSongs,
  indexSong: defaultIndexSong,
  failureCounts: productionFailureCounts,
  alertedSongs: productionAlertedSongs,
  onStuckSong: (songId, failureCount) => {
    logger.warn(
      { songId, failureCount, threshold: STUCK_SONG_THRESHOLD },
      "tag-indexer: song stuck — exceeded consecutive failure threshold",
    );
  },
  recordPassStats: defaultRecordPassStats,
};

/**
 * Run a single indexing pass.
 *
 * 1. Query stale songs.
 * 2. Try a batch index.
 * 3. On batch failure, fall back to per-song indexing.
 * 4. Track per-song failure counts; on cross-threshold, alert.
 * 5. Prune the failure map to entries for the current stale set so songs
 *    that have aged out (e.g. been deleted, or fixed by another pass)
 *    don't accumulate forever.
 *
 * Exported so tests can drive a single deterministic pass with mocked deps.
 * Production callers use `startTagIndexerWorker()` which schedules this on
 * an interval.
 */
/**
 * In-flight pass counter. We use a counter (not a boolean) so overlapping
 * passes — which can happen because the scheduler fires every 10s but a
 * single pass can take longer when LLM/embedding calls are slow — don't
 * cause an early-finishing pass to clear the running signal while another
 * is still in progress. `running` is true iff at least one pass is active.
 */
let passesInFlight = 0;

/** Returns whether at least one worker pass is currently in flight. */
export function isIndexerPassRunning(): boolean {
  return passesInFlight > 0;
}

export async function runIndexerPass(deps: IndexerPassDeps = defaultDeps): Promise<void> {
  const failureCounts = deps.failureCounts ?? new Map<number, number>();
  const alertedSongs = deps.alertedSongs ?? new Set<number>();

  passesInFlight += 1;
  const t0 = Date.now();
  // Snapshot the cumulative skip counter before this pass so we can record
  // how many ticks were skipped *while this specific pass was running*.
  const skippedBefore = healthStats.totalTicksSkipped;
  try {
    await runIndexerPassInner(deps, failureCounts, alertedSongs);
  } finally {
    passesInFlight -= 1;
    const durationMs = Date.now() - t0;
    healthStats.lastPassDurationMs = durationMs;

    if (deps.recordPassStats) {
      deps
        .recordPassStats({
          durationMs,
          staleSongCount: healthStats.staleSongCount ?? 0,
          ticksSkipped: healthStats.totalTicksSkipped - skippedBefore,
        })
        .catch((err: unknown) => {
          logger.error({ err }, "tag-indexer: failed to persist pass stats to DB");
        });
    }
  }
}

async function runIndexerPassInner(
  deps: IndexerPassDeps,
  failureCounts: Map<number, number>,
  alertedSongs: Set<number>,
): Promise<void> {
  let stale: number[];
  try {
    stale = await deps.findStaleSongs(BATCH_LIMIT);
  } catch (err) {
    logger.error({ err }, "tag-indexer: failed to query stale songs");
    return;
  }

  healthStats.staleSongCount = stale.length;

  if (stale.length === 0) {
    // Nothing to do this tick; leave the failure map alone (a song could
    // legitimately disappear from one pass — e.g. due to a deletion — and
    // come back stale later; we want to keep its prior failure context).
    return;
  }

  logger.info({ count: stale.length }, "tag-indexer: indexing stale songs");

  const succeeded = new Set<number>();
  const failed = new Set<number>();

  try {
    await deps.batchIndexSongs(stale, "platform");
    // Batch path doesn't tell us per-song outcome; assume all succeeded
    // for failure-tracking purposes. Songs that are still actually broken
    // will reappear on the next pass and fall into the per-song fallback.
    for (const id of stale) succeeded.add(id);
  } catch (err) {
    logger.error({ err }, "tag-indexer: batch indexing failed; falling back to per-song");

    for (const songId of stale) {
      try {
        await deps.indexSong(songId, "platform");
        succeeded.add(songId);
      } catch (songErr) {
        failed.add(songId);
        logger.error({ err: songErr, songId }, "tag-indexer: failed to index song");
      }
    }
  }

  // Update failure counts: clear on success (so a recovered song can alert
  // again on a future stuck episode), increment + alert on failure (firing
  // exactly once per stuck episode via the alertedSongs set).
  for (const id of succeeded) {
    failureCounts.delete(id);
    alertedSongs.delete(id);
  }
  for (const id of failed) {
    const next = (failureCounts.get(id) ?? 0) + 1;
    failureCounts.set(id, next);
    if (next >= STUCK_SONG_THRESHOLD && !alertedSongs.has(id)) {
      alertedSongs.add(id);
      deps.onStuckSong?.(id, next);
    }
  }

  // Prune entries for songs no longer in the active stale set so neither
  // structure can grow without bound across long-running worker lifetimes.
  const staleSet = new Set(stale);
  for (const id of failureCounts.keys()) {
    if (!staleSet.has(id)) failureCounts.delete(id);
  }
  for (const id of alertedSongs) {
    if (!staleSet.has(id)) alertedSongs.delete(id);
  }
}

/**
 * Reset the production failure tracker. Intended for tests / process
 * lifecycle resets — never called in normal operation.
 */
export function _resetProductionFailureTracker(): void {
  productionFailureCounts.clear();
  productionAlertedSongs.clear();
}

/**
 * Register the polling interval. Call once after the server starts listening.
 * The interval is unref'd so it does not prevent Node.js from exiting during
 * tests or graceful shutdown.
 *
 * @param runPass - Override the pass runner (injectable for tests). Defaults
 *   to `runIndexerPass`. The scheduler will still skip the tick when a pass
 *   is already in flight regardless of which runner is provided.
 */
export function startTagIndexerWorker(runPass: () => Promise<void> = runIndexerPass): void {
  logger.info(
    { intervalMs: POLL_INTERVAL_MS, batchLimit: BATCH_LIMIT },
    "tag-indexer: worker registered",
  );

  let tickInFlight = false;
  // Wall-clock timestamp recorded when the in-flight pass was launched.
  // Used to compute the elapsed duration for the skipped-tick warning.
  let passStartedAt: number | null = null;

  const handle = setInterval(() => {
    healthStats.totalTicksFired += 1;
    if (tickInFlight) {
      healthStats.totalTicksSkipped += 1;
      const elapsedMs = passStartedAt !== null ? Date.now() - passStartedAt : null;
      logger.warn(
        { elapsedMs },
        `tag-indexer: skipping tick — pass still in flight after ${elapsedMs ?? "?"}ms`,
      );
      return;
    }
    tickInFlight = true;
    passStartedAt = Date.now();
    runPass()
      .catch((err: unknown) => {
        logger.error({ err }, "tag-indexer: unexpected crash in pass");
      })
      .finally(() => {
        tickInFlight = false;
        passStartedAt = null;
      });
  }, POLL_INTERVAL_MS);

  handle.unref();
}
