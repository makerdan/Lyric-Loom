import { Router } from "express";
import { db } from "@workspace/db";
import { savedSongs, folders } from "@workspace/db";
import { eq, and, lt, or } from "drizzle-orm";
import { z } from "zod";
import { validateParams } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { formatSong } from "./songs";

const router = Router();
router.use(requireAuth);

const TypeIdParamsSchema = z.object({
  type: z.enum(["song", "folder"]),
  id: z.string().regex(/^\d+$/).transform(Number),
});

router.get("/trash", async (req, res) => {
  const deletedSongs = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.userId, req.userId), eq(savedSongs.isDeleted, true)));

  res.json({
    songs: deletedSongs.map(formatSong),
  });
});

router.post("/trash/:type/:id/restore", validateParams(TypeIdParamsSchema), async (req, res) => {
  const { type, id } = req.params as unknown as { type: "song" | "folder"; id: number };

  if (type === "song") {
    const existing = await db
      .select()
      .from(savedSongs)
      .where(
        and(
          eq(savedSongs.id, id),
          eq(savedSongs.userId, req.userId),
          eq(savedSongs.isDeleted, true),
        ),
      )
      .limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: "Song not found in trash" });
      return;
    }
    const song = existing[0]!;
    const result = await db
      .update(savedSongs)
      .set({
        isDeleted: false,
        deletedAt: null,
        folderId: song.originalFolderId,
        originalFolderId: null,
      })
      .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
      .returning();
    res.json(formatSong(result[0]!));
    return;
  }

  res.status(400).json({ error: "Unsupported type" });
});

router.delete("/trash/empty", async (req, res) => {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  await db
    .delete(savedSongs)
    .where(
      and(
        eq(savedSongs.userId, req.userId),
        eq(savedSongs.isDeleted, true),
        lt(savedSongs.deletedAt!, thirtyDaysAgo),
      ),
    );

  res.status(204).send();
});

router.delete("/trash/purge-all", async (req, res) => {
  await db
    .delete(savedSongs)
    .where(and(eq(savedSongs.userId, req.userId), eq(savedSongs.isDeleted, true)));
  res.status(204).send();
});

export default router;
