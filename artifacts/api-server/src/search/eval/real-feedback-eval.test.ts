/**
 * Unit tests for the pure metric functions in feedback-metrics.ts.
 *
 * computePrecisionAtK, computeMRR, and buildPositionHistogram are exercised
 * here in isolation so any future refactoring of the CLI script's output
 * formatting cannot accidentally break the maths.
 */

import { describe, it, expect } from "vitest";
import {
  computePrecisionAtK,
  computeMRR,
  buildPositionHistogram,
  type FeedbackRow,
} from "./feedback-metrics";

// ── computePrecisionAtK ───────────────────────────────────────────────────────

describe("computePrecisionAtK", () => {
  it("returns 0 for an empty dataset", () => {
    expect(computePrecisionAtK([], 1)).toBe(0);
  });

  it("returns 1.0 when every user clicked the top result (position 0)", () => {
    const rows: FeedbackRow[] = [
      { minClickedPosition: 0 },
      { minClickedPosition: 0 },
      { minClickedPosition: 0 },
    ];
    expect(computePrecisionAtK(rows, 1)).toBe(1.0);
  });

  it("returns 0 when no session had a click in the top K", () => {
    const rows: FeedbackRow[] = [
      { minClickedPosition: 5 },
      { minClickedPosition: 3 },
      { minClickedPosition: 10 },
    ];
    expect(computePrecisionAtK(rows, 1)).toBe(0);
    expect(computePrecisionAtK(rows, 3)).toBe(0);
  });

  it("computes P@1 correctly for a mixed dataset", () => {
    // 2 of 4 sessions had the top result clicked
    const rows: FeedbackRow[] = [
      { minClickedPosition: 0 },
      { minClickedPosition: 1 },
      { minClickedPosition: 0 },
      { minClickedPosition: 2 },
    ];
    expect(computePrecisionAtK(rows, 1)).toBe(0.5);
  });

  it("computes P@3 correctly (positions 0, 1, 2 all count)", () => {
    // positions 0 and 2 are < 3; position 3 is not
    const rows: FeedbackRow[] = [
      { minClickedPosition: 0 },
      { minClickedPosition: 2 },
      { minClickedPosition: 3 },
    ];
    expect(computePrecisionAtK(rows, 3)).toBeCloseTo(2 / 3);
  });

  it("treats k=0 as always 0 (no position is less than 0)", () => {
    const rows: FeedbackRow[] = [{ minClickedPosition: 0 }];
    expect(computePrecisionAtK(rows, 0)).toBe(0);
  });

  it("position strictly less than k — position=k is excluded, position=k-1 is included", () => {
    const rows: FeedbackRow[] = [{ minClickedPosition: 5 }];
    expect(computePrecisionAtK(rows, 5)).toBe(0);
    expect(computePrecisionAtK(rows, 6)).toBe(1);
  });
});

// ── computeMRR ───────────────────────────────────────────────────────────────

describe("computeMRR", () => {
  it("returns 0 for an empty dataset", () => {
    expect(computeMRR([])).toBe(0);
  });

  it("returns 1.0 when every session clicked the top result (position 0)", () => {
    const rows: FeedbackRow[] = [{ minClickedPosition: 0 }, { minClickedPosition: 0 }];
    expect(computeMRR(rows)).toBe(1.0);
  });

  it("returns 0.5 for a single session where position=1 (rank 2)", () => {
    expect(computeMRR([{ minClickedPosition: 1 }])).toBeCloseTo(0.5);
  });

  it("returns 0.25 for a single session where position=3 (rank 4)", () => {
    expect(computeMRR([{ minClickedPosition: 3 }])).toBeCloseTo(0.25);
  });

  it("computes MRR as the mean of per-session reciprocal ranks", () => {
    // position 0 → rr=1.0, position 1 → rr=0.5, position 3 → rr=0.25
    // mean = (1.0 + 0.5 + 0.25) / 3 ≈ 0.5833
    const rows: FeedbackRow[] = [
      { minClickedPosition: 0 },
      { minClickedPosition: 1 },
      { minClickedPosition: 3 },
    ];
    expect(computeMRR(rows)).toBeCloseTo((1.0 + 0.5 + 0.25) / 3);
  });

  it("handles a large position correctly (position 9 → rr = 0.1)", () => {
    expect(computeMRR([{ minClickedPosition: 9 }])).toBeCloseTo(0.1);
  });
});

// ── buildPositionHistogram ───────────────────────────────────────────────────

describe("buildPositionHistogram", () => {
  it("returns an empty array for empty input", () => {
    expect(buildPositionHistogram([])).toEqual([]);
  });

  it("groups identical positions into one bucket", () => {
    const rows: FeedbackRow[] = [
      { minClickedPosition: 0 },
      { minClickedPosition: 0 },
      { minClickedPosition: 0 },
    ];
    const hist = buildPositionHistogram(rows);
    expect(hist).toHaveLength(1);
    expect(hist[0]!.count).toBe(3);
  });

  it("produces one bucket per distinct position when all fit within maxBuckets", () => {
    const rows: FeedbackRow[] = [
      { minClickedPosition: 0 },
      { minClickedPosition: 1 },
      { minClickedPosition: 2 },
    ];
    const hist = buildPositionHistogram(rows, 10);
    expect(hist).toHaveLength(3);
    const byPos = Object.fromEntries(hist.map((b) => [String(b.position), b.count]));
    expect(byPos["0"]).toBe(1);
    expect(byPos["1"]).toBe(1);
    expect(byPos["2"]).toBe(1);
  });

  it("clamps positions >= maxBuckets into the last bucket and labels it '+'", () => {
    // maxBuckets=5 → buckets 0,1,2,3,4; positions ≥4 that are >3 are clamped to 4 with "+"
    const rows: FeedbackRow[] = [
      { minClickedPosition: 0 },
      { minClickedPosition: 5 },
      { minClickedPosition: 7 },
    ];
    const hist = buildPositionHistogram(rows, 5);
    const overflow = hist.find((b) => b.position === "+");
    expect(overflow).toBeDefined();
    expect(overflow!.count).toBe(2); // positions 5 and 7 are both clamped
  });

  it("does not label the last bucket '+' when nothing is clamped", () => {
    const rows: FeedbackRow[] = [{ minClickedPosition: 0 }, { minClickedPosition: 2 }];
    const hist = buildPositionHistogram(rows, 10);
    const hasOverflow = hist.some((b) => b.position === "+");
    expect(hasOverflow).toBe(false);
  });
});
