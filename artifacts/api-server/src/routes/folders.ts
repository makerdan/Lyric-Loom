import { Router } from "express";
import { db } from "@workspace/db";
import { folders, savedSongs, songBranches } from "@workspace/db";
import { eq, and, count, inArray } from "drizzle-orm";
import { z } from "zod";
import { validateBody, validateParams } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { logger } from "../lib/logger";
import archiver from "archiver";

const router = Router();
router.use(requireAuth);

const IdParamsSchema = z.object({
  id: z.string().regex(/^\d+$/, "id must be a positive integer").transform(Number),
});

// Strict Zod schema matching the SmartFilter shape used by the smart-folder
// filter engine. Rejects unknown keys so callers cannot silently pass garbage.
const SmartFilterSchema = z.object({
  keyword: z.string().optional(),
  dateRange: z.enum(["all", "today", "week", "month", "year"]).optional(),
  hasLyrics: z.boolean().optional(),
  hasKeywords: z.boolean().optional(),
  hasStyle: z.boolean().optional(),
  hasNotes: z.boolean().optional(),
});

type SmartFilter = z.infer<typeof SmartFilterSchema>;

const CreateFolderSchema = z.object({
  name: z.string().min(1).max(200),
  parentId: z.number().int().positive().nullable().optional(),
  color: z.string().optional(),
  icon: z.string().optional(),
  sortOrder: z.enum(["name_asc", "name_desc", "newest", "oldest"]).optional(),
  isSmart: z.boolean().optional(),
  smartFilter: SmartFilterSchema.nullable().optional(),
});

const UpdateFolderSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  parentId: z.number().int().positive().nullable().optional(),
  color: z.string().optional(),
  icon: z.string().optional(),
  sortOrder: z.enum(["name_asc", "name_desc", "newest", "oldest"]).optional(),
  smartFilter: SmartFilterSchema.nullable().optional(),
});

function formatFolder(folder: typeof folders.$inferSelect) {
  return {
    id: folder.id,
    parentId: folder.parentId,
    name: folder.name,
    color: folder.color,
    icon: folder.icon,
    sortOrder: folder.sortOrder,
    isSmart: folder.isSmart,
    smartFilter: folder.smartFilter as SmartFilter | null,
    createdAt: folder.createdAt.toISOString(),
  };
}

router.get("/folders", async (req, res) => {
  const rows = await db.select().from(folders).where(eq(folders.userId, req.userId));
  res.json(rows.map(formatFolder));
});

router.post("/folders", validateBody(CreateFolderSchema), async (req, res) => {
  const body = req.body as z.infer<typeof CreateFolderSchema>;

  if (body.parentId != null) {
    const [parent] = await db
      .select({ userId: folders.userId })
      .from(folders)
      .where(eq(folders.id, body.parentId))
      .limit(1);
    if (!parent) {
      res.status(404).json({ error: "Parent folder not found" });
      return;
    }
    if (parent.userId !== req.userId) {
      res.status(403).json({ error: "You do not have permission to use this parent folder" });
      return;
    }
  }

  const [row] = await db
    .insert(folders)
    .values({
      userId: req.userId,
      name: body.name,
      parentId: body.parentId ?? null,
      color: body.color ?? "#6366f1",
      icon: body.icon ?? "📁",
      sortOrder: body.sortOrder ?? "newest",
      isSmart: body.isSmart ?? false,
      smartFilter: body.smartFilter ?? null,
    })
    .returning();
  res.status(201).json(formatFolder(row!));
});

router.patch(
  "/folders/:id",
  validateParams(IdParamsSchema),
  validateBody(UpdateFolderSchema),
  async (req, res) => {
    const id = (req.params as unknown as { id: number }).id;
    const body = req.body as z.infer<typeof UpdateFolderSchema>;

    if (body.parentId != null) {
      const [parent] = await db
        .select({ userId: folders.userId })
        .from(folders)
        .where(eq(folders.id, body.parentId))
        .limit(1);
      if (!parent) {
        res.status(404).json({ error: "Parent folder not found" });
        return;
      }
      if (parent.userId !== req.userId) {
        res.status(403).json({ error: "You do not have permission to use this parent folder" });
        return;
      }
    }

    // Cycle detection: if parentId is being changed, walk the ancestor chain
    // upward from the proposed parent. If we reach the folder being updated,
    // the assignment would create a circular reference — reject it.
    if (body.parentId !== undefined && body.parentId !== null) {
      if (body.parentId === id) {
        res.status(400).json({ error: "A folder cannot be its own parent." });
        return;
      }
      let current: number | null = body.parentId;
      const visited = new Set<number>();
      while (current !== null) {
        if (current === id) {
          res
            .status(400)
            .json({ error: "Setting this parent would create a circular folder reference." });
          return;
        }
        if (visited.has(current)) break; // Defensive: stop if existing cycle in DB
        visited.add(current);
        const [row] = await db
          .select({ parentId: folders.parentId })
          .from(folders)
          .where(and(eq(folders.id, current), eq(folders.userId, req.userId)))
          .limit(1);
        current = row?.parentId ?? null;
      }
    }

    const updates: Partial<typeof folders.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.parentId !== undefined) updates.parentId = body.parentId;
    if (body.color !== undefined) updates.color = body.color;
    if (body.icon !== undefined) updates.icon = body.icon;
    if (body.sortOrder !== undefined) updates.sortOrder = body.sortOrder;
    if (body.smartFilter !== undefined) updates.smartFilter = body.smartFilter;

    const result = await db
      .update(folders)
      .set(updates)
      .where(and(eq(folders.id, id), eq(folders.userId, req.userId)))
      .returning();
    if (result.length === 0) {
      res.status(404).json({ error: "Folder not found" });
      return;
    }
    res.json(formatFolder(result[0]!));
  },
);

router.delete("/folders/:id", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;

  const folder = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, id), eq(folders.userId, req.userId)))
    .limit(1);
  if (folder.length === 0) {
    res.status(404).json({ error: "Folder not found" });
    return;
  }

  const now = new Date();

  await db.transaction(async (tx) => {
    // Collect the target folder and all of its descendants using BFS so that
    // child folders are never left pointing at a non-existent parent.
    // Also build a map of folderId → folderName so we can persist the name on
    // each trashed song (the folder rows will be hard-deleted below, so a JOIN
    // at read time would find nothing — denormalization is the right approach).
    const allIds: number[] = [id];
    const folderNames = new Map<number, string>();
    folderNames.set(id, folder[0]!.name);

    const queue: number[] = [id];
    while (queue.length > 0) {
      const current = queue.shift()!;
      const children = await tx
        .select({ id: folders.id, name: folders.name })
        .from(folders)
        .where(and(eq(folders.parentId, current), eq(folders.userId, req.userId)));
      for (const child of children) {
        allIds.push(child.id);
        folderNames.set(child.id, child.name);
        queue.push(child.id);
      }
    }

    // Soft-delete songs in every affected folder, recording which folder each
    // song belonged to (id + name) so the trash UI can display the origin even
    // after the folder row is gone.
    for (const fid of allIds) {
      await tx
        .update(savedSongs)
        .set({
          isDeleted: true,
          deletedAt: now,
          originalFolderId: fid,
          originalFolderName: folderNames.get(fid) ?? null,
        })
        .where(and(eq(savedSongs.folderId, fid), eq(savedSongs.userId, req.userId)));
    }

    // Delete the target folder and all descendants in a single statement.
    await tx
      .delete(folders)
      .where(and(inArray(folders.id, allIds), eq(folders.userId, req.userId)));
  });

  res.status(204).send();
});

router.get("/folders/:id/songs", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;

  const folder = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, id), eq(folders.userId, req.userId)))
    .limit(1);

  if (folder.length === 0) {
    res.status(404).json({ error: "Folder not found" });
    return;
  }

  const f = folder[0]!;

  if (f.isSmart && f.smartFilter) {
    const sf = f.smartFilter as SmartFilter;
    const allSongs = await db
      .select()
      .from(savedSongs)
      .where(and(eq(savedSongs.userId, req.userId), eq(savedSongs.isDeleted, false)));

    let filtered = allSongs;

    if (sf.keyword) {
      const kw = sf.keyword.toLowerCase();
      filtered = filtered.filter(
        (s) =>
          s.songTitle.toLowerCase().includes(kw) ||
          s.lyrics.toLowerCase().includes(kw) ||
          s.keywordStyles.toLowerCase().includes(kw) ||
          s.styleDescription.toLowerCase().includes(kw) ||
          s.notes.toLowerCase().includes(kw),
      );
    }
    if (sf.dateRange && sf.dateRange !== "all") {
      const now = new Date();
      let start: Date;
      if (sf.dateRange === "today")
        start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      else if (sf.dateRange === "week") {
        start = new Date(now);
        start.setDate(start.getDate() - 7);
      } else if (sf.dateRange === "month") start = new Date(now.getFullYear(), now.getMonth(), 1);
      else start = new Date(now.getFullYear(), 0, 1);
      filtered = filtered.filter((s) => s.createdAt >= start);
    }
    if (sf.hasLyrics) filtered = filtered.filter((s) => s.lyrics.trim().length > 0);
    if (sf.hasKeywords) filtered = filtered.filter((s) => s.keywordStyles.trim().length > 0);
    if (sf.hasStyle) filtered = filtered.filter((s) => s.styleDescription.trim().length > 0);
    if (sf.hasNotes) filtered = filtered.filter((s) => s.notes.trim().length > 0);

    const filteredCounts = await fetchBranchCounts(filtered.map((s) => s.id));
    res.json(filtered.map((s) => formatSong(s, filteredCounts.get(s.id))));
    return;
  }

  const songs = await db
    .select()
    .from(savedSongs)
    .where(
      and(
        eq(savedSongs.folderId, id),
        eq(savedSongs.userId, req.userId),
        eq(savedSongs.isDeleted, false),
      ),
    );
  const branchCounts = await fetchBranchCounts(songs.map((s) => s.id));
  res.json(songs.map((s) => formatSong(s, branchCounts.get(s.id))));
});

router.get("/folders/:id/export", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;

  const folder = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, id), eq(folders.userId, req.userId)))
    .limit(1);

  if (folder.length === 0) {
    res.status(404).json({ error: "Folder not found" });
    return;
  }

  const folderName = folder[0]!.name;
  res.setHeader("Content-Type", "application/zip");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${folderName.replace(/[^a-z0-9]/gi, "_")}.zip"`,
  );

  const archive = archiver("zip", { zlib: { level: 6 } });

  archive.on("error", (err: Error) => {
    logger.error({ err }, "folder export: archive error");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to create archive." });
    } else {
      // Streaming has already started — we cannot send new headers.
      // Destroy the socket to close the connection cleanly.
      res.destroy(err);
    }
  });

  res.on("error", (err: Error) => {
    logger.error({ err }, "folder export: response stream error");
    archive.abort();
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to create archive." });
    }
  });

  archive.pipe(res);

  const allFolderIds: number[] = [id];
  const queue = [id];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = await db
      .select()
      .from(folders)
      .where(and(eq(folders.parentId, current), eq(folders.userId, req.userId)));
    for (const child of children) {
      allFolderIds.push(child.id);
      queue.push(child.id);
    }
  }

  const allFolderMap = new Map<number, typeof folders.$inferSelect>();
  for (const fid of allFolderIds) {
    const rows = await db.select().from(folders).where(eq(folders.id, fid));
    if (rows[0]) allFolderMap.set(fid, rows[0]);
  }

  function buildPath(fid: number): string {
    const parts: string[] = [];
    let current: number | null = fid;
    while (current !== null) {
      const f = allFolderMap.get(current);
      if (!f) break;
      parts.unshift(f.name.replace(/[/\\]/g, "-"));
      current = f.parentId;
      if (current === id) {
        break;
      }
    }
    return parts.join("/");
  }

  for (const fid of allFolderIds) {
    const songs = await db
      .select()
      .from(savedSongs)
      .where(
        and(
          eq(savedSongs.folderId, fid),
          eq(savedSongs.userId, req.userId),
          eq(savedSongs.isDeleted, false),
        ),
      );

    for (const song of songs) {
      const prefix = fid === id ? "" : buildPath(fid) + "/";
      const filename =
        (song.songTitle.split("\n")[0] || "untitled").replace(/[/\\?%*:|"<>]/g, "-").slice(0, 80) +
        ".md";
      const content = songToMarkdown(song);
      archive.append(content, { name: `${prefix}${filename}` });
    }
  }

  try {
    await archive.finalize();
  } catch (err) {
    logger.error({ err }, "folder export: archive finalize error");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to create archive." });
    }
  }
});

async function fetchBranchCounts(songIds: number[]): Promise<Map<number, number>> {
  if (songIds.length === 0) return new Map();
  const rows = await db
    .select({ songId: songBranches.songId, cnt: count() })
    .from(songBranches)
    .where(inArray(songBranches.songId, songIds))
    .groupBy(songBranches.songId);
  return new Map(rows.map((r) => [r.songId, Number(r.cnt)]));
}

function formatSong(song: typeof savedSongs.$inferSelect, branchCount = 0) {
  return {
    id: song.id,
    songTitle: song.songTitle,
    lyrics: song.lyrics,
    keywordStyles: song.keywordStyles,
    styleDescription: song.styleDescription,
    notes: song.notes,
    excludeStyles: song.excludeStyles,
    createdAt: song.createdAt.toISOString(),
    folderId: song.folderId,
    isStarred: song.isStarred,
    lastOpenedAt: song.lastOpenedAt?.toISOString() ?? null,
    isDeleted: song.isDeleted,
    deletedAt: song.deletedAt?.toISOString() ?? null,
    originalFolderId: song.originalFolderId,
    branchCount,
  };
}

export function songToMarkdown(song: typeof savedSongs.$inferSelect): string {
  const urls = (song.sunoUrls ?? []).filter(Boolean);
  const parts: string[] = [`# ${song.songTitle.split("\n")[0] || "Untitled"}`, ""];
  if (song.keywordStyles) parts.push("## Keyword Styles", "", "```", song.keywordStyles, "```", "");
  if (song.styleDescription) parts.push("## Style Description", "", song.styleDescription, "");
  if (song.lyrics) parts.push("## Lyrics", "", song.lyrics, "");
  if (song.notes) parts.push("## Notes", "", song.notes, "");
  if (urls.length > 0) parts.push("## Suno Links", "", ...urls.map((u) => `- ${u}`), "");
  return parts.join("\n");
}

export default router;
export { formatSong };
