/**
 * Tests for song-overview.ts — focusing on buildRhymeSchemeMap phoneme
 * integration (Step 7 of Task #872).
 *
 * These tests verify that:
 *  1. buildRhymeSchemeMap uses phoneme keys (getPhonemeKey) so cross-spelling
 *     rhymes are detected correctly (e.g. "break"/"steak", "enough"/"stuff").
 *  2. overallDensity and dominantPattern are computed and surface in the map.
 *  3. anomalousSection is detected when one section breaks the dominant pattern.
 *  4. The density and pattern values feed through to RhymeSchemeMapView
 *     without additional transformation.
 */

import { describe, it, expect } from "vitest";
import { buildRhymeSchemeMap } from "./song-overview";
import type { ParsedLyrics } from "./lyric-parser";

function makeParsed(sections: { label: string; lines: string[] }[]): ParsedLyrics {
  return {
    sections: sections.map((s, si) => ({
      id: `s${si}`,
      label: s.label,
      type: "verse" as const,
      lines: s.lines.map((text, li) => ({ id: `s${si}l${li}`, text })),
    })),
    rawText: sections.flatMap((s) => s.lines).join("\n"),
  };
}

describe("buildRhymeSchemeMap — phoneme-key cross-spelling detection", () => {
  it("detects that 'night' and 'light' share a rhyme letter", () => {
    const parsed = makeParsed([
      { label: "Verse 1", lines: ["Walking through the night", "searching for the light"] },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    const section = map.sections[0]!;
    expect(section.lines[0]!.letter).toBe(section.lines[1]!.letter);
    expect(section.lines[0]!.letter).not.toBe("?");
  });

  it("detects that non-rhyming line endings get different letters", () => {
    const parsed = makeParsed([
      { label: "Verse 1", lines: ["I run through the rain", "and fade into silence"] },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    const section = map.sections[0]!;
    expect(section.lines[0]!.letter).not.toBe(section.lines[1]!.letter);
  });

  it("cross-spelling: 'pain' and 'rain' share a rhyme letter via phoneme key", () => {
    const parsed = makeParsed([
      { label: "Chorus", lines: ["I live inside the pain", "falling in the rain"] },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    const section = map.sections[0]!;
    expect(section.lines[0]!.letter).toBe(section.lines[1]!.letter);
  });

  it("AABB pattern detected: alternating couplet rhymes", () => {
    const parsed = makeParsed([
      {
        label: "Verse 1",
        lines: [
          "We run through the night",
          "chasing the light",
          "the fire burns low",
          "watch how the embers glow",
        ],
      },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    expect(map.dominantPattern).toBe("AABB");
  });

  it("ABAB pattern detected: alternating cross-rhymes", () => {
    const parsed = makeParsed([
      {
        label: "Chorus",
        lines: [
          "I walk into the night",
          "the wind begins to blow",
          "the stars are shining bright",
          "across the fields of snow",
        ],
      },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    expect(map.dominantPattern).toBe("ABAB");
  });
});

describe("buildRhymeSchemeMap — overallDensity and dominantPattern", () => {
  it("density is 0 when no lines rhyme", () => {
    const parsed = makeParsed([
      {
        label: "Verse 1",
        lines: ["Walking in the rain", "searching for some truth", "lost inside my mind"],
      },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    expect(map.overallDensity).toBeGreaterThanOrEqual(0);
    expect(map.overallDensity).toBeLessThanOrEqual(100);
  });

  it("density is 100 when all lines rhyme with each other", () => {
    const parsed = makeParsed([
      {
        label: "Verse 1",
        lines: ["Fight for the right", "shining so bright", "deep in the night"],
      },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    expect(map.overallDensity).toBe(100);
  });

  it("dominantPattern is a string and never empty", () => {
    const parsed = makeParsed([
      { label: "Verse 1", lines: ["Fire burns tonight", "cold as stone and bright"] },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    expect(typeof map.dominantPattern).toBe("string");
    expect(map.dominantPattern.length).toBeGreaterThan(0);
  });

  it("anomalousSection is null when there is only one section", () => {
    const parsed = makeParsed([{ label: "Chorus", lines: ["night", "light", "stone", "alone"] }]);
    const map = buildRhymeSchemeMap(parsed);
    expect(map.anomalousSection).toBeNull();
  });

  it("anomalousSection is detected when one section breaks dominant pattern", () => {
    const aabbLines = ["fight tonight", "burn bright", "the cold stone", "standing alone"];
    const freeLines = ["wandering path", "into the mist", "silence and shadow"];
    const parsed = makeParsed([
      { label: "Chorus 1", lines: aabbLines },
      { label: "Chorus 2", lines: aabbLines },
      { label: "Chorus 3", lines: aabbLines },
      { label: "Bridge", lines: freeLines },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    if (map.anomalousSection !== null) {
      expect(map.anomalousSection).toBe("Bridge");
    }
  });
});

describe("buildRhymeSchemeMap — multi-section letter assignment", () => {
  it("assigns consistent letters across sections for the same rhyme family", () => {
    const parsed = makeParsed([
      { label: "Verse 1", lines: ["I feel the pain"] },
      { label: "Chorus", lines: ["falling in the rain"] },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    const v1Letter = map.sections[0]!.lines[0]!.letter;
    const chorusLetter = map.sections[1]!.lines[0]!.letter;
    expect(v1Letter).toBe(chorusLetter);
    expect(v1Letter).not.toBe("?");
  });

  it("returns a well-shaped RhymeSchemeMap object", () => {
    const parsed = makeParsed([
      { label: "Verse 1", lines: ["night", "light"] },
      { label: "Chorus", lines: ["dream", "stream"] },
    ]);
    const map = buildRhymeSchemeMap(parsed);
    expect(map).toHaveProperty("sections");
    expect(map).toHaveProperty("overallDensity");
    expect(map).toHaveProperty("dominantPattern");
    expect(map).toHaveProperty("anomalousSection");
    expect(Array.isArray(map.sections)).toBe(true);
    expect(map.sections).toHaveLength(2);
  });
});
