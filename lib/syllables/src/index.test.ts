import { describe, it, expect } from "vitest";
import { countSyllables, lineSyllables } from "./index";

describe("countSyllables", () => {
  it("returns 0 for empty / non-letter input", () => {
    expect(countSyllables("")).toBe(0);
    expect(countSyllables("123!?")).toBe(0);
  });

  it("treats short words (<= 2 letters) as 1 syllable", () => {
    expect(countSyllables("a")).toBe(1);
    expect(countSyllables("hi")).toBe(1);
  });

  it("counts vowel groups for longer words", () => {
    expect(countSyllables("night")).toBe(1);
    expect(countSyllables("hello")).toBe(2);
    expect(countSyllables("beautiful")).toBeGreaterThan(1);
  });

  it("strips silent trailing 'es' / 'ed' / non-l-vowel + 'e'", () => {
    // "change" → "chang" then 1 vowel group
    expect(countSyllables("change")).toBe(1);
    expect(countSyllables("changes")).toBe(countSyllables("change"));
    // "walked" strips "ed" → "walk" → 1 vowel group
    expect(countSyllables("walked")).toBe(1);
  });

  it("ignores punctuation", () => {
    expect(countSyllables("night,")).toBe(countSyllables("night"));
  });
});

describe("lineSyllables", () => {
  it("returns 0 for empty / whitespace-only strings", () => {
    expect(lineSyllables("")).toBe(0);
    expect(lineSyllables("   ")).toBe(0);
  });

  it("sums per-word counts", () => {
    expect(lineSyllables("hello world")).toBe(3);
  });

  it("handles a single one-syllable word", () => {
    expect(lineSyllables("night")).toBe(1);
  });
});
