import { Router } from "express";
import { db } from "@workspace/db";
import { savedSongs, songBranches, songSnapshots, generationRecords, folders } from "@workspace/db";
import { eq, and, desc, isNotNull, inArray, count, isNull, or, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { validateBody, validateParams, validateQuery } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { normalizeQuery } from "../search/normalize";
import { logSearchEvent } from "../search/telemetry";
import archiver from "archiver";

const router = Router();
router.use(requireAuth);

const SaveSongBodySchema = z.object({
  songTitle: z.string(),
  lyrics: z.string(),
  keywordStyles: z.string(),
  styleDescription: z.string(),
  notes: z.string(),
  excludeStyles: z.string().optional(),
  folderId: z.number().int().positive().nullable().optional(),
  draftSessionId: z.string().optional(),
  generationRecordId: z.number().int().positive().nullable().optional(),
  sunoUrls: z
    .array(
      z
        .string()
        .trim()
        .max(2048)
        .url()
        .refine(
          (v) => {
            try {
              const u = new URL(v);
              return u.protocol === "http:" || u.protocol === "https:";
            } catch {
              return false;
            }
          },
          { message: "sunoUrls entries must use http or https" },
        ),
    )
    .max(20)
    .optional(),
  isIdea: z.boolean().optional(),
});

const IdParamsSchema = z.object({
  id: z.string().regex(/^\d+$/, "id must be a positive integer").transform(Number),
});

/**
 * Slim shape returned by the paginated list endpoint and by /songs/starred and
 * /songs/recents. Excludes the heavy `lyrics` and `explainer` blobs — callers
 * fetch those via `GET /songs/:id` when a song is opened.
 */
export type SavedSongSummary = {
  id: number;
  songTitle: string;
  snippet: string;
  keywordStyles: string;
  styleDescription: string;
  notes: string;
  excludeStyles: string;
  createdAt: string;
  folderId: number | null;
  isStarred: boolean;
  lastOpenedAt: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  originalFolderId: number | null;
  originalFolderName: string | null;
  branchCount: number;
  explainerGeneratedAt: string | null;
  sunoUrls: string[];
  isIdea: boolean;
};

const SNIPPET_MAX_CHARS = 150;

export function buildSnippet(lyrics: string): string {
  const normalized = lyrics.replace(/\s+/g, " ").trim();
  if (normalized.length <= SNIPPET_MAX_CHARS) return normalized;
  return normalized.slice(0, SNIPPET_MAX_CHARS).trimEnd() + "…";
}

export function formatSongSummary(
  song: typeof savedSongs.$inferSelect,
  branchCount?: number,
): SavedSongSummary {
  return {
    id: song.id,
    songTitle: song.songTitle,
    snippet: buildSnippet(song.lyrics ?? ""),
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
    originalFolderName: song.originalFolderName ?? null,
    branchCount: branchCount ?? 0,
    explainerGeneratedAt: song.explainerGeneratedAt?.toISOString() ?? null,
    sunoUrls: song.sunoUrls ?? [],
    isIdea: song.isIdea,
  };
}

/**
 * Cursor encodes the (createdAt, id) of the last item on a page so the next
 * page can keyset-seek past it. Opaque to clients — base64-encoded JSON.
 */
type ListCursor = { createdAt: string; id: number };

function encodeCursor(c: ListCursor): string {
  return Buffer.from(JSON.stringify(c), "utf8").toString("base64url");
}

function decodeCursor(raw: string): ListCursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      "createdAt" in parsed &&
      "id" in parsed &&
      typeof (parsed as ListCursor).createdAt === "string" &&
      typeof (parsed as ListCursor).id === "number"
    ) {
      return parsed as ListCursor;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatSong(song: typeof savedSongs.$inferSelect, branchCount?: number) {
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
    originalFolderName: song.originalFolderName ?? null,
    branchCount: branchCount ?? 0,
    explainer: song.explainer ?? null,
    explainerGeneratedAt: song.explainerGeneratedAt?.toISOString() ?? null,
    sunoUrls: song.sunoUrls ?? [],
    isIdea: song.isIdea,
  };
}

async function fetchBranchCounts(songIds: number[]): Promise<Map<number, number>> {
  if (songIds.length === 0) return new Map();
  const rows = await db
    .select({ songId: songBranches.songId, cnt: count() })
    .from(songBranches)
    .where(inArray(songBranches.songId, songIds))
    .groupBy(songBranches.songId);
  return new Map(rows.map((r) => [r.songId, Number(r.cnt)]));
}

export function songToText(song: typeof savedSongs.$inferSelect, fmt: "txt" | "md"): string {
  const urls = (song.sunoUrls ?? []).filter(Boolean);
  if (fmt === "md") {
    const parts: string[] = [`# ${song.songTitle.split("\n")[0] || "Untitled"}`, ""];
    if (song.keywordStyles)
      parts.push("## Keyword Styles", "", "```", song.keywordStyles, "```", "");
    if (song.styleDescription) parts.push("## Style Description", "", song.styleDescription, "");
    if (song.lyrics) parts.push("## Lyrics", "", song.lyrics, "");
    if (song.notes) parts.push("## Notes", "", song.notes, "");
    if (urls.length > 0) parts.push("## Suno Links", "", ...urls.map((u) => `- ${u}`), "");
    return parts.join("\n");
  }
  const sep = "─".repeat(40);
  const parts: string[] = [song.songTitle || "Untitled", sep];
  if (song.keywordStyles) parts.push("KEYWORD STYLES:", song.keywordStyles, "");
  if (song.styleDescription) parts.push("STYLE DESCRIPTION:", song.styleDescription, "");
  if (song.lyrics) parts.push("LYRICS:", song.lyrics, "");
  if (song.notes) parts.push("NOTES:", song.notes, "");
  if (urls.length > 0) parts.push("SUNO LINKS:", ...urls, "");
  return parts.join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// parseSongFile — convert raw text/md/json content into structured song data
// ─────────────────────────────────────────────────────────────────────────────

export interface ParsedSong {
  songTitle: string;
  lyrics: string;
  keywordStyles: string;
  styleDescription: string;
  notes: string;
  sunoUrls: string[];
}

function trimBuffer(lines: string[]): string {
  let start = 0;
  while (start < lines.length && lines[start]!.trim() === "") start++;
  let end = lines.length;
  while (end > start && lines[end - 1]!.trim() === "") end--;
  return lines.slice(start, end).join("\n");
}

export function parseSongMd(content: string): ParsedSong {
  const lines = content.split("\n");
  let title = "";
  const sections: Record<string, string[]> = {};
  let currentSection = "";

  for (const line of lines) {
    if (!title && line.startsWith("# ")) {
      title = line.slice(2).trim();
    } else if (line.startsWith("## ")) {
      currentSection = line.slice(3).trim().toLowerCase();
      sections[currentSection] = [];
    } else if (currentSection) {
      sections[currentSection]!.push(line);
    }
  }

  const extractSection = (key: string): string => trimBuffer(sections[key] ?? []);

  let keywordStyles = extractSection("keyword styles");
  keywordStyles = keywordStyles
    .split("\n")
    .filter((l) => l.trim() !== "```")
    .join("\n")
    .trim();

  const sunoUrls = extractSection("suno links")
    .split("\n")
    .map((l) => l.trim().replace(/^-\s+/, ""))
    .filter(Boolean);

  return {
    songTitle: title || "Untitled",
    lyrics: extractSection("lyrics"),
    keywordStyles,
    styleDescription: extractSection("style description"),
    notes: extractSection("notes"),
    sunoUrls,
  };
}

const TXT_SEP_CHAR = "─";
const TXT_HEADERS = [
  "KEYWORD STYLES",
  "STYLE DESCRIPTION",
  "LYRICS",
  "NOTES",
  "SUNO LINKS",
] as const;
type TxtHeader = (typeof TXT_HEADERS)[number];

export function parseSongTxt(content: string): ParsedSong {
  const lines = content.split("\n");
  const sepIdx = lines.findIndex((l) => l.startsWith(TXT_SEP_CHAR.repeat(10)));
  const title = trimBuffer(sepIdx >= 0 ? lines.slice(0, sepIdx) : []);
  const bodyLines = sepIdx >= 0 ? lines.slice(sepIdx + 1) : lines;

  const sections: Partial<Record<TxtHeader, string[]>> = {};
  let current: TxtHeader | null = null;

  for (const line of bodyLines) {
    const header = TXT_HEADERS.find((h) => line === `${h}:`);
    if (header) {
      current = header;
      sections[current] = [];
    } else if (current) {
      sections[current]!.push(line);
    }
  }

  const extractSection = (key: TxtHeader): string => trimBuffer(sections[key] ?? []);

  const sunoUrls = extractSection("SUNO LINKS")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return {
    songTitle: title || "Untitled",
    lyrics: extractSection("LYRICS"),
    keywordStyles: extractSection("KEYWORD STYLES"),
    styleDescription: extractSection("STYLE DESCRIPTION"),
    notes: extractSection("NOTES"),
    sunoUrls,
  };
}

export function parseSongJson(content: string): ParsedSong[] {
  const raw: unknown = JSON.parse(content);
  const arr = Array.isArray(raw) ? raw : [raw];
  if (arr.length === 0) throw new Error("JSON file contains an empty array");

  return arr.map((item, idx) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Item at index ${idx} is not an object`);
    }
    const o = item as Record<string, unknown>;
    return {
      songTitle: String(o["songTitle"] ?? o["title"] ?? "").trim() || "Untitled",
      lyrics: String(o["lyrics"] ?? ""),
      keywordStyles: String(o["keywordStyles"] ?? ""),
      styleDescription: String(o["styleDescription"] ?? ""),
      notes: String(o["notes"] ?? ""),
      sunoUrls: Array.isArray(o["sunoUrls"])
        ? (o["sunoUrls"] as unknown[]).map(String).filter((s) => s.trim())
        : [],
    };
  });
}

export function parseSongFile(filename: string, content: string): ParsedSong[] {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "json":
      return parseSongJson(content);
    case "md":
      return [parseSongMd(content)];
    case "txt":
      return [parseSongTxt(content)];
    default:
      throw new Error(`Unsupported file type ".${ext}". Expected .txt, .md, or .json`);
  }
}

router.get("/songs/starred", async (req, res) => {
  const rows = await db
    .select()
    .from(savedSongs)
    .where(
      and(
        eq(savedSongs.userId, req.userId),
        eq(savedSongs.isStarred, true),
        eq(savedSongs.isDeleted, false),
      ),
    )
    .orderBy(desc(savedSongs.createdAt));
  const branchCounts = await fetchBranchCounts(rows.map((r) => r.id));
  res.json(rows.map((r) => formatSongSummary(r, branchCounts.get(r.id))));
});

router.get("/songs/recents", async (req, res) => {
  const rows = await db
    .select()
    .from(savedSongs)
    .where(
      and(
        eq(savedSongs.userId, req.userId),
        isNotNull(savedSongs.lastOpenedAt),
        eq(savedSongs.isDeleted, false),
      ),
    )
    .orderBy(desc(savedSongs.lastOpenedAt))
    .limit(10);
  const branchCounts = await fetchBranchCounts(rows.map((r) => r.id));
  res.json(rows.map((r) => formatSongSummary(r, branchCounts.get(r.id))));
});

const ImportSongsBodySchema = z.object({
  files: z
    .array(
      z.object({
        filename: z.string().min(1).max(500),
        content: z.string().max(5 * 1024 * 1024),
      }),
    )
    .min(1)
    .max(100),
});

router.post("/songs/import", validateBody(ImportSongsBodySchema), async (req, res) => {
  const files = req.body.files as Array<{ filename: string; content: string }>;

  type ParseBatch = { filename: string; songs: ParsedSong[] };
  const batches: ParseBatch[] = [];
  const errors: Array<{ filename: string; error: string }> = [];

  for (const file of files) {
    try {
      const songs = parseSongFile(file.filename, file.content);
      batches.push({ filename: file.filename, songs });
    } catch (err) {
      errors.push({
        filename: file.filename,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const imported: ReturnType<typeof formatSong>[] = [];

  if (batches.length > 0) {
    try {
      const txImported = await db.transaction(async (tx) => {
        const rows: ReturnType<typeof formatSong>[] = [];
        for (const { songs } of batches) {
          for (const song of songs) {
            const [row] = await tx
              .insert(savedSongs)
              .values({
                userId: req.userId,
                songTitle: song.songTitle,
                lyrics: song.lyrics,
                keywordStyles: song.keywordStyles,
                styleDescription: song.styleDescription,
                notes: song.notes,
                excludeStyles: "",
                sunoUrls: song.sunoUrls,
              })
              .returning();
            if (!row) continue;

            const [branch] = await tx
              .insert(songBranches)
              .values({ songId: row.id, name: "Main", isMain: true, snapshotCounter: 1 })
              .returning();

            if (branch) {
              await tx.insert(songSnapshots).values({
                branchId: branch.id,
                sequenceNumber: 1,
                label: "Snapshot #1 — Initial version",
                lyrics: song.lyrics,
              });
            }

            rows.push(formatSong(row, 1));
          }
        }
        return rows;
      });
      // Only append after the transaction commits — a rollback must not
      // leave stale rows in `imported`.
      imported.push(...txImported);
    } catch (err) {
      const dbError = err instanceof Error ? err.message : "Database error";
      for (const { filename } of batches) {
        errors.push({ filename, error: `Import failed: ${dbError}` });
      }
    }
  }

  res.status(imported.length > 0 ? 201 : 200).json({ imported, errors });
});

const ListSongsQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  // folderId is "unfiled", a numeric string, or omitted.
  folderId: z.string().max(32).optional(),
  starred: z.coerce.boolean().optional(),
  view: z.enum(["active", "trash"]).optional(),
  isIdea: z.coerce.boolean().optional(),
});

const DEFAULT_LIST_LIMIT = 50;

router.get("/songs", validateQuery(ListSongsQuerySchema), async (req, res) => {
  const t0 = performance.now();

  const query = req.query as unknown as z.infer<typeof ListSongsQuerySchema>;
  const limit = query.limit ?? DEFAULT_LIST_LIMIT;
  const view = query.view ?? "active";
  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  const q = query.q?.trim() || undefined;

  const conditions = [eq(savedSongs.userId, req.userId)];
  conditions.push(eq(savedSongs.isDeleted, view === "trash"));

  if (query.starred === true) {
    conditions.push(eq(savedSongs.isStarred, true));
  }

  if (query.isIdea !== undefined) {
    conditions.push(eq(savedSongs.isIdea, query.isIdea));
  }

  if (query.folderId !== undefined) {
    if (query.folderId === "unfiled" || query.folderId === "null") {
      conditions.push(isNull(savedSongs.folderId));
    } else if (/^\d+$/.test(query.folderId)) {
      conditions.push(eq(savedSongs.folderId, Number(query.folderId)));
    } else {
      res.status(400).json({ error: "folderId must be a positive integer or 'unfiled'." });
      return;
    }
  }

  if (q) {
    // Postgres FTS via the generated `search_vector` column. plainto_tsquery
    // tolerates punctuation and short queries — websearch_to_tsquery would be
    // closer to a search-engine experience but is stricter about syntax.
    conditions.push(sql`saved_songs.search_vector @@ plainto_tsquery('english', ${q})`);
  }

  if (cursor) {
    // Keyset seek: rows strictly older than the cursor in (createdAt desc, id desc).
    const cursorDate = new Date(cursor.createdAt);
    if (Number.isNaN(cursorDate.getTime())) {
      res.status(400).json({ error: "Invalid cursor." });
      return;
    }
    conditions.push(
      or(
        lt(savedSongs.createdAt, cursorDate),
        and(eq(savedSongs.createdAt, cursorDate), lt(savedSongs.id, cursor.id))!,
      )!,
    );
  }

  const where = and(...conditions);

  // Run the page query and the total count concurrently. We fetch `limit + 1`
  // rows so we can tell whether there's a next page without an extra round-trip.
  const [rows, totalRows] = await Promise.all([
    db
      .select()
      .from(savedSongs)
      .where(where)
      .orderBy(desc(savedSongs.createdAt), desc(savedSongs.id))
      .limit(limit + 1),
    db.select({ cnt: count() }).from(savedSongs).where(where),
  ]);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const branchCounts = await fetchBranchCounts(pageRows.map((r) => r.id));
  const items = pageRows.map((r) => formatSongSummary(r, branchCounts.get(r.id)));

  let nextCursor: string | null = null;
  if (hasMore) {
    const last = pageRows[pageRows.length - 1]!;
    nextCursor = encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id });
  }

  const latencyMs = Math.round(performance.now() - t0);
  const layersHit: string[] = q ? ["fts"] : [];
  const totalCount = Number(totalRows[0]?.cnt ?? 0);

  // Fire-and-forget — telemetry must never block or fail the response.
  const searchEventId = await logSearchEvent({
    userId: req.userId,
    rawQuery: q ?? "",
    normalizedQuery: q ? normalizeQuery(q) : "",
    resultCount: totalCount,
    latencyMs,
    layersHit,
  });

  res.json({
    items,
    nextCursor,
    total: totalCount,
    _telemetry: { searchEventId: searchEventId.toString() },
  });
});

router.get("/songs/:id", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;
  const rows = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
    .limit(1);
  if (rows.length === 0) {
    res.status(404).json({ error: "Song not found" });
    return;
  }
  const branchCounts = await fetchBranchCounts([id]);
  res.json(formatSong(rows[0]!, branchCounts.get(id)));
});

router.post("/songs", validateBody(SaveSongBodySchema), async (req, res) => {
  const draftSessionId = req.body.draftSessionId as string | undefined;
  const generationRecordId = req.body.generationRecordId as number | null | undefined;
  const row = await db.transaction(async (tx) => {
    const [song] = await tx
      .insert(savedSongs)
      .values({
        userId: req.userId,
        songTitle: req.body.songTitle,
        lyrics: req.body.lyrics,
        keywordStyles: req.body.keywordStyles,
        styleDescription: req.body.styleDescription,
        notes: req.body.notes,
        excludeStyles: req.body.excludeStyles ?? "",
        folderId: req.body.folderId ?? null,
        sunoUrls: req.body.sunoUrls ?? [],
        isIdea: req.body.isIdea ?? false,
      })
      .returning();
    if (!song) return null;

    const [branch] = await tx
      .insert(songBranches)
      .values({ songId: song.id, name: "Main", isMain: true, snapshotCounter: 1 })
      .returning();
    let initialSnapshotId: number | null = null;
    if (branch) {
      const [snap] = await tx
        .insert(songSnapshots)
        .values({
          branchId: branch.id,
          sequenceNumber: 1,
          label: "Snapshot #1 — Initial version",
          lyrics: song.lyrics,
        })
        .returning({ id: songSnapshots.id });
      initialSnapshotId = snap?.id ?? null;
    }

    // Claim any draft generation_records produced for this session and link them.
    if (draftSessionId) {
      await tx
        .update(generationRecords)
        .set({ songId: song.id, branchId: branch?.id ?? null })
        .where(
          and(
            eq(generationRecords.userId, req.userId),
            eq(generationRecords.draftSessionId, draftSessionId),
            isNull(generationRecords.songId),
          ),
        );
    }

    // Link the explicit generationRecordId (if provided) to the initial snapshot.
    if (generationRecordId && initialSnapshotId) {
      await tx
        .update(generationRecords)
        .set({
          songId: song.id,
          branchId: branch?.id ?? null,
          snapshotId: initialSnapshotId,
        })
        .where(
          and(
            eq(generationRecords.id, generationRecordId),
            eq(generationRecords.userId, req.userId),
          ),
        );
    }

    return song;
  });

  if (!row) {
    res
      .status(500)
      .json({ error: "Song creation failed: database did not return the created record." });
    return;
  }
  res.status(201).json(formatSong(row, 1));
});

router.patch(
  "/songs/:id",
  validateParams(IdParamsSchema),
  validateBody(SaveSongBodySchema),
  async (req, res) => {
    const id = (req.params as unknown as { id: number }).id;
    const updateSet: {
      songTitle: string;
      lyrics: string;
      keywordStyles: string;
      styleDescription: string;
      notes: string;
      excludeStyles?: string;
      sunoUrls?: string[];
      isIdea?: boolean;
      lastIndexedAt: null;
    } = {
      songTitle: req.body.songTitle,
      lyrics: req.body.lyrics,
      keywordStyles: req.body.keywordStyles,
      styleDescription: req.body.styleDescription,
      notes: req.body.notes,
      // Reset so the background indexer picks this song up on the next pass.
      lastIndexedAt: null,
    };
    if (req.body.excludeStyles !== undefined) {
      updateSet.excludeStyles = req.body.excludeStyles;
    }
    if (req.body.sunoUrls !== undefined) {
      updateSet.sunoUrls = req.body.sunoUrls;
    }
    if (req.body.isIdea !== undefined) {
      updateSet.isIdea = req.body.isIdea;
    }
    const result = await db
      .update(savedSongs)
      .set(updateSet)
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
  const existing = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
    .limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: "Song not found" });
    return;
  }
  const song = existing[0]!;

  // Capture the folder name now, before the song loses its folderId reference.
  // The folder may still exist (individual delete) or may have already been
  // removed (bulk folder delete calls this path indirectly), so we tolerate
  // a missing row gracefully.
  let originalFolderName: string | null = null;
  if (song.folderId != null) {
    const folderRows = await db
      .select({ name: folders.name })
      .from(folders)
      .where(eq(folders.id, song.folderId))
      .limit(1);
    originalFolderName = folderRows[0]?.name ?? null;
  }

  await db
    .update(savedSongs)
    .set({
      isDeleted: true,
      deletedAt: new Date(),
      originalFolderId: song.folderId,
      originalFolderName,
    })
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)));
  res.status(204).send();
});

router.post("/songs/:id/duplicate", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;
  const existing = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
    .limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: "Song not found" });
    return;
  }
  const orig = existing[0]!;

  const result = await db.transaction(async (tx) => {
    // Insert the duplicate song record.
    const [row] = await tx
      .insert(savedSongs)
      .values({
        userId: req.userId,
        songTitle: orig.songTitle + " (copy)",
        lyrics: orig.lyrics,
        keywordStyles: orig.keywordStyles,
        styleDescription: orig.styleDescription,
        notes: orig.notes,
        excludeStyles: orig.excludeStyles,
        folderId: orig.folderId,
        explainer: orig.explainer ?? null,
        explainerGeneratedAt: orig.explainerGeneratedAt,
        sunoUrls: orig.sunoUrls ?? [],
        isIdea: orig.isIdea,
      })
      .returning();
    if (!row) return null;

    // Copy all branches from the original song.
    const origBranches = await tx.select().from(songBranches).where(eq(songBranches.songId, id));

    for (const origBranch of origBranches) {
      const [newBranch] = await tx
        .insert(songBranches)
        .values({
          songId: row.id,
          name: origBranch.name,
          isMain: origBranch.isMain,
          snapshotCounter: origBranch.snapshotCounter,
        })
        .returning();
      if (!newBranch) continue;

      // Copy every snapshot within this branch.
      const snapshots = await tx
        .select()
        .from(songSnapshots)
        .where(eq(songSnapshots.branchId, origBranch.id));

      for (const snap of snapshots) {
        await tx.insert(songSnapshots).values({
          branchId: newBranch.id,
          sequenceNumber: snap.sequenceNumber,
          label: snap.label,
          lyrics: snap.lyrics,
        });
      }
    }

    return { song: row, branchCount: origBranches.length };
  });

  if (!result) {
    res
      .status(500)
      .json({ error: "Song duplication failed: database did not return the created record." });
    return;
  }
  res.status(201).json(formatSong(result.song, result.branchCount));
});

router.patch(
  "/songs/:id/move",
  validateParams(IdParamsSchema),
  validateBody(z.object({ folderId: z.number().int().positive().nullable() })),
  async (req, res) => {
    const id = (req.params as unknown as { id: number }).id;
    const result = await db
      .update(savedSongs)
      .set({ folderId: req.body.folderId })
      .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
      .returning();
    if (result.length === 0) {
      res.status(404).json({ error: "Song not found" });
      return;
    }
    res.json(formatSong(result[0]!));
  },
);

router.patch("/songs/:id/star", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;
  const existing = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
    .limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: "Song not found" });
    return;
  }
  const result = await db
    .update(savedSongs)
    .set({ isStarred: !existing[0]!.isStarred })
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
    .returning();
  res.json(formatSong(result[0]!));
});

router.patch("/songs/:id/touch", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;
  const result = await db
    .update(savedSongs)
    .set({ lastOpenedAt: new Date() })
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
    .returning();
  if (result.length === 0) {
    res.status(404).json({ error: "Song not found" });
    return;
  }
  res.json(formatSong(result[0]!));
});

router.get("/songs/:id/export", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;
  const format = (req.query.format as string) === "txt" ? "txt" : "md";
  const existing = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
    .limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: "Song not found" });
    return;
  }
  const song = existing[0]!;
  const safeName = (song.songTitle.split("\n")[0] || "untitled")
    .replace(/[/\\?%*:|"<>]/g, "-")
    .slice(0, 80);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}.${format}"`);
  res.send(songToText(song, format));
});

const ExportZipBodySchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(200),
  format: z.enum(["txt", "md"]).default("txt"),
});

router.post("/songs/export-zip", validateBody(ExportZipBodySchema), async (req, res) => {
  const { ids, format } = req.body as { ids: number[]; format: "txt" | "md" };

  const rows = await db
    .select()
    .from(savedSongs)
    .where(
      and(
        eq(savedSongs.userId, req.userId),
        inArray(savedSongs.id, ids),
        eq(savedSongs.isDeleted, false),
      ),
    );

  if (rows.length === 0) {
    res.status(404).json({ error: "No songs found" });
    return;
  }

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="songs.zip"`);

  const archive = archiver("zip", { zlib: { level: 9 } });

  archive.on("error", (err) => {
    if (!res.headersSent) {
      res.status(500).json({ error: "Archive error: " + err.message });
    }
  });

  archive.pipe(res);

  const usedNames = new Map<string, number>();
  for (const song of rows) {
    const base = (song.songTitle.split("\n")[0] || "untitled")
      .replace(/[/\\?%*:|"<>]/g, "-")
      .slice(0, 80);
    const count = usedNames.get(base) ?? 0;
    usedNames.set(base, count + 1);
    const safeName = count > 0 ? `${base} (${count})` : base;
    archive.append(songToText(song, format), { name: `${safeName}.${format}` });
  }

  await archive.finalize();
});

export default router;
