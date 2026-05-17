/**
 * Stage-6 Query Router — /api/search endpoint
 *
 * POST /api/search
 *   Body: { query?: string; seedSongId?: number }
 *   Returns: { items: SavedSongSummary[]; total: number; _telemetry: {...} }
 *
 * POST /api/search/click
 *   Body: { searchEventId: string; songId: number; action: ...; position?: number }
 *
 * Pipeline (normal search):
 *   normalize → resolve tags → classify → parallel layer execution → merge →
 *   zero-result fallback → fetch summaries → telemetry log → respond
 *
 * Pipeline (more_like_this):
 *   validate seed ownership → structured + vector → merge →
 *   fetch summaries → telemetry log → respond
 *
 * Graceful degradation: if the vector layer is unavailable (pgvector not
 * installed) the FTS + tag layers continue to work normally.
 */

import { Router } from "express";
import { z } from "zod";
import { validateBody } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { logSearchClick, logSearchEvent } from "../search/telemetry";
import { normalizeQuery } from "../search/normalize";
import { classify, computeResidual } from "../search/classify";
import { runStructuredLayer } from "../search/layers/structured";
import { runFtsLayer } from "../search/layers/fts";
import { runTagLayer } from "../search/layers/tag";
import { runVectorLayer, type VectorRow } from "../search/layers/vector";
import { merge } from "../search/merge";
import { pool } from "@workspace/db";
import { buildSnippet, type SavedSongSummary } from "./songs";
import { extractTagsFromQuery } from "../vocabulary/resolve";
import { logger } from "../lib/logger";

// ── Song fetch helper ─────────────────────────────────────────────────────────
// Uses pool.query with explicit safe columns so we never reference vector/hash
// columns that may not exist in older DB schema versions.
const SONG_SUMMARY_COLS = `
  id, user_id, song_title, lyrics, keyword_styles, style_description,
  notes, exclude_styles, created_at, folder_id, is_starred,
  last_opened_at, is_deleted, deleted_at, original_folder_id, original_folder_name,
  explainer_generated_at, suno_urls, is_idea
`;

type SongSummaryRow = {
  id: number;
  user_id: string;
  song_title: string;
  lyrics: string | null;
  keyword_styles: string;
  style_description: string;
  notes: string;
  exclude_styles: string;
  created_at: Date;
  folder_id: number | null;
  is_starred: boolean;
  last_opened_at: Date | null;
  is_deleted: boolean;
  deleted_at: Date | null;
  original_folder_id: number | null;
  original_folder_name: string | null;
  explainer_generated_at: Date | null;
  suno_urls: string[] | null;
  is_idea: boolean;
};

/** Build a SavedSongSummary directly from a DB row — no schema cast needed. */
function rowToSummary(r: SongSummaryRow): SavedSongSummary {
  return {
    id: r.id,
    songTitle: r.song_title,
    snippet: buildSnippet(r.lyrics ?? ""),
    keywordStyles: r.keyword_styles,
    styleDescription: r.style_description,
    notes: r.notes,
    excludeStyles: r.exclude_styles,
    createdAt: r.created_at.toISOString(),
    folderId: r.folder_id,
    isStarred: r.is_starred,
    lastOpenedAt: r.last_opened_at?.toISOString() ?? null,
    isDeleted: r.is_deleted,
    deletedAt: r.deleted_at?.toISOString() ?? null,
    originalFolderId: r.original_folder_id,
    originalFolderName: r.original_folder_name ?? null,
    branchCount: 0,
    explainerGeneratedAt: r.explainer_generated_at?.toISOString() ?? null,
    sunoUrls: r.suno_urls ?? [],
    isIdea: r.is_idea,
  };
}

async function fetchSongSummaries(
  userId: string,
  songIds: number[],
): Promise<Map<number, SavedSongSummary>> {
  if (songIds.length === 0) return new Map();
  const res = await pool.query<SongSummaryRow>(
    `SELECT ${SONG_SUMMARY_COLS}
       FROM saved_songs
      WHERE user_id = $1
        AND id = ANY($2::int[])`,
    [userId, songIds],
  );
  return new Map(res.rows.map((r) => [r.id, rowToSummary(r)]));
}

const router = Router();
router.use(requireAuth);

// ── pgvector availability probe ──────────────────────────────────────────────
// Resolved lazily on first use; cached for the life of the process.
let _pgvectorAvail: Promise<boolean> | null = null;

function pgvectorAvailable(): Promise<boolean> {
  if (_pgvectorAvail) return _pgvectorAvail;
  _pgvectorAvail = pool
    .query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
          WHERE table_name  = 'saved_songs'
            AND column_name = 'lyric_embedding'
       ) AS exists`,
    )
    .then((r) => r.rows[0]?.exists === true)
    .catch(() => false);
  return _pgvectorAvail;
}

// ── Schema ───────────────────────────────────────────────────────────────────

const SearchBodySchema = z.object({
  query: z.string().max(500).optional().default(""),
  seedSongId: z.number().int().positive().optional(),
});

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Parse a "[f1,f2,...]" PG vector string into a number array. */
function parseVectorString(s: string | null | undefined): number[] {
  if (!s) return [];
  return s.slice(1, -1).split(",").map(Number);
}

// ── POST /api/search ─────────────────────────────────────────────────────────

router.post("/search", validateBody(SearchBodySchema), async (req, res) => {
  const t0 = performance.now();
  const { query: rawQuery, seedSongId } = req.body as z.infer<typeof SearchBodySchema>;
  const userId = req.userId!;

  // ── 1. Normalize ────────────────────────────────────────────────────────────
  const normalized = normalizeQuery(rawQuery);

  // ── 2. Resolve vocabulary tags from the residual (after filter/quote strip) ──
  // computeResidual strips filter tokens (is:starred, folder:x, …) and quoted
  // phrases so extractTagsFromQuery never sees them — ensuring filter-only
  // queries like `folder:"Summer Project" is:starred` stay filterOnly.
  const residualForTags = computeResidual(normalized);
  const resolvedTags =
    residualForTags.length > 0 ? await extractTagsFromQuery(residualForTags) : [];

  // ── 3. Classify (pure, synchronous) ─────────────────────────────────────────
  const plan = classify(normalized, resolvedTags);

  // ── 4. more_like_this branch ────────────────────────────────────────────────
  if (seedSongId !== undefined) {
    // Step 1: Verify the seed song belongs to this user — only selects 'id'
    // so we never reference vector columns that may not exist in older DBs.
    const ownerRes = await pool.query<{ id: number }>(
      `SELECT id FROM saved_songs WHERE id = $1 AND user_id = $2 AND is_deleted = false`,
      [seedSongId, userId],
    );

    if (ownerRes.rowCount === 0) {
      res.status(404).json({ error: "Seed song not found" });
      return;
    }

    const hasVector = await pgvectorAvailable();
    const layersHit: string[] = ["structured"];

    // Run structured layer while optionally fetching embeddings
    const structuredPromise = runStructuredLayer(userId, plan);

    let vectorResults: VectorRow[] = [];
    if (hasVector) {
      // Step 2: Try to fetch seed embeddings (vector columns may not exist in
      // older DBs — if the query fails, degrade gracefully without the vector layer)
      try {
        const embRes = await pool.query<{
          lyric_embedding: string | null;
          style_embedding: string | null;
        }>(
          `SELECT lyric_embedding::text AS lyric_embedding,
                  style_embedding::text  AS style_embedding
             FROM saved_songs
            WHERE id = $1`,
          [seedSongId],
        );
        const emb = embRes.rows[0];
        if (emb?.lyric_embedding) {
          layersHit.push("vector");
          vectorResults = await runVectorLayer(userId, "", {
            seedEmbedding: {
              lyric: parseVectorString(emb.lyric_embedding),
              style: parseVectorString(emb.style_embedding),
            },
          });
        }
      } catch (err) {
        logger.warn({ err }, "search mlt: vector layer error, degrading gracefully");
      }
    }

    const structured = await structuredPromise;
    const vectorContributed = vectorResults.length > 0;
    const mltPlan = {
      ...plan,
      // filterOnly controls whether merge includes ALL structured songs (true) or
      // only intersection with text/vector layers (false).
      // For MLT: use semantic ranking when vector contributed; otherwise fall back
      // to structured-only display (graceful degradation when no embeddings exist).
      filterOnly: !vectorContributed,
      useVector: vectorContributed,
    };
    const merged = merge(structured, [], [], vectorResults, mltPlan);

    const songIds = merged.map((r) => r.songId);
    const songMap = await fetchSongSummaries(userId, songIds);
    const items = merged
      .map((r) => songMap.get(r.songId))
      .filter((s): s is SavedSongSummary => s !== undefined);

    const latencyMs = Math.round(performance.now() - t0);
    const searchEventId = await logSearchEvent({
      userId,
      rawQuery: `mlt:${seedSongId}`,
      normalizedQuery: `mlt:${seedSongId}`,
      resultCount: items.length,
      latencyMs,
      layersHit,
    });

    res.json({
      items,
      total: items.length,
      _telemetry: { searchEventId: searchEventId.toString(), layersHit },
    });
    return;
  }

  // ── 5. Normal search branch ─────────────────────────────────────────────────
  const hasVector = await pgvectorAvailable();
  const layersHit: string[] = ["structured"];

  // Run structured, FTS, and tag layers in parallel
  const [structured, ftsResults, tagResults] = await Promise.all([
    runStructuredLayer(userId, plan),
    plan.useFts ? runFtsLayer(userId, plan.residual, plan.quotedPhrases) : Promise.resolve([]),
    plan.useTag ? runTagLayer(userId, plan.tags) : Promise.resolve([]),
  ]);

  if (plan.useFts) layersHit.push("fts");
  if (plan.useTag) layersHit.push("tag");

  // Vector layer — may be skipped if pgvector is unavailable
  let vectorResults: VectorRow[] = [];
  let telemetryFallback: string | undefined;
  let vectorContributed = false;

  if (plan.useVector && hasVector && plan.residual) {
    layersHit.push("vector");
    try {
      // First attempt at default threshold (0.65 — starting value)
      vectorResults = await runVectorLayer(userId, plan.residual);

      // Zero-result fallback: widen threshold to 0.55 and retry
      if (vectorResults.length === 0) {
        vectorResults = await runVectorLayer(userId, plan.residual, { threshold: 0.55 });
        if (vectorResults.length === 0) {
          telemetryFallback = "widened_vector_empty";
        }
      }

      vectorContributed = vectorResults.length > 0;
    } catch (err) {
      logger.warn({ err }, "search: vector layer error, degrading gracefully");
    }
  }

  // ── 6. Merge ────────────────────────────────────────────────────────────────
  // Pass an effective plan so merge uses non-vector weights when vector
  // produced no results (avoids suppressing FTS/tag scores for nothing).
  const effectivePlan = { ...plan, useVector: vectorContributed };
  const merged = merge(structured, ftsResults, tagResults, vectorResults, effectivePlan);

  // ── 7. Fetch song summaries for ranked results ──────────────────────────────
  const songIds = merged.map((r) => r.songId);
  const songMap = await fetchSongSummaries(userId, songIds);
  const items = merged
    .map((r) => songMap.get(r.songId))
    .filter((s): s is SavedSongSummary => s !== undefined);

  // ── 8. Telemetry ────────────────────────────────────────────────────────────
  const latencyMs = Math.round(performance.now() - t0);
  const searchEventId = await logSearchEvent({
    userId,
    rawQuery,
    normalizedQuery: normalized,
    resultCount: items.length,
    latencyMs,
    layersHit,
  });

  const telemetry: Record<string, unknown> = {
    searchEventId: searchEventId.toString(),
    layersHit,
  };
  if (telemetryFallback) telemetry.fallback = telemetryFallback;

  res.json({ items, total: items.length, _telemetry: telemetry });
});

// ── POST /api/search/similar ─────────────────────────────────────────────────
// Stage-7 "More Like This" dedicated endpoint.
// Returns up to 20 semantically similar songs for a given seed song.
// Returns 202 { status: 'indexing_pending' } when embeddings have not yet
// been computed for the seed song.

const SimilarBodySchema = z.object({
  seedSongId: z.number().int().positive(),
});

router.post("/search/similar", validateBody(SimilarBodySchema), async (req, res) => {
  const t0 = performance.now();
  const { seedSongId } = req.body as z.infer<typeof SimilarBodySchema>;
  const userId = req.userId!;

  // Step 1: Verify ownership — 404 if song doesn't belong to this user
  const ownerRes = await pool.query<{ id: number }>(
    `SELECT id FROM saved_songs WHERE id = $1 AND user_id = $2 AND is_deleted = false`,
    [seedSongId, userId],
  );
  if (ownerRes.rowCount === 0) {
    res.status(404).json({ error: "Seed song not found" });
    return;
  }

  const hasVector = await pgvectorAvailable();

  // Step 2: If pgvector not available, we cannot run MLT at all — return pending
  if (!hasVector) {
    res.status(202).json({ status: "indexing_pending" });
    return;
  }

  // Step 3: Fetch seed embeddings — return 202 if not yet populated
  let lyricEmbedding: number[] | null = null;
  let styleEmbedding: number[] | null = null;
  try {
    const embRes = await pool.query<{
      lyric_embedding: string | null;
      style_embedding: string | null;
    }>(
      `SELECT lyric_embedding::text AS lyric_embedding,
              style_embedding::text  AS style_embedding
         FROM saved_songs
        WHERE id = $1`,
      [seedSongId],
    );
    const emb = embRes.rows[0];
    if (!emb?.lyric_embedding || !emb?.style_embedding) {
      res.status(202).json({ status: "indexing_pending" });
      return;
    }
    lyricEmbedding = parseVectorString(emb.lyric_embedding);
    styleEmbedding = parseVectorString(emb.style_embedding);
  } catch (err) {
    logger.warn({ err }, "search/similar: failed to fetch seed embeddings, treating as pending");
    res.status(202).json({ status: "indexing_pending" });
    return;
  }

  // Step 4: Run the more_like_this vector path
  // Structured layer: open plan (no filters, no FTS) — used only to gate user ownership
  const openPlan = classify("", []);
  const [structured, vectorResults] = await Promise.all([
    runStructuredLayer(userId, openPlan),
    runVectorLayer(userId, "", {
      seedEmbedding: { lyric: lyricEmbedding, style: styleEmbedding },
    }),
  ]);

  // Exclude the seed song itself from results
  const filteredVector = vectorResults.filter((r) => r.songId !== seedSongId);

  const mltPlan = {
    ...openPlan,
    filterOnly: filteredVector.length === 0,
    useVector: filteredVector.length > 0,
  };
  const merged = merge(structured, [], [], filteredVector, mltPlan)
    .filter((r) => r.songId !== seedSongId)
    .slice(0, 20);

  const songIds = merged.map((r) => r.songId);
  const songMap = await fetchSongSummaries(userId, songIds);
  const items = merged
    .map((r) => songMap.get(r.songId))
    .filter((s): s is SavedSongSummary => s !== undefined);

  // Step 5: Telemetry
  const latencyMs = Math.round(performance.now() - t0);
  const searchEventId = await logSearchEvent({
    userId,
    rawQuery: `mlt:${seedSongId}`,
    normalizedQuery: `mlt:${seedSongId}`,
    resultCount: items.length,
    latencyMs,
    layersHit: ["structured", "vector"],
    queryMode: "more_like_this",
    seedSongId,
  });

  res.json({
    items,
    total: items.length,
    _telemetry: { searchEventId: searchEventId.toString(), layersHit: ["structured", "vector"] },
  });
});

// ── POST /api/search/feedback ────────────────────────────────────────────────

const FeedbackBodySchema = z.object({
  searchEventId: z
    .string()
    .regex(/^\d+$/, "searchEventId must be a numeric string")
    .transform((v) => BigInt(v)),
  clickedSongId: z.number().int().positive(),
  rank: z.number().int().min(0),
});

router.post("/search/feedback", requireAuth, validateBody(FeedbackBodySchema), async (req, res) => {
  const body = req.body as z.infer<typeof FeedbackBodySchema>;
  // INSERT only when the search_event belongs to the requesting user.
  // If search_event_id is 0, unknown, or owned by another user the SELECT
  // returns no rows, the INSERT is skipped, and we still return 204.
  // This prevents cross-user telemetry poisoning and avoids FK-violation
  // errors when the event ID is invalid (e.g. logged as 0 on failure).
  await pool.query(
    `INSERT INTO search_feedback (search_event_id, clicked_song_id, rank)
     SELECT $1, $2, $3
       FROM search_event
      WHERE id = $1 AND user_id = $4`,
    [body.searchEventId, body.clickedSongId, body.rank, req.userId],
  );
  res.status(204).send();
});

// ── POST /api/search/click ───────────────────────────────────────────────────

const ClickBodySchema = z.object({
  searchEventId: z
    .string()
    .regex(/^\d+$/, "searchEventId must be a numeric string")
    .transform((v) => BigInt(v)),
  songId: z.number().int().positive(),
  action: z.enum(["open", "star", "branch", "export"]),
  position: z.number().int().min(0).nullable().optional(),
});

router.post("/search/click", validateBody(ClickBodySchema), async (req, res) => {
  const body = req.body as z.infer<typeof ClickBodySchema>;
  await logSearchClick({
    searchEventId: body.searchEventId,
    userId: req.userId!,
    songId: body.songId,
    action: body.action,
    position: body.position ?? null,
  });
  res.status(204).send();
});

export default router;
