import { Router } from "express";
import { db } from "@workspace/db";
import { savedSongs } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";
import { validateBody, validateParams } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";

const router = Router();
router.use(requireAuth);

const SaveSongBodySchema = z.object({
  songTitle: z.string(),
  lyrics: z.string(),
  keywordStyles: z.string(),
  styleDescription: z.string(),
  notes: z.string(),
});

const IdParamsSchema = z.object({
  id: z.string().regex(/^\d+$/, "id must be a positive integer").transform(Number),
});

function formatSong(song: typeof savedSongs.$inferSelect) {
  return {
    id: song.id,
    songTitle: song.songTitle,
    lyrics: song.lyrics,
    keywordStyles: song.keywordStyles,
    styleDescription: song.styleDescription,
    notes: song.notes,
    createdAt: song.createdAt.toISOString(),
  };
}

router.get("/songs", async (req, res) => {
  const rows = await db
    .select()
    .from(savedSongs)
    .where(eq(savedSongs.userId, req.userId))
    .orderBy(desc(savedSongs.createdAt));
  res.json(rows.map(formatSong));
});

router.post("/songs", validateBody(SaveSongBodySchema), async (req, res) => {
  const [row] = await db
    .insert(savedSongs)
    .values({
      userId: req.userId,
      songTitle: req.body.songTitle,
      lyrics: req.body.lyrics,
      keywordStyles: req.body.keywordStyles,
      styleDescription: req.body.styleDescription,
      notes: req.body.notes,
    })
    .returning();
  res.status(201).json(formatSong(row!));
});

router.patch(
  "/songs/:id",
  validateParams(IdParamsSchema),
  validateBody(SaveSongBodySchema),
  async (req, res) => {
    const id = (req.params as unknown as { id: number }).id;
    const result = await db
      .update(savedSongs)
      .set({
        songTitle: req.body.songTitle,
        lyrics: req.body.lyrics,
        keywordStyles: req.body.keywordStyles,
        styleDescription: req.body.styleDescription,
        notes: req.body.notes,
      })
      .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
      .returning();
    if (result.length === 0) {
      res.status(404).json({ error: "Song not found" });
      return;
    }
    res.json(formatSong(result[0]!));
  },
);

router.delete("/songs/:id", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;
  const result = await db
    .delete(savedSongs)
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
    .returning({ id: savedSongs.id });
  if (result.length === 0) {
    res.status(404).json({ error: "Song not found" });
    return;
  }
  res.status(204).send();
});

export default router;
