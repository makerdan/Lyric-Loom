/**
 * GET /api/admin/offender-pass-log-cleanup/stats
 *
 * Returns offender-pass-log retention data:
 *
 *   live – current in-memory stats (reset on each server restart):
 *     - lastRunAt        – ISO timestamp of the most recent pass (null if not run yet)
 *     - lastDeletedCount – rows removed from offender_cleanup_log during the most recent pass
 *     - deletedTotal     – cumulative rows removed since the server started
 *
 *   retentionDays – the configured retention window (currently 90 days)
 *
 * Note: unlike the hits-cleanup and offender-cleanup routes there is no
 * per-pass DB history table for this scheduler — only in-memory counters.
 *
 * Protected by requireAdmin — callers must be listed in ADMIN_USER_IDS.
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import {
  getOffenderPassLogCleanupStats,
  OFFENDER_PASS_LOG_RETENTION_DAYS,
} from "../lib/offender-pass-log-cleanup-scheduler";

const router = Router();

router.get("/admin/offender-pass-log-cleanup/stats", requireAdmin, (_req, res) => {
  const live = getOffenderPassLogCleanupStats();

  res.json({
    live: {
      lastRunAt: live.lastRunAt?.toISOString() ?? null,
      lastDeletedCount: live.lastDeletedCount,
      deletedTotal: live.deletedTotal,
    },
    retentionDays: OFFENDER_PASS_LOG_RETENTION_DAYS,
  });
});

export default router;
