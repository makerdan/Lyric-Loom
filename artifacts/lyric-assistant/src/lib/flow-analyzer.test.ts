import { describe, it, expect } from "vitest";
import { analyzeFlow, lineSyllables } from "./flow-analyzer";
import type { LyricLine, LyricSection, ParsedLyrics } from "./lyric-parser";

/* ------------------------------------------------------------------ */
/* Helpers                                                               */
/* ------------------------------------------------------------------ */

function makeLine(id: string, text: string, lineIndex = 0): LyricLine {
  return { id, text, lineIndex };
}

function makeSection(
  id: string,
  label: string,
  type: LyricSection["type"],
  lines: LyricLine[],
): LyricSection {
  return { id, label, type, lines };
}

function makeSong(...sections: LyricSection[]): ParsedLyrics {
  return { sections, totalLines: sections.reduce((n, s) => n + s.lines.length, 0) };
}

/**
 * These mirror the private helpers in flow-analyzer.ts so the tests can
 * independently derive expected values from the raw lineSyllables counts.
 */
function mean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
}

/* ------------------------------------------------------------------ */
/* analyzeFlow — result map structure                                   */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — result map structure", () => {
  it("returns an entry for every section in the parsed lyrics", () => {
    const s1 = makeSection("s1", "Verse 1", "verse", [makeLine("l1", "run fast")]);
    const s2 = makeSection("s2", "Chorus", "chorus", [makeLine("l2", "fly high")]);
    const song = makeSong(s1, s2);

    const result = analyzeFlow(song);
    expect(result.size).toBe(2);
    expect(result.has("s1")).toBe(true);
    expect(result.has("s2")).toBe(true);
  });

  it("returns an empty map for a song with no sections", () => {
    const song: ParsedLyrics = { sections: [], totalLines: 0 };
    const result = analyzeFlow(song);
    expect(result.size).toBe(0);
  });

  it("sectionId on each entry matches the map key", () => {
    const sec = makeSection("abc", "Verse 1", "verse", [makeLine("l1", "sky")]);
    const song = makeSong(sec);
    const result = analyzeFlow(song);
    expect(result.get("abc")!.sectionId).toBe("abc");
  });
});

/* ------------------------------------------------------------------ */
/* analyzeFlow — single-line section                                    */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — single-line section", () => {
  it("returns variance = 0 and isConsistent = true for a one-line section", () => {
    const line = makeLine("l1", "running", 0);
    const sec = makeSection("s1", "Verse 1", "verse", [line]);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.variance).toBe(0);
    expect(data.isConsistent).toBe(true);
  });

  it("returns no outliers for a one-line section (too few lines for detection)", () => {
    const line = makeLine("l1", "running", 0);
    const sec = makeSection("s1", "Verse 1", "verse", [line]);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.outlierLineIds.size).toBe(0);
  });

  it("avgSyllables equals lineSyllables of the single line", () => {
    const text = "beautiful";
    const line = makeLine("l1", text, 0);
    const sec = makeSection("s1", "Verse 1", "verse", [line]);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.avgSyllables).toBe(+lineSyllables(text).toFixed(1));
  });
});

/* ------------------------------------------------------------------ */
/* analyzeFlow — two-line section                                       */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — two-line section", () => {
  it("returns no outliers for a two-line section (too few lines for detection)", () => {
    const l1 = makeLine("l1", "run", 0);
    const l2 = makeLine("l2", "extraordinary sophisticated multidimensional", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [l1, l2]);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.outlierLineIds.size).toBe(0);
  });

  it("computes correct avg and variance for a two-line section", () => {
    const texts = ["run fast now", "sky above"];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const expectedAvg = +mean(syllables).toFixed(1);
    const expectedVariance = +stdDev(syllables).toFixed(1);

    expect(data.avgSyllables).toBe(expectedAvg);
    expect(data.variance).toBe(expectedVariance);
  });
});

/* ------------------------------------------------------------------ */
/* analyzeFlow — all-equal syllable counts                              */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — all-equal syllable counts", () => {
  it("returns variance = 0 when every line has the same syllable count", () => {
    const lines = [
      makeLine("l1", "cat", 0),
      makeLine("l2", "dog", 1),
      makeLine("l3", "hat", 2),
      makeLine("l4", "bat", 3),
    ];
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.variance).toBe(0);
  });

  it("isConsistent = true when every line has the same syllable count", () => {
    const lines = [
      makeLine("l1", "cat", 0),
      makeLine("l2", "dog", 1),
      makeLine("l3", "hat", 2),
      makeLine("l4", "bat", 3),
    ];
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.isConsistent).toBe(true);
  });

  it("returns no outliers when every line has the same syllable count", () => {
    const lines = [
      makeLine("l1", "cat", 0),
      makeLine("l2", "dog", 1),
      makeLine("l3", "hat", 2),
      makeLine("l4", "bat", 3),
    ];
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.outlierLineIds.size).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* analyzeFlow — multi-line corpus: parity with lineSyllables math      */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — multi-line corpus parity", () => {
  it("avgSyllables matches mean(lineSyllables(each line)) rounded to 1 decimal", () => {
    const texts = [
      "run",
      "run fast now",
      "fly into the morning light",
      "she walks beneath a rising sun today",
    ];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const expected = +mean(syllables).toFixed(1);
    expect(data.avgSyllables).toBe(expected);
  });

  it("variance matches population stdDev(lineSyllables(each line)) rounded to 1 decimal", () => {
    const texts = [
      "run",
      "run fast now",
      "fly into the morning light",
      "she walks beneath a rising sun today",
    ];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const expected = +stdDev(syllables).toFixed(1);
    expect(data.variance).toBe(expected);
  });

  it("isConsistent is true when variance is below 2.5", () => {
    const texts = ["run fast", "fly high", "walk slow", "stay near"];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const sec = makeSection("s1", "Chorus", "chorus", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const sd = stdDev(syllables);
    expect(data.isConsistent).toBe(sd < 2.5);
  });

  it("isConsistent reflects the computed stdDev for a spread-out section", () => {
    const texts = [
      "go",
      "running fast through the deep dark forest at night",
      "fly",
      "she wandered alone through extraordinary quiet fields",
    ];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const sd = stdDev(syllables);
    expect(data.isConsistent).toBe(sd < 2.5);
  });
});

/* ------------------------------------------------------------------ */
/* analyzeFlow — outlier detection                                      */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — outlierLineIds", () => {
  it("flags a line whose deviation from mean exceeds max(sd×1.3, 2)", () => {
    const texts = [
      "cat",
      "dog runs",
      "bird sings",
      "extraordinary sophisticated multidimensional representation",
    ];
    const lineIds = ["l1", "l2", "l3", "l4-outlier"];
    const lines = texts.map((t, i) => makeLine(lineIds[i]!, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const avg = mean(syllables);
    const sd = stdDev(syllables);
    const threshold = Math.max(sd * 1.3, 2);

    const expectedOutliers = new Set(
      lineIds.filter((_, i) => Math.abs(syllables[i]! - avg) > threshold),
    );
    expect(data.outlierLineIds).toEqual(expectedOutliers);
    expect(data.outlierLineIds.has("l4-outlier")).toBe(true);
  });

  it("does not flag any lines when all lines are close to the mean", () => {
    const texts = ["run fast now", "fly so high", "walk with grace", "sing along well"];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const avg = mean(syllables);
    const sd = stdDev(syllables);
    const threshold = Math.max(sd * 1.3, 2);

    const anyOutlier = syllables.some((s) => Math.abs(s - avg) > threshold);
    expect(anyOutlier).toBe(false);
    expect(data.outlierLineIds.size).toBe(0);
  });

  it("outlierLineIds matches the set of lines whose |syllables − mean| > max(sd×1.3, 2)", () => {
    const texts = [
      "go",
      "run now fast",
      "she walks with ease",
      "extraordinary sophisticated multidimensional representation journey",
      "sky",
    ];
    const lineIds = ["l1", "l2", "l3", "l4", "l5"];
    const lines = texts.map((t, i) => makeLine(lineIds[i]!, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const avg = mean(syllables);
    const sd = stdDev(syllables);
    const threshold = Math.max(sd * 1.3, 2);

    const expectedOutliers = new Set(
      lineIds.filter((_, i) => Math.abs(syllables[i]! - avg) > threshold),
    );
    expect(data.outlierLineIds).toEqual(expectedOutliers);
  });

  it("outlierLineIds contains Set of string IDs (not line objects)", () => {
    const texts = ["cat", "dog runs now", "bird flies high today", "extraordinary"];
    const lines = texts.map((t, i) => makeLine(`line-${i}`, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    for (const id of data.outlierLineIds) {
      expect(typeof id).toBe("string");
    }
  });
});

/* ------------------------------------------------------------------ */
/* analyzeFlow — isConsistent threshold                                 */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — isConsistent threshold", () => {
  it("isConsistent = false when stdDev is >= 2.5", () => {
    const texts = [
      "go",
      "run now fast please hurry",
      "sky",
      "extraordinary sophisticated representation journey unfolds beautifully",
    ];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const sec = makeSection("s1", "Verse 1", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const syllables = texts.map(lineSyllables);
    const sd = stdDev(syllables);
    expect(data.isConsistent).toBe(sd < 2.5);
    if (sd >= 2.5) {
      expect(data.isConsistent).toBe(false);
    }
  });

  it("isConsistent = true for a tightly uniform section", () => {
    const texts = ["run fast", "fly high", "stand tall", "move quick"];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const sec = makeSection("s1", "Chorus", "chorus", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.isConsistent).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* analyzeFlow — empty / whitespace-only line filtering                 */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — empty and whitespace-only line filtering", () => {
  it("does not let an empty line affect avgSyllables of non-empty lines", () => {
    const texts = ["run fast now", "fly into the light", "walk with grace"];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const emptyLine = makeLine("empty", "", 3);
    const sec = makeSection("s1", "Verse 1", "verse", [...lines, emptyLine]);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const expectedSyllables = texts.map(lineSyllables);
    const expectedAvg = +mean(expectedSyllables).toFixed(1);
    expect(data.avgSyllables).toBe(expectedAvg);
  });

  it("does not let a whitespace-only line affect avgSyllables of non-empty lines", () => {
    const texts = ["run fast now", "fly into the light", "walk with grace"];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const spaceLine = makeLine("space", "   \t  ", 3);
    const sec = makeSection("s1", "Verse 1", "verse", [...lines, spaceLine]);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    const expectedSyllables = texts.map(lineSyllables);
    const expectedVariance = +stdDev(expectedSyllables).toFixed(1);
    expect(data.variance).toBe(expectedVariance);
  });

  it("does not add an empty line to outlierLineIds", () => {
    // A 0-syllable empty line would appear as a massive outlier without filtering
    const texts = ["run fast", "fly high", "walk slow", "stay near"];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const emptyLine = makeLine("empty-separator", "", 4);
    const sec = makeSection("s1", "Verse 1", "verse", [...lines, emptyLine]);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.outlierLineIds.has("empty-separator")).toBe(false);
  });

  it("does not add a whitespace-only line to outlierLineIds", () => {
    const texts = ["run fast", "fly high", "walk slow", "stay near"];
    const lines = texts.map((t, i) => makeLine(`l${i}`, t, i));
    const spaceLine = makeLine("ws-separator", "   ", 4);
    const sec = makeSection("s1", "Verse 1", "verse", [...lines, spaceLine]);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.outlierLineIds.has("ws-separator")).toBe(false);
  });

  it("outlierLineIds for non-empty lines is identical with or without a blank separator", () => {
    const texts = [
      "go",
      "run now fast",
      "she walks with ease",
      "extraordinary sophisticated multidimensional representation journey",
      "sky",
    ];
    const lineIds = ["l1", "l2", "l3", "l4", "l5"];
    const linesWithout = texts.map((t, i) => makeLine(lineIds[i]!, t, i));
    const secWithout = makeSection("s-noblank", "Verse", "verse", linesWithout);

    const linesWithBlank = [
      ...texts.map((t, i) => makeLine(lineIds[i]!, t, i)),
      makeLine("blank", "", 5),
    ];
    const secWithBlank = makeSection("s-blank", "Verse", "verse", linesWithBlank);

    const result = analyzeFlow(makeSong(secWithout, secWithBlank));
    const without = result.get("s-noblank")!;
    const withBlank = result.get("s-blank")!;

    expect(withBlank.avgSyllables).toBe(without.avgSyllables);
    expect(withBlank.variance).toBe(without.variance);
    expect(withBlank.outlierLineIds).toEqual(without.outlierLineIds);
  });

  it("a section that is entirely blank lines produces avgSyllables = 0 and no outliers", () => {
    const lines = [
      makeLine("b1", "", 0),
      makeLine("b2", "  ", 1),
      makeLine("b3", "\t", 2),
    ];
    const sec = makeSection("s1", "Spacer", "verse", lines);
    const song = makeSong(sec);
    const data = analyzeFlow(song).get("s1")!;

    expect(data.avgSyllables).toBe(0);
    expect(data.outlierLineIds.size).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* analyzeFlow — multiple sections are independent                      */
/* ------------------------------------------------------------------ */

describe("analyzeFlow — multi-section independence", () => {
  it("each section's data is computed independently", () => {
    const sec1Lines = ["run", "fly high now", "walk with grace today"].map((t, i) =>
      makeLine(`s1-l${i}`, t, i),
    );
    const sec2Lines = ["extraordinary sophisticated", "go", "she wanders through the light"].map(
      (t, i) => makeLine(`s2-l${i}`, t, i),
    );

    const s1 = makeSection("s1", "Verse 1", "verse", sec1Lines);
    const s2 = makeSection("s2", "Chorus", "chorus", sec2Lines);
    const song = makeSong(s1, s2);
    const result = analyzeFlow(song);

    const d1 = result.get("s1")!;
    const d2 = result.get("s2")!;

    const syl1 = sec1Lines.map((l) => lineSyllables(l.text));
    const syl2 = sec2Lines.map((l) => lineSyllables(l.text));

    expect(d1.avgSyllables).toBe(+mean(syl1).toFixed(1));
    expect(d2.avgSyllables).toBe(+mean(syl2).toFixed(1));
    expect(d1.variance).toBe(+stdDev(syl1).toFixed(1));
    expect(d2.variance).toBe(+stdDev(syl2).toFixed(1));
  });
});
