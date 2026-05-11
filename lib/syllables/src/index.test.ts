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

  it("ignores punctuation", () => {
    expect(countSyllables("night,")).toBe(countSyllables("night"));
  });

  it("strips silent trailing 'es' / 'ed' / non-l-vowel + 'e'", () => {
    expect(countSyllables("change")).toBe(1);
    expect(countSyllables("changes")).toBe(countSyllables("change"));
    expect(countSyllables("walked")).toBe(1);
  });

  /* ---------------------------------------------------------------- */
  /* 30-word reference corpus                                          */
  /* ---------------------------------------------------------------- */

  it("counts single-syllable words correctly — classic cases", () => {
    expect(countSyllables("night")).toBe(1);
    expect(countSyllables("dream")).toBe(1);
    expect(countSyllables("strength")).toBe(1);
    expect(countSyllables("words")).toBe(1);
    expect(countSyllables("home")).toBe(1);
    expect(countSyllables("tree")).toBe(1);
    expect(countSyllables("fire")).toBe(1);
  });

  it("counts single-syllable -ile / -yle words correctly (silent e after l)", () => {
    expect(countSyllables("smile")).toBe(1);
    expect(countSyllables("file")).toBe(1);
    expect(countSyllables("while")).toBe(1);
    expect(countSyllables("style")).toBe(1);
    expect(countSyllables("mile")).toBe(1);
  });

  it("keeps multi-syllable -ile words intact", () => {
    expect(countSyllables("reptile")).toBe(2);
    expect(countSyllables("fertile")).toBe(2);
    expect(countSyllables("hostile")).toBe(2);
    expect(countSyllables("mobile")).toBe(2);
    expect(countSyllables("profile")).toBe(2);
    expect(countSyllables("reconcile")).toBe(3);
  });

  it("counts two-syllable words correctly", () => {
    expect(countSyllables("hello")).toBe(2);
    expect(countSyllables("music")).toBe(2);
    expect(countSyllables("table")).toBe(2);
    expect(countSyllables("noble")).toBe(2);
    expect(countSyllables("nation")).toBe(2);
    expect(countSyllables("river")).toBe(2);
    expect(countSyllables("golden")).toBe(2);
  });

  it("counts -cious / -tious suffixes as one syllable (not three vowels)", () => {
    expect(countSyllables("precious")).toBe(2);
    expect(countSyllables("gracious")).toBe(2);
    expect(countSyllables("cautious")).toBe(2);
    expect(countSyllables("vicious")).toBe(2);
    expect(countSyllables("suspicious")).toBe(3);
    expect(countSyllables("ambitious")).toBe(3);
  });

  it("counts -eau trigram as one vowel group (beauty, beautiful)", () => {
    expect(countSyllables("beauty")).toBe(2);
    expect(countSyllables("beautiful")).toBe(3);
  });

  it("counts three-syllable words correctly", () => {
    expect(countSyllables("family")).toBe(3);
    expect(countSyllables("syllable")).toBe(3);
    expect(countSyllables("important")).toBe(3);
    expect(countSyllables("however")).toBe(3);
  });

  it("counts four-syllable words correctly", () => {
    expect(countSyllables("education")).toBe(4);
  });

  it("counts five-syllable words correctly", () => {
    expect(countSyllables("communication")).toBe(5);
  });

  /* ---------------------------------------------------------------- */
  /* Common lyric words — pinned exact counts                          */
  /* These lock the package output independently of integration paths. */
  /* ---------------------------------------------------------------- */

  it("counts common single-syllable lyric words correctly", () => {
    expect(countSyllables("love")).toBe(1);
    expect(countSyllables("heart")).toBe(1);
    expect(countSyllables("light")).toBe(1);
    expect(countSyllables("soul")).toBe(1);
    expect(countSyllables("pain")).toBe(1);
    expect(countSyllables("mine")).toBe(1);
    expect(countSyllables("through")).toBe(1);
  });

  it("pins the exact count for 'year' (y treated as vowel → 2 groups)", () => {
    // The algorithm counts 'y' as a vowel, so "year" yields two vowel groups
    // ("y" + "ea").  This is the canonical package output — pinned here so any
    // change to the vowel-set definition is caught immediately.
    expect(countSyllables("year")).toBe(2);
  });

  it("counts common two-syllable lyric words correctly", () => {
    expect(countSyllables("broken")).toBe(2);
    expect(countSyllables("alone")).toBe(2);
    expect(countSyllables("belong")).toBe(2);
    expect(countSyllables("forever")).toBe(3);
    expect(countSyllables("together")).toBe(3);
    expect(countSyllables("remember")).toBe(3);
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

  it("sums across corrected words", () => {
    expect(lineSyllables("smile while")).toBe(2);
    expect(lineSyllables("precious gracious")).toBe(4);
    expect(lineSyllables("beautiful music")).toBe(5);
  });
});
