/**
 * Unit tests for runFtsLayer() — Stage-6 FTS layer with trigram fallback.
 *
 * The pool is mocked so no real database connection is required.
 *
 * Tested behaviours:
 *  1. Empty residual + no quoted phrases → returns [] without any DB call
 *  2. FTS query returns rows → normalised results returned, no second query
 *  3. FTS query returns 0 rows → trigram fallback fires (second pool.query call)
 *  4. Score normalisation: raw / (raw + 1) applied to both FTS and trigram scores
 *  5. Trigram target uses residual when available, falls back to first quoted phrase
 *  6. Trigram returns empty result → final result is []
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mock @workspace/db before the module under test is imported ──────────────

const { mockQuery } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  pool: { query: mockQuery },
}));

import { runFtsLayer } from "./fts.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function ftsRows(entries: Array<{ song_id: number; raw_score: number }>) {
  return { rows: entries };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
});

describe("runFtsLayer — early return (no DB call)", () => {
  it("returns [] and makes no DB call when residual is empty and quotedPhrases is []", async () => {
    const result = await runFtsLayer("user-1", "", []);
    expect(result).toEqual([]);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe("runFtsLayer — FTS hit path (no trigram fallback)", () => {
  it("returns normalised FTS rows when ts_rank_cd returns results", async () => {
    mockQuery.mockResolvedValueOnce(
      ftsRows([
        { song_id: 10, raw_score: 1.0 },
        { song_id: 20, raw_score: 0.5 },
      ]),
    );

    const result = await runFtsLayer("user-1", "neon rain", []);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      songId: 10,
      ftsScore: expect.closeTo(1.0 / (1.0 + 1), 5),
    });
    expect(result[1]).toEqual({
      songId: 20,
      ftsScore: expect.closeTo(0.5 / (0.5 + 1), 5),
    });
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it("does NOT fire the trigram fallback when FTS returns results", async () => {
    mockQuery.mockResolvedValueOnce(ftsRows([{ song_id: 42, raw_score: 0.8 }]));

    await runFtsLayer("user-1", "moonlight", []);

    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it("handles a quoted phrase query (no free-text residual)", async () => {
    mockQuery.mockResolvedValueOnce(ftsRows([{ song_id: 7, raw_score: 0.6 }]));

    const result = await runFtsLayer("user-1", "", ["neon rain"]);

    expect(result).toHaveLength(1);
    expect(result[0]!.songId).toBe(7);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });
});

describe("runFtsLayer — trigram fallback", () => {
  it("fires a second pool.query when the FTS query returns zero rows", async () => {
    mockQuery
      .mockResolvedValueOnce(ftsRows([]))
      .mockResolvedValueOnce(ftsRows([{ song_id: 55, raw_score: 0.7 }]));

    const result = await runFtsLayer("user-1", "neon", []);

    expect(mockQuery).toHaveBeenCalledTimes(2);
    expect(result).toHaveLength(1);
    expect(result[0]!.songId).toBe(55);
  });

  it("normalises trigram scores with the same raw/(raw+1) formula", async () => {
    const rawScore = 0.6;
    mockQuery
      .mockResolvedValueOnce(ftsRows([]))
      .mockResolvedValueOnce(ftsRows([{ song_id: 11, raw_score: rawScore }]));

    const result = await runFtsLayer("user-1", "neon", []);

    expect(result[0]!.ftsScore).toBeCloseTo(rawScore / (rawScore + 1), 5);
  });

  it("uses residual as the trigram target when both residual and phrases are present", async () => {
    mockQuery
      .mockResolvedValueOnce(ftsRows([]))
      .mockResolvedValueOnce(ftsRows([{ song_id: 3, raw_score: 0.4 }]));

    await runFtsLayer("user-1", "neon", ["some phrase"]);

    const trgmCall = mockQuery.mock.calls[1]!;
    const trgmParams = trgmCall[1] as unknown[];
    // The second parameter to the trigram query is the target string
    expect(trgmParams[1]).toBe("neon");
  });

  it("falls back to first quoted phrase as trigram target when residual is empty", async () => {
    mockQuery
      .mockResolvedValueOnce(ftsRows([]))
      .mockResolvedValueOnce(ftsRows([{ song_id: 4, raw_score: 0.5 }]));

    await runFtsLayer("user-1", "", ["neon rain"]);

    const trgmCall = mockQuery.mock.calls[1]!;
    const trgmParams = trgmCall[1] as unknown[];
    expect(trgmParams[1]).toBe("neon rain");
  });

  it("returns [] when trigram fallback also returns zero rows", async () => {
    mockQuery
      .mockResolvedValueOnce(ftsRows([]))
      .mockResolvedValueOnce(ftsRows([]));

    const result = await runFtsLayer("user-1", "xyz", []);

    expect(result).toEqual([]);
  });
});

describe("runFtsLayer — score normalisation spot-check", () => {
  it("raw_score=0 normalises to 0", async () => {
    mockQuery.mockResolvedValueOnce(ftsRows([{ song_id: 1, raw_score: 0 }]));
    const result = await runFtsLayer("user-1", "test", []);
    expect(result[0]!.ftsScore).toBe(0);
  });

  it("large raw_score asymptotically approaches 1", async () => {
    mockQuery.mockResolvedValueOnce(ftsRows([{ song_id: 1, raw_score: 999 }]));
    const result = await runFtsLayer("user-1", "test", []);
    expect(result[0]!.ftsScore).toBeCloseTo(999 / 1000, 3);
  });
});
