/**
 * Unit tests for merge() — Stage-6 merge and re-rank.
 *
 * merge() is pure and synchronous — no mocking required.
 *
 * Tested behaviours:
 *  1. Empty structured array always returns []
 *  2. filterOnly=true — all structured songs are scored even without text-layer hits
 *  3. filterOnly=false — songs with no text-layer hits are excluded
 *  4. Star bonus: starred song gets +0.10 added to its final score
 *  5. Recency decay: a 365-day-old song scores ~10% lower than a brand-new song
 *  6. Last-opened boost: a song opened just now gets up to +0.05 over a never-opened song
 *  7. Score threshold: finalScore < 0.05 drops the result in non-filterOnly mode
 *  8. Max 20 results are returned even when more songs are available
 *  9. Stable sort: same score breaks ties by songId ascending
 */

import { describe, it, expect } from "vitest";
import { merge } from "./merge";
import type { QueryPlan } from "./classify";
import type { StructuredRow } from "./layers/structured";
import type { FtsRow } from "./layers/fts";
import type { TagRow } from "./layers/tag";
import type { VectorRow } from "./layers/vector";

// ── Plan factories ────────────────────────────────────────────────────────────

function filterOnlyPlan(): QueryPlan {
  return {
    filters: {},
    quotedPhrases: [],
    tags: [],
    residual: "",
    filterOnly: true,
    useFts: false,
    useVector: false,
    useTag: false,
  };
}

function ftsPlan(): QueryPlan {
  return {
    filters: {},
    quotedPhrases: [],
    tags: [],
    residual: "neon rain",
    filterOnly: false,
    useFts: true,
    useVector: false,
    useTag: false,
  };
}

function vectorPlan(): QueryPlan {
  return {
    filters: {},
    quotedPhrases: [],
    tags: [],
    residual: "neon rain",
    filterOnly: false,
    useFts: true,
    useVector: true,
    useTag: false,
  };
}

// ── StructuredRow factories ───────────────────────────────────────────────────

function newSong(songId: number, isStarred = false, lastOpenedAt: Date | null = null): StructuredRow {
  return { songId, isStarred, createdAt: new Date(), lastOpenedAt };
}

function oldSong(songId: number, isStarred = false): StructuredRow {
  return {
    songId,
    isStarred,
    createdAt: new Date(Date.now() - 365 * 86_400_000),
    lastOpenedAt: null,
  };
}

// ── 1. Empty structured ───────────────────────────────────────────────────────

describe("merge — empty structured array", () => {
  it("returns [] immediately when structured is empty", () => {
    expect(merge([], [], [], [], filterOnlyPlan())).toEqual([]);
    expect(merge([], [{ songId: 1, ftsScore: 0.9 }], [], [], ftsPlan())).toEqual([]);
  });
});

// ── 2. filterOnly mode ────────────────────────────────────────────────────────

describe("merge — filterOnly mode", () => {
  it("includes all structured songs even when no text-layer results exist", () => {
    const structured: StructuredRow[] = [newSong(1), newSong(2), newSong(3)];
    const results = merge(structured, [], [], [], filterOnlyPlan());
    expect(results).toHaveLength(3);
    const ids = results.map((r) => r.songId);
    expect(ids).toContain(1);
    expect(ids).toContain(2);
    expect(ids).toContain(3);
  });

  it("includes a song with score 0 (no text-layer, no star, brand new)", () => {
    const structured: StructuredRow[] = [newSong(99)];
    const results = merge(structured, [], [], [], filterOnlyPlan());
    expect(results).toHaveLength(1);
    expect(results[0]!.score).toBeCloseTo(0, 5);
  });
});

// ── 3. Non-filterOnly: songs without text-layer hits are excluded ─────────────

describe("merge — non-filterOnly mode excludes text-layer misses", () => {
  it("does not include a song that appears only in structured (no text-layer hit)", () => {
    const structured: StructuredRow[] = [newSong(1), newSong(2)];
    const fts: FtsRow[] = [{ songId: 1, ftsScore: 0.8 }];
    const results = merge(structured, fts, [], [], ftsPlan());
    const ids = results.map((r) => r.songId);
    expect(ids).toContain(1);
    expect(ids).not.toContain(2);
  });

  it("does not include a text-layer hit for a song not in structured (cross-user guard)", () => {
    const structured: StructuredRow[] = [newSong(1)];
    const fts: FtsRow[] = [{ songId: 1, ftsScore: 0.7 }, { songId: 999, ftsScore: 0.9 }];
    const results = merge(structured, fts, [], [], ftsPlan());
    const ids = results.map((r) => r.songId);
    expect(ids).not.toContain(999);
  });
});

// ── 4. Star bonus ─────────────────────────────────────────────────────────────

describe("merge — star bonus (+0.10)", () => {
  it("starred song scores exactly 0.10 higher than an identical unstarred song", () => {
    const ftsScore = 0.8;
    const structured: StructuredRow[] = [newSong(1, false), newSong(2, true)];
    const fts: FtsRow[] = [
      { songId: 1, ftsScore },
      { songId: 2, ftsScore },
    ];
    const results = merge(structured, fts, [], [], ftsPlan());
    const s1 = results.find((r) => r.songId === 1)!;
    const s2 = results.find((r) => r.songId === 2)!;
    expect(s1).toBeDefined();
    expect(s2).toBeDefined();
    expect(s2.score - s1.score).toBeCloseTo(0.1, 5);
  });

  it("starred song appears first in the result list", () => {
    const structured: StructuredRow[] = [newSong(1, false), newSong(2, true)];
    const fts: FtsRow[] = [
      { songId: 1, ftsScore: 0.8 },
      { songId: 2, ftsScore: 0.8 },
    ];
    const results = merge(structured, fts, [], [], ftsPlan());
    expect(results[0]!.songId).toBe(2);
  });
});

// ── 5. Recency decay ──────────────────────────────────────────────────────────

describe("merge — recency decay (up to 10% over first year)", () => {
  it("a 365-day-old song scores ~10% lower than a brand-new song with the same FTS score", () => {
    const ftsScore = 0.8;
    const structured: StructuredRow[] = [newSong(1), oldSong(2)];
    const fts: FtsRow[] = [
      { songId: 1, ftsScore },
      { songId: 2, ftsScore },
    ];
    const results = merge(structured, fts, [], [], ftsPlan());
    const s1 = results.find((r) => r.songId === 1)!;
    const s2 = results.find((r) => r.songId === 2)!;
    expect(s1).toBeDefined();
    expect(s2).toBeDefined();
    // Old song should score ~90% of new song's score (within floating-point tolerance)
    expect(s2.score / s1.score).toBeCloseTo(0.9, 2);
  });

  it("brand-new song has recency factor of ~1.0 (no decay)", () => {
    const ftsScore = 0.8;
    const structured: StructuredRow[] = [newSong(1)];
    const fts: FtsRow[] = [{ songId: 1, ftsScore }];
    const results = merge(structured, fts, [], [], ftsPlan());
    // Without star/openBoost: finalScore = 0.6 * 0.8 * ~1.0 ≈ 0.48
    expect(results[0]!.score).toBeCloseTo(0.6 * 0.8, 2);
  });
});

// ── 6. Last-opened recency boost ──────────────────────────────────────────────

describe("merge — last-opened recency boost (up to +0.05)", () => {
  it("song opened just now gets a boost of ~0.05 over a never-opened song", () => {
    const ftsScore = 0.8;
    const structured: StructuredRow[] = [
      newSong(1, false, null),
      newSong(2, false, new Date()),
    ];
    const fts: FtsRow[] = [
      { songId: 1, ftsScore },
      { songId: 2, ftsScore },
    ];
    const results = merge(structured, fts, [], [], ftsPlan());
    const s1 = results.find((r) => r.songId === 1)!;
    const s2 = results.find((r) => r.songId === 2)!;
    expect(s2.score - s1.score).toBeCloseTo(0.05, 2);
  });

  it("song opened 30 days ago gets half the maximum boost (~0.025)", () => {
    const ftsScore = 0.8;
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
    const structured: StructuredRow[] = [
      newSong(1, false, null),
      newSong(2, false, thirtyDaysAgo),
    ];
    const fts: FtsRow[] = [
      { songId: 1, ftsScore },
      { songId: 2, ftsScore },
    ];
    const results = merge(structured, fts, [], [], ftsPlan());
    const s1 = results.find((r) => r.songId === 1)!;
    const s2 = results.find((r) => r.songId === 2)!;
    expect(s2.score - s1.score).toBeCloseTo(0.025, 2);
  });

  it("never-opened song (lastOpenedAt=null) gets zero open boost", () => {
    const structured: StructuredRow[] = [newSong(1, false, null)];
    const fts: FtsRow[] = [{ songId: 1, ftsScore: 0.8 }];
    const results = merge(structured, fts, [], [], ftsPlan());
    // Score should be exactly rawScore * recencyFactor + 0 (no boost, no star)
    expect(results[0]!.score).toBeCloseTo(0.6 * 0.8, 2);
  });
});

// ── 7. Score threshold ────────────────────────────────────────────────────────

describe("merge — score threshold (< 0.05 dropped in non-filterOnly mode)", () => {
  it("drops a song whose finalScore falls below 0.05", () => {
    // ftsScore = 0.08 → rawScore = 0.6 * 0.08 = 0.048 → below threshold
    const structured: StructuredRow[] = [newSong(1)];
    const fts: FtsRow[] = [{ songId: 1, ftsScore: 0.08 }];
    const results = merge(structured, fts, [], [], ftsPlan());
    expect(results).toHaveLength(0);
  });

  it("keeps a song whose finalScore is exactly at the threshold", () => {
    // Starred song: rawScore = 0 (no text hit except tag), starBonus = 0.10
    // → finalScore = 0 + 0.10 = 0.10 ≥ 0.05 → kept
    const structured: StructuredRow[] = [newSong(1, true)];
    const tag: TagRow[] = [{ songId: 1, tagScore: 0.0 }];
    const plan = ftsPlan();
    plan.useTag = true;
    const results = merge(structured, [], tag, [], plan);
    expect(results).toHaveLength(1);
    expect(results[0]!.score).toBeCloseTo(0.1, 5);
  });

  it("filterOnly mode includes songs even when finalScore is below 0.05", () => {
    // Score = 0 (no text layers, no star, brand new) — still returned in filterOnly
    const structured: StructuredRow[] = [newSong(1)];
    const results = merge(structured, [], [], [], filterOnlyPlan());
    expect(results).toHaveLength(1);
  });
});

// ── 8. Max 20 results ─────────────────────────────────────────────────────────

describe("merge — MAX_RESULTS cap (top 20)", () => {
  it("returns at most 20 results even when 25 songs are available", () => {
    const structured: StructuredRow[] = Array.from({ length: 25 }, (_, i) => newSong(i + 1));
    const fts: FtsRow[] = Array.from({ length: 25 }, (_, i) => ({
      songId: i + 1,
      ftsScore: 0.9 - i * 0.001,
    }));
    const results = merge(structured, fts, [], [], ftsPlan());
    expect(results).toHaveLength(20);
  });

  it("returns fewer than 20 when not enough songs clear the threshold", () => {
    const structured: StructuredRow[] = Array.from({ length: 5 }, (_, i) => newSong(i + 1));
    const fts: FtsRow[] = Array.from({ length: 5 }, (_, i) => ({
      songId: i + 1,
      ftsScore: 0.9,
    }));
    const results = merge(structured, fts, [], [], ftsPlan());
    expect(results).toHaveLength(5);
  });
});

// ── 9. Stable sort (score desc, songId asc) ───────────────────────────────────

describe("merge — stable sort", () => {
  it("higher-scoring song appears first", () => {
    const structured: StructuredRow[] = [newSong(1), newSong(2)];
    const fts: FtsRow[] = [
      { songId: 1, ftsScore: 0.5 },
      { songId: 2, ftsScore: 0.9 },
    ];
    const results = merge(structured, fts, [], [], ftsPlan());
    expect(results[0]!.songId).toBe(2);
    expect(results[1]!.songId).toBe(1);
  });

  it("tie in score breaks by lower songId first", () => {
    const structured: StructuredRow[] = [newSong(10), newSong(5)];
    const fts: FtsRow[] = [
      { songId: 10, ftsScore: 0.8 },
      { songId: 5, ftsScore: 0.8 },
    ];
    const results = merge(structured, fts, [], [], ftsPlan());
    expect(results[0]!.songId).toBe(5);
    expect(results[1]!.songId).toBe(10);
  });
});

// ── 10. Vector weight set ─────────────────────────────────────────────────────

describe("merge — vector weight set (useVector=true)", () => {
  it("applies vector weights (FTS 0.35, vector 0.55) when useVector=true", () => {
    const structured: StructuredRow[] = [newSong(1)];
    const fts: FtsRow[] = [{ songId: 1, ftsScore: 1.0 }];
    const vector: VectorRow[] = [{ songId: 1, vectorScore: 1.0 }];
    const results = merge(structured, fts, [], vector, vectorPlan());
    // rawScore = 0.35 * 1 + 0.55 * 1 = 0.90 (new song, no star, no open)
    expect(results[0]!.score).toBeCloseTo(0.35 + 0.55, 2);
  });
});
