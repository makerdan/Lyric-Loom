/**
 * GET /api/admin/indexer-health
 *
 * Returns indexer health data:
 *
 *   live – current in-memory stats (reset on each server restart):
 *     - lastPassDurationMs  – how long the most recent pass took (null if no pass yet)
 *     - totalTicksFired     – total scheduler ticks since server start
 *     - totalTicksSkipped   – ticks skipped because a pass was already in flight
 *     - staleSongCount      – stale song count as of the last pass (null if no pass yet)
 *
 *   history – last 100 per-pass records from the database (persists across restarts):
 *     - id, recordedAt, durationMs, staleSongCount, ticksSkipped
 *
 * Protected by requireAdmin — callers must be in the ADMIN_USER_IDS list.
 */

import { Router } from "express";
import { desc } from "drizzle-orm";
import { requireAdmin } from "../middleware/requireAdmin";
import { getIndexerHealthStats } from "../indexer/worker";
import { db, indexerPassLog } from "@workspace/db";
import { logger } from "../lib/logger";

const router = Router();

const HISTORY_LIMIT = 100;

router.get("/admin/indexer-health", requireAdmin, async (_req, res) => {
  const live = getIndexerHealthStats();

  let history: Array<{
    id: number;
    recordedAt: string;
    durationMs: number;
    staleSongCount: number;
    ticksSkipped: number;
  }> = [];

  try {
    const rows = await db
      .select()
      .from(indexerPassLog)
      .orderBy(desc(indexerPassLog.recordedAt))
      .limit(HISTORY_LIMIT);

    history = rows.map((r) => ({
      id: r.id,
      recordedAt: r.recordedAt.toISOString(),
      durationMs: r.durationMs,
      staleSongCount: r.staleSongCount,
      ticksSkipped: r.ticksSkipped,
    }));
  } catch (err) {
    logger.error({ err }, "admin-indexer-health: failed to fetch pass history from DB");
  }

  res.json({ live, history });
});

export default router;
