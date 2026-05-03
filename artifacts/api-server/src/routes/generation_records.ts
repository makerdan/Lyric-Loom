import { Router } from "express";
import { db } from "@workspace/db";
import { generationRecords, savedSongs, songBranches, songSnapshots } from "@workspace/db";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { validateParams } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";

const router = Router();
router.use(requireAuth);

const IdParams = z.object({
  id: z.string().regex(/^\d+$/).transform(Number),
});
const SnapshotIdParams = z.object({
  snapshotId: z.string().regex(/^\d+$/).transform(Number),
});
const SongIdParams = z.object({
  songId: z.string().regex(/^\d+$/).transform(Number),
});

function formatRecord(r: typeof generationRecords.$inferSelect) {
  return {
    id: r.id,
    draftSessionId: r.draftSessionId,
    songId: r.songId,
    branchId: r.branchId,
    snapshotId: r.snapshotId,
    parentRecordId: r.parentRecordId,
    prompt: r.prompt,
    model: r.model,
    settings: r.settings,
    retrievedTerms: r.retrievedTerms,
    response: r.response,
    createdAt: r.createdAt.toISOString(),
  };
}

router.get("/generation-records/:id", validateParams(IdParams), async (req, res) => {
  const { id } = req.params as unknown as { id: number };
  const [rec] = await db
    .select()
    .from(generationRecords)
    .where(and(eq(generationRecords.id, id), eq(generationRecords.userId, req.userId)))
    .limit(1);
  if (!rec) {
    res.status(404).json({ error: "Generation record not found" });
    return;
  }
  res.json(formatRecord(rec));
});

router.get(
  "/snapshots/:snapshotId/generation-record",
  validateParams(SnapshotIdParams),
  async (req, res) => {
    const { snapshotId } = req.params as unknown as { snapshotId: number };

    // Verify ownership through the snapshot -> branch -> song chain.
    const [row] = await db
      .select({ snapId: songSnapshots.id, userId: savedSongs.userId })
      .from(songSnapshots)
      .innerJoin(songBranches, eq(songSnapshots.branchId, songBranches.id))
      .innerJoin(savedSongs, eq(songBranches.songId, savedSongs.id))
      .where(eq(songSnapshots.id, snapshotId))
      .limit(1);
    if (!row || row.userId !== req.userId) {
      res.status(404).json({ error: "Snapshot not found" });
      return;
    }

    const [rec] = await db
      .select()
      .from(generationRecords)
      .where(
        and(eq(generationRecords.snapshotId, snapshotId), eq(generationRecords.userId, req.userId)),
      )
      .limit(1);
    if (!rec) {
      res.json(null);
      return;
    }
    res.json(formatRecord(rec));
  },
);

router.get("/songs/:songId/lineage", validateParams(SongIdParams), async (req, res) => {
  const { songId } = req.params as unknown as { songId: number };

  const [song] = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.id, songId), eq(savedSongs.userId, req.userId)))
    .limit(1);
  if (!song) {
    res.status(404).json({ error: "Song not found" });
    return;
  }

  const [records, branches, snapshots] = await Promise.all([
    db
      .select()
      .from(generationRecords)
      .where(and(eq(generationRecords.songId, songId), eq(generationRecords.userId, req.userId)))
      .orderBy(asc(generationRecords.createdAt)),
    db.select().from(songBranches).where(eq(songBranches.songId, songId)),
    db
      .select({
        id: songSnapshots.id,
        branchId: songSnapshots.branchId,
        sequenceNumber: songSnapshots.sequenceNumber,
        label: songSnapshots.label,
        lyrics: songSnapshots.lyrics,
        createdAt: songSnapshots.createdAt,
      })
      .from(songSnapshots)
      .innerJoin(songBranches, eq(songSnapshots.branchId, songBranches.id))
      .where(eq(songBranches.songId, songId)),
  ]);

  // Infer a parent snapshot for non-main branches that don't have one
  // recorded explicitly (legacy rows). Heuristic: among all snapshots on
  // *other* branches that existed at or before this branch's createdAt,
  // pick the most recent one — i.e. the snapshot of the "then-active"
  // branch context at branch creation time. Deterministic tie-break: when
  // two snapshots share the exact createdAt, prefer the one on the Main
  // branch, then the lower snapshot id.
  const inferredParent = new Map<number, number | null>();
  for (const b of branches) {
    if (b.isMain || b.parentSnapshotId != null) continue;
    const branchTs = b.createdAt.getTime();
    let best: { id: number; ts: number; isMain: boolean } | null = null;
    for (const s of snapshots) {
      if (s.branchId === b.id) continue;
      const ts = s.createdAt.getTime();
      if (ts > branchTs) continue;
      const sBranch = branches.find((x) => x.id === s.branchId);
      const isMain = sBranch?.isMain ?? false;
      if (
        !best ||
        ts > best.ts ||
        (ts === best.ts && isMain && !best.isMain) ||
        (ts === best.ts && isMain === best.isMain && s.id < best.id)
      ) {
        best = { id: s.id, ts, isMain };
      }
    }
    inferredParent.set(b.id, best?.id ?? null);
  }

  // Resolve the snapshot whose lyrics match the song's current lyrics so
  // the client can highlight the "active" version. Prefer the most recent
  // matching snapshot, falling back to null when nothing matches.
  let currentSnapshotId: number | null = null;
  let bestTs = -Infinity;
  for (const s of snapshots) {
    if (s.lyrics === song.lyrics) {
      const ts = s.createdAt.getTime();
      if (ts > bestTs) {
        bestTs = ts;
        currentSnapshotId = s.id;
      }
    }
  }

  const nodes = [
    {
      kind: "song" as const,
      id: song.id,
      label: song.songTitle.split("\n")[0] || "Untitled",
      parentRecordId: null,
      branchId: null,
      snapshotId: null,
      recordId: null,
      createdAt: song.createdAt.toISOString(),
    },
    ...branches.map((b) => ({
      kind: "branch" as const,
      id: b.id,
      label: b.name,
      parentRecordId: null,
      branchId: b.id,
      snapshotId: null,
      recordId: null,
      parentSnapshotId: b.parentSnapshotId ?? inferredParent.get(b.id) ?? null,
      isMain: b.isMain,
      createdAt: b.createdAt.toISOString(),
    })),
    ...snapshots.map((s) => ({
      kind: "snapshot" as const,
      id: s.id,
      label: s.label,
      parentRecordId: null,
      branchId: s.branchId,
      snapshotId: s.id,
      recordId: null,
      sequenceNumber: s.sequenceNumber,
      createdAt: s.createdAt.toISOString(),
    })),
    ...records.map((r) => ({
      kind: "record" as const,
      id: r.id,
      label: r.prompt.slice(0, 60) || `Generation #${r.id}`,
      parentRecordId: r.parentRecordId,
      branchId: r.branchId,
      snapshotId: r.snapshotId,
      recordId: r.id,
      createdAt: r.createdAt.toISOString(),
    })),
  ];

  res.json({
    songId,
    currentSnapshotId,
    records: records.map(formatRecord),
    nodes,
  });
});

export default router;
