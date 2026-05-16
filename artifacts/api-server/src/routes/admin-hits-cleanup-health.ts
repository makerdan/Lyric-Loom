/**
 * GET /api/admin/hits-cleanup/stats
 *
 * Returns hits cleanup scheduler stats (in-memory only; resets on restart):
 *   - lastRunAt        – ISO timestamp of the most recent pass (null if not run yet)
 *   - lastDeletedCount – rows removed during the most recent pass
 *   - deletedTotal     – cumulative rows removed since the server started
 *
 * Unlike the offender-cleanup route there is no persistent per-pass log table,
 * so no `history` field is included.
 *
 * Protected by requireAdmin — callers must be listed in ADMIN_USER_IDS.
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { getHitsCleanupStats } from "../lib/injection-hits-cleanup-scheduler";

const router = Router();

router.get("/admin/hits-cleanup/stats", requireAdmin, (_req, res) => {
  const live = getHitsCleanupStats();

  res.json({
    live: {
      lastRunAt: live.lastRunAt?.toISOString() ?? null,
      lastDeletedCount: live.lastDeletedCount,
      deletedTotal: live.deletedTotal,
    },
  });
});

export default router;
