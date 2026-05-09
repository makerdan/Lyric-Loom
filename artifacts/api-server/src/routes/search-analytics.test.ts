/**
 * Tests for the date-range parser used by GET /api/admin/search-analytics.
 *
 * The parser is the only piece of new logic in the route that isn't pure
 * SQL — it owns input validation, defaulting, and the 90-day clamp that
 * protects the database from accidental full-table scans. Exercising it
 * directly is much higher-signal than spinning up the route + a fake pool.
 */

import { describe, it, expect } from "vitest";
import { parseDateRangeQuery, MAX_WINDOW_DAYS } from "./search-analytics";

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
