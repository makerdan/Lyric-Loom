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
import { startOffenderCleanupScheduler } from "./lib/injection-offender-cleanup-scheduler";
import { startHitsCleanupScheduler } from "./lib/injection-hits-cleanup-scheduler";
import { startPassLogCleanupScheduler } from "./lib/indexer-pass-log-cleanup-scheduler";
import { startTagIndexerWorker } from "./indexer/worker";
import { initSpikeSettings, startSpikeScanScheduler } from "./lib/spend-spike-alerter";
import { startPricingStalenessScheduler } from "./lib/pricing-staleness-alerter";
const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

applyCustomMigrations()
  .then(() => {
    logger.info("Custom migrations applied (GIN FTS index on terms)");
    return initSpikeSettings();
  })
  .then(() => {
    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }
      logger.info({ port }, "Server listening");
      startModelProbeScheduler();
      startByokRevalidationScheduler();
      startAutosaveCleanupScheduler();
      startOffenderCleanupScheduler();
      startHitsCleanupScheduler();
      startPassLogCleanupScheduler();
      startTagIndexerWorker();
      startSpikeScanScheduler();
      startPricingStalenessScheduler();
    });
  })
  .catch((err: unknown) => {
    logger.error({ err }, "Failed to apply custom migrations or spike-alerter init");
    process.exit(1);
  });
