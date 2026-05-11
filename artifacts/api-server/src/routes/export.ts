/**
 * Account export routes.
 *
 * Endpoints:
 *   POST /export/data/manifest          — compute "My Data" parts list
 *   GET  /export/data/part/:partId      — stream a ZIP for one data part
 *   POST /export/cover-art/manifest     — compute cover-art parts list
 *   GET  /export/cover-art/part/:partId — stream a ZIP for one cover-art batch
 *
 * All four endpoints require auth.  BYOK key material is never included in
 * any export.
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, isNull, asc } from "drizzle-orm";
import archiver from "archiver";
import { db } from "@workspace/db";
import {
  savedSongs,
  folders,
  userSettings,
  subscriptions,
  byokKeys,
  coverArtAssets,
} from "@workspace/db";
import { requireAuth } from "../middleware/requireAuth";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";

const router: IRouter = Router();
router.use(requireAuth);

const objectStorage = new ObjectStorageService();

const COVER_ART_BATCH_SIZE = 50;

function sanitizeFilename(name: string): string {
  return name.replace(/[/\\?%*:|"<>]/g, "_").trim() || "untitled";
}

/* ------------------------------------------------------------------ */
/* POST /export/data/manifest                                           */
/* ------------------------------------------------------------------ */

router.post("/export/data/manifest", async (req: Request, res: Response) => {
  const userId = req.userId!;

  const songRows = await db
    .select({ id: savedSongs.id, isIdea: savedSongs.isIdea })
    .from(savedSongs)
    .where(and(eq(savedSongs.userId, userId), eq(savedSongs.isDeleted, false)));

  const songCount = songRows.filter((s) => !s.isIdea).length;
  const ideaCount = songRows.filter((s) => s.isIdea).length;

  const parts = [
    {
      id: "songs",
      label: `Songs & Ideas`,
      description: `${songCount} song${songCount !== 1 ? "s" : ""} and ${ideaCount} idea${ideaCount !== 1 ? "s" : ""} as text files, organized by folder.`,
    },
    {
      id: "history",
      label: "Settings & Account Summary",
      description:
        "Your preferences and a summary of your account. API keys are never included.",
    },
  ];

  res.json({ parts });
});

/* ------------------------------------------------------------------ */
/* GET /export/data/part/:partId                                        */
/* ------------------------------------------------------------------ */

router.get("/export/data/part/:partId", async (req: Request, res: Response) => {
  const userId = req.userId!;
  const partId = String(req.params.partId);

  if (partId !== "songs" && partId !== "history") {
    res.status(404).json({ error: "Unknown part." });
    return;
  }

  res.setHeader("Content-Type", "application/zip");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="lyric-loom-${partId}.zip"`,
  );

  const archive = archiver("zip", { zlib: { level: 6 } });
  archive.on("error", (err) => {
    req.log.error({ err }, "export/data archive error");
    res.end();
  });
  archive.pipe(res);

  if (partId === "songs") {
    const [songRows, folderRows] = await Promise.all([
      db
        .select()
        .from(savedSongs)
        .where(and(eq(savedSongs.userId, userId), eq(savedSongs.isDeleted, false)))
        .orderBy(asc(savedSongs.folderId), asc(savedSongs.id)),
      db.select().from(folders).where(eq(folders.userId, userId)),
    ]);

    const folderMap = new Map<number, string>(folderRows.map((f) => [f.id, f.name]));

    for (const song of songRows) {
      const rawFolder =
        song.folderId != null ? (folderMap.get(song.folderId) ?? "Uncategorized") : "Uncategorized";
      const folderName = sanitizeFilename(rawFolder);
      const rawTitle = song.songTitle?.trim() || "untitled";
      const fileName = sanitizeFilename(rawTitle) + ".txt";

      const lines: string[] = [
        `Title: ${song.songTitle}`,
        `Type: ${song.isIdea ? "Idea" : "Song"}`,
        `Created: ${song.createdAt.toISOString()}`,
        `Starred: ${song.isStarred ? "Yes" : "No"}`,
        "",
      ];

      if (!song.isIdea) {
        if (song.keywordStyles) {
          lines.push(`Style Keywords: ${song.keywordStyles}`, "");
        }
        if (song.styleDescription) {
          lines.push(`Style Description: ${song.styleDescription}`, "");
        }
        if (song.excludeStyles) {
          lines.push(`Excluded Styles: ${song.excludeStyles}`, "");
        }
        if (song.notes) {
          lines.push(`Notes: ${song.notes}`, "");
        }
      }

      lines.push("--- Lyrics ---", "", song.lyrics ?? "");

      archive.append(lines.join("\n"), { name: `${folderName}/${fileName}` });
    }
  } else {
    // history: settings + account summary (no BYOK key values)
    const [settingsRows, subRows, byokRows] = await Promise.all([
      db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1),
      db.select({ tier: subscriptions.tier }).from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1),
      db.select({ provider: byokKeys.provider }).from(byokKeys).where(eq(byokKeys.userId, userId)),
    ]);

    const settings = settingsRows[0];
    const sub = subRows[0];

    const accountLines = [
      "=== Lyric Loom Account Summary ===",
      `Exported: ${new Date().toISOString()}`,
      "",
      `Plan Tier: ${sub?.tier ?? "free"}`,
      `BYOK Providers configured: ${byokRows.map((k) => k.provider).join(", ") || "none"}`,
      "",
      "Note: API key values are never included in exports for security.",
    ];
    archive.append(accountLines.join("\n"), { name: "account-summary.txt" });

    if (settings) {
      const settingsLines = [
        "=== User Settings ===",
        `Display Name: ${settings.displayName ?? ""}`,
        `Theme: ${settings.theme}`,
        `Color Accent: ${settings.colorAccent}`,
        `Font Size: ${settings.fontSize}`,
        `Compact Mode: ${settings.compactMode}`,
        `Default Tone: ${settings.defaultTone}`,
        `Default Genre: ${settings.defaultGenre}`,
        `Default Model: ${settings.defaultModel ?? ""}`,
        `Response Length: ${settings.responseLength}`,
        `Language: ${settings.language}`,
        `Emoji in Lyrics: ${settings.emojiInLyrics}`,
        `Genre Weighting: ${settings.genreWeighting}`,
        `Filter Clichés: ${settings.filterCliches}`,
        `Auto Save: ${settings.autoSave}`,
        `Show Word Count: ${settings.showWordCount}`,
        `Line Numbers: ${settings.lineNumbers}`,
        `Spellcheck: ${settings.spellcheck}`,
        `Reduce Motion: ${settings.reduceMotion}`,
        `High Contrast: ${settings.highContrast}`,
        `Dyslexia Font: ${settings.dyslexiaFont}`,
      ];
      archive.append(settingsLines.join("\n"), { name: "settings.txt" });
    }
  }

  await archive.finalize();
});

/* ------------------------------------------------------------------ */
/* POST /export/cover-art/manifest                                      */
/* ------------------------------------------------------------------ */

router.post("/export/cover-art/manifest", async (req: Request, res: Response) => {
  const userId = req.userId!;

  const assets = await db
    .select({ id: coverArtAssets.id })
    .from(coverArtAssets)
    .where(and(eq(coverArtAssets.userId, userId), isNull(coverArtAssets.deletedAt)))
    .orderBy(asc(coverArtAssets.id));

  const total = assets.length;

  if (total === 0) {
    res.json({ parts: [] });
    return;
  }

  const parts = [];
  for (let offset = 0; offset < total; offset += COVER_ART_BATCH_SIZE) {
    const end = Math.min(offset + COVER_ART_BATCH_SIZE, total);
    parts.push({
      id: `batch-${offset}`,
      label: `Cover Art ${offset + 1}–${end}`,
      description: `${end - offset} image${end - offset !== 1 ? "s" : ""} (of ${total} total).`,
    });
  }

  res.json({ parts });
});

/* ------------------------------------------------------------------ */
/* GET /export/cover-art/part/:partId                                   */
/* ------------------------------------------------------------------ */

router.get("/export/cover-art/part/:partId", async (req: Request, res: Response) => {
  const userId = req.userId!;
  const partId = String(req.params.partId);

  const match = /^batch-(\d+)$/.exec(partId);
  if (!match) {
    res.status(400).json({ error: "Invalid part id. Expected batch-{offset}." });
    return;
  }
  const offset = parseInt(match[1]!, 10);

  const allAssets = await db
    .select({
      id: coverArtAssets.id,
      storageKey: coverArtAssets.storageKey,
      mimeType: coverArtAssets.mimeType,
      prompt: coverArtAssets.prompt,
      createdAt: coverArtAssets.createdAt,
    })
    .from(coverArtAssets)
    .where(and(eq(coverArtAssets.userId, userId), isNull(coverArtAssets.deletedAt)))
    .orderBy(asc(coverArtAssets.id));

  const assets = allAssets.slice(offset, offset + COVER_ART_BATCH_SIZE);

  if (assets.length === 0) {
    res.status(404).json({ error: "No assets found for this batch." });
    return;
  }

  res.setHeader("Content-Type", "application/zip");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="lyric-loom-cover-art-${partId}.zip"`,
  );

  const archive = archiver("zip", { zlib: { level: 1 } });
  archive.on("error", (err) => {
    req.log.error({ err }, "export/cover-art archive error");
    res.end();
  });
  archive.pipe(res);

  const missingFiles: string[] = [];

  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i]!;
    const ext =
      asset.mimeType === "image/jpeg"
        ? "jpg"
        : asset.mimeType === "image/webp"
          ? "webp"
          : "png";
    const fileName = `cover-art-${offset + i + 1}.${ext}`;

    try {
      const file = await objectStorage.getObjectEntityFile(asset.storageKey);
      const stream = file.createReadStream();
      archive.append(stream, { name: fileName });
    } catch (err) {
      if (err instanceof ObjectNotFoundError) {
        missingFiles.push(fileName);
        req.log.warn(
          { storageKey: asset.storageKey },
          "cover-art export: object not found in storage, skipping",
        );
      } else {
        req.log.error({ err }, "cover-art export: unexpected error reading object");
        missingFiles.push(fileName);
      }
    }
  }

  if (missingFiles.length > 0) {
    archive.append(`Missing images:\n${missingFiles.join("\n")}`, {
      name: "missing-images.txt",
    });
  }

  const indexLines = [
    "=== Cover Art Export Index ===",
    `Exported: ${new Date().toISOString()}`,
    `Batch: images ${offset + 1}–${offset + assets.length}`,
    "",
    ...assets.map((a, i) => {
      const ext =
        a.mimeType === "image/jpeg" ? "jpg" : a.mimeType === "image/webp" ? "webp" : "png";
      const fileName = `cover-art-${offset + i + 1}.${ext}`;
      const promptNote = a.prompt ? `\n  Prompt: ${a.prompt}` : "";
      return `${fileName}  (created: ${a.createdAt.toISOString()})${promptNote}`;
    }),
  ];
  archive.append(indexLines.join("\n"), { name: "index.txt" });

  await archive.finalize();
});

export default router;
