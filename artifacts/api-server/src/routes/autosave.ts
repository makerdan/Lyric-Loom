import { Router, json as expressJson } from "express";
import { db } from "@workspace/db";
import { studioAutosave, savedSongs } from "@workspace/db";
import { eq, notInArray } from "drizzle-orm";
import { z } from "zod";
import { validateBody } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { requireAdmin } from "../middleware/requireAdmin";
import { getCleanupStats } from "../lib/autosave-cleanup-scheduler";

const router = Router();

/**
 * Delete autosave rows whose `userId` no longer has any matching row in
 * `saved_songs` (active or soft-deleted). Two scenarios produce these
 * orphans:
 *   1. A user purged every song (or had their account removed) but the
 *      per-user studio_autosave row remained, since the autosave table
 *      has no FK to saved_songs.
 *   2. Test users / abandoned accounts whose drafts were never cleaned
 *      up, slowly growing the table without bound.
 *
 * Active drafts (any user with at least one saved_songs row, including
 * soft-deleted ones, since soft-deleted rows can still be restored) are
 * preserved. Returns the number of rows actually deleted.
 *
 * Exposed as a function so it can be invoked from a periodic job, an
 * admin endpoint (mounted below), or a unit test.
 */
export async function cleanupOrphanedAutosaves(): Promise<{ deletedCount: number }> {
  // Subquery: every userId that still has at least one row in saved_songs
  // (we deliberately include is_deleted=true rows so that soft-deleted
  // songs don't make a user's draft look orphaned — they may still
  // restore the song).
  // Subquery builder; dedup is handled by NOT IN itself, so a plain
  // SELECT is fine and keeps the mock surface minimal in tests.
  const activeUserIds = db.select({ userId: savedSongs.userId }).from(savedSongs);

  const deleted = await db
    .delete(studioAutosave)
    .where(notInArray(studioAutosave.userId, activeUserIds))
    .returning({ userId: studioAutosave.userId });

  return { deletedCount: deleted.length };
}

// Admin-only on-demand trigger. A scheduled job can invoke
// `cleanupOrphanedAutosaves()` directly without going through HTTP.
// The response includes the scheduler's in-memory stats so callers can
// confirm whether (and when) the background scheduler has fired.
router.post("/autosave/admin/cleanup-orphaned", requireAdmin, async (_req, res) => {
  const result = await cleanupOrphanedAutosaves();
  const stats = getCleanupStats();
  res.json({ ...result, schedulerStats: stats });
});

router.use(requireAuth);

// Cap each per-user draft at 256 KB of serialized JSON.  The Studio payload
// (outputs + notes + generation interaction history) is normally well under
// 50 KB; this cap protects the database from runaway writes (e.g. a corrupt
// client looping a debug-term array) without truncating real-world drafts.
export const STUDIO_AUTOSAVE_MAX_BYTES = 256 * 1024;

// The app mounts a larger JSON parser at /api/autosave/studio BEFORE its
// default 100 KB parser (see app.ts), so by the time we reach this router
// `req.body` is already parsed for autosave requests.  We still register a
// generous parser here as a safety net for tests or alternate mount points
// that don't run app.ts's full pipeline; body-parser is a no-op when
// `req._body` is already set, so this is harmless when both run.
const AUTOSAVE_BODY_LIMIT = STUDIO_AUTOSAVE_MAX_BYTES * 4;
router.use("/autosave/studio", expressJson({ limit: AUTOSAVE_BODY_LIMIT }));

const PutAutosaveSchema = z.object({
  payload: z.unknown().refine((v) => v !== null && typeof v === "object", {
    message: "payload must be a JSON object",
  }),
});

function serializedSize(payload: unknown): number {
  return Buffer.byteLength(JSON.stringify(payload), "utf8");
}

router.get("/autosave/studio", async (req, res) => {
  const rows = await db
    .select()
    .from(studioAutosave)
    .where(eq(studioAutosave.userId, req.userId))
    .limit(1);
  const row = rows[0];
  if (!row) {
    res.json({ payload: null, updatedAt: null });
    return;
  }
  res.json({
    payload: row.payload,
    updatedAt: row.updatedAt.toISOString(),
  });
});

router.put("/autosave/studio", validateBody(PutAutosaveSchema), async (req, res) => {
  const payload = (req.body as { payload: unknown }).payload;
  const sizeBytes = serializedSize(payload);
  if (sizeBytes > STUDIO_AUTOSAVE_MAX_BYTES) {
    res.status(413).json({
      error: `Draft exceeds the ${Math.round(STUDIO_AUTOSAVE_MAX_BYTES / 1024)} KB autosave limit.`,
    });
    return;
  }

  const now = new Date();
  const [row] = await db
    .insert(studioAutosave)
    .values({
      userId: req.userId,
      payload,
      sizeBytes,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: studioAutosave.userId,
      set: { payload, sizeBytes, updatedAt: now },
    })
    .returning();

  res.json({
    payload: row!.payload,
    updatedAt: row!.updatedAt.toISOString(),
  });
});

router.delete("/autosave/studio", async (req, res) => {
  await db.delete(studioAutosave).where(eq(studioAutosave.userId, req.userId));
  res.status(204).send();
});

export default router;
