/**
 * Overlay-loading tests for the rhyme-data module.
 *
 * Vitest runs each file in an isolated module environment, so these tests
 * start with a fresh module state (no overlays loaded).  The describe blocks
 * are ordered to exercise:
 *   1. Pre-load graceful degradation — rhyme lookups work and don't crash
 *      before either overlay has been applied; getHomophones returns [].
 *   2. Post-altPrimary correctness — after `loadAltPrimary()`, primary-key
 *      lookups for multi-pronunciation words are accurate.
 *   3. Post-homophones correctness — after `loadHomophones()`, homophone
 *      lookups return the expected sibling lists.
 *
 * IMPORTANT: The describe blocks depend on execution order — pre-load tests
 * must run before any beforeAll calls `loadAltPrimary` or `loadHomophones`.
 * Do not move, reorder, or add top-level `beforeAll` calls in this file.
 *
 * Run: pnpm vitest run --project api-server lib/rhyme-data/src/overlay-loading.test.ts
 */

import { describe, it, expect, beforeAll } from "vitest";
import {
  getPerfectRhymes,
  getAssonanceRhymes,
  getConsonanceRhymes,
  getPhonemeKey,
  getHomophones,
  loadAltPrimary,
  loadHomophones,
  applyAltPrimary,
  applyHomophones,
} from "./index";

/* ─── 1. Pre-load graceful degradation ─────────────────────────────────── */

describe("pre-load degraded state", () => {
  it("getPerfectRhymes returns non-empty results for simple words without any overlay", () => {
    expect(getPerfectRhymes("fight")).toContain("night");
    expect(getPerfectRhymes("dream")).toContain("team");
    expect(getPerfectRhymes("blue")).toContain("shoe");
  });

  it("getAssonanceRhymes does not crash for multi-pronunciation words before altPrimary loads", () => {
    expect(() => getAssonanceRhymes("read")).not.toThrow();
    expect(() => getAssonanceRhymes("either")).not.toThrow();
    expect(() => getAssonanceRhymes("row")).not.toThrow();
  });

  it("getConsonanceRhymes does not crash for multi-pronunciation words before altPrimary loads", () => {
    expect(() => getConsonanceRhymes("read")).not.toThrow();
    expect(() => getConsonanceRhymes("either")).not.toThrow();
  });

  it("getPhonemeKey returns a non-empty key for unambiguous words without any overlay", () => {
    expect(getPhonemeKey("fight")).toBe("AYT");
    expect(getPhonemeKey("dream")).toBe("IYM");
    expect(getPhonemeKey("blue")).toBe("UW");
  });

  it("getPhonemeKey does not crash for multi-pronunciation words before altPrimary loads", () => {
    expect(() => getPhonemeKey("read")).not.toThrow();
    expect(() => getPhonemeKey("either")).not.toThrow();
    expect(getPhonemeKey("read")).toBeTruthy();
  });

  it("getHomophones returns empty array for all words before loadHomophones is called", () => {
    expect(getHomophones("to")).toEqual([]);
    expect(getHomophones("there")).toEqual([]);
    expect(getHomophones("right")).toEqual([]);
    expect(getHomophones("row")).toEqual([]);
  });
});

/* ─── 2. Post-altPrimary correctness ───────────────────────────────────── */

describe("post-altPrimary overlay", () => {
  beforeAll(() => loadAltPrimary());

  it("getPhonemeKey for 'read' resolves to its primary pronunciation key EHD", () => {
    expect(getPhonemeKey("read")).toBe("EHD");
  });

  it("getPhonemeKey for 'either' resolves to its primary pronunciation key IYDHER", () => {
    expect(getPhonemeKey("either")).toBe("IYDHER");
  });

  it("getPerfectRhymes for 'read' includes words from both pronunciation buckets", () => {
    const rhymes = getPerfectRhymes("read");
    expect(rhymes).toContain("led");
    expect(rhymes).toContain("seed");
  });

  it("getPerfectRhymes for 'row' returns non-empty results after overlay", () => {
    expect(getPerfectRhymes("row").length).toBeGreaterThan(0);
  });

  it("applyAltPrimary is idempotent — a second call with different data is a no-op", () => {
    const keyBefore = getPhonemeKey("read");
    applyAltPrimary({ read: "FAKEBUCKET" });
    expect(getPhonemeKey("read")).toBe(keyBefore);
  });

  it("getAssonanceRhymes returns non-empty results for multi-pronunciation words after overlay", () => {
    expect(getAssonanceRhymes("read").length).toBeGreaterThan(0);
    expect(getAssonanceRhymes("either").length).toBeGreaterThan(0);
  });

  it("getHomophones still returns empty array after altPrimary loads (homophones not yet loaded)", () => {
    expect(getHomophones("to")).toEqual([]);
    expect(getHomophones("right")).toEqual([]);
  });
});

/* ─── 3. Post-homophones correctness ───────────────────────────────────── */

describe("post-homophones overlay", () => {
  beforeAll(() => loadHomophones());

  it("getHomophones for 'to' returns ['too', 'two']", () => {
    const result = getHomophones("to");
    expect(result).toContain("too");
    expect(result).toContain("two");
    expect(result).not.toContain("to");
  });

  it("getHomophones for 'there' returns its homophone siblings", () => {
    const result = getHomophones("there");
    expect(result).toContain("their");
    expect(result).toContain("they're");
    expect(result).not.toContain("there");
  });

  it("getHomophones for 'right' includes rite, wright, write", () => {
    const result = getHomophones("right");
    expect(result).toContain("rite");
    expect(result).toContain("wright");
    expect(result).toContain("write");
    expect(result).not.toContain("right");
  });

  it("getHomophones for 'row' includes roe", () => {
    const result = getHomophones("row");
    expect(result).toContain("roe");
    expect(result).not.toContain("row");
  });

  it("getHomophones results are alphabetically sorted", () => {
    const result = getHomophones("to");
    expect(result).toEqual([...result].sort());
  });

  it("getHomophones returns an empty array for words with no known homophones", () => {
    expect(getHomophones("computer")).toEqual([]);
    expect(getHomophones("elephant")).toEqual([]);
  });

  it("getHomophones is case-insensitive", () => {
    expect(getHomophones("To")).toEqual(getHomophones("to"));
    expect(getHomophones("THERE")).toEqual(getHomophones("there"));
  });

  it("applyHomophones is idempotent — a second call with different data is a no-op", () => {
    applyHomophones({ to: ["REPLACED"] });
    const result = getHomophones("to");
    expect(result).toContain("too");
    expect(result).toContain("two");
  });
});
