/**
 * Stage-5 Ingestion Pipeline — Tag Normalization + Vector Embeddings
 *
 * indexSong(songId)         — index a single song (tags + embeddings, per-song path)
 * batchIndexSongs(songIds)  — index a batch: tags per-song, embeddings in one API call
 * findStaleSongs(limit)     — return ids of songs that need (re-)indexing
 *
 * Design rules:
 *  - LLM calls are wrapped in an 8-second timeout and try/catch.
 *    A failing LLM call falls back to deterministic-only tags and logs the
 *    error — it never prevents indexing.
 *  - Embedding calls are similarly wrapped; a failure skips the embedding
 *    step for that batch but does not block the tag write.
 *  - Embeddings are hash-gated: the lyric/style corpus MD5 is compared to
 *    the stored hash before calling the API. The call is skipped when the
 *    corpus is unchanged AND the embedding version has not been bumped.
 *  - Deleted songs have their search_tags cleared and last_indexed_at stamped.
 *  - The UPDATE that writes results is always a single statement per song.
 *  - Every LLM / embedding call inserts a row into indexer_cost_log.
 */

import { createHash } from "node:crypto";
import { pool } from "@workspace/db";
import {
  openai,
  createEmbeddingClient,
  isRateLimitError,
  type OpenAI,
} from "@workspace/integrations-openai-ai-server";
import { modelProvider } from "@workspace/shared-config";
import { resolveSurfaces } from "../vocabulary/resolve";
import {
  TAG_EXTRACTION_PROMPT_VERSION,
  TAG_EXTRACTION_SYSTEM,
  buildTagExtractionUserMessage,
} from "./prompts";
import { logger } from "../lib/logger";
import { computeCostUsd } from "../lib/model-pricing";

export const INDEXER_VERSION = 4;
export const EMBEDDING_VERSION = 2;
export const EMBEDDING_MODEL = "text-embedding-3-small";

// Dedicated OpenAI client for embedding calls — hits api.openai.com directly
// using OPENAI_EMBEDDING_API_KEY so it bypasses the Replit-proxied client which
// does not support POST /embeddings. null when the key is absent; all embedding
// code paths check this before proceeding and degrade gracefully.
const embeddingClient = createEmbeddingClient();

const MAX_TAGS = 10;
export const LLM_MODEL = "gpt-4o-mini";
const LLM_TIMEOUT_MS = 8_000;
const EMBEDDING_TIMEOUT_MS = 15_000;

// Rate-limit retry config for embedding API calls. Exponential backoff
// (base 2) with the listed minimum delay; final attempt is the
// (RATE_LIMIT_MAX_ATTEMPTS)-th call. A short minimum keeps test runtime
// manageable; in practice OpenAI's Retry-After is usually a few seconds.
const RATE_LIMIT_MAX_ATTEMPTS = 3;
const RATE_LIMIT_BASE_DELAY_MS = 500;

/** Sleep helper that respects unref'd timers in tests. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ── pgvector capability probe ─────────────────────────────────────────────
// Resolved lazily on first use.  Returns true only when the lyric_embedding
// column exists (i.e. Stage 5 migration succeeded and pgvector is available).
// When false, all embedding / cost-log operations are silently skipped —
// tag indexing (Stages 1–4) continues unaffected.

let _pgvectorAvailable: Promise<boolean> | null = null;

// ── Embedding API availability flag ───────────────────────────────────────
// Set to true the first time the embedding endpoint returns a permanent
// "not supported" error (e.g. the Replit AI integration proxy does not
// expose POST /embeddings).  When true the staleness query falls back to the
// tag-only predicate so indexing makes forward progress without embeddings.
//
// Recovery without restart: after EMBEDDING_RETRY_AFTER_MS the flag is
// automatically cleared so the next indexer pass can re-probe the API.  If
// the API still returns "not supported" the flag is set again for another
// backoff window.  A successful embedding call also clears the flag
// immediately (see clearEmbeddingApiUnavailable).

let _embeddingApiUnavailable = false;
let _embeddingApiUnavailableSince: number | null = null;

/** How long to stay in tag-only mode before re-probing the embedding API. */
const EMBEDDING_RETRY_AFTER_MS = 5 * 60 * 1_000; // 5 minutes

function markEmbeddingApiUnavailable(reason: string): void {
  if (!_embeddingApiUnavailable) {
    logger.warn({ reason }, "indexer: embedding API not supported; switching to tag-only indexing");
    _embeddingApiUnavailable = true;
    _embeddingApiUnavailableSince = Date.now();
  }
}

/**
 * Call when an embedding API call succeeds after a period of unavailability.
 * Logs an INFO and clears the flag so semantic indexing resumes immediately.
 */
function clearEmbeddingApiUnavailable(): void {
  if (_embeddingApiUnavailable) {
    logger.info("indexer: embedding API is now available; resuming semantic indexing");
    _embeddingApiUnavailable = false;
    _embeddingApiUnavailableSince = null;
  }
}

/**
 * Returns true when the embedding API is currently known to be unavailable.
 * Auto-resets after EMBEDDING_RETRY_AFTER_MS so the next indexer pass can
 * re-probe the API — enabling recovery without a process restart.
 */
function isEmbeddingApiCurrentlyUnavailable(): boolean {
  if (!_embeddingApiUnavailable) return false;
  if (
    _embeddingApiUnavailableSince !== null &&
    Date.now() - _embeddingApiUnavailableSince >= EMBEDDING_RETRY_AFTER_MS
  ) {
    logger.info(
      { backoffMs: EMBEDDING_RETRY_AFTER_MS },
      "indexer: re-probing embedding API after backoff period",
    );
    _embeddingApiUnavailable = false;
    _embeddingApiUnavailableSince = null;
    return false;
  }
  return true;
}

/** Reset for test isolation — not called in production. */
export function _resetEmbeddingApiAvailable(): void {
  _embeddingApiUnavailable = false;
  _embeddingApiUnavailableSince = null;
}

/**
 * Returns true when both pgvector is available in the DB schema AND the
 * embedding API has not reported a permanent "not supported" error (or the
 * retry backoff window has expired and a re-probe is due).
 * Used by the public GET /search/status endpoint so the frontend can surface
 * a non-blocking banner when semantic search has fallen back to tag-only mode.
 */
export async function isSemanticSearchAvailable(): Promise<boolean> {
  const hasVector = await pgvectorAvailable();
  return hasVector && !isEmbeddingApiCurrentlyUnavailable();
}

function pgvectorAvailable(): Promise<boolean> {
  if (_pgvectorAvailable) return _pgvectorAvailable;
  _pgvectorAvailable = pool
    .query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
          WHERE table_name  = 'saved_songs'
            AND column_name = 'lyric_embedding'
       ) AS exists`,
    )
    .then((r) => r.rows[0]?.exists === true)
    .catch(() => false);
  return _pgvectorAvailable;
}

interface SongRow {
  id: number;
  song_title: string;
  lyrics: string;
  keyword_styles: string;
  style_description: string;
  notes: string;
  is_deleted: boolean;
  indexed_lyric_hash: string | null;
  indexed_style_hash: string | null;
  embedding_version: number | null;
}

// ── Corpus & hash helpers ─────────────────────────────────────────────────

// Placeholder strings used when a song has no lyric or style content.
// OpenAI rejects empty-string inputs with a 400 error, so we substitute a
// short sentinel that is still semantically neutral.  The hash of the
// placeholder is stored in indexed_lyric_hash / indexed_style_hash so that
// the song is not considered stale on the next indexer pass, and will be
// re-embedded automatically as soon as the user adds real content.
const LYRIC_CORPUS_PLACEHOLDER = "[no lyrics]";
const STYLE_CORPUS_PLACEHOLDER = "[no style]";

function buildLyricCorpus(song: Pick<SongRow, "song_title" | "lyrics" | "notes">): string {
  const text = `${song.song_title}\n\n${song.lyrics}\n\n${song.notes}`.trim();
  return text.length > 0 ? text : LYRIC_CORPUS_PLACEHOLDER;
}

function buildStyleCorpus(song: Pick<SongRow, "keyword_styles" | "style_description">): string {
  const text = `${song.keyword_styles}\n\n${song.style_description}`.trim();
  return text.length > 0 ? text : STYLE_CORPUS_PLACEHOLDER;
}

function computeHash(text: string): string {
  return createHash("md5").update(text, "utf8").digest("hex");
}

// ── Cost logging ──────────────────────────────────────────────────────────

async function logCost(opts: {
  songId: number;
  callType: "tag_extraction" | "lyric_embedding" | "style_embedding";
  model: string;
  inputTokens: number;
  outputTokens: number;
  billedTo: "platform" | "byok";
}): Promise<void> {
  const provider = modelProvider(opts.model) ?? "openai";
  try {
    await pool.query(
      `INSERT INTO indexer_cost_log
         (song_id, call_type, provider, model, input_tokens, output_tokens, billed_to)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        opts.songId,
        opts.callType,
        provider,
        opts.model,
        opts.inputTokens,
        opts.outputTokens,
        opts.billedTo,
      ],
    );
    const knownCost = computeCostUsd(opts.model, opts.inputTokens, opts.outputTokens);
    if (knownCost === null) {
      logger.warn(
        {
          model: opts.model,
          inputTokens: opts.inputTokens,
          outputTokens: opts.outputTokens,
          callType: opts.callType,
          songId: opts.songId,
        },
        "indexer: unknown model — cost not recorded",
      );
    }
  } catch (err) {
    logger.warn({ err, songId: opts.songId }, "indexer: failed to write cost log row");
  }
}

// ── Embedding API ─────────────────────────────────────────────────────────

async function callEmbeddingsOnce(inputs: string[]): Promise<{
  embeddings: number[][];
  usage: OpenAI.CreateEmbeddingResponse["usage"];
}> {
  const createPromise = embeddingClient!.embeddings.create({
    model: EMBEDDING_MODEL,
    input: inputs,
    encoding_format: "float",
  });

  const resp = await Promise.race([
    createPromise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`Embedding API timed out after ${EMBEDDING_TIMEOUT_MS}ms`)),
        EMBEDDING_TIMEOUT_MS,
      ),
    ),
  ]);

  const embeddings = resp.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);

  return { embeddings, usage: resp.usage };
}

/**
 * Wraps `callEmbeddingsOnce` with exponential-backoff retry on rate-limit
 * errors (HTTP 429 / "rate limit" / quota messages). Other errors bubble up
 * immediately so the caller's normal failure path runs (skip embeddings,
 * continue with tags). Exposed for testing via the `_callEmbeddings` alias.
 */
async function callEmbeddings(inputs: string[]): Promise<{
  embeddings: number[][];
  usage: OpenAI.CreateEmbeddingResponse["usage"];
}> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= RATE_LIMIT_MAX_ATTEMPTS; attempt++) {
    try {
      const result = await callEmbeddingsOnce(inputs);
      clearEmbeddingApiUnavailable();
      return result;
    } catch (err) {
      lastErr = err;
      const message = err instanceof Error ? err.message : String(err);
      if (/not supported/i.test(message)) {
        markEmbeddingApiUnavailable(message);
        throw err;
      }
      if (!isRateLimitError(err) || attempt === RATE_LIMIT_MAX_ATTEMPTS) {
        throw err;
      }
      const delayMs = RATE_LIMIT_BASE_DELAY_MS * 2 ** (attempt - 1);
      logger.warn(
        { err: message, attempt, delayMs },
        "indexer: embedding API rate-limited; retrying after backoff",
      );
      await sleep(delayMs);
    }
  }
  // Unreachable — the loop either returns or throws — but satisfies TS.
  throw lastErr;
}

// ── findStaleSongs ────────────────────────────────────────────────────────

/**
 * Returns up to `limit` song ids that need indexing:
 *   - not deleted
 *   - last_indexed_at IS NULL  (never indexed or manually reset after an edit)
 *   - OR tag_prompt_version < TAG_EXTRACTION_PROMPT_VERSION  (prompt bumped)
 *   - OR embedding_version IS NULL                            (never embedded)
 *   - OR embedding_version < EMBEDDING_VERSION               (version bumped)
 *
 * Results are ordered by id ascending so the backfill advances predictably.
 */
export async function findStaleSongs(limit: number): Promise<number[]> {
  const hasVector = await pgvectorAvailable();

  if (hasVector && !isEmbeddingApiCurrentlyUnavailable() && embeddingClient !== null) {
    const res = await pool.query<{ id: number }>(
      `SELECT id FROM saved_songs
        WHERE is_deleted = false
          AND (
            last_indexed_at IS NULL
            OR tag_prompt_version < $2
            OR embedding_version IS NULL
            OR embedding_version < $3
          )
        ORDER BY id
        LIMIT $1`,
      [limit, TAG_EXTRACTION_PROMPT_VERSION, EMBEDDING_VERSION],
    );
    return res.rows.map((r) => r.id);
  }

  // pgvector unavailable — fall back to tag-only staleness check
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

// ── indexSong (single-song path) ──────────────────────────────────────────

/**
 * Index a single song by id.
 *
 * Steps:
 *  1. Fetch the row (including embedding hashes for change detection).
 *  2. If deleted → clear search_tags and stamp timestamps.
 *  3. Run deterministic synonym resolution on keyword_styles.
 *  4. Call LLM only if any keyword was unresolved OR style_description > 20 chars.
 *  5. Union + dedup tags, cap at MAX_TAGS.
 *  6. Build lyric / style corpora and compare MD5 hashes against stored values.
 *  7. Call embedding API (both corpora in one request) only for changed corpora.
 *  8. Single UPDATE: search_tags, last_indexed_at, indexer_version,
 *     tag_prompt_version, and all embedding columns.
 */
export async function indexSong(
  songId: number,
  billedTo: "platform" | "byok" = "platform",
): Promise<void> {
  const hasVector = await pgvectorAvailable();

  const res = await pool.query<SongRow>(
    `SELECT id, song_title, lyrics, keyword_styles, style_description, notes, is_deleted,
            indexed_lyric_hash, indexed_style_hash, embedding_version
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
          SET search_tags        = NULL,
              last_indexed_at    = NOW(),
              indexer_version    = $1,
              tag_prompt_version = 0
        WHERE id = $2`,
      [INDEXER_VERSION, songId],
    );
    return;
  }

  // ── Tag extraction ────────────────────────────────────────────────────
  const { allTags, tagPromptVersion } = await resolveTagsForSong(song, songId, billedTo);

  // ── Embedding (hash-gated; skipped when pgvector is unavailable) ──────
  let newLyricEmbedding: number[] | null = null;
  let newStyleEmbedding: number[] | null = null;
  let lyricHash: string | null = null;
  let styleHash: string | null = null;

  if (hasVector && !isEmbeddingApiCurrentlyUnavailable() && embeddingClient !== null) {
    const lyricCorpus = buildLyricCorpus(song);
    const styleCorpus = buildStyleCorpus(song);
    lyricHash = computeHash(lyricCorpus);
    styleHash = computeHash(styleCorpus);

    const storedVersion = song.embedding_version ?? -1;
    const lyricChanged = song.indexed_lyric_hash !== lyricHash || storedVersion < EMBEDDING_VERSION;
    const styleChanged = song.indexed_style_hash !== styleHash || storedVersion < EMBEDDING_VERSION;

    const textsToEmbed: string[] = [];
    if (lyricChanged) textsToEmbed.push(lyricCorpus);
    if (styleChanged) textsToEmbed.push(styleCorpus);

    if (textsToEmbed.length > 0) {
      try {
        const { embeddings, usage } = await callEmbeddings(textsToEmbed);
        const tokensPerInput = Math.round((usage.prompt_tokens ?? 0) / textsToEmbed.length);

        let idx = 0;
        if (lyricChanged) {
          newLyricEmbedding = embeddings[idx++]!;
          void logCost({
            songId,
            callType: "lyric_embedding",
            model: EMBEDDING_MODEL,
            inputTokens: tokensPerInput,
            outputTokens: 0,
            billedTo,
          });
        }
        if (styleChanged) {
          newStyleEmbedding = embeddings[idx++]!;
          void logCost({
            songId,
            callType: "style_embedding",
            model: EMBEDDING_MODEL,
            inputTokens: tokensPerInput,
            outputTokens: 0,
            billedTo,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const isTimeout = /timed out/i.test(message);
        const log = isTimeout ? logger.debug.bind(logger) : logger.warn.bind(logger);
        log({ err: message, songId }, "indexer: embedding API call failed; skipping embeddings");
      }
    }
  }

  logger.info(
    {
      songId,
      allTags,
      hasVector,
      embeddedLyric: newLyricEmbedding !== null,
      embeddedStyle: newStyleEmbedding !== null,
    },
    "indexer: song indexed",
  );

  await writeSongUpdate({
    songId,
    allTags,
    tagPromptVersion,
    newLyricEmbedding,
    newStyleEmbedding,
    lyricHash: newLyricEmbedding ? lyricHash : null,
    styleHash: newStyleEmbedding ? styleHash : null,
    hasVector,
  });
}

// ── batchIndexSongs (worker path — one embedding call per batch) ──────────

interface BatchTagResult {
  song: SongRow;
  allTags: string[];
  tagPromptVersion: number;
  lyricCorpus: string;
  styleCorpus: string;
  lyricHash: string;
  styleHash: string;
  lyricChanged: boolean;
  styleChanged: boolean;
}

/**
 * Process a batch of songs in one worker tick.
 *
 * Tag extraction runs per-song (individual LLM calls).
 * Embedding calls are bundled into a SINGLE OpenAI request covering all
 * changed texts across the entire batch — this satisfies the "batch calls
 * across songs in the same worker tick" design requirement.
 */
export async function batchIndexSongs(
  songIds: number[],
  billedTo: "platform" | "byok" = "platform",
): Promise<void> {
  if (songIds.length === 0) return;

  const hasVector = await pgvectorAvailable();

  // ── 1. Fetch all songs ─────────────────────────────────────────────
  const res = await pool.query<SongRow>(
    `SELECT id, song_title, lyrics, keyword_styles, style_description, notes, is_deleted,
            indexed_lyric_hash, indexed_style_hash, embedding_version
       FROM saved_songs
      WHERE id = ANY($1::int[])`,
    [songIds],
  );

  const deletedIds = res.rows.filter((s) => s.is_deleted).map((s) => s.id);
  if (deletedIds.length > 0) {
    await pool.query(
      `UPDATE saved_songs
          SET search_tags        = NULL,
              last_indexed_at    = NOW(),
              indexer_version    = $1,
              tag_prompt_version = 0
        WHERE id = ANY($2::int[])`,
      [INDEXER_VERSION, deletedIds],
    );
  }

  const liveSongs = res.rows.filter((s) => !s.is_deleted);
  if (liveSongs.length === 0) return;

  // ── 2. Tag extraction + corpus/hash computation per song ──────────
  const batchResults: BatchTagResult[] = [];

  for (const song of liveSongs) {
    const { allTags, tagPromptVersion } = await resolveTagsForSong(song, song.id, billedTo);

    const lyricCorpus = buildLyricCorpus(song);
    const styleCorpus = buildStyleCorpus(song);
    const lyricHash = computeHash(lyricCorpus);
    const styleHash = computeHash(styleCorpus);

    const storedVersion = song.embedding_version ?? -1;
    const lyricChanged =
      hasVector &&
      !isEmbeddingApiCurrentlyUnavailable() &&
      embeddingClient !== null &&
      (song.indexed_lyric_hash !== lyricHash || storedVersion < EMBEDDING_VERSION);
    const styleChanged =
      hasVector &&
      !isEmbeddingApiCurrentlyUnavailable() &&
      embeddingClient !== null &&
      (song.indexed_style_hash !== styleHash || storedVersion < EMBEDDING_VERSION);

    // Write tags immediately — this decrements the stale count song-by-song
    // so the progress indicator counts upward rather than staying stuck until
    // the entire batch completes.  The embedding follow-up (step 3b below)
    // will add the vector columns once the single batch API call returns.
    await writeSongUpdate({
      songId: song.id,
      allTags,
      tagPromptVersion,
      newLyricEmbedding: null,
      newStyleEmbedding: null,
      lyricHash: null,
      styleHash: null,
      hasVector,
    });

    batchResults.push({
      song,
      allTags,
      tagPromptVersion,
      lyricCorpus,
      styleCorpus,
      lyricHash,
      styleHash,
      lyricChanged,
      styleChanged,
    });
  }

  // ── 3. Batch embedding — one API call for all changed corpora ─────
  // Skipped entirely when pgvector is unavailable.
  // Layout: [lyric_0, lyric_1, ..., style_0, style_1, ...]
  const lyricEntries: Array<{ idx: number; corpus: string }> = [];
  const styleEntries: Array<{ idx: number; corpus: string }> = [];

  if (hasVector) {
    batchResults.forEach((r, i) => {
      if (r.lyricChanged) lyricEntries.push({ idx: i, corpus: r.lyricCorpus });
      if (r.styleChanged) styleEntries.push({ idx: i, corpus: r.styleCorpus });
    });
  }

  const batchInput = [...lyricEntries.map((e) => e.corpus), ...styleEntries.map((e) => e.corpus)];

  const newLyricEmbeddings = new Map<number, number[]>();
  const newStyleEmbeddings = new Map<number, number[]>();

  if (batchInput.length > 0) {
    try {
      const { embeddings, usage } = await callEmbeddings(batchInput);
      const tokensPerInput = Math.round((usage.prompt_tokens ?? 0) / batchInput.length);

      lyricEntries.forEach((entry, i) => {
        newLyricEmbeddings.set(entry.idx, embeddings[i]!);
        void logCost({
          songId: batchResults[entry.idx]!.song.id,
          callType: "lyric_embedding",
          model: EMBEDDING_MODEL,
          inputTokens: tokensPerInput,
          outputTokens: 0,
          billedTo,
        });
      });

      styleEntries.forEach((entry, i) => {
        newStyleEmbeddings.set(entry.idx, embeddings[lyricEntries.length + i]!);
        void logCost({
          songId: batchResults[entry.idx]!.song.id,
          callType: "style_embedding",
          model: EMBEDDING_MODEL,
          inputTokens: tokensPerInput,
          outputTokens: 0,
          billedTo,
        });
      });

      logger.info(
        {
          batchSize: batchInput.length,
          songCount: liveSongs.length,
          totalTokens: usage.prompt_tokens,
          lyricCount: lyricEntries.length,
          styleCount: styleEntries.length,
        },
        "indexer: batch embedding complete",
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = /timed out/i.test(message);
      const log = isTimeout ? logger.debug.bind(logger) : logger.warn.bind(logger);
      log(
        { err: message },
        "indexer: batch embedding API call failed; skipping embeddings for batch",
      );
    }
  }

  // ── 3b. Per-song embedding follow-up ──────────────────────────────
  // Tags were already written per-song in step 2.  Here we apply the
  // vector columns for each song that received a new embedding above.
  // Songs without any new embeddings (pgvector unavailable, embedding
  // API unavailable, or corpus unchanged) are skipped — their tags are
  // already persisted and no embedding_version should be set.
  for (let i = 0; i < batchResults.length; i++) {
    const r = batchResults[i]!;
    const newLyricEmb = newLyricEmbeddings.get(i) ?? null;
    const newStyleEmb = newStyleEmbeddings.get(i) ?? null;
    if (newLyricEmb === null && newStyleEmb === null) continue;

    await writeSongUpdate({
      songId: r.song.id,
      allTags: r.allTags,
      tagPromptVersion: r.tagPromptVersion,
      newLyricEmbedding: newLyricEmb,
      newStyleEmbedding: newStyleEmb,
      lyricHash: newLyricEmb ? r.lyricHash : null,
      styleHash: newStyleEmb ? r.styleHash : null,
      hasVector,
    });
  }
}

// ── Shared helpers ────────────────────────────────────────────────────────

async function resolveTagsForSong(
  song: SongRow,
  songId: number,
  billedTo: "platform" | "byok",
): Promise<{ allTags: string[]; tagPromptVersion: number }> {
  const rawKeywords = song.keyword_styles
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  const resolvedMap = await resolveSurfaces(rawKeywords);
  const deterministicTags = [...new Set(resolvedMap.values())];
  const unresolvedKeywords = rawKeywords.filter((k) => !resolvedMap.has(k));

  const needsLlm =
    unresolvedKeywords.length > 0 ||
    (song.style_description && song.style_description.trim().length > 20);

  let llmTags: string[] = [];
  let usedLlm = false;

  if (needsLlm) {
    try {
      llmTags = await extractTagsWithLlm(song, unresolvedKeywords, songId, billedTo);
      usedLlm = true;
    } catch (err) {
      // Timeouts are expected and recoverable (we keep deterministic tags)
      // — demote to debug so they don't drown out the rest of the
      // api-server logs. Genuine errors (auth, schema, etc.) still surface
      // at warn level.
      const message = err instanceof Error ? err.message : String(err);
      const isTimeout = /timed out/i.test(message);
      const log = isTimeout ? logger.debug.bind(logger) : logger.warn.bind(logger);
      log(
        { err: message, songId },
        "indexer: LLM tag extraction failed; falling back to deterministic tags only",
      );
    }
  }

  const allTags = [...new Set([...deterministicTags, ...llmTags])].slice(0, MAX_TAGS);
  // Stamp the current prompt version if:
  //   a) the LLM was called and succeeded (usedLlm), OR
  //   b) the LLM was not needed at all — all keywords resolved deterministically.
  // Keep version at 0 only when the LLM was needed but failed, so the next
  // worker pass will retry instead of silently skipping the song forever.
  const tagPromptVersion = !needsLlm || usedLlm ? TAG_EXTRACTION_PROMPT_VERSION : 0;

  return { allTags, tagPromptVersion };
}

async function writeSongUpdate(opts: {
  songId: number;
  allTags: string[];
  tagPromptVersion: number;
  newLyricEmbedding: number[] | null;
  newStyleEmbedding: number[] | null;
  lyricHash: string | null;
  styleHash: string | null;
  hasVector: boolean;
}): Promise<void> {
  if (!opts.hasVector || (opts.newLyricEmbedding === null && opts.newStyleEmbedding === null)) {
    // Tags-only UPDATE — does not reference vector columns; safe when pgvector is absent.
    await pool.query(
      `UPDATE saved_songs
          SET search_tags        = $1,
              last_indexed_at    = NOW(),
              indexer_version    = $2,
              tag_prompt_version = $3
        WHERE id = $4`,
      [
        opts.allTags.length > 0 ? opts.allTags : null,
        INDEXER_VERSION,
        opts.tagPromptVersion,
        opts.songId,
      ],
    );
    return;
  }

  const lyricVec = opts.newLyricEmbedding ? `[${opts.newLyricEmbedding.join(",")}]` : null;
  const styleVec = opts.newStyleEmbedding ? `[${opts.newStyleEmbedding.join(",")}]` : null;

  await pool.query(
    `UPDATE saved_songs
        SET search_tags         = $1,
            last_indexed_at     = NOW(),
            indexer_version     = $2,
            tag_prompt_version  = $3,
            lyric_embedding     = CASE WHEN $4::text IS NOT NULL
                                    THEN $4::text::vector ELSE lyric_embedding END,
            style_embedding     = CASE WHEN $5::text IS NOT NULL
                                    THEN $5::text::vector ELSE style_embedding END,
            embedding_model     = CASE WHEN $4::text IS NOT NULL OR $5::text IS NOT NULL
                                    THEN $6 ELSE embedding_model END,
            embedding_version   = CASE WHEN $4::text IS NOT NULL OR $5::text IS NOT NULL
                                    THEN $7 ELSE embedding_version END,
            indexed_lyric_hash  = CASE WHEN $8::text IS NOT NULL
                                    THEN $8 ELSE indexed_lyric_hash END,
            indexed_style_hash  = CASE WHEN $9::text IS NOT NULL
                                    THEN $9 ELSE indexed_style_hash END
      WHERE id = $10`,
    [
      opts.allTags.length > 0 ? opts.allTags : null,
      INDEXER_VERSION,
      opts.tagPromptVersion,
      lyricVec,
      styleVec,
      EMBEDDING_MODEL,
      EMBEDDING_VERSION,
      opts.lyricHash,
      opts.styleHash,
      opts.songId,
    ],
  );
}

async function extractTagsWithLlm(
  song: SongRow,
  unresolvedKeywords: string[],
  songId: number,
  billedTo: "platform" | "byok",
): Promise<string[]> {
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

  const usage = completion.usage;
  if (usage) {
    void logCost({
      songId,
      callType: "tag_extraction",
      model: LLM_MODEL,
      inputTokens: usage.prompt_tokens ?? 0,
      outputTokens: usage.completion_tokens ?? 0,
      billedTo,
    });
  }

  const raw = completion.choices[0]?.message?.content;
  if (!raw) return [];

  return parseTagsFromLlmResponse(raw);
}

function parseTagsFromLlmResponse(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw.trim());

    let arr: unknown;
    if (Array.isArray(parsed)) {
      arr = parsed;
    } else if (parsed && typeof parsed === "object" && "tags" in parsed) {
      arr = (parsed as { tags: unknown }).tags;
    } else {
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

// ── Status counters ───────────────────────────────────────────────────────

/**
 * Returns the number of non-deleted songs still pending indexing — i.e.
 * the same staleness predicate used by `findStaleSongs` but without the
 * LIMIT. Cheap enough to call from a status endpoint polled every few
 * seconds (single COUNT query, indexed columns).
 */
export async function countStaleSongs(): Promise<number> {
  const hasVector = await pgvectorAvailable();

  if (hasVector && !isEmbeddingApiCurrentlyUnavailable() && embeddingClient !== null) {
    const res = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::bigint AS count FROM saved_songs
        WHERE is_deleted = false
          AND (
            last_indexed_at IS NULL
            OR tag_prompt_version < $1
            OR embedding_version IS NULL
            OR embedding_version < $2
          )`,
      [TAG_EXTRACTION_PROMPT_VERSION, EMBEDDING_VERSION],
    );
    return Number(res.rows[0]?.count ?? 0);
  }

  const res = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::bigint AS count FROM saved_songs
      WHERE is_deleted = false
        AND (
          last_indexed_at IS NULL
          OR tag_prompt_version < $1
        )`,
    [TAG_EXTRACTION_PROMPT_VERSION],
  );
  return Number(res.rows[0]?.count ?? 0);
}

/**
 * Returns the total number of non-deleted songs in the library.
 */
export async function countTotalSongs(): Promise<number> {
  const res = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::bigint AS count FROM saved_songs WHERE is_deleted = false`,
  );
  return Number(res.rows[0]?.count ?? 0);
}

// Exported only for unit testing — not part of the public API.
export { parseTagsFromLlmResponse as _parseTagsFromLlmResponse };
export { callEmbeddings as _callEmbeddings };
export { RATE_LIMIT_MAX_ATTEMPTS as _RATE_LIMIT_MAX_ATTEMPTS };
export { buildLyricCorpus as _buildLyricCorpus };
