/**
 * Server entry point.
 *
 * Boot sequence:
 *   1. Validate PORT from the environment — fail fast with a clear message
 *      rather than binding to a random default and confusing the proxy.
 *   2. Run custom DB migrations (GIN full-text index on the terms table).
 *      The server does NOT start listening until migrations succeed so the
 *      first request is guaranteed to see a fully-up-to-date schema.
 *   3. Start listening on PORT.
 *   4. Launch background schedulers after the server is accepting traffic:
 *        - Model probe         — periodic health-checks of AI provider endpoints
 *        - BYOK revalidator    — daily re-test of stored user API keys
 *        - Autosave cleanup    — daily purge of orphaned studio_autosave rows
 *        - Offender cleanup    — daily purge of inert injection_offenders rows
 *        - Hits cleanup        — hourly purge of stale injection_hits rows
 *        - Pass log cleanup    — daily trim of old indexer_pass_log rows (30-day window)
 *        - Offender pass log cleanup — daily trim of old offender_cleanup_log rows (90-day window)
 *        - Hits pass log cleanup    — daily trim of old hits_cleanup_log rows (90-day window)
 *        - Tag indexer worker  — indexes lyrics for semantic search
 *        - Pricing staleness alerter — warns before CI-fail staleness deadline
 *
 * The schedulers are all fire-and-forget (they catch and log their own errors)
 * so a flaky provider or empty queue never prevents the server from serving
 * normal requests.
 */
import app from "./app";
import { logger } from "./lib/logger";
import { applyCustomMigrations } from "@workspace/db";
import { startModelProbeScheduler } from "./lib/model-prober";
import { startByokRevalidationScheduler } from "./lib/byok-revalidator";
import { startAutosaveCleanupScheduler } from "./lib/autosave-cleanup-scheduler";
import {
  startOffenderCleanupScheduler,
  defaultOffenderCleanupInsertLog,
  defaultFetchOffenderCleanupHistory,
} from "./lib/injection-offender-cleanup-scheduler";
import {
  startHitsCleanupScheduler,
  defaultHitsCleanupInsertLog,
} from "./lib/injection-hits-cleanup-scheduler";
import { startPassLogCleanupScheduler } from "./lib/indexer-pass-log-cleanup-scheduler";
import { startOffenderPassLogCleanupScheduler } from "./lib/offender-pass-log-cleanup-scheduler";
import { startHitsPassLogCleanupScheduler } from "./lib/hits-pass-log-cleanup-scheduler";
import { startTagIndexerWorker } from "./indexer/worker";
import { initSpikeSettings, startSpikeScanScheduler } from "./lib/spend-spike-alerter";
import { startPricingStalenessScheduler } from "./lib/pricing-staleness-alerter";
import { loadAltPrimary } from "@workspace/rhyme-data";
// Port ownership: api-server owns 8080.
// The "start" npm script hardcodes PORT=8080. To change this port, update
// the "start" script in package.json and the Replit artifact config together.
const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    `PORT environment variable is required but was not set.\n` +
      `Expected: PORT=8080 (the API server port).\n` +
      `Fix: ensure the workflow start script sets PORT=8080 explicitly.`,
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(
    `Invalid PORT value: "${rawPort}". Expected a positive integer (e.g. 8080).\n` +
      `Fix: check the PORT assignment in the "start" script in artifacts/api-server/package.json.`,
  );
}

applyCustomMigrations()
  .then(() => {
    logger.info("Custom migrations applied (GIN FTS index on terms)");
    return initSpikeSettings();
  })
  .then(() => {
    // Retry binding up to MAX_BIND_RETRIES times on EADDRINUSE.
    // This absorbs the window where a previous process hasn't fully released
    // the port yet (common on fast restarts in Replit's container environment).
    // Note: app.listen's callback fires only on success; errors go to 'error'.
    const MAX_BIND_RETRIES = 3;
    const BIND_RETRY_DELAY_MS = 1_500;

    function startListening(retriesLeft: number): void {
      const server = app.listen(port, () => {
        logger.info({ port }, "Server listening");
        startModelProbeScheduler();
        startByokRevalidationScheduler();
        startAutosaveCleanupScheduler();
        startOffenderCleanupScheduler(
          undefined,
          defaultOffenderCleanupInsertLog,
          defaultFetchOffenderCleanupHistory,
        );
        startHitsCleanupScheduler(undefined, defaultHitsCleanupInsertLog);
        startPassLogCleanupScheduler();
        startOffenderPassLogCleanupScheduler();
        startHitsPassLogCleanupScheduler();
        startTagIndexerWorker();
        startSpikeScanScheduler();
        startPricingStalenessScheduler();
        loadAltPrimary().catch((err: unknown) => {
          logger.warn(
            { err },
            "Alt-primary pronunciation overlay failed to load — rhymes still work via primary keys",
          );
        });
      });

      server.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EADDRINUSE" && retriesLeft > 0) {
          logger.warn(
            { port, retriesLeft: retriesLeft - 1, retryInMs: BIND_RETRY_DELAY_MS },
            "Port in use (EADDRINUSE) — previous process may still be releasing. Retrying…",
          );
          server.close();
          setTimeout(() => startListening(retriesLeft - 1), BIND_RETRY_DELAY_MS);
        } else {
          logger.error({ err, port }, "Failed to bind to port after retries — exiting.");
          process.exit(1);
        }
      });
    }

    startListening(MAX_BIND_RETRIES);
  })
  .catch((err: unknown) => {
    logger.error({ err }, "Failed to apply custom migrations or spike-alerter init");
    process.exit(1);
  });
