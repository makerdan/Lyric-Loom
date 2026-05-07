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

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

// ── Mock OpenAI before any module that imports it is loaded ──────────────
// Both chat completions and embeddings are mocked.  Chat should never be
// called on the deterministic path; embeddings may be called when pgvector
// is available so we return a minimal valid response.

const mockChatCreate = vi.fn();
const mockEmbeddingsCreate = vi.fn();

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: {
    chat: { completions: { create: mockChatCreate } },
    embeddings: { create: mockEmbeddingsCreate },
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

import { _parseTagsFromLlmResponse, findStaleSongs, indexSong } from "./index.js";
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
    }>(
      `SELECT search_tags, last_indexed_at, indexer_version FROM saved_songs WHERE id = $1`,
      [songId],
    );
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
    }>(
      `SELECT search_tags, last_indexed_at FROM saved_songs WHERE id = $1`,
      [songId],
    );
    const row = result.rows[0]!;

    expect(row.search_tags).toBeNull();
    expect(row.last_indexed_at).not.toBeNull();
  });

  it("handles a non-existent song ID without throwing", async () => {
    await expect(indexSong(999_999_999)).resolves.toBeUndefined();
  });
});
