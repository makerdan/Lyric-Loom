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
 */

import { logger } from "../lib/logger";
import { findStaleSongs, batchIndexSongs, indexSong } from "./index";

const POLL_INTERVAL_MS = 10_000;
const BATCH_LIMIT = 50;

async function runIndexerPass(): Promise<void> {
  let stale: number[];
  try {
    stale = await findStaleSongs(BATCH_LIMIT);
  } catch (err) {
    logger.error({ err }, "tag-indexer: failed to query stale songs");
    return;
  }

  if (stale.length === 0) return;

  logger.info({ count: stale.length }, "tag-indexer: indexing stale songs");

  try {
    await batchIndexSongs(stale, "platform");
  } catch (err) {
    logger.error({ err }, "tag-indexer: batch indexing failed; falling back to per-song");

    for (const songId of stale) {
      try {
        await indexSong(songId, "platform");
      } catch (songErr) {
        logger.error({ err: songErr, songId }, "tag-indexer: failed to index song");
      }
    }
  }
}

/**
 * Register the polling interval. Call once after the server starts listening.
 * The interval is unref'd so it does not prevent Node.js from exiting during
 * tests or graceful shutdown.
 */
export function startTagIndexerWorker(): void {
  logger.info(
    { intervalMs: POLL_INTERVAL_MS, batchLimit: BATCH_LIMIT },
    "tag-indexer: worker registered",
  );

  const handle = setInterval(() => {
    runIndexerPass().catch((err: unknown) => {
      logger.error({ err }, "tag-indexer: unexpected crash in pass");
    });
  }, POLL_INTERVAL_MS);

  handle.unref();
}
