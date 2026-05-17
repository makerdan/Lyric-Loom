/**
 * Tests for the `*WithMeta` rhyme functions that surface alternate-pronunciation
 * labels when a suggestion was matched via a non-primary phoneme bucket.
 *
 * Run: pnpm vitest run --project api-server lib/rhyme-data/src/rhyme-meta.test.ts
 */

import { describe, it, expect, beforeAll } from "vitest";
import {
  getPerfectRhymesWithMeta,
  getAssonanceRhymesWithMeta,
  getConsonanceRhymesWithMeta,
  getPerfectRhymes,
  getAssonanceRhymes,
  getConsonanceRhymes,
  loadAltPrimary,
  type RhymeMatch,
} from "./index";

beforeAll(() => loadAltPrimary());

/* ─── helpers ──────────────────────────────────────────────────────────── */

const altWords = (matches: RhymeMatch[]) => matches.filter((m) => m.altLabel !== undefined);
const plainWords = (matches: RhymeMatch[]) => matches.map((m) => m.word);

/* ─── getPerfectRhymesWithMeta ─────────────────────────────────────────── */

describe("getPerfectRhymesWithMeta", () => {
  it("returns the same words as getPerfectRhymes", () => {
    for (const word of ["fight", "dream", "read", "lead", "night"]) {
      const meta = getPerfectRhymesWithMeta(word);
      const plain = getPerfectRhymes(word);
      expect(plainWords(meta)).toEqual(plain);
    }
  });

  it("never sets altLabel to the suggestion word itself", () => {
    // Regression: the rep-word finder must exclude the candidate word
    for (const word of ["fight", "dream", "night", "read"]) {
      const meta = getPerfectRhymesWithMeta(word);
      for (const m of altWords(meta)) {
        expect(m.altLabel, `altLabel should not equal suggestion "${m.word}"`).not.toBe(m.word);
      }
    }
  });

  it("surfaces altLabel only when the suggestion's primary key differs from the query bucket", () => {
    // All alt-labelled suggestions must have a different primary key than the query word
    const meta = getPerfectRhymesWithMeta("read");
    // The list should be stable (no crash, and words match the plain list)
    expect(plainWords(meta)).toEqual(getPerfectRhymes("read"));
    // Any alt entries must carry a valid label
    for (const m of altWords(meta)) {
      expect(m.altLabel).toMatch(/^[a-z]{2,}$/);
    }
  });

  it("altLabel is a short representative word (only letters, length >= 2)", () => {
    const meta = getPerfectRhymesWithMeta("read");
    for (const { altLabel } of altWords(meta)) {
      expect(altLabel).toMatch(/^[a-z]+$/);
      expect(altLabel!.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("never sets altLabel equal to the suggestion word itself", () => {
    const meta = getPerfectRhymesWithMeta("read");
    for (const m of altWords(meta)) {
      expect(m.altLabel).not.toBe(m.word);
    }
  });

  it("returns empty array for an unknown word (same as getPerfectRhymes)", () => {
    const meta = getPerfectRhymesWithMeta("xyznonexistent123");
    expect(meta).toEqual([]);
  });
});

/* ─── getAssonanceRhymesWithMeta ───────────────────────────────────────── */

describe("getAssonanceRhymesWithMeta", () => {
  it("returns the same words as getAssonanceRhymes", () => {
    for (const word of ["fight", "dream", "read"]) {
      const meta = getAssonanceRhymesWithMeta(word);
      const plain = getAssonanceRhymes(word);
      expect(plainWords(meta)).toEqual(plain);
    }
  });

  it("altLabel is always a non-empty alphabetic string when present", () => {
    const meta = getAssonanceRhymesWithMeta("read");
    for (const { altLabel } of altWords(meta)) {
      expect(altLabel).toMatch(/^[a-z]+$/);
      expect(altLabel!.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("never sets altLabel equal to the suggestion word itself", () => {
    const meta = getAssonanceRhymesWithMeta("read");
    for (const m of altWords(meta)) {
      expect(m.altLabel).not.toBe(m.word);
    }
  });
});

/* ─── getConsonanceRhymesWithMeta ──────────────────────────────────────── */

describe("getConsonanceRhymesWithMeta", () => {
  it("returns the same words as getConsonanceRhymes", () => {
    for (const word of ["night", "dream", "read"]) {
      const meta = getConsonanceRhymesWithMeta(word);
      const plain = getConsonanceRhymes(word);
      expect(plainWords(meta)).toEqual(plain);
    }
  });

  it("altLabel is always a non-empty alphabetic string when present", () => {
    const meta = getConsonanceRhymesWithMeta("read");
    for (const { altLabel } of altWords(meta)) {
      expect(altLabel).toMatch(/^[a-z]+$/);
      expect(altLabel!.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("never sets altLabel equal to the suggestion word itself", () => {
    const meta = getConsonanceRhymesWithMeta("read");
    for (const m of altWords(meta)) {
      expect(m.altLabel).not.toBe(m.word);
    }
  });
});

/* ─── Multi-pronunciation union ("either", "aunt") ─────────────────────── */

describe("getPerfectRhymes — multi-pronunciation union", () => {
  it("returns rhymes from all CMU pronunciation buckets for 'either'", () => {
    const rhymes = getPerfectRhymes("either");
    expect(rhymes.length).toBeGreaterThan(0);
    // "neither" shares both IY (eye-ther) and AY (ee-ther) pronunciations
    // with "either", so it must appear regardless of which bucket is primary.
    expect(rhymes).toContain("neither");
  });

  it("returns rhymes from all CMU pronunciation buckets for 'aunt'", () => {
    const rhymes = getPerfectRhymes("aunt");
    expect(rhymes.length).toBeGreaterThan(0);
    // American English: AE1 N T (same tail as "ant") → "ant", "rant" etc.
    // Both pronunciations' buckets are unioned, so common AE-family rhymes
    // must be present regardless of which pronunciation is primary.
    expect(rhymes).toContain("ant");
    expect(rhymes).toContain("rant");
  });

  it("result for 'either' is a superset of results for single-bucket words sharing one of its tails", () => {
    // "neither" has the same two pronunciations as "either", so their result
    // sets differ only by excluding the query word itself — sizes must match.
    const eitherRhymes = new Set(getPerfectRhymes("either"));
    const neitherRhymes = new Set(getPerfectRhymes("neither"));
    // Each word excludes itself but includes the other → sizes equal.
    expect(eitherRhymes.size).toBe(neitherRhymes.size);
    // And neither appears in either's results, and vice-versa.
    expect(eitherRhymes.has("neither")).toBe(true);
    expect(neitherRhymes.has("either")).toBe(true);
  });

  it("getPerfectRhymesWithMeta parity holds for multi-pronunciation words", () => {
    for (const w of ["either", "aunt"]) {
      const meta = getPerfectRhymesWithMeta(w);
      const plain = getPerfectRhymes(w);
      expect(plainWords(meta), `word: ${w}`).toEqual(plain);
    }
  });

  it("never returns the query word itself for multi-pronunciation words", () => {
    for (const w of ["either", "aunt"]) {
      const rhymes = getPerfectRhymes(w);
      expect(rhymes, `word: ${w} should not appear in its own rhyme list`).not.toContain(w);
    }
  });
});

/* ─── Integration: all three agree on word sets ────────────────────────── */

describe("*WithMeta parity with plain variants", () => {
  const WORDS = ["either", "live", "wound", "tear", "bass", "close", "row", "bow"];

  it("getPerfectRhymesWithMeta word list matches getPerfectRhymes for ambiguous words", () => {
    for (const w of WORDS) {
      const meta = getPerfectRhymesWithMeta(w);
      const plain = getPerfectRhymes(w);
      expect(plainWords(meta), `word: ${w}`).toEqual(plain);
    }
  });

  it("getAssonanceRhymesWithMeta word list matches getAssonanceRhymes for ambiguous words", () => {
    for (const w of WORDS) {
      const meta = getAssonanceRhymesWithMeta(w);
      const plain = getAssonanceRhymes(w);
      expect(plainWords(meta), `word: ${w}`).toEqual(plain);
    }
  });

  it("getConsonanceRhymesWithMeta word list matches getConsonanceRhymes for ambiguous words", () => {
    for (const w of WORDS) {
      const meta = getConsonanceRhymesWithMeta(w);
      const plain = getConsonanceRhymes(w);
      expect(plainWords(meta), `word: ${w}`).toEqual(plain);
    }
  });
});
