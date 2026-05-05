import { describe, it, expect } from "vitest";
import { buildConnectionMap } from "./connection-map";
import { buildConnections, analyzeLineFiveD } from "./deconstructor";
import type { FiveDResult, ConnectionLink } from "./deconstructor";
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

function makeResult(connectionMap: ConnectionLink[]): FiveDResult {
  return {
    lineId: "line-0",
    quote: "test line",
    sectionLabel: "Verse 1",
    dimensions: {
      literalMeaning: "",
      metaphorEngine: { deviceType: "Conceptual", explanation: "" },
      literaryDevices: [],
      emotionalContribution: { mood: "Neutral", intensity: 5, role: "Builder" },
      cohesionSummary: "",
    },
    singability: { syllables: 8, score: 10, idealMin: 6, idealMax: 10 },
    connectionMap,
    cohesion: { score: 50, hasRhyme: false, hasMotifEcho: false, crossSectionCount: 0 },
  };
}

/* ------------------------------------------------------------------ */
/* buildConnectionMap — always emits all five groups                    */
/* ------------------------------------------------------------------ */

describe("buildConnectionMap — group structure", () => {
  it("returns exactly five groups in order: rhyme, echo, motif, theme, structure", () => {
    const result = buildConnectionMap(makeResult([]));
    const types = result.map((g) => g.type);
    expect(types).toEqual(["rhyme", "echo", "motif", "theme", "structure"]);
  });

  it("every group has the expected label, color, and accentClass", () => {
    const result = buildConnectionMap(makeResult([]));
    const byType = Object.fromEntries(result.map((g) => [g.type, g]));

    expect(byType.rhyme.label).toBe("Rhyme");
    expect(byType.echo.label).toBe("Echo");
    expect(byType.motif.label).toBe("Motif");
    expect(byType.theme.label).toBe("Theme");
    expect(byType.structure.label).toBe("Structure");

    expect(byType.rhyme.color).toBe("#a78bfa");
    expect(byType.motif.color).toBe("#fb7185");
    expect(byType.theme.color).toBe("#fbbf24");
    expect(byType.structure.color).toBe("#34d399");

    expect(byType.echo.accentClass).toContain("blue");
  });

  it("empty connectionMap produces five groups each with empty nodes arrays", () => {
    const result = buildConnectionMap(makeResult([]));
    for (const group of result) {
      expect(group.nodes).toEqual([]);
    }
  });

  it("places a rhyme connection into the rhyme group only", () => {
    const link: ConnectionLink = {
      type: "rhyme",
      lineId: "ln-1",
      sectionId: "sec-1",
      sectionLabel: "Verse 1",
      detail: 'End rhyme with "night"',
      strength: 3,
    };
    const result = buildConnectionMap(makeResult([link]));
    const byType = Object.fromEntries(result.map((g) => [g.type, g]));

    expect(byType.rhyme.nodes).toHaveLength(1);
    expect(byType.rhyme.nodes[0].lineId).toBe("ln-1");
    expect(byType.echo.nodes).toHaveLength(0);
    expect(byType.motif.nodes).toHaveLength(0);
    expect(byType.theme.nodes).toHaveLength(0);
    expect(byType.structure.nodes).toHaveLength(0);
  });

  it("places a motif connection into the motif group only", () => {
    const link: ConnectionLink = {
      type: "motif",
      lineId: "ln-2",
      sectionId: "sec-1",
      sectionLabel: "Chorus",
      detail: "Motif cluster: water/rain",
      strength: 2,
    };
    const result = buildConnectionMap(makeResult([link]));
    const byType = Object.fromEntries(result.map((g) => [g.type, g]));

    expect(byType.motif.nodes).toHaveLength(1);
    expect(byType.motif.nodes[0].detail).toBe("Motif cluster: water/rain");
    expect(byType.rhyme.nodes).toHaveLength(0);
    expect(byType.echo.nodes).toHaveLength(0);
    expect(byType.theme.nodes).toHaveLength(0);
    expect(byType.structure.nodes).toHaveLength(0);
  });

  it("places connections of all five types into their respective groups", () => {
    const links: ConnectionLink[] = [
      { type: "rhyme", lineId: "r1", sectionId: "s1", sectionLabel: "V1", detail: "", strength: 3 },
      { type: "echo", lineId: "e1", sectionId: "s1", sectionLabel: "V1", detail: "", strength: 2 },
      { type: "motif", lineId: "m1", sectionId: "s1", sectionLabel: "V1", detail: "", strength: 2 },
      { type: "theme", lineId: "t1", sectionId: "s2", sectionLabel: "C1", detail: "", strength: 1 },
      {
        type: "structure",
        lineId: "st1",
        sectionId: "s3",
        sectionLabel: "V2",
        detail: "",
        strength: 2,
      },
    ];
    const result = buildConnectionMap(makeResult(links));
    const byType = Object.fromEntries(result.map((g) => [g.type, g]));

    expect(byType.rhyme.nodes).toHaveLength(1);
    expect(byType.echo.nodes).toHaveLength(1);
    expect(byType.motif.nodes).toHaveLength(1);
    expect(byType.theme.nodes).toHaveLength(1);
    expect(byType.structure.nodes).toHaveLength(1);
  });

  it("node fields are mapped from the connection link correctly", () => {
    const link: ConnectionLink = {
      type: "theme",
      lineId: "ln-99",
      sectionId: "sec-3",
      sectionLabel: "Bridge",
      detail: "Shared theme: nature",
      strength: 4,
    };
    const result = buildConnectionMap(makeResult([link]));
    const node = result.find((g) => g.type === "theme")!.nodes[0];

    expect(node.lineId).toBe("ln-99");
    expect(node.sectionLabel).toBe("Bridge");
    expect(node.detail).toBe("Shared theme: nature");
    expect(node.strength).toBe(4);
  });
});

/* ------------------------------------------------------------------ */
/* buildConnectionMap — deduplication                                   */
/* ------------------------------------------------------------------ */

describe("buildConnectionMap — deduplication", () => {
  it("drops duplicate entries with the same type and lineId", () => {
    const links: ConnectionLink[] = [
      {
        type: "echo",
        lineId: "dup",
        sectionId: "s1",
        sectionLabel: "V1",
        detail: "first",
        strength: 2,
      },
      {
        type: "echo",
        lineId: "dup",
        sectionId: "s1",
        sectionLabel: "V1",
        detail: "second",
        strength: 3,
      },
    ];
    const result = buildConnectionMap(makeResult(links));
    const echoGroup = result.find((g) => g.type === "echo")!;

    expect(echoGroup.nodes).toHaveLength(1);
    expect(echoGroup.nodes[0].detail).toBe("first");
  });

  it("keeps entries with the same lineId but different types", () => {
    const links: ConnectionLink[] = [
      {
        type: "rhyme",
        lineId: "shared",
        sectionId: "s1",
        sectionLabel: "V1",
        detail: "",
        strength: 3,
      },
      {
        type: "echo",
        lineId: "shared",
        sectionId: "s1",
        sectionLabel: "V1",
        detail: "",
        strength: 2,
      },
    ];
    const result = buildConnectionMap(makeResult(links));
    const byType = Object.fromEntries(result.map((g) => [g.type, g]));

    expect(byType.rhyme.nodes).toHaveLength(1);
    expect(byType.echo.nodes).toHaveLength(1);
  });

  it("keeps entries with the same type but different lineIds", () => {
    const links: ConnectionLink[] = [
      { type: "motif", lineId: "m1", sectionId: "s1", sectionLabel: "V1", detail: "", strength: 2 },
      { type: "motif", lineId: "m2", sectionId: "s1", sectionLabel: "V1", detail: "", strength: 2 },
    ];
    const result = buildConnectionMap(makeResult(links));
    const motifGroup = result.find((g) => g.type === "motif")!;

    expect(motifGroup.nodes).toHaveLength(2);
  });

  it("ignores unknown connection types and does not crash", () => {
    const link = {
      type: "unknown" as never,
      lineId: "x1",
      sectionId: "s1",
      sectionLabel: "V1",
      detail: "",
      strength: 1,
    };
    const result = buildConnectionMap(makeResult([link]));
    for (const group of result) {
      expect(group.nodes).toHaveLength(0);
    }
  });
});

/* ------------------------------------------------------------------ */
/* buildConnections — rhyme detection                                   */
/* ------------------------------------------------------------------ */

describe("buildConnections — rhyme", () => {
  it("detects an end-rhyme between two lines ending with the same sound", () => {
    const line1 = makeLine("l1", "I fly into the night", 0);
    const line2 = makeLine("l2", "She hides the candle light", 0);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const rhymes = conns.filter((c) => c.type === "rhyme");
    expect(rhymes.length).toBeGreaterThan(0);
    expect(rhymes[0].lineId).toBe("l2");
  });

  it("does not produce a rhyme connection when end sounds differ", () => {
    const line1 = makeLine("l1", "I love the rain", 0);
    const line2 = makeLine("l2", "She dances in light", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const rhymes = conns.filter((c) => c.type === "rhyme" && c.lineId === "l2");
    expect(rhymes).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* buildConnections — echo detection                                    */
/* ------------------------------------------------------------------ */

describe("buildConnections — echo", () => {
  it("detects shared significant words between two lines", () => {
    const line1 = makeLine("l1", "I remember every dream that fades", 0);
    const line2 = makeLine("l2", "Every dream becomes a distant memory", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const echoes = conns.filter((c) => c.type === "echo" && c.lineId === "l2");
    expect(echoes.length).toBeGreaterThan(0);
    expect(echoes[0].detail).toContain("dream");
  });

  it("does not produce an echo when there are no shared significant words", () => {
    const line1 = makeLine("l1", "The sky is red", 0);
    const line2 = makeLine("l2", "Walk into morning", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const echoes = conns.filter((c) => c.type === "echo" && c.lineId === "l2");
    expect(echoes).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* buildConnections — motif detection (MOTIF_FIELDS)                   */
/* ------------------------------------------------------------------ */

describe("buildConnections — motif", () => {
  it("detects a water/rain motif when both lines contain rain-field words", () => {
    const line1 = makeLine("l1", "The rain pours down the river", 0);
    const line2 = makeLine("l2", "Flood and wave wash over everything", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const motifs = conns.filter((c) => c.type === "motif" && c.lineId === "l2");
    expect(motifs.length).toBeGreaterThan(0);
    expect(motifs[0].detail).toContain("water/rain");
  });

  it("detects a fire/heat motif when both lines contain fire-field words", () => {
    const line1 = makeLine("l1", "The flame burns through the ember", 0);
    const line2 = makeLine("l2", "Ash and smoke rise from the blaze", 1);
    const sec = makeSection("s1", "Chorus", "chorus", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const motifs = conns.filter((c) => c.type === "motif" && c.lineId === "l2");
    expect(motifs.length).toBeGreaterThan(0);
    expect(motifs[0].detail).toContain("fire/heat");
  });

  it("detects a light/dark motif when both lines contain light-field words", () => {
    const line1 = makeLine("l1", "The shadow fades into the glow", 0);
    const line2 = makeLine("l2", "A bright candle dims in the dark", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const motifs = conns.filter((c) => c.type === "motif" && c.lineId === "l2");
    expect(motifs.length).toBeGreaterThan(0);
    expect(motifs[0].detail).toContain("light/dark");
  });

  it("detects a digital/tech motif when both lines contain tech-field words", () => {
    const line1 = makeLine("l1", "Digital pixels form the code", 0);
    const line2 = makeLine("l2", "A glitch in the neon signal", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const motifs = conns.filter((c) => c.type === "motif" && c.lineId === "l2");
    expect(motifs.length).toBeGreaterThan(0);
    expect(motifs[0].detail).toContain("digital/tech");
  });

  it("does not produce a motif when only one line matches the motif field", () => {
    const line1 = makeLine("l1", "The rain falls softly down", 0);
    const line2 = makeLine("l2", "I run through the silent field", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const waterMotifs = conns.filter(
      (c) => c.type === "motif" && c.lineId === "l2" && c.detail.includes("water/rain"),
    );
    expect(waterMotifs).toHaveLength(0);
  });

  it("assigns motif strength between 1 and 5", () => {
    const line1 = makeLine("l1", "The rain pours down the river and floods the stream", 0);
    const line2 = makeLine("l2", "Waves wash over the current and the ocean tide", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const motifs = conns.filter((c) => c.type === "motif");
    for (const m of motifs) {
      expect(m.strength).toBeGreaterThanOrEqual(1);
      expect(m.strength).toBeLessThanOrEqual(5);
    }
  });
});

/* ------------------------------------------------------------------ */
/* buildConnections — theme detection (cross-section only)             */
/* ------------------------------------------------------------------ */

describe("buildConnections — theme", () => {
  it("detects a shared theme between lines in different sections", () => {
    const line1 = makeLine("l1", "The moon reflects on the ocean sea", 0);
    const line2 = makeLine("l2", "Stars bloom above the rain soaked earth", 0);
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Chorus", "chorus", [line2]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    const themes = conns.filter((c) => c.type === "theme" && c.lineId === "l2");
    expect(themes.length).toBeGreaterThan(0);
    expect(themes[0].detail).toContain("nature");
  });

  it("does not produce a theme connection for lines within the same section", () => {
    const line1 = makeLine("l1", "The moon reflects on the ocean sea", 0);
    const line2 = makeLine("l2", "Stars bloom above the rain soaked earth", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const themes = conns.filter((c) => c.type === "theme" && c.lineId === "l2");
    expect(themes).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* buildConnections — structure detection                               */
/* ------------------------------------------------------------------ */

describe("buildConnections — structure", () => {
  it("detects a structure connection for parallel-position lines in matching section types", () => {
    const line1 = makeLine("l1", "I walk into the morning light", 0);
    const line2 = makeLine("l2", "She walks into a fading night", 0);
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Verse 2", "verse", [line2]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    const structural = conns.filter((c) => c.type === "structure" && c.lineId === "l2");
    expect(structural.length).toBeGreaterThan(0);
    expect(structural[0].detail).toContain("Parallel position");
  });

  it("does not produce a structure connection for lines at different positions", () => {
    const line1 = makeLine("l1", "Walking into light", 0);
    const line2 = makeLine("l2", "Running through the dark", 0);
    const line3 = makeLine("l3", "She finds the open road", 1);
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Verse 2", "verse", [line2, line3]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    const structural = conns.filter((c) => c.type === "structure" && c.lineId === "l3");
    expect(structural).toHaveLength(0);
  });

  it("does not produce a structure connection between sections of different types", () => {
    const line1 = makeLine("l1", "Walking into light", 0);
    const line2 = makeLine("l2", "Running through the dark", 0);
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Chorus", "chorus", [line2]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    const structural = conns.filter((c) => c.type === "structure" && c.lineId === "l2");
    expect(structural).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* buildConnections — strength value formulas                           */
/* ------------------------------------------------------------------ */

describe("buildConnections — rhyme strength formula", () => {
  it("assigns strength 3 for a plain rhyme with no shared significant words", () => {
    const line1 = makeLine("l1", "I look at the moon night", 0);
    const line2 = makeLine("l2", "Stars fill the cool night", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const rhyme = conns.find((c) => c.type === "rhyme" && c.lineId === "l2");
    expect(rhyme).toBeDefined();
    expect(rhyme!.strength).toBe(3);
  });

  it("assigns strength 4 for a rhyme with two shared significant words", () => {
    const line1 = makeLine("l1", "I chase the fading dream tonight", 0);
    const line2 = makeLine("l2", "I chase the fading moon tonight", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const rhyme = conns.find((c) => c.type === "rhyme" && c.lineId === "l2");
    expect(rhyme).toBeDefined();
    expect(rhyme!.strength).toBe(4);
  });

  it("caps rhyme strength at 5 regardless of how many words are shared", () => {
    const line1 = makeLine("l1", "I chase every dream across every river night", 0);
    const line2 = makeLine("l2", "I chase every dream across every distant night", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const rhyme = conns.find((c) => c.type === "rhyme" && c.lineId === "l2");
    expect(rhyme).toBeDefined();
    expect(rhyme!.strength).toBe(5);
  });

  it("rhyme strength is always in [1, 5]", () => {
    const line1 = makeLine("l1", "running through the night", 0);
    const line2 = makeLine("l2", "gone far out of sight", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    for (const c of conns.filter((c) => c.type === "rhyme")) {
      expect(c.strength).toBeGreaterThanOrEqual(1);
      expect(c.strength).toBeLessThanOrEqual(5);
    }
  });
});

describe("buildConnections — echo strength formula", () => {
  it("assigns strength 1 for exactly one shared significant word", () => {
    const line1 = makeLine("l1", "I remember the storm", 0);
    const line2 = makeLine("l2", "She forget the storm", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const echo = conns.find((c) => c.type === "echo" && c.lineId === "l2");
    expect(echo).toBeDefined();
    expect(echo!.strength).toBe(1);
  });

  it("assigns strength equal to the number of shared significant words up to 4", () => {
    const line1 = makeLine("l1", "I remember every dream beyond horizon", 0);
    const line2 = makeLine("l2", "She remember every dream beyond sunset", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const echo = conns.find((c) => c.type === "echo" && c.lineId === "l2");
    expect(echo).toBeDefined();
    expect(echo!.strength).toBe(4);
  });

  it("caps echo strength at 5 when five or more significant words are shared", () => {
    const line1 = makeLine("l1", "I remember every dream beyond horizon above clouds", 0);
    const line2 = makeLine("l2", "I remember every dream beyond horizon above stars", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const echo = conns.find((c) => c.type === "echo" && c.lineId === "l2");
    expect(echo).toBeDefined();
    expect(echo!.strength).toBe(5);
  });

  it("echo strength is always in [1, 5]", () => {
    const line1 = makeLine("l1", "I remember every dream beyond river ocean mountain", 0);
    const line2 = makeLine("l2", "I remember every dream beyond river ocean valley", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    for (const c of conns.filter((c) => c.type === "echo")) {
      expect(c.strength).toBeGreaterThanOrEqual(1);
      expect(c.strength).toBeLessThanOrEqual(5);
    }
  });
});

describe("buildConnections — motif strength formula", () => {
  it("assigns strength 1 when exactly two motif-field matches exist across both lines (one each)", () => {
    const line1 = makeLine("l1", "The rain descends slowly", 0);
    const line2 = makeLine("l2", "A wave breaks here", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const motif = conns.find(
      (c) => c.type === "motif" && c.lineId === "l2" && c.detail.includes("water/rain"),
    );
    expect(motif).toBeDefined();
    expect(motif!.strength).toBe(1);
  });

  it("assigns strength 2 when two or three motif-field matches exist across both lines", () => {
    const line1 = makeLine("l1", "The rain pours down", 0);
    const line2 = makeLine("l2", "River and flood rise", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const motif = conns.find(
      (c) => c.type === "motif" && c.lineId === "l2" && c.detail.includes("water/rain"),
    );
    expect(motif).toBeDefined();
    expect(motif!.strength).toBe(2);
  });

  it("caps motif strength at 5 for a very high overlap count", () => {
    const line1 = makeLine(
      "l1",
      "Rain river ocean flood drown wave stream pour tears wash current tide",
      0,
    );
    const line2 = makeLine(
      "l2",
      "Rain river ocean flood drown wave stream pour tears wash current drops",
      1,
    );
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    const motif = conns.find(
      (c) => c.type === "motif" && c.lineId === "l2" && c.detail.includes("water/rain"),
    );
    expect(motif).toBeDefined();
    expect(motif!.strength).toBe(5);
  });

  it("motif strength is always in [1, 5]", () => {
    const line1 = makeLine("l1", "Fire flame burn ember blaze spark ignite torch inferno ash", 0);
    const line2 = makeLine("l2", "Fire flame burn ember blaze spark ignite torch smoke heat", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    for (const c of conns.filter((c) => c.type === "motif")) {
      expect(c.strength).toBeGreaterThanOrEqual(1);
      expect(c.strength).toBeLessThanOrEqual(5);
    }
  });
});

describe("buildConnections — theme strength formula", () => {
  it("assigns strength 1 for a single cross-section theme match", () => {
    const line1 = makeLine("l1", "The moon rises", 0);
    const line2 = makeLine("l2", "A star appears", 0);
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Chorus", "chorus", [line2]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    const theme = conns.find(
      (c) => c.type === "theme" && c.lineId === "l2" && c.detail.includes("nature"),
    );
    expect(theme).toBeDefined();
    expect(theme!.strength).toBe(1);
  });

  it("caps theme strength at 5 for very high overlap", () => {
    const line1 = makeLine(
      "l1",
      "sun moon star rain wind flower tree ocean sea sky earth storm river seed root bloom",
      0,
    );
    const line2 = makeLine(
      "l2",
      "sun moon star rain wind flower tree ocean sea sky earth storm river seed root bloom",
      0,
    );
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Chorus", "chorus", [line2]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    for (const c of conns.filter((c) => c.type === "theme")) {
      expect(c.strength).toBe(5);
    }
  });

  it("theme strength is always in [1, 5]", () => {
    const line1 = makeLine("l1", "The sun and moon and stars and rain and storm", 0);
    const line2 = makeLine("l2", "The wind and flower and tree and ocean and sea", 0);
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Chorus", "chorus", [line2]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    for (const c of conns.filter((c) => c.type === "theme")) {
      expect(c.strength).toBeGreaterThanOrEqual(1);
      expect(c.strength).toBeLessThanOrEqual(5);
    }
  });
});

describe("buildConnections — structure strength", () => {
  it("always assigns strength 2 for structural connections", () => {
    const line1 = makeLine("l1", "I walk into the morning", 0);
    const line2 = makeLine("l2", "She drifts into the evening", 0);
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Verse 2", "verse", [line2]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    const structural = conns.filter((c) => c.type === "structure");
    expect(structural.length).toBeGreaterThan(0);
    for (const c of structural) {
      expect(c.strength).toBe(2);
    }
  });
});

/* ------------------------------------------------------------------ */
/* buildConnections — edge cases                                        */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Syllable counter — divergence snapshot                              */
/*                                                                     */
/* The deconstructor keeps a local countSyllables that strips a        */
/* leading "y" before counting vowel groups. This diverges from        */
/* @workspace/syllables in two ways:                                   */
/*                                                                     */
/*   (A) Leading-y strip: "year"/"youth" count as 1 syllable here      */
/*       (correct), but the shared package returns 2 (wrong).          */
/*                                                                     */
/*   (B) No Task-#398 improvements: "smile", "precious", "beautiful"   */
/*       etc. return the OLD counts here; the shared package returns   */
/*       the improved (linguistically correct) counts.                 */
/*                                                                     */
/* These tests lock the current outputs. If the deconstructor ever     */
/* migrates to the shared package, update these assertions to match    */
/* the new shared-package values and verify that cached 5D scores      */
/* are invalidated or that the change is intentional.                  */
/* ------------------------------------------------------------------ */

describe("syllable counter — divergence snapshot (deconstructor-local algorithm)", () => {
  function syllablesOf(text: string): number {
    const line = makeLine("snap-l", text, 0);
    const sec = makeSection("snap-s", "Verse 1", "verse", [line]);
    const song = makeSong(sec);
    return analyzeLineFiveD(line, sec, song).singability.syllables;
  }

  describe("leading-y strip — words where local and shared differ", () => {
    it("counts 'year' as 1 (local strips leading y; shared returns 2)", () => {
      expect(syllablesOf("year")).toBe(1);
    });

    it("counts 'years' as 1 (local strips leading y; shared returns 2)", () => {
      expect(syllablesOf("years")).toBe(1);
    });

    it("counts 'youth' as 1 (local strips leading y; shared returns 2)", () => {
      expect(syllablesOf("youth")).toBe(1);
    });

    it("counts 'yesterday' as 3 (local strips leading y but the rest still gives 3)", () => {
      expect(syllablesOf("yesterday")).toBe(3);
    });
  });

  describe("no Task-#398 ile/yle fix — local counts silent-e vowel groups", () => {
    it("counts 'smile' as 2 (local has no -ile fix; shared returns 1)", () => {
      expect(syllablesOf("smile")).toBe(2);
    });

    it("counts 'file' as 2 (local has no -ile fix; shared returns 1)", () => {
      expect(syllablesOf("file")).toBe(2);
    });

    it("counts 'style' as 2 (local has no -yle fix; shared returns 1)", () => {
      expect(syllablesOf("style")).toBe(2);
    });

    it("counts 'while' as 2 (local has no -ile fix; shared returns 1)", () => {
      expect(syllablesOf("while")).toBe(2);
    });
  });

  describe("no Task-#398 cious/tious fix — local counts each vowel group separately", () => {
    it("counts 'precious' as 3 (local has no -cious collapse; shared returns 2)", () => {
      expect(syllablesOf("precious")).toBe(3);
    });

    it("counts 'gracious' as 3 (local has no -cious collapse; shared returns 2)", () => {
      expect(syllablesOf("gracious")).toBe(3);
    });

    it("counts 'cautious' as 3 (local has no -tious collapse; shared returns 2)", () => {
      expect(syllablesOf("cautious")).toBe(3);
    });
  });

  describe("no Task-#398 eau fix — local counts each vowel in the trigram separately", () => {
    it("counts 'beautiful' as 4 (local has no -eau collapse; shared returns 3)", () => {
      expect(syllablesOf("beautiful")).toBe(4);
    });

    it("counts 'beauty' as 3 (local has no -eau collapse; shared returns 2)", () => {
      expect(syllablesOf("beauty")).toBe(3);
    });
  });

  describe("words that are stable across both algorithms", () => {
    it("counts 'night' as 1", () => {
      expect(syllablesOf("night")).toBe(1);
    });

    it("counts 'hello' as 2", () => {
      expect(syllablesOf("hello")).toBe(2);
    });

    it("counts 'nation' as 2", () => {
      expect(syllablesOf("nation")).toBe(2);
    });

    it("counts 'family' as 3", () => {
      expect(syllablesOf("family")).toBe(3);
    });

    it("counts 'education' as 4", () => {
      expect(syllablesOf("education")).toBe(4);
    });
  });
});

describe("buildConnections — edge cases", () => {
  it("returns an empty array for a song with only one line", () => {
    const line1 = makeLine("l1", "I fly into the night", 0);
    const sec = makeSection("s1", "Verse 1", "verse", [line1]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    expect(conns).toHaveLength(0);
  });

  it("returns no connections when the line is empty", () => {
    const line1 = makeLine("l1", "", 0);
    const line2 = makeLine("l2", "I remember every dream", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    expect(conns).toHaveLength(0);
  });

  it("does not crash and produces no NaN or out-of-range strength for single-word lines", () => {
    const line1 = makeLine("l1", "Rain", 0);
    const line2 = makeLine("l2", "Rain", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    for (const c of conns) {
      expect(Number.isNaN(c.strength)).toBe(false);
      expect(c.strength).toBeGreaterThanOrEqual(1);
      expect(c.strength).toBeLessThanOrEqual(5);
    }
  });

  it("produces no connections when no words overlap and end sounds differ", () => {
    const line1 = makeLine("l1", "digital pixel binary screen code", 0);
    const line2 = makeLine("l2", "love heart soul tears pain hope", 1);
    const sec = makeSection("s1", "Verse 1", "verse", [line1, line2]);
    const song = makeSong(sec);

    const conns = buildConnections(line1, sec, song);
    expect(conns).toHaveLength(0);
  });

  it("all strength values across all connection types are integers in [1, 5]", () => {
    const line1 = makeLine("l1", "The rain falls on the fire and the shadow fades to light", 0);
    const line2 = makeLine("l2", "The rain burns ember smoke and the glow dims in the dark", 1);
    const sec1 = makeSection("s1", "Verse 1", "verse", [line1]);
    const sec2 = makeSection("s2", "Chorus", "chorus", [line2]);
    const song = makeSong(sec1, sec2);

    const conns = buildConnections(line1, sec1, song);
    for (const c of conns) {
      expect(Number.isNaN(c.strength)).toBe(false);
      expect(Number.isInteger(c.strength)).toBe(true);
      expect(c.strength).toBeGreaterThanOrEqual(1);
      expect(c.strength).toBeLessThanOrEqual(5);
    }
  });
});
