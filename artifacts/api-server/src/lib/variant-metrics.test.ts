import { describe, it, expect } from "vitest";
import {
  lineSyllables,
  computeSyllableConsistency,
  computeRhymeStrength,
} from "./variant-metrics.js";

/* ------------------------------------------------------------------ */
/* lineSyllables                                                        */
/* ------------------------------------------------------------------ */

describe("lineSyllables", () => {
  it("counts syllables in a simple two-word phrase", () => {
    expect(lineSyllables("hello world")).toBe(3);
  });

  it("returns 0 for an empty string", () => {
    expect(lineSyllables("")).toBe(0);
  });

  it("returns 0 for a whitespace-only string", () => {
    expect(lineSyllables("   ")).toBe(0);
  });

  it("handles a single one-syllable word", () => {
    expect(lineSyllables("night")).toBe(1);
  });

  it("ignores punctuation when counting syllables", () => {
    const withPunct = lineSyllables("night,");
    const withoutPunct = lineSyllables("night");
    expect(withPunct).toBe(withoutPunct);
  });

  it("handles a multi-syllable word and returns a count greater than 1", () => {
    expect(lineSyllables("beautiful")).toBeGreaterThan(1);
  });
});

/* ------------------------------------------------------------------ */
/* computeSyllableConsistency                                           */
/* ------------------------------------------------------------------ */

describe("computeSyllableConsistency", () => {
  it("returns 100 when variant lines are identical to originals", () => {
    const lines = ["Walk through the night", "Stars align in the sky"];
    expect(computeSyllableConsistency(lines, lines)).toBe(100);
  });

  it("returns 100 when both arrays are empty", () => {
    expect(computeSyllableConsistency([], [])).toBe(100);
  });

  it("returns a lower score when syllable counts differ significantly", () => {
    const orig = ["I walked"];
    const variant = ["I stumbled along the darkened forgotten path"];
    const score = computeSyllableConsistency(orig, variant);
    expect(score).toBeLessThan(100);
    expect(score).toBeGreaterThanOrEqual(0);
  });

  it("returns a value in [0, 100] for any input", () => {
    const orig = ["Short line"];
    const variant = ["An extremely verbose line with many extra syllables added"];
    const score = computeSyllableConsistency(orig, variant);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("returns an integer", () => {
    const lines = ["Stars fall down", "Into the sea below"];
    const score = computeSyllableConsistency(lines, ["Stars fall down", "Into the sea below"]);
    expect(Number.isInteger(score)).toBe(true);
  });

  it("scores two lines with similar syllable counts close to 100", () => {
    const orig = ["Walk through the night", "Stars align in the sky"];
    const variant = ["Run through the dark", "Moons arise in the sky"];
    const score = computeSyllableConsistency(orig, variant);
    expect(score).toBeGreaterThanOrEqual(80);
  });
});

/* ------------------------------------------------------------------ */
/* computeRhymeStrength                                                 */
/* ------------------------------------------------------------------ */

describe("computeRhymeStrength", () => {
  it("returns 50 for a single line (no pairs to compare)", () => {
    expect(computeRhymeStrength(["Only line here"])).toBe(50);
  });

  it("returns 50 for an empty array", () => {
    expect(computeRhymeStrength([])).toBe(50);
  });

  it("returns a higher score for perfectly rhyming pairs", () => {
    const score = computeRhymeStrength(["I walked by the light", "And danced through the night"]);
    expect(score).toBeGreaterThan(50);
  });

  it("returns a value in [0, 100] for any input", () => {
    const score = computeRhymeStrength(["hello world", "foo bar baz"]);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("returns an integer", () => {
    const score = computeRhymeStrength(["night", "light", "bright"]);
    expect(Number.isInteger(score)).toBe(true);
  });

  it("gives a score above 50 when end-words share the same vowel+tail phoneme", () => {
    const score = computeRhymeStrength(["shine", "mine", "vine", "line"]);
    expect(score).toBeGreaterThan(50);
  });

  it("handles lines with punctuation without error", () => {
    const score = computeRhymeStrength(["Stars fall, night!", "Calls from afar — bright."]);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("does not count identical end-words as a rhyme pair", () => {
    const withIdentical = computeRhymeStrength(["night", "night"]);
    const withRhyme = computeRhymeStrength(["night", "light"]);
    expect(withRhyme).toBeGreaterThanOrEqual(withIdentical);
  });
});
