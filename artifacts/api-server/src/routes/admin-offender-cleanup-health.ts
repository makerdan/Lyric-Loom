/**
 * GET /api/admin/offender-cleanup/stats
 *
 * Returns the in-memory stats collected by the offender cleanup scheduler:
 *
 *   - lastRunAt       – ISO timestamp of the most recent cleanup pass (null if
 *                       the scheduler has not fired yet since the last restart)
 *   - lastDeletedCount – number of rows removed during the most recent pass
 *   - deletedTotal    – cumulative rows removed since the server started
 *
 * These counters reset on each server restart because they live in module-level
 * variables — they are intended as a live health signal, not a persistent audit
 * log.
 *
 * Protected by requireAdmin — callers must be listed in ADMIN_USER_IDS.
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { getOffenderCleanupStats } from "../lib/injection-offender-cleanup-scheduler";

const router = Router();

router.get("/admin/offender-cleanup/stats", requireAdmin, (_req, res) => {
  const { lastRunAt, lastDeletedCount, deletedTotal } = getOffenderCleanupStats();
  res.json({
    lastRunAt: lastRunAt?.toISOString() ?? null,
    lastDeletedCount,
    deletedTotal,
  });
});

export default router;
