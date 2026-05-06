/**
 * Stage-4 Ingestion Pipeline — Tag Normalization
 *
 * indexSong(songId)   — index a single song (deterministic + optional LLM)
 * findStaleSongs(limit) — return ids of songs that need indexing
 *
 * Design rules:
 *  - LLM calls are wrapped in an 8-second timeout and try/catch.
 *    A failing LLM call falls back to deterministic-only tags and logs the
 *    error — it never prevents indexing.
 *  - Deleted songs have their search_tags cleared and last_indexed_at stamped.
 *  - The UPDATE that writes results is always a single statement.
 */

import { pool } from "@workspace/db";
import { openai, type OpenAI } from "@workspace/integrations-openai-ai-server";
import { resolveSurfaces } from "../vocabulary/resolve";
import {
  TAG_EXTRACTION_PROMPT_VERSION,
  TAG_EXTRACTION_SYSTEM,
  buildTagExtractionUserMessage,
} from "./prompts";
import { logger } from "../lib/logger";

export const INDEXER_VERSION = 4;
const MAX_TAGS = 10;
const LLM_MODEL = "gpt-4o-mini";
const LLM_TIMEOUT_MS = 8_000;

interface SongRow {
  id: number;
  song_title: string;
  lyrics: string;
  keyword_styles: string;
  style_description: string;
  is_deleted: boolean;
}

/**
 * Returns up to `limit` song ids that need indexing:
 *   - not deleted
 *   - last_indexed_at IS NULL  (never indexed or manually reset after an edit)
 *   - OR tag_prompt_version < TAG_EXTRACTION_PROMPT_VERSION
 *     (prompt was bumped — song needs LLM re-enrichment)
 *
 * Results are ordered by id ascending so the backfill advances predictably.
 */
export async function findStaleSongs(limit: number): Promise<number[]> {
  const res = await pool.query<{ id: number }>(
    `SELECT id FROM saved_songs
      WHERE is_deleted = false
        AND (
          last_indexed_at IS NULL
          OR tag_prompt_version < $2
        )
      ORDER BY id
      LIMIT $1`,
    [limit, TAG_EXTRACTION_PROMPT_VERSION],
  );
  return res.rows.map((r) => r.id);
}

/**
 * Index a single song by id.
 *
 * Steps:
 *  1. Fetch the row.
 *  2. If deleted → clear search_tags and stamp timestamps.
 *  3. Run deterministic synonym resolution on keyword_styles.
 *  4. Call LLM only if any keyword was unresolved OR style_description > 20 chars.
 *  5. Union + dedup tags, cap at MAX_TAGS.
 *  6. Single UPDATE: search_tags, last_indexed_at, indexer_version, tag_prompt_version.
 */
export async function indexSong(songId: number): Promise<void> {
  const res = await pool.query<SongRow>(
    `SELECT id, song_title, lyrics, keyword_styles, style_description, is_deleted
       FROM saved_songs WHERE id = $1`,
    [songId],
  );

  if (res.rowCount === 0) {
    logger.warn({ songId }, "indexer: song not found, skipping");
    return;
  }

  const song = res.rows[0]!;

  if (song.is_deleted) {
    await pool.query(
      `UPDATE saved_songs
          SET search_tags       = NULL,
              last_indexed_at   = NOW(),
              indexer_version   = $1,
              tag_prompt_version = 0
        WHERE id = $2`,
      [INDEXER_VERSION, songId],
    );
    return;
  }

  // ── Deterministic resolution ────────────────────────────────────────────
  const rawKeywords = song.keyword_styles
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  const resolvedMap = await resolveSurfaces(rawKeywords);
  const deterministicTags = [...new Set(resolvedMap.values())];
  const unresolvedKeywords = rawKeywords.filter((k) => !resolvedMap.has(k));

  // ── LLM enrichment (conditional) ───────────────────────────────────────
  const needsLlm =
    unresolvedKeywords.length > 0 ||
    (song.style_description && song.style_description.trim().length > 20);

  let llmTags: string[] = [];
  let usedLlm = false;
  let llmFailed = false;

  if (needsLlm) {
    try {
      llmTags = await extractTagsWithLlm(song, unresolvedKeywords);
      usedLlm = true;
    } catch (err) {
      llmFailed = true;
      logger.error(
        { err, songId },
        "indexer: LLM tag extraction failed; falling back to deterministic tags only",
      );
    }
  }

  // ── Merge, dedup, cap ──────────────────────────────────────────────────
  const allTags = [...new Set([...deterministicTags, ...llmTags])].slice(0, MAX_TAGS);

  logger.info(
    {
      songId,
      deterministicTags,
      llmTags,
      allTags,
      usedLlm,
      llmFailed,
      unresolvedKeywords,
    },
    "indexer: song indexed",
  );

  const tagPromptVersion = usedLlm ? TAG_EXTRACTION_PROMPT_VERSION : 0;

  await pool.query(
    `UPDATE saved_songs
        SET search_tags       = $1,
            last_indexed_at   = NOW(),
            indexer_version   = $2,
            tag_prompt_version = $3
      WHERE id = $4`,
    [allTags.length > 0 ? allTags : null, INDEXER_VERSION, tagPromptVersion, songId],
  );
}

// ── Internal helpers ────────────────────────────────────────────────────────

async function extractTagsWithLlm(song: SongRow, unresolvedKeywords: string[]): Promise<string[]> {
  const userMessage = await buildTagExtractionUserMessage({
    songTitle: song.song_title,
    keywordStyles: song.keyword_styles,
    styleDescription: song.style_description,
    unresolvedKeywords,
  });

  const createPromise: Promise<OpenAI.ChatCompletion> = openai.chat.completions.create({
    model: LLM_MODEL,
    messages: [
      { role: "developer", content: TAG_EXTRACTION_SYSTEM },
      { role: "user", content: userMessage },
    ],
    max_completion_tokens: 200,
    response_format: { type: "json_object" },
    stream: false,
  });

  const completion = await Promise.race([
    createPromise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("LLM tag extraction timed out after 8s")), LLM_TIMEOUT_MS),
    ),
  ]);

  const raw = completion.choices[0]?.message?.content;
  if (!raw) return [];

  return parseTagsFromLlmResponse(raw);
}

function parseTagsFromLlmResponse(raw: string): string[] {
  try {
    // Model returns {"tags": [...]} or just [...] — handle both
    const parsed: unknown = JSON.parse(raw.trim());

    let arr: unknown;
    if (Array.isArray(parsed)) {
      arr = parsed;
    } else if (parsed && typeof parsed === "object" && "tags" in parsed) {
      arr = (parsed as { tags: unknown }).tags;
    } else {
      // Try the first array-valued key
      const values = Object.values(parsed as object);
      arr = values.find((v) => Array.isArray(v)) ?? [];
    }

    if (!Array.isArray(arr)) return [];

    return arr
      .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      .map((t) => t.trim().toLowerCase());
  } catch {
    return [];
  }
}
