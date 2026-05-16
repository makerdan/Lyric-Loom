/**
 * GET /api/admin/offender-cleanup/stats
 *
 * Returns offender cleanup data:
 *
 *   live – current in-memory stats (reset on each server restart):
 *     - lastRunAt        – ISO timestamp of the most recent pass (null if not run yet)
 *     - lastDeletedCount – rows removed during the most recent pass
 *     - deletedTotal     – cumulative rows removed since the server started
 *
 *   history – last 100 per-pass records from the database (persists across restarts):
 *     - id, recordedAt, deletedCount, durationMs
 *
 * Protected by requireAdmin — callers must be listed in ADMIN_USER_IDS.
 */

import { Router } from "express";
import { desc } from "drizzle-orm";
import { requireAdmin } from "../middleware/requireAdmin";
import { getOffenderCleanupStats } from "../lib/injection-offender-cleanup-scheduler";
import { db, offenderCleanupLog } from "@workspace/db";
import { logger } from "../lib/logger";

const router = Router();

const HISTORY_LIMIT = 100;

router.get("/admin/offender-cleanup/stats", requireAdmin, async (_req, res) => {
  const live = getOffenderCleanupStats();

  let history: Array<{
    id: number;
    recordedAt: string;
    deletedCount: number;
    durationMs: number;
  }> = [];

  try {
    const rows = await db
      .select()
      .from(offenderCleanupLog)
      .orderBy(desc(offenderCleanupLog.recordedAt))
      .limit(HISTORY_LIMIT);

    history = rows.map((r) => ({
      id: r.id,
      recordedAt: r.recordedAt.toISOString(),
      deletedCount: r.deletedCount,
      durationMs: r.durationMs,
    }));
  } catch (err) {
    logger.error({ err }, "admin-offender-cleanup-health: failed to fetch pass history from DB");
  }

  res.json({
    live: {
      lastRunAt: live.lastRunAt?.toISOString() ?? null,
      lastDeletedCount: live.lastDeletedCount,
      deletedTotal: live.deletedTotal,
    },
    history,
  });
});

export default router;
