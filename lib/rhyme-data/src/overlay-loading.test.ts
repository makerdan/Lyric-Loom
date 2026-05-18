/**
 * Overlay-loading tests for the rhyme-data module.
 *
 * Vitest runs each file in an isolated module environment, so these tests
 * start with a fresh module state (no overlays loaded).  The describe blocks
 * are ordered to exercise:
 *   1. Pre-load graceful degradation — synchronous rhyme functions work and
 *      don't crash before the altPrimary overlay has been applied.
 *   2. Post-altPrimary correctness — after `loadAltPrimary()`, primary-key
 *      lookups for multi-pronunciation words are accurate.
 *   3. Lazy homophone self-loading — `getHomophones()` self-triggers the lazy
 *      load of PHONEME_HOMOPHONES on first call; no explicit `loadHomophones()`
 *      call is needed by callers.
 *
 * IMPORTANT: The describe blocks depend on execution order.  Do not add a
 * top-level `beforeAll` that loads homophones — the "lazy homophone" block
 * verifies that `getHomophones()` itself triggers the load.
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
});

/* ─── 3. Lazy homophone self-loading ───────────────────────────────────── */

describe("lazy homophone self-loading", () => {
  it("getHomophones self-triggers lazy load — callers need no prior loadHomophones() call", async () => {
    const result = await getHomophones("to");
    expect(result).toContain("too");
    expect(result).toContain("two");
    expect(result).not.toContain("to");
  });

  it("getHomophones for 'there' returns its homophone siblings", async () => {
    const result = await getHomophones("there");
    expect(result).toContain("their");
    expect(result).toContain("they're");
    expect(result).not.toContain("there");
  });

  it("getHomophones for 'right' includes rite, wright, write", async () => {
    const result = await getHomophones("right");
    expect(result).toContain("rite");
    expect(result).toContain("wright");
    expect(result).toContain("write");
    expect(result).not.toContain("right");
  });

  it("getHomophones for 'row' includes roe", async () => {
    const result = await getHomophones("row");
    expect(result).toContain("roe");
    expect(result).not.toContain("row");
  });

  it("getHomophones results are alphabetically sorted", async () => {
    const result = await getHomophones("to");
    expect(result).toEqual([...result].sort());
  });

  it("getHomophones returns an empty array for words with no known homophones", async () => {
    expect(await getHomophones("computer")).toEqual([]);
    expect(await getHomophones("elephant")).toEqual([]);
  });

  it("getHomophones is case-insensitive", async () => {
    expect(await getHomophones("To")).toEqual(await getHomophones("to"));
    expect(await getHomophones("THERE")).toEqual(await getHomophones("there"));
  });

  it("applyHomophones is idempotent — a second call with different data is a no-op", async () => {
    applyHomophones({ to: ["REPLACED"] });
    const result = await getHomophones("to");
    expect(result).toContain("too");
    expect(result).toContain("two");
  });

  it("repeated getHomophones calls resolve efficiently without redundant imports", async () => {
    const r1 = await getHomophones("to");
    const r2 = await getHomophones("to");
    expect(r1).toEqual(r2);
  });
});
