import app from "./app";
import { logger } from "./lib/logger";
import { applyCustomMigrations } from "@workspace/db";
import { startModelProbeScheduler } from "./lib/model-prober";
import { startByokRevalidationScheduler } from "./lib/byok-revalidator";
import { startAutosaveCleanupScheduler } from "./lib/autosave-cleanup-scheduler";
import { startTagIndexerWorker } from "./indexer/worker";
import { startSpendSpikeAlerter } from "./lib/spend-spike-alerter";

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
    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }
      logger.info({ port }, "Server listening");
      startModelProbeScheduler();
      startByokRevalidationScheduler();
      startAutosaveCleanupScheduler();
      startTagIndexerWorker();
      startSpendSpikeAlerter();
    });
  })
  .catch((err: unknown) => {
    logger.error({ err }, "Failed to apply custom migrations");
    process.exit(1);
  });
