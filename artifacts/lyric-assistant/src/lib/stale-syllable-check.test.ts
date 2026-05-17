import { describe, it, expect } from "vitest";
import { findStaleSyllableWords } from "./stale-syllable-check";

describe("findStaleSyllableWords", () => {
  it("returns empty array for empty lyrics", () => {
    expect(findStaleSyllableWords("")).toEqual([]);
    expect(findStaleSyllableWords("   ")).toEqual([]);
  });

  it("returns empty array when no affected words are present", () => {
    expect(findStaleSyllableWords("I walk the line every night")).toEqual([]);
    expect(findStaleSyllableWords("love and fire and soul")).toEqual([]);
  });

  it("detects 'rose' (2→1)", () => {
    const result = findStaleSyllableWords("A rose by any other name");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ word: "rose", oldCount: 2, newCount: 1 });
  });

  it("detects 'coupe' (2→1)", () => {
    const result = findStaleSyllableWords("riding in my coupe down the street");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ word: "coupe", oldCount: 2, newCount: 1 });
  });

  it("detects 'coupes' (2→1)", () => {
    const result = findStaleSyllableWords("two coupes in the lot");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ word: "coupes", oldCount: 2, newCount: 1 });
  });

  it("detects 'resume' (3→2)", () => {
    const result = findStaleSyllableWords("let the beat resume");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ word: "resume", oldCount: 3, newCount: 2 });
  });

  it("detects 'expose' (3→2)", () => {
    const result = findStaleSyllableWords("gonna expose the truth tonight");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ word: "expose", oldCount: 3, newCount: 2 });
  });

  it("is case-insensitive", () => {
    expect(findStaleSyllableWords("A ROSE bloomed")).toHaveLength(1);
    expect(findStaleSyllableWords("Rose and thorns")).toHaveLength(1);
    expect(findStaleSyllableWords("COUPE life")).toHaveLength(1);
    expect(findStaleSyllableWords("RESUME the flow")).toHaveLength(1);
    expect(findStaleSyllableWords("EXPOSE the fake")).toHaveLength(1);
  });

  it("does NOT match substrings — whole-word only", () => {
    expect(findStaleSyllableWords("rosed")).toEqual([]);
    expect(findStaleSyllableWords("rosebud")).toEqual([]);
    expect(findStaleSyllableWords("exposed")).toEqual([]);
    expect(findStaleSyllableWords("resumed")).toEqual([]);
    expect(findStaleSyllableWords("coupes-de-grace")).toHaveLength(1); // hyphen is a word boundary
  });

  it("detects multiple affected words in the same lyrics", () => {
    const lyrics = "I rose above it all and expose the pain, resume my reign";
    const result = findStaleSyllableWords(lyrics);
    const words = result.map((r) => r.word);
    expect(words).toContain("rose");
    expect(words).toContain("expose");
    expect(words).toContain("resume");
    expect(result).toHaveLength(3);
  });

  it("handles multi-line lyrics", () => {
    const lyrics = `[Verse 1]
I drive my coupe through the rain
And rose petals fall

[Chorus]
I expose the game
Resume my reign`;
    const result = findStaleSyllableWords(lyrics);
    const words = result.map((r) => r.word);
    expect(words).toContain("coupe");
    expect(words).toContain("rose");
    expect(words).toContain("expose");
    expect(words).toContain("resume");
  });

  it("returns each affected word at most once even if it appears multiple times", () => {
    const lyrics = "rose rose rose coupe coupe";
    const result = findStaleSyllableWords(lyrics);
    expect(result.filter((r) => r.word === "rose")).toHaveLength(1);
    expect(result.filter((r) => r.word === "coupe")).toHaveLength(1);
  });
});
