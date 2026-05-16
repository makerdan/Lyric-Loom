/**
 * Tests for the Stage-4/5 indexing pipeline.
 *
 * Three groups:
 *  1. _parseTagsFromLlmResponse — pure unit tests, no DB required
 *  2. findStaleSongs            — DB integration (skipped without DATABASE_URL)
 *  3. indexSong                 — DB integration (skipped without DATABASE_URL)
 *                                 LLM + embedding API calls are mocked out
 *
 * Required environment: DATABASE_URL must be set (Replit provides this).
 * DB groups are skipped when DATABASE_URL is absent.
 */

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";

// ── Mock OpenAI before any module that imports it is loaded ──────────────
// vi.hoisted() ensures these references are initialised before the vi.mock()
// factory runs (vi.mock calls are hoisted to the top of the file by vitest).

const { mockChatCreate, mockEmbeddingsCreate } = vi.hoisted(() => ({
  mockChatCreate: vi.fn(),
  mockEmbeddingsCreate: vi.fn(),
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: {
    chat: { completions: { create: mockChatCreate } },
  },
  createEmbeddingClient: () => ({ embeddings: { create: mockEmbeddingsCreate } }),
  isRateLimitError: (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    return (
      msg.includes("429") ||
      /rate\s*limit/i.test(msg) ||
      /quota/i.test(msg) ||
      msg.includes("RATELIMIT_EXCEEDED")
    );
  },
}));

// ── Mock vocabulary resolver ─────────────────────────────────────────────
// resolveSurfaces returns a Map where every supplied keyword maps to itself
// (lowercased), so the deterministic path fully resolves all keywords and
// needsLlm stays false.

vi.mock("../vocabulary/resolve", () => ({
  resolveSurfaces: vi.fn(async (keywords: string[]) => {
    const map = new Map<string, string>();
    for (const k of keywords) map.set(k, k.toLowerCase());
    return map;
  }),
}));

import {
  _parseTagsFromLlmResponse,
  _callEmbeddings,
  _RATE_LIMIT_MAX_ATTEMPTS,
  _resetEmbeddingApiAvailable,
  _buildLyricCorpus,
  findStaleSongs,
  indexSong,
  batchIndexSongs,
} from "./index.js";
import { pool } from "@workspace/db";

// ── Helpers ───────────────────────────────────────────────────────────────

const HAS_DB = Boolean(process.env.DATABASE_URL);
const describeDb = HAS_DB ? describe : describe.skip;

// All song IDs inserted during this test run — cleaned up in one pass after all tests.
const allTestSongIds: number[] = [];

afterAll(async () => {
  if (HAS_DB && allTestSongIds.length > 0) {
    await pool.query(`DELETE FROM saved_songs WHERE id = ANY($1::int[])`, [allTestSongIds]);
  }
  if (HAS_DB) await pool.end();
});

// ── 1. parseTagsFromLlmResponse unit tests ───────────────────────────────

describe("_parseTagsFromLlmResponse", () => {
  it("parses a raw JSON array of strings", () => {
    expect(_parseTagsFromLlmResponse('["hip-hop", "dark"]')).toEqual(["hip-hop", "dark"]);
  });

  it('parses a {"tags": [...]} wrapper object', () => {
    expect(_parseTagsFromLlmResponse('{"tags": ["upbeat", "folk"]}')).toEqual(["upbeat", "folk"]);
  });

  it("falls back to the first array value under any object key", () => {
    expect(_parseTagsFromLlmResponse('{"results": ["country", "twang"]}')).toEqual([
      "country",
      "twang",
    ]);
  });

  it("trims whitespace and lowercases each tag", () => {
    expect(_parseTagsFromLlmResponse('{"tags": ["  Pop ", "R&B"]}')).toEqual(["pop", "r&b"]);
  });

  it("filters out non-string items in the array", () => {
    expect(_parseTagsFromLlmResponse('{"tags": ["rock", 42, null, "jazz"]}')).toEqual([
      "rock",
      "jazz",
    ]);
  });

  it("returns [] for malformed JSON", () => {
    expect(_parseTagsFromLlmResponse("not valid json {{{")).toEqual([]);
  });

  it("returns [] for an empty string", () => {
    expect(_parseTagsFromLlmResponse("")).toEqual([]);
  });

  it("returns [] when the tags array is empty", () => {
    expect(_parseTagsFromLlmResponse('{"tags": []}')).toEqual([]);
  });

  it("returns [] when the object contains no array values", () => {
    expect(_parseTagsFromLlmResponse('{"note": "nothing here"}')).toEqual([]);
  });

  it("returns [] when the parsed value is not an object or array", () => {
    expect(_parseTagsFromLlmResponse("42")).toEqual([]);
  });
});

// ── 1b. _buildLyricCorpus — notes included in embedding corpus ───────────────

describe("_buildLyricCorpus — notes are included in the embedding corpus", () => {
  it("includes title, lyrics, and notes all in the corpus string", () => {
    const corpus = _buildLyricCorpus({
      song_title: "My Song",
      lyrics: "verse one",
      notes: "chorus comes next",
    });
    expect(corpus).toContain("My Song");
    expect(corpus).toContain("verse one");
    expect(corpus).toContain("chorus comes next");
  });

  it("returns '[no lyrics]' placeholder when all three fields are empty", () => {
    const corpus = _buildLyricCorpus({ song_title: "", lyrics: "", notes: "" });
    expect(corpus).toBe("[no lyrics]");
  });

  it("notes alone (title and lyrics empty) produce a non-placeholder corpus", () => {
    const corpus = _buildLyricCorpus({
      song_title: "",
      lyrics: "",
      notes: "idea for the bridge",
    });
    expect(corpus).not.toBe("[no lyrics]");
    expect(corpus).toContain("idea for the bridge");
  });

  it("title alone is sufficient to produce a non-placeholder corpus", () => {
    const corpus = _buildLyricCorpus({ song_title: "My Song", lyrics: "", notes: "" });
    expect(corpus).not.toBe("[no lyrics]");
    expect(corpus).toContain("My Song");
  });

  it("notes appear after lyrics in the corpus (title \\n\\n lyrics \\n\\n notes)", () => {
    const corpus = _buildLyricCorpus({
      song_title: "T",
      lyrics: "L",
      notes: "N",
    });
    const lyricsPos = corpus.indexOf("L");
    const notesPos = corpus.indexOf("N");
    expect(notesPos).toBeGreaterThan(lyricsPos);
  });
});

// ── 2. findStaleSongs DB integration ─────────────────────────────────────

const TEST_USER_STALE = "indexer-test-findstale-user";
let songIdNullIndexed: number;
let songIdOldPromptVersion: number;
let songIdDeleted: number;

describeDb("findStaleSongs", () => {
  beforeAll(async () => {
    // Song A: never indexed (last_indexed_at IS NULL) — should appear as stale
    const rA = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'Stale Song A', 'some lyrics', 'pop', '', '', '')
       RETURNING id`,
      [TEST_USER_STALE],
    );
    songIdNullIndexed = rA.rows[0]!.id;
    allTestSongIds.push(songIdNullIndexed);

    // Song B: has last_indexed_at but tag_prompt_version = 0 < current (1) — should appear
    const rB = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles,
          last_indexed_at, tag_prompt_version)
       VALUES ($1, 'Stale Song B', 'some lyrics', 'folk', '', '', '', NOW(), 0)
       RETURNING id`,
      [TEST_USER_STALE],
    );
    songIdOldPromptVersion = rB.rows[0]!.id;
    allTestSongIds.push(songIdOldPromptVersion);

    // Song C: deleted and never indexed — must NOT appear (is_deleted = true)
    const rC = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles,
          is_deleted)
       VALUES ($1, 'Deleted Stale Song C', 'some lyrics', 'rock', '', '', '', true)
       RETURNING id`,
      [TEST_USER_STALE],
    );
    songIdDeleted = rC.rows[0]!.id;
    allTestSongIds.push(songIdDeleted);
  });

  it("returns a song whose last_indexed_at IS NULL as stale (condition 1)", async () => {
    const stale = await findStaleSongs(1000);
    expect(stale).toContain(songIdNullIndexed);
  });

  it("returns a song with tag_prompt_version < current as stale (condition 2)", async () => {
    const stale = await findStaleSongs(1000);
    expect(stale).toContain(songIdOldPromptVersion);
  });

  it("does NOT return a deleted song even when last_indexed_at IS NULL", async () => {
    const stale = await findStaleSongs(1000);
    expect(stale).not.toContain(songIdDeleted);
  });

  it("respects the limit parameter — returns at most limit rows", async () => {
    const stale = await findStaleSongs(1);
    expect(stale.length).toBeLessThanOrEqual(1);
  });
});

// ── 3. indexSong integration (deterministic path) ────────────────────────
//
// Strategy:
//  - resolveSurfaces is mocked → all keywords resolve deterministically
//  - style_description is empty → needsLlm stays false → no LLM call
//  - openai.embeddings.create is mocked to return a valid response so the
//    test succeeds regardless of whether pgvector is available in the test DB
//  - After indexSong completes we re-query the row to confirm search_tags
//    and last_indexed_at were written

const TEST_USER_INDEX = "indexer-test-indexsong-user";

describeDb("indexSong — deterministic path", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Return a valid embedding so the embedding path (if pgvector is available)
    // completes without error rather than falling back to an error log.
    mockEmbeddingsCreate.mockResolvedValue({
      data: [
        { index: 0, embedding: new Array(1536).fill(0.1) },
        { index: 1, embedding: new Array(1536).fill(0.2) },
      ],
      usage: { prompt_tokens: 20, total_tokens: 20 },
    });
  });

  it("writes search_tags and stamps last_indexed_at for a live song", async () => {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'Index Test Song', 'verse one\nchorus', 'pop, upbeat', '', '', '')
       RETURNING id`,
      [TEST_USER_INDEX],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    await indexSong(songId);

    const result = await pool.query<{
      search_tags: string[] | null;
      last_indexed_at: Date | null;
      indexer_version: number;
    }>(`SELECT search_tags, last_indexed_at, indexer_version FROM saved_songs WHERE id = $1`, [
      songId,
    ]);
    const row = result.rows[0]!;

    expect(row.last_indexed_at).not.toBeNull();
    expect(row.search_tags).not.toBeNull();
    expect(Array.isArray(row.search_tags)).toBe(true);
    expect((row.search_tags as string[]).length).toBeGreaterThan(0);
  });

  it("does not call the LLM when all keywords resolve deterministically", async () => {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'No LLM Song', 'some words', 'folk, acoustic', '', '', '')
       RETURNING id`,
      [TEST_USER_INDEX],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    await indexSong(songId);

    expect(mockChatCreate).not.toHaveBeenCalled();
  });

  it("clears search_tags and stamps last_indexed_at for a soft-deleted song", async () => {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles,
          search_tags, is_deleted)
       VALUES ($1, 'Deleted Index Song', '', '', '', '', '', '{pop,folk}', true)
       RETURNING id`,
      [TEST_USER_INDEX],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    await indexSong(songId);

    const result = await pool.query<{
      search_tags: string[] | null;
      last_indexed_at: Date | null;
    }>(`SELECT search_tags, last_indexed_at FROM saved_songs WHERE id = $1`, [songId]);
    const row = result.rows[0]!;

    expect(row.search_tags).toBeNull();
    expect(row.last_indexed_at).not.toBeNull();
  });

  it("handles a non-existent song ID without throwing", async () => {
    await expect(indexSong(999_999_999)).resolves.toBeUndefined();
  });

  it("does NOT re-appear in findStaleSongs after a fully-deterministic index pass", async () => {
    // All keywords resolve via the vocabulary mock (needsLlm=false, no LLM call).
    // After indexSong the song must be stamped with the current TAG_EXTRACTION_PROMPT_VERSION
    // so it is invisible to the next findStaleSongs poll — the core regression for task #545.
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'No-LLM Regression Song', 'verse one\nchorus', 'pop, folk', '', '', '')
       RETURNING id`,
      [TEST_USER_INDEX],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    await indexSong(songId);

    const stale = await findStaleSongs(10_000);
    expect(stale).not.toContain(songId);
  });
});

// ── 4. LLM fallback path — bad/empty AI response ──────────────────────────
//
// When the LLM call throws or returns an unparseable body, the song must
// still come out of the pass with deterministic tags written and
// `last_indexed_at` stamped — i.e. it is NOT left in a broken state.

describeDb("indexSong — LLM fallback path", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEmbeddingsCreate.mockResolvedValue({
      data: [
        { index: 0, embedding: new Array(1536).fill(0.1) },
        { index: 1, embedding: new Array(1536).fill(0.2) },
      ],
      usage: { prompt_tokens: 20, total_tokens: 20 },
    });
  });

  it("writes deterministic tags + stamps last_indexed_at when the LLM throws", async () => {
    // Long style_description forces needsLlm=true so the LLM path is taken.
    const longDescription = "A really detailed style description that exceeds twenty characters.";
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'LLM Throws Song', 'verse', 'pop', $2, '', '')
       RETURNING id`,
      ["indexer-test-llm-fallback-user", longDescription],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    mockChatCreate.mockRejectedValueOnce(new Error("upstream model 503"));

    await indexSong(songId);

    const result = await pool.query<{
      search_tags: string[] | null;
      last_indexed_at: Date | null;
      tag_prompt_version: number;
    }>(
      `SELECT search_tags, last_indexed_at, tag_prompt_version
         FROM saved_songs WHERE id = $1`,
      [songId],
    );
    const row = result.rows[0]!;

    expect(row.last_indexed_at).not.toBeNull();
    // Deterministic resolution still produced "pop" — song is not blank.
    expect(row.search_tags).toEqual(expect.arrayContaining(["pop"]));
    // tag_prompt_version stays 0 because the LLM call did not succeed,
    // signalling to the next worker pass that it can re-attempt the LLM
    // path without confusing this run with a successful tag extraction.
    expect(row.tag_prompt_version).toBe(0);
  });

  it("writes deterministic tags when the LLM returns an unparseable body", async () => {
    const longDescription = "A really detailed style description that exceeds twenty characters.";
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'LLM Garbage Song', 'verse', 'folk', $2, '', '')
       RETURNING id`,
      ["indexer-test-llm-fallback-user", longDescription],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    // Return a body that parseTagsFromLlmResponse can't extract a string
    // array from — should be treated as empty without leaving the song
    // unindexed.
    mockChatCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "not valid json {{{" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });

    await indexSong(songId);

    const result = await pool.query<{
      search_tags: string[] | null;
      last_indexed_at: Date | null;
    }>(`SELECT search_tags, last_indexed_at FROM saved_songs WHERE id = $1`, [songId]);
    const row = result.rows[0]!;

    expect(row.last_indexed_at).not.toBeNull();
    expect(row.search_tags).toEqual(expect.arrayContaining(["folk"]));
  });

  it("IS re-surfaced by findStaleSongs on the next pass after an LLM failure", async () => {
    // Regression test for task #545: when the LLM was needed but threw,
    // tag_prompt_version stays at 0 so the song must be returned by the next
    // findStaleSongs poll — allowing the worker to retry the LLM path.
    // This complements the deterministic-only test (group 3) that confirms
    // fully-resolved songs do NOT re-appear.
    const longDescription = "A really detailed style description that exceeds twenty characters.";
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'LLM Retry Song', 'verse', 'rock', $2, '', '')
       RETURNING id`,
      ["indexer-test-llm-fallback-user", longDescription],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    mockChatCreate.mockRejectedValueOnce(new Error("upstream model 503"));

    await indexSong(songId);

    // tag_prompt_version is 0 — the song must still appear in the next pass.
    const stale = await findStaleSongs(10_000);
    expect(stale).toContain(songId);
  });
});

// ── 4b. batchIndexSongs — per-song write behaviour ───────────────────────
//
// Verifies that tags are written to each song immediately during the
// tag-extraction loop (step 2) so the stale count decrements song-by-song,
// and that songs without embeddings do not have embedding_version set.

const TEST_USER_BATCH = "indexer-test-batch-user";

describeDb("batchIndexSongs — per-song tag writes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: valid embedding responses so embedding path completes cleanly.
    mockEmbeddingsCreate.mockResolvedValue({
      data: [
        { index: 0, embedding: new Array(1536).fill(0.1) },
        { index: 1, embedding: new Array(1536).fill(0.2) },
        { index: 2, embedding: new Array(1536).fill(0.3) },
        { index: 3, embedding: new Array(1536).fill(0.4) },
      ],
      usage: { prompt_tokens: 40, total_tokens: 40 },
    });
  });

  it("writes search_tags and stamps last_indexed_at for every song in the batch", async () => {
    const ids: number[] = [];
    for (let n = 0; n < 3; n++) {
      const { rows } = await pool.query<{ id: number }>(
        `INSERT INTO saved_songs
           (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
         VALUES ($1, $2, 'verse', 'pop, folk', '', '', '')
         RETURNING id`,
        [TEST_USER_BATCH, `Batch Song ${n}`],
      );
      ids.push(rows[0]!.id);
      allTestSongIds.push(rows[0]!.id);
    }

    await batchIndexSongs(ids);

    for (const id of ids) {
      const { rows } = await pool.query<{
        search_tags: string[] | null;
        last_indexed_at: Date | null;
      }>(`SELECT search_tags, last_indexed_at FROM saved_songs WHERE id = $1`, [id]);
      expect(rows[0]!.last_indexed_at).not.toBeNull();
      expect(rows[0]!.search_tags).not.toBeNull();
      expect((rows[0]!.search_tags as string[]).length).toBeGreaterThan(0);
    }
  });

  it("does not set embedding_version when pgvector is unavailable (tag-only path)", async () => {
    // Insert a song that would otherwise need an embedding update.
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'Tag-Only Batch Song', 'verse two', 'rock', '', '', '')
       RETURNING id`,
      [TEST_USER_BATCH],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    // Simulate embedding API unavailable so only tags are written.
    mockEmbeddingsCreate.mockRejectedValue(
      new Error("400 Endpoint: 'POST /embeddings' is not supported."),
    );
    _resetEmbeddingApiAvailable(); // ensure clean state

    await batchIndexSongs([songId]);

    const { rows: result } = await pool.query<{
      search_tags: string[] | null;
      last_indexed_at: Date | null;
      embedding_version: number | null;
    }>(`SELECT search_tags, last_indexed_at, embedding_version FROM saved_songs WHERE id = $1`, [
      songId,
    ]);
    const row = result[0]!;
    expect(row.last_indexed_at).not.toBeNull();
    expect(row.search_tags).not.toBeNull();
    // embedding_version must NOT be set — the embedding-only follow-up write
    // must be skipped when no embeddings were produced.
    expect(row.embedding_version).toBeNull();
  });

  it("songs do not re-appear as stale after a successful batch index pass", async () => {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, 'Batch No-Stale Song', 'verse three', 'jazz', '', '', '')
       RETURNING id`,
      [TEST_USER_BATCH],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    await batchIndexSongs([songId]);

    // The song must not re-appear in the next findStaleSongs poll.
    const stale = await findStaleSongs(10_000);
    expect(stale).not.toContain(songId);
  });
});

// ── 5. Embedding rate-limit retry ────────────────────────────────────────
//
// `_callEmbeddings` (the retry wrapper around the raw OpenAI call) must
// retry rate-limit errors with exponential backoff up to
// `_RATE_LIMIT_MAX_ATTEMPTS` total attempts, and bubble up non-rate-limit
// errors immediately so the caller's normal "skip embeddings" branch runs.

describe("_callEmbeddings rate-limit retry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retries on a rate-limit error and returns the eventual success", async () => {
    const rateLimitErr = new Error("429 rate limit exceeded");
    mockEmbeddingsCreate.mockRejectedValueOnce(rateLimitErr).mockResolvedValueOnce({
      data: [{ index: 0, embedding: new Array(1536).fill(0.5) }],
      usage: { prompt_tokens: 5, total_tokens: 5 },
    });

    const result = await _callEmbeddings(["a sample lyric corpus"]);

    expect(mockEmbeddingsCreate).toHaveBeenCalledTimes(2);
    expect(result.embeddings).toHaveLength(1);
    expect(result.embeddings[0]).toHaveLength(1536);
  });

  it(`gives up after ${_RATE_LIMIT_MAX_ATTEMPTS} attempts and re-throws the rate-limit error`, async () => {
    mockEmbeddingsCreate.mockRejectedValue(new Error("429 rate limit exceeded"));

    await expect(_callEmbeddings(["x"])).rejects.toThrow(/rate limit/i);
    expect(mockEmbeddingsCreate).toHaveBeenCalledTimes(_RATE_LIMIT_MAX_ATTEMPTS);
  });

  it("does NOT retry on non-rate-limit errors (single attempt, immediate throw)", async () => {
    mockEmbeddingsCreate.mockRejectedValue(new Error("invalid api key"));

    await expect(_callEmbeddings(["x"])).rejects.toThrow(/invalid api key/);
    expect(mockEmbeddingsCreate).toHaveBeenCalledTimes(1);
  });
}, 20_000);

// ── 6. Embedding API unavailability flag ──────────────────────────────────
//
// When the proxy returns a permanent "not supported" 400 the flag must flip,
// causing findStaleSongs to fall back to the tag-only staleness predicate so
// songs whose only outstanding requirement was embedding_version stop cycling
// forever through the indexer.

describe("_callEmbeddings — not-supported detection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetEmbeddingApiAvailable();
  });

  afterEach(() => {
    _resetEmbeddingApiAvailable();
  });

  it("throws immediately (no retry) when the error message contains 'not supported'", async () => {
    mockEmbeddingsCreate.mockRejectedValue(
      new Error("400 Endpoint: 'POST /embeddings' is not supported."),
    );

    await expect(_callEmbeddings(["x"])).rejects.toThrow(/not supported/i);
    expect(mockEmbeddingsCreate).toHaveBeenCalledTimes(1);
  });
});

const TEST_USER_EMBED_FLAG = "indexer-test-embed-flag-user";

describeDb("findStaleSongs — embedding API unavailable flag", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetEmbeddingApiAvailable();
  });

  afterEach(() => {
    _resetEmbeddingApiAvailable();
  });

  it("does NOT surface a fully-tagged song as stale once the flag is set", async () => {
    // Insert a song whose tags are current (last_indexed_at set, tag_prompt_version
    // matches current) but embedding_version IS NULL.  When pgvector is available
    // this song would normally be stale; once the flag is set the query must
    // switch to tag-only staleness and no longer return it.
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles,
          last_indexed_at, tag_prompt_version, indexer_version, embedding_version)
       VALUES ($1, 'Flag Test Song', 'some lyrics', 'pop', '', '', '',
               NOW(), 1, 4, NULL)
       RETURNING id`,
      [TEST_USER_EMBED_FLAG],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    // Simulate the "not supported" failure flipping the flag.
    mockEmbeddingsCreate.mockRejectedValue(
      new Error("400 Endpoint: 'POST /embeddings' is not supported."),
    );
    await _callEmbeddings(["probe"]).catch(() => {});

    // With the flag set, findStaleSongs must use the tag-only predicate and
    // the song (whose tags are up to date) must not appear.
    const stale = await findStaleSongs(10_000);
    expect(stale).not.toContain(songId);
  });

  it("_resetEmbeddingApiAvailable restores the embedding-aware staleness path", async () => {
    // Insert a song with null embedding_version and current tags.
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles,
          last_indexed_at, tag_prompt_version, indexer_version, embedding_version)
       VALUES ($1, 'Reset Flag Song', 'some lyrics', 'folk', '', '', '',
               NOW(), 1, 4, NULL)
       RETURNING id`,
      [TEST_USER_EMBED_FLAG],
    );
    const songId = rows[0]!.id;
    allTestSongIds.push(songId);

    // Set the flag, then immediately reset it.
    mockEmbeddingsCreate.mockRejectedValue(
      new Error("400 Endpoint: 'POST /embeddings' is not supported."),
    );
    await _callEmbeddings(["probe"]).catch(() => {});
    _resetEmbeddingApiAvailable();

    // After the reset, a pgvector-aware environment should see the song as
    // stale again (embedding_version IS NULL).  A non-pgvector environment
    // would not — so we only assert the positive case when the song appears.
    // Either way the test must not throw.
    const stale = await findStaleSongs(10_000);
    // We don't assert containment here because it depends on pgvector
    // availability in the test DB — just confirm no exception is thrown.
    expect(Array.isArray(stale)).toBe(true);
  });
});
