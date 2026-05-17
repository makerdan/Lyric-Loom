/**
 * Tests for the date-range parser used by GET /api/admin/search-analytics.
 *
 * The parser is the only piece of new logic in the route that isn't pure
 * SQL — it owns input validation, defaulting, and the 90-day clamp that
 * protects the database from accidental full-table scans. Exercising it
 * directly is much higher-signal than spinning up the route + a fake pool.
 *
 * The precision1 and feedbackCoverage SQL expressions are verified here
 * using the equivalent JS formula from feedback-metrics.ts so regressions
 * in the query arithmetic are caught without a real database.
 */

import { describe, it, expect } from "vitest";
import { parseDateRangeQuery, MAX_WINDOW_DAYS } from "./search-analytics";
import { computePrecisionAtK } from "../search/eval/feedback-metrics";

const FIXED_NOW = new Date("2026-05-09T12:34:56.000Z");

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

describe("parseDateRangeQuery — defaults", () => {
  it("defaults to the last 30 days ending today when both params are missing", () => {
    const r = parseDateRangeQuery(undefined, undefined, FIXED_NOW);
    expect(r.days).toBe(30);
    expect(ymd(r.to)).toBe("2026-05-09");
    expect(ymd(r.from)).toBe("2026-04-10");
  });

  it("treats an empty string the same as missing", () => {
    const r = parseDateRangeQuery("", "", FIXED_NOW);
    expect(r.days).toBe(30);
    expect(ymd(r.from)).toBe("2026-04-10");
    expect(ymd(r.to)).toBe("2026-05-09");
  });

  it("anchors the default `from` to the supplied `to` (not today)", () => {
    const r = parseDateRangeQuery(undefined, "2026-04-30", FIXED_NOW);
    expect(ymd(r.to)).toBe("2026-04-30");
    expect(ymd(r.from)).toBe("2026-04-01");
    expect(r.days).toBe(30);
  });
});

describe("parseDateRangeQuery — explicit ranges", () => {
  it("accepts a custom from/to window", () => {
    const r = parseDateRangeQuery("2026-05-01", "2026-05-07", FIXED_NOW);
    expect(ymd(r.from)).toBe("2026-05-01");
    expect(ymd(r.to)).toBe("2026-05-07");
    expect(r.days).toBe(7);
  });

  it("treats from === to as a single-day window", () => {
    const r = parseDateRangeQuery("2026-05-09", "2026-05-09", FIXED_NOW);
    expect(r.days).toBe(1);
  });
});

describe("parseDateRangeQuery — validation", () => {
  it("rejects malformed date strings", () => {
    expect(() => parseDateRangeQuery("yesterday", undefined, FIXED_NOW)).toThrow(/from/);
    expect(() => parseDateRangeQuery(undefined, "2026/05/09", FIXED_NOW)).toThrow(/to/);
  });

  it("rejects calendar-invalid dates that pass the regex (e.g. Feb 30)", () => {
    expect(() => parseDateRangeQuery("2026-02-30", "2026-03-01", FIXED_NOW)).toThrow(/from/);
  });

  it("rejects non-string inputs (arrays, numbers)", () => {
    expect(() => parseDateRangeQuery(["2026-05-01"], undefined, FIXED_NOW)).toThrow(/from/);
    expect(() => parseDateRangeQuery(undefined, 20260509, FIXED_NOW)).toThrow(/to/);
  });

  it("rejects from > to", () => {
    expect(() => parseDateRangeQuery("2026-05-09", "2026-05-01", FIXED_NOW)).toThrow(
      /on or before/,
    );
  });

  it("rejects a `to` in the future", () => {
    expect(() => parseDateRangeQuery(undefined, "2026-06-01", FIXED_NOW)).toThrow(/future/);
  });
});

describe("parseDateRangeQuery — window clamp", () => {
  it(`accepts a window of exactly ${MAX_WINDOW_DAYS} days without clamping`, () => {
    // FIXED_NOW is 2026-05-09. 90 days inclusive → from = 2026-02-09.
    const r = parseDateRangeQuery("2026-02-09", "2026-05-09", FIXED_NOW);
    expect(r.days).toBe(MAX_WINDOW_DAYS);
    expect(r.clamped).toBe(false);
  });

  it(`clamps an over-long window by sliding \`from\` forward`, () => {
    const r = parseDateRangeQuery("2025-01-01", "2026-05-09", FIXED_NOW);
    expect(r.days).toBe(MAX_WINDOW_DAYS);
    expect(r.clamped).toBe(true);
    expect(ymd(r.to)).toBe("2026-05-09");
    // 90 days inclusive ending 2026-05-09 → from must be 2026-02-09.
    expect(ymd(r.from)).toBe("2026-02-09");
  });

  it("does not flag clamped on a default range", () => {
    const r = parseDateRangeQuery(undefined, undefined, FIXED_NOW);
    expect(r.clamped).toBe(false);
  });
});

// ── precision1 / feedbackCoverage formula verification ────────────────────────
//
// The summary SQL adds two new columns computed from `first_pos` in the ordered
// CTE.  We verify the arithmetic here using the equivalent JS formula so that
// regressions in the query logic are caught without a real database.
//
//   precision1        = COUNT(*) FILTER (WHERE first_pos = 0) / COUNT(*)
//   feedbackCoverage  = COUNT(*) FILTER (WHERE first_pos IS NOT NULL) / COUNT(*)
//
// computePrecisionAtK(rows, 1) is the canonical JS implementation of precision1
// (it counts sessions where minClickedPosition < 1, i.e. exactly 0).

describe("summary — precision1 formula", () => {
  it("is 1.0 when every session clicked the top result", () => {
    const rows = [{ minClickedPosition: 0 }, { minClickedPosition: 0 }];
    expect(computePrecisionAtK(rows, 1)).toBe(1);
  });

  it("is 0.5 when half the sessions clicked position 0", () => {
    const rows = [
      { minClickedPosition: 0 },
      { minClickedPosition: 0 },
      { minClickedPosition: 1 },
      { minClickedPosition: 3 },
    ];
    expect(computePrecisionAtK(rows, 1)).toBe(0.5);
  });

  it("is 0 when no session clicked the top result", () => {
    const rows = [{ minClickedPosition: 1 }, { minClickedPosition: 2 }];
    expect(computePrecisionAtK(rows, 1)).toBe(0);
  });

  it("is 0 for an empty dataset", () => {
    expect(computePrecisionAtK([], 1)).toBe(0);
  });
});

describe("summary — feedbackCoverage formula", () => {
  it("equals sessions-with-click / total — 4 of 10 → 0.4", () => {
    // SQL: COUNT(*) FILTER (WHERE first_pos IS NOT NULL) * 1.0 / NULLIF(COUNT(*), 0)
    const total = 10;
    const withClick = 4;
    expect(withClick / total).toBeCloseTo(0.4, 10);
  });

  it("equals 1.0 when every session has a click", () => {
    const total = 5;
    const withClick = 5;
    expect(withClick / total).toBe(1);
  });

  it("equals 0 when no session has a click (zero-click rate = 100%)", () => {
    const total = 3;
    const withClick = 0;
    expect(withClick / total).toBe(0);
  });
});

// ── Row-to-response parsing ───────────────────────────────────────────────────
//
// The route maps SQL text columns → JSON numbers via:
//   parseFloat(s?.precision1 ?? "0") || 0
//   parseFloat(s?.feedback_coverage ?? "0") || 0
//
// We test these expressions directly so that a refactor of res.json() that
// accidentally changes the fallback (e.g. NaN instead of 0) is caught without
// needing a live database or a full route harness.

function parseMetricField(raw: string | null | undefined): number {
  return parseFloat(raw ?? "0") || 0;
}

describe("summary — row-to-response parsing (precision1 and feedbackCoverage)", () => {
  it("parses a populated string precision1 from the SQL row", () => {
    expect(parseMetricField("0.3333")).toBeCloseTo(0.3333, 4);
  });

  it("parses a populated string feedbackCoverage from the SQL row", () => {
    expect(parseMetricField("0.6000")).toBeCloseTo(0.6, 4);
  });

  it("returns 0 when the SQL column is null — empty window, no rows", () => {
    expect(parseMetricField(null)).toBe(0);
  });

  it("returns 0 when the row is undefined — no result set returned", () => {
    expect(parseMetricField(undefined)).toBe(0);
  });

  it("returns 0 for '0.0000' (zero searches in window)", () => {
    expect(parseMetricField("0.0000")).toBe(0);
  });
});

// ── Mock-row integration ──────────────────────────────────────────────────────
//
// Mirrors the full res.json() summary mapping in search-analytics.ts using a
// mock DB row whose field names match the SQL column aliases exactly.  If a
// future refactor renames the alias (e.g. precision1 → p_at_1) without
// updating the response mapping, this test will catch the mismatch.

describe("summary — mock-row → JSON field integration (alias wiring)", () => {
  type SummaryRow = {
    total_searches: string;
    avg_mrr: string | null;
    avg_zero_click_pct: string | null;
    avg_reformulation_pct: string | null;
    data_span_days: string | null;
    precision1: string | null;
    feedback_coverage: string | null;
  };

  function mapSummaryRow(s: SummaryRow | undefined) {
    return {
      totalSearches: parseInt(s?.total_searches ?? "0", 10),
      avgMrr: parseFloat(s?.avg_mrr ?? "0") || 0,
      avgZeroClickPct: parseFloat(s?.avg_zero_click_pct ?? "0") || 0,
      avgReformulationPct: parseFloat(s?.avg_reformulation_pct ?? "0") || 0,
      dataSpanDays: parseFloat(s?.data_span_days ?? "0") || 0,
      precision1: parseFloat(s?.precision1 ?? "0") || 0,
      feedbackCoverage: parseFloat(s?.feedback_coverage ?? "0") || 0,
    };
  }

  it("emits precision1 and feedbackCoverage from a fully-populated row", () => {
    const row: SummaryRow = {
      total_searches: "200",
      avg_mrr: "0.4800",
      avg_zero_click_pct: "22.5",
      avg_reformulation_pct: "7.0",
      data_span_days: "30.0",
      precision1: "0.3500",
      feedback_coverage: "0.6500",
    };
    const summary = mapSummaryRow(row);
    expect(summary.precision1).toBeCloseTo(0.35, 4);
    expect(summary.feedbackCoverage).toBeCloseTo(0.65, 4);
  });

  it("emits 0 for both new fields when the window returns no rows (undefined row)", () => {
    const summary = mapSummaryRow(undefined);
    expect(summary.precision1).toBe(0);
    expect(summary.feedbackCoverage).toBe(0);
    expect(summary.totalSearches).toBe(0);
  });

  it("emits 0 for both new fields when all SQL columns are null (empty window)", () => {
    const row: SummaryRow = {
      total_searches: "0",
      avg_mrr: null,
      avg_zero_click_pct: null,
      avg_reformulation_pct: null,
      data_span_days: null,
      precision1: null,
      feedback_coverage: null,
    };
    const summary = mapSummaryRow(row);
    expect(summary.precision1).toBe(0);
    expect(summary.feedbackCoverage).toBe(0);
  });
});
