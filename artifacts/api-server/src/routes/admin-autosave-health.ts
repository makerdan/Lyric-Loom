/**
 * GET /api/admin/autosave-orphan-count
 *
 * Returns the current count of orphaned rows in `studio_autosave` — rows
 * whose `userId` has no matching entry in `saved_songs` (including
 * soft-deleted rows, which are still eligible for restoration).
 *
 * This is the same set of rows that `cleanupOrphanedAutosaves()` would
 * delete on its next scheduled run, exposed so the admin dashboard can
 * surface a visual warning when accumulation is outpacing cleanup.
 *
 * Protected by requireAdmin — callers must be in the ADMIN_USER_IDS list.
 *
 * Response shape:
 *   { orphanCount: number }
 */

import { Router } from "express";
import { db, studioAutosave, savedSongs } from "@workspace/db";
import { notInArray, count } from "drizzle-orm";
import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();

router.get("/admin/autosave-orphan-count", requireAdmin, async (_req, res) => {
  const activeUserIds = db.select({ userId: savedSongs.userId }).from(savedSongs);

  const rows = await db
    .select({ orphanCount: count() })
    .from(studioAutosave)
    .where(notInArray(studioAutosave.userId, activeUserIds));

  res.json({ orphanCount: rows[0]?.orphanCount ?? 0 });
});

export default router;
