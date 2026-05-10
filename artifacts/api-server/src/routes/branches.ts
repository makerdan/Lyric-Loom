import { Router } from "express";
import { db } from "@workspace/db";
import { savedSongs, songBranches, songSnapshots, generationRecords } from "@workspace/db";
import { eq, and, desc, asc, count, sql, inArray } from "drizzle-orm";
import { z } from "zod";
import { validateBody, validateParams } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";

const router = Router();
router.use(requireAuth);

const MAX_SNAPSHOTS_PER_BRANCH = 20;

const SongIdParams = z.object({
  songId: z.string().regex(/^\d+$/).transform(Number),
});

const BranchIdParams = z.object({
  branchId: z.string().regex(/^\d+$/).transform(Number),
});

const SnapshotIdParams = z.object({
  snapshotId: z.string().regex(/^\d+$/).transform(Number),
});

const CreateSnapshotBody = z.object({
  branchId: z.number().int().positive(),
  label: z.string().max(120).optional(),
  lyrics: z.string(),
  generationRecordId: z.number().int().positive().nullable().optional(),
});

const CreateBranchBody = z.object({
  songId: z.number().int().positive(),
  name: z.string().min(1).max(80),
  fromBranchId: z.number().int().positive().optional(),
  lyrics: z.string(),
  parentRecordId: z.number().int().positive().nullable().optional(),
  parentSnapshotId: z.number().int().positive().nullable().optional(),
  currentBranchId: z.number().int().positive().nullable().optional(),
});

const SwitchBranchBody = z.object({
  branchId: z.number().int().positive(),
  currentLyrics: z.string(),
  currentBranchId: z.number().int().positive(),
  currentGenerationRecordId: z.number().int().positive().nullable().optional(),
});

const DeleteBranchParams = z.object({
  branchId: z.string().regex(/^\d+$/).transform(Number),
});

function formatBranch(b: typeof songBranches.$inferSelect, snapshotCount?: number) {
  return {
    id: b.id,
    songId: b.songId,
    name: b.name,
    isMain: b.isMain,
    snapshotCounter: b.snapshotCounter,
    snapshotCount: snapshotCount ?? 0,
    parentSnapshotId: b.parentSnapshotId ?? null,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

function formatSnapshot(
  s: typeof songSnapshots.$inferSelect,
  generationRecordId: number | null = null,
) {
  return {
    id: s.id,
    branchId: s.branchId,
    sequenceNumber: s.sequenceNumber,
    label: s.label,
    lyrics: s.lyrics,
    createdAt: s.createdAt.toISOString(),
    generationRecordId,
  };
}

async function assertSongOwnership(songId: number, userId: string): Promise<boolean> {
  const [song] = await db
    .select({ id: savedSongs.id })
    .from(savedSongs)
    .where(and(eq(savedSongs.id, songId), eq(savedSongs.userId, userId)));
  return !!song;
}

async function assertBranchOwnership(
  branchId: number,
  userId: string,
): Promise<typeof songBranches.$inferSelect | null> {
  const [branch] = await db
    .select()
    .from(songBranches)
    .where(eq(songBranches.id, branchId))
    .limit(1);
  if (!branch) return null;
  const owns = await assertSongOwnership(branch.songId, userId);
  if (!owns) return null;
  return branch;
}

async function incrementCounterAndSnapshot(
  branchId: number,
  lyrics: string,
  labelOrMaker: string | ((seq: number) => string),
): Promise<typeof songSnapshots.$inferSelect> {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(songBranches)
      .set({ snapshotCounter: sql`${songBranches.snapshotCounter} + 1`, updatedAt: new Date() })
      .where(eq(songBranches.id, branchId))
      .returning({ nextSeq: songBranches.snapshotCounter });
    if (!updated) throw new Error("Branch not found");

    const nextSeq = updated.nextSeq;
    // Build the label using the actual post-increment sequence number from DB
    const label = typeof labelOrMaker === "function" ? labelOrMaker(nextSeq) : labelOrMaker;

    const [snapshot] = await tx
      .insert(songSnapshots)
      .values({ branchId, sequenceNumber: nextSeq, label, lyrics })
      .returning();

    const allSnapshots = await tx
      .select({ id: songSnapshots.id })
      .from(songSnapshots)
      .where(eq(songSnapshots.branchId, branchId))
      .orderBy(asc(songSnapshots.sequenceNumber));

    if (allSnapshots.length > MAX_SNAPSHOTS_PER_BRANCH) {
      const toDelete = allSnapshots.slice(0, allSnapshots.length - MAX_SNAPSHOTS_PER_BRANCH);
      for (const s of toDelete) {
        await tx.delete(songSnapshots).where(eq(songSnapshots.id, s.id));
      }
    }

    return snapshot!;
  });
}

async function ensureMainBranch(
  songId: number,
): Promise<{ branch: typeof songBranches.$inferSelect; isNew: boolean }> {
  const [existing] = await db
    .select()
    .from(songBranches)
    .where(and(eq(songBranches.songId, songId), eq(songBranches.isMain, true)))
    .limit(1);
  if (existing) return { branch: existing, isNew: false };

  const [created] = await db
    .insert(songBranches)
    .values({ songId, name: "Main", isMain: true, snapshotCounter: 0 })
    .returning();
  return { branch: created!, isNew: true };
}

/* ---- GET /songs/:songId/branches ---- */
router.get("/songs/:songId/branches", validateParams(SongIdParams), async (req, res) => {
  const { songId } = req.params as unknown as { songId: number };
  const owns = await assertSongOwnership(songId, req.userId);
  if (!owns) {
    res.status(404).json({ error: "Song not found" });
    return;
  }

  const branches = await db
    .select()
    .from(songBranches)
    .where(eq(songBranches.songId, songId))
    .orderBy(asc(songBranches.createdAt));

  const counts = await Promise.all(
    branches.map(async (b) => {
      const [row] = await db
        .select({ cnt: count() })
        .from(songSnapshots)
        .where(eq(songSnapshots.branchId, b.id));
      return row?.cnt ?? 0;
    }),
  );

  res.json(branches.map((b, i) => formatBranch(b, Number(counts[i]))));
});

/* ---- POST /songs/:songId/branches/ensure-main ---- */
router.post(
  "/songs/:songId/branches/ensure-main",
  validateParams(SongIdParams),
  async (req, res) => {
    const { songId } = req.params as unknown as { songId: number };
    const [song] = await db
      .select({ id: savedSongs.id, userId: savedSongs.userId, lyrics: savedSongs.lyrics })
      .from(savedSongs)
      .where(eq(savedSongs.id, songId))
      .limit(1);
    if (!song || song.userId !== req.userId) {
      res.status(404).json({ error: "Song not found" });
      return;
    }

    const { branch: initialBranch, isNew } = await ensureMainBranch(songId);

    if (isNew) {
      await incrementCounterAndSnapshot(
        initialBranch.id,
        song.lyrics,
        "Snapshot #1 — Initial version",
      );
    }

    const [[freshBranch], [row]] = await Promise.all([
      db.select().from(songBranches).where(eq(songBranches.id, initialBranch.id)).limit(1),
      db
        .select({ cnt: count() })
        .from(songSnapshots)
        .where(eq(songSnapshots.branchId, initialBranch.id)),
    ]);

    res.json(formatBranch(freshBranch!, Number(row?.cnt ?? 0)));
  },
);

/* ---- GET /branches/:branchId/snapshots ---- */
router.get("/branches/:branchId/snapshots", validateParams(BranchIdParams), async (req, res) => {
  const { branchId } = req.params as unknown as { branchId: number };
  const branch = await assertBranchOwnership(branchId, req.userId);
  if (!branch) {
    res.status(404).json({ error: "Branch not found" });
    return;
  }

  const snapshots = await db
    .select()
    .from(songSnapshots)
    .where(eq(songSnapshots.branchId, branchId))
    .orderBy(desc(songSnapshots.sequenceNumber))
    .limit(8);

  const snapIds = snapshots.map((s) => s.id);
  const recIds = new Map<number, number>();
  if (snapIds.length > 0) {
    const recs = await db
      .select({ id: generationRecords.id, snapshotId: generationRecords.snapshotId })
      .from(generationRecords)
      .where(inArray(generationRecords.snapshotId, snapIds));
    for (const r of recs) {
      if (r.snapshotId != null) recIds.set(r.snapshotId, r.id);
    }
  }

  res.json(snapshots.map((s) => formatSnapshot(s, recIds.get(s.id) ?? null)));
});

/* ---- POST /branches/:branchId/snapshots ---- */
router.post(
  "/branches/:branchId/snapshots",
  validateParams(BranchIdParams),
  validateBody(CreateSnapshotBody.omit({ branchId: true })),
  async (req, res) => {
    const { branchId } = req.params as unknown as { branchId: number };
    const { label, lyrics, generationRecordId } = req.body as {
      label?: string;
      lyrics: string;
      generationRecordId?: number | null;
    };
    const branch = await assertBranchOwnership(branchId, req.userId);
    if (!branch) {
      res.status(404).json({ error: "Branch not found" });
      return;
    }

    const suffix = label ?? "Manual save point";
    const snapshot = await incrementCounterAndSnapshot(
      branchId,
      lyrics,
      (n) => `Snapshot #${n} — ${suffix}`,
    );

    if (generationRecordId) {
      await db
        .update(generationRecords)
        .set({
          snapshotId: snapshot.id,
          branchId,
          songId: branch.songId,
        })
        .where(
          and(
            eq(generationRecords.id, generationRecordId),
            eq(generationRecords.userId, req.userId),
            sql`(${generationRecords.songId} IS NULL OR ${generationRecords.songId} = ${branch.songId})`,
          ),
        );
    }

    res.status(201).json(formatSnapshot(snapshot));
  },
);

/* ---- POST /songs/:songId/branches ---- */
router.post(
  "/songs/:songId/branches",
  validateParams(SongIdParams),
  validateBody(CreateBranchBody.omit({ songId: true })),
  async (req, res) => {
    const { songId } = req.params as unknown as { songId: number };
    const { name, lyrics, parentRecordId, parentSnapshotId, currentBranchId } = req.body as {
      name: string;
      lyrics: string;
      parentRecordId?: number | null;
      parentSnapshotId?: number | null;
      currentBranchId?: number | null;
    };
    const owns = await assertSongOwnership(songId, req.userId);
    if (!owns) {
      res.status(404).json({ error: "Song not found" });
      return;
    }

    // Resolve the explicit parent snapshot the new branch should fork from.
    // 1. Use the explicit parentSnapshotId from the body, validating it
    //    belongs to a branch on this same song (and therefore owned by this
    //    user, since we already checked song ownership above).
    // 2. Otherwise fall back to the snapshot linked to parentRecordId (if any).
    // 3. Otherwise fall back to the latest snapshot on currentBranchId.
    let resolvedParentSnapshotId: number | null = null;
    if (parentSnapshotId != null) {
      const [snapRow] = await db
        .select({
          snapId: songSnapshots.id,
          branchSongId: songBranches.songId,
        })
        .from(songSnapshots)
        .innerJoin(songBranches, eq(songSnapshots.branchId, songBranches.id))
        .where(eq(songSnapshots.id, parentSnapshotId))
        .limit(1);
      if (!snapRow || snapRow.branchSongId !== songId) {
        res.status(400).json({ error: "parentSnapshotId does not belong to this song" });
        return;
      }
      resolvedParentSnapshotId = snapRow.snapId;
    } else if (parentRecordId != null) {
      const [recRow] = await db
        .select({ snapshotId: generationRecords.snapshotId })
        .from(generationRecords)
        .where(
          and(eq(generationRecords.id, parentRecordId), eq(generationRecords.userId, req.userId)),
        )
        .limit(1);
      if (recRow?.snapshotId != null) {
        // Confirm it belongs to this song before recording it.
        const [snapRow] = await db
          .select({ branchSongId: songBranches.songId })
          .from(songSnapshots)
          .innerJoin(songBranches, eq(songSnapshots.branchId, songBranches.id))
          .where(eq(songSnapshots.id, recRow.snapshotId))
          .limit(1);
        if (snapRow?.branchSongId === songId) {
          resolvedParentSnapshotId = recRow.snapshotId;
        }
      }
    }
    if (resolvedParentSnapshotId == null && currentBranchId != null) {
      const currentBranch = await assertBranchOwnership(currentBranchId, req.userId);
      if (currentBranch && currentBranch.songId === songId) {
        const [latest] = await db
          .select({ id: songSnapshots.id })
          .from(songSnapshots)
          .where(eq(songSnapshots.branchId, currentBranchId))
          .orderBy(desc(songSnapshots.sequenceNumber))
          .limit(1);
        if (latest) resolvedParentSnapshotId = latest.id;
      }
    }

    const [newBranch] = await db.transaction(async (tx) => {
      const [{ cnt }] = await tx
        .select({ cnt: count() })
        .from(songBranches)
        .where(eq(songBranches.songId, songId));
      const branchNumber = Number(cnt) + 1;
      const displayName = `Branch #${branchNumber} — ${name}`;
      return tx
        .insert(songBranches)
        .values({
          songId,
          name: displayName,
          isMain: false,
          snapshotCounter: 0,
          parentSnapshotId: resolvedParentSnapshotId,
        })
        .returning();
    });

    const snapshot = await incrementCounterAndSnapshot(
      newBranch!.id,
      lyrics,
      `Snapshot #1 — Initial version`,
    );

    let linkedRecordId: number | null = null;
    if (parentRecordId) {
      const updated = await db
        .update(generationRecords)
        .set({
          snapshotId: snapshot.id,
          branchId: newBranch!.id,
          songId,
        })
        .where(
          and(
            eq(generationRecords.id, parentRecordId),
            eq(generationRecords.userId, req.userId),
            sql`(${generationRecords.songId} IS NULL OR ${generationRecords.songId} = ${songId})`,
          ),
        )
        .returning({ id: generationRecords.id });
      if (updated.length > 0) linkedRecordId = parentRecordId;
    }

    const [row] = await db
      .select({ cnt: count() })
      .from(songSnapshots)
      .where(eq(songSnapshots.branchId, newBranch!.id));

    res.status(201).json({
      branch: formatBranch(newBranch!, Number(row?.cnt ?? 0)),
      snapshot: formatSnapshot(snapshot, linkedRecordId),
    });
  },
);

/* ---- POST /branches/switch ---- */
router.post("/branches/switch", validateBody(SwitchBranchBody), async (req, res) => {
  const { branchId, currentLyrics, currentBranchId, currentGenerationRecordId } = req.body as {
    branchId: number;
    currentLyrics: string;
    currentBranchId: number;
    currentGenerationRecordId?: number | null;
  };

  const currentBranch = await assertBranchOwnership(currentBranchId, req.userId);
  if (!currentBranch) {
    res.status(404).json({ error: "Current branch not found" });
    return;
  }

  const targetBranch = await assertBranchOwnership(branchId, req.userId);
  if (!targetBranch) {
    res.status(404).json({ error: "Target branch not found" });
    return;
  }

  if (currentBranch.songId !== targetBranch.songId) {
    res.status(400).json({ error: "Branches belong to different songs" });
    return;
  }

  if (currentBranchId !== branchId) {
    const cleanName = targetBranch.name.replace(/^Branch #\d+ — /, "");
    const autoSnap = await incrementCounterAndSnapshot(
      currentBranchId,
      currentLyrics,
      (n) => `Snapshot #${n} — Before switching to ${cleanName}`,
    );
    if (currentGenerationRecordId) {
      await db
        .update(generationRecords)
        .set({
          snapshotId: autoSnap.id,
          branchId: currentBranchId,
          songId: currentBranch.songId,
        })
        .where(
          and(
            eq(generationRecords.id, currentGenerationRecordId),
            eq(generationRecords.userId, req.userId),
            sql`(${generationRecords.songId} IS NULL OR ${generationRecords.songId} = ${currentBranch.songId})`,
          ),
        );
    }
  }

  const latestSnapshot = await db
    .select()
    .from(songSnapshots)
    .where(eq(songSnapshots.branchId, branchId))
    .orderBy(desc(songSnapshots.sequenceNumber))
    .limit(1);

  res.json({
    branch: formatBranch(targetBranch),
    latestLyrics: latestSnapshot[0]?.lyrics ?? currentLyrics,
    latestSnapshotId: latestSnapshot[0]?.id ?? null,
  });
});

/* ---- POST /snapshots/:snapshotId/restore ---- */
router.post(
  "/snapshots/:snapshotId/restore",
  validateParams(SnapshotIdParams),
  async (req, res) => {
    const { snapshotId } = req.params as unknown as { snapshotId: number };
    const [snapshot] = await db
      .select()
      .from(songSnapshots)
      .where(eq(songSnapshots.id, snapshotId))
      .limit(1);
    if (!snapshot) {
      res.status(404).json({ error: "Snapshot not found" });
      return;
    }
    const branch = await assertBranchOwnership(snapshot.branchId, req.userId);
    if (!branch) {
      res.status(404).json({ error: "Snapshot not found" });
      return;
    }
    res.json({ lyrics: snapshot.lyrics, snapshot: formatSnapshot(snapshot) });
  },
);

const MergeIntoParams = z.object({
  id: z.string().regex(/^\d+$/).transform(Number),
  targetId: z.string().regex(/^\d+$/).transform(Number),
});

/* ---- POST /songs/:id/merge-into/:targetId ---- */
router.post(
  "/songs/:id/merge-into/:targetId",
  validateParams(MergeIntoParams),
  async (req, res) => {
    const { id: sourceId, targetId } = req.params as unknown as {
      id: number;
      targetId: number;
    };

    if (sourceId === targetId) {
      res.status(400).json({ error: "Source and target must be different songs" });
      return;
    }

    const [sourceSong] = await db
      .select()
      .from(savedSongs)
      .where(and(eq(savedSongs.id, sourceId), eq(savedSongs.userId, req.userId)))
      .limit(1);
    if (!sourceSong) {
      res.status(404).json({ error: "Source song not found" });
      return;
    }

    const ownsTarget = await assertSongOwnership(targetId, req.userId);
    if (!ownsTarget) {
      res.status(404).json({ error: "Target song not found" });
      return;
    }

    const sourceTitleLine = sourceSong.songTitle.split("\n")[0]?.trim() || "Untitled";

    await db.transaction(async (tx) => {
      // Read ALL source branches and their snapshots inside the transaction so
      // the read-then-delete is atomic: no concurrent writes can sneak in.
      const sourceBranches = await tx
        .select()
        .from(songBranches)
        .where(eq(songBranches.songId, sourceId))
        .orderBy(asc(songBranches.createdAt));

      const sourceBranchSnapshots = await Promise.all(
        sourceBranches.map((b) =>
          tx
            .select()
            .from(songSnapshots)
            .where(eq(songSnapshots.branchId, b.id))
            .orderBy(asc(songSnapshots.sequenceNumber)),
        ),
      );

      // Find the tip of the target main branch to anchor lineage of imported branches.
      const [targetMainBranch] = await tx
        .select()
        .from(songBranches)
        .where(and(eq(songBranches.songId, targetId), eq(songBranches.isMain, true)))
        .limit(1);

      const [targetTip] = targetMainBranch
        ? await tx
            .select({ id: songSnapshots.id })
            .from(songSnapshots)
            .where(eq(songSnapshots.branchId, targetMainBranch.id))
            .orderBy(desc(songSnapshots.sequenceNumber))
            .limit(1)
        : [null];

      // Get starting branch counter for the target so new branch numbers don't collide.
      const [{ cnt: targetBranchCount }] = await tx
        .select({ cnt: count() })
        .from(songBranches)
        .where(eq(songBranches.songId, targetId));
      let nextBranchNumber = Number(targetBranchCount) + 1;

      for (let bi = 0; bi < sourceBranches.length; bi++) {
        const srcBranch = sourceBranches[bi]!;
        const srcSnaps = sourceBranchSnapshots[bi] ?? [];

        const importedBranchName = srcBranch.isMain
          ? `Branch #${nextBranchNumber} — Merged from "${sourceTitleLine}" (main)`
          : `Branch #${nextBranchNumber} — Merged from "${sourceTitleLine}" / ${srcBranch.name}`;

        const [newBranch] = await tx
          .insert(songBranches)
          .values({
            songId: targetId,
            name: importedBranchName,
            isMain: false,
            snapshotCounter: 0,
            parentSnapshotId: targetTip?.id ?? null,
          })
          .returning();

        const snapshotsToInsert =
          srcSnaps.length > 0
            ? srcSnaps
            : [
                {
                  label: `Snapshot #1 — Merged from "${sourceTitleLine}"`,
                  lyrics: sourceSong.lyrics,
                },
              ];

        for (let si = 0; si < snapshotsToInsert.length; si++) {
          const s = snapshotsToInsert[si]!;
          const seq = si + 1;
          await tx
            .update(songBranches)
            .set({ snapshotCounter: seq })
            .where(eq(songBranches.id, newBranch!.id));
          await tx.insert(songSnapshots).values({
            branchId: newBranch!.id,
            sequenceNumber: seq,
            label: s.label,
            lyrics: s.lyrics,
          });
        }

        nextBranchNumber++;
      }

      // If source had no branches at all, create a single branch from the song's lyrics
      if (sourceBranches.length === 0) {
        const [newBranch] = await tx
          .insert(songBranches)
          .values({
            songId: targetId,
            name: `Branch #${nextBranchNumber} — Merged from "${sourceTitleLine}"`,
            isMain: false,
            snapshotCounter: 0,
            parentSnapshotId: targetTip?.id ?? null,
          })
          .returning();
        await tx
          .update(songBranches)
          .set({ snapshotCounter: 1 })
          .where(eq(songBranches.id, newBranch!.id));
        await tx.insert(songSnapshots).values({
          branchId: newBranch!.id,
          sequenceNumber: 1,
          label: `Snapshot #1 — Merged from "${sourceTitleLine}"`,
          lyrics: sourceSong.lyrics,
        });
      }

      // Delete source song — cascades to its branches and snapshots
      await tx.delete(savedSongs).where(eq(savedSongs.id, sourceId));
    });

    res.json({ targetSongId: targetId });
  },
);

/* ---- DELETE /branches/:branchId ---- */
router.delete("/branches/:branchId", validateParams(DeleteBranchParams), async (req, res) => {
  const { branchId } = req.params as unknown as { branchId: number };
  const branch = await assertBranchOwnership(branchId, req.userId);
  if (!branch) {
    res.status(404).json({ error: "Branch not found" });
    return;
  }
  if (branch.isMain) {
    res.status(400).json({ error: "Cannot delete the Main branch" });
    return;
  }
  await db.delete(songBranches).where(eq(songBranches.id, branchId));
  res.status(204).end();
});

export default router;
