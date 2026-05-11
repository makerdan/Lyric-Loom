/**
 * GET /api/admin/indexer-health
 *
 * Returns in-memory indexer health stats:
 *   - lastPassDurationMs  – how long the most recent pass took (null if no pass yet)
 *   - totalTicksFired     – total scheduler ticks since server start
 *   - totalTicksSkipped   – ticks skipped because a pass was already in flight
 *   - staleSongCount      – stale song count as of the last pass (null if no pass yet)
 *
 * Protected by requireAdmin — callers must be in the ADMIN_USER_IDS list.
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { getIndexerHealthStats } from "../indexer/worker";

const router = Router();

router.get("/admin/indexer-health", requireAdmin, (_req, res) => {
  res.json(getIndexerHealthStats());
});

export default router;
