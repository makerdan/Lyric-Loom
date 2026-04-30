import type { ParsedLyrics, LyricLine, LyricSection } from "./lyric-parser";
import { buildConnectionsAll } from "./deconstructor";

export interface OrphanLine {
  lineId: string;
  text: string;
  sectionLabel: string;
}

export interface PerLineCohesion {
  lineId: string;
  text: string;
  sectionLabel: string;
  connectionCount: number;
  hasRhyme: boolean;
  hasMotif: boolean;
  hasCrossSection: boolean;
  score: number;
}

export interface DimensionScore {
  label: string;
  score: number;
  earnedPoints: number;
  maxPoints: number;
}

export interface SongCohesionResult {
  score: number;
  dimensions: {
    connectionDensity: DimensionScore;
    rhymeParticipation: DimensionScore;
    motifPresence: DimensionScore;
    crossSectionReach: DimensionScore;
  };
  perLine: PerLineCohesion[];
  orphanLines: OrphanLine[];
  suggestions: string[];
}

interface LineData {
  line: LyricLine;
  section: LyricSection;
  connectionCount: number;
  hasRhyme: boolean;
  hasMotif: boolean;
  hasCrossSection: boolean;
}

const FALLBACK_SUGGESTIONS = [
  "Experiment with internal rhyme schemes to add musicality within lines.",
  "Vary line lengths to create rhythmic contrast across sections.",
  "Try enjambment — let a phrase spill across a section boundary to build tension.",
  "Consider using a recurring tag line in the chorus to reinforce the hook.",
  "Add a bridge section to introduce a contrasting perspective or emotional shift.",
];

export function calculateSongCohesion(parsed: ParsedLyrics): SongCohesionResult {
  const empty: SongCohesionResult = {
    score: 0,
    dimensions: {
      connectionDensity: { label: "Connection Density", score: 0, earnedPoints: 0, maxPoints: 30 },
      rhymeParticipation: {
        label: "Rhyme Participation",
        score: 0,
        earnedPoints: 0,
        maxPoints: 25,
      },
      motifPresence: { label: "Motif Presence", score: 0, earnedPoints: 0, maxPoints: 25 },
      crossSectionReach: {
        label: "Cross-Section Reach",
        score: 0,
        earnedPoints: 0,
        maxPoints: 20,
      },
    },
    perLine: [],
    orphanLines: [],
    suggestions: FALLBACK_SUGGESTIONS.slice(0, 2),
  };

  if (parsed.totalLines === 0) return empty;

  const lineData: LineData[] = [];

  for (const section of parsed.sections) {
    for (const line of section.lines) {
      const connections = buildConnectionsAll(line, section, parsed);
      lineData.push({
        line,
        section,
        connectionCount: connections.length,
        hasRhyme: connections.some((c) => c.type === "rhyme"),
        hasMotif: connections.some((c) => c.type === "echo" || c.type === "theme"),
        hasCrossSection: connections.some((c) => c.sectionId !== section.id),
      });
    }
  }

  const total = lineData.length;

  const avgConnections = lineData.reduce((s, l) => s + l.connectionCount, 0) / total;
  const densityEarned = Math.min(30, Math.round((avgConnections / 5) * 30));
  const densityScore = Math.round((densityEarned / 30) * 100);

  const linesWithRhyme = lineData.filter((l) => l.hasRhyme).length;
  const rhymeRate = linesWithRhyme / total;
  const rhymeEarned = Math.round(rhymeRate * 25);
  const rhymeScore = Math.round(rhymeRate * 100);

  const linesWithMotif = lineData.filter((l) => l.hasMotif).length;
  const motifRate = linesWithMotif / total;
  const motifEarned = Math.round(motifRate * 25);
  const motifScore = Math.round(motifRate * 100);

  const linesWithCross = lineData.filter((l) => l.hasCrossSection).length;
  const crossRate = linesWithCross / total;
  const crossEarned = Math.round(crossRate * 20);
  const crossScore = Math.round(crossRate * 100);

  const totalScore = Math.min(100, densityEarned + rhymeEarned + motifEarned + crossEarned);

  const perLine: PerLineCohesion[] = lineData.map((l) => ({
    lineId: l.line.id,
    text: l.line.text,
    sectionLabel: l.section.label,
    connectionCount: l.connectionCount,
    hasRhyme: l.hasRhyme,
    hasMotif: l.hasMotif,
    hasCrossSection: l.hasCrossSection,
    score: Math.min(100, Math.round(l.connectionCount * 12.5)),
  }));

  const orphanLines: OrphanLine[] = lineData
    .filter((l) => l.connectionCount === 0)
    .map((l) => ({
      lineId: l.line.id,
      text: l.line.text,
      sectionLabel: l.section.label,
    }));

  const orphanRate = orphanLines.length / total;
  const weaknessSuggestions: string[] = [];

  if (rhymeRate < 0.3) {
    weaknessSuggestions.push(
      "Strengthen end-rhyme links — fewer than a third of your lines rhyme with another.",
    );
  }
  if (motifRate < 0.3) {
    weaknessSuggestions.push(
      "Develop recurring motifs — repeating key words or images across sections builds cohesion.",
    );
  }
  if (crossRate < 0.3) {
    weaknessSuggestions.push(
      "Reach across sections — let verse imagery reappear in the chorus to unify the song.",
    );
  }
  if (avgConnections < 2) {
    weaknessSuggestions.push(
      "Consider adding a bridge section to create structural contrast and connect themes.",
    );
  }
  if (orphanRate > 0.2) {
    weaknessSuggestions.push(
      `${orphanLines.length} line${orphanLines.length > 1 ? "s are" : " is"} structurally isolated — revisit them to echo earlier phrases or rhyme schemes.`,
    );
  }

  let suggestions = weaknessSuggestions.slice(0, 5);

  if (suggestions.length < 2) {
    const fallbackPool = FALLBACK_SUGGESTIONS.filter((f) => !suggestions.includes(f));
    while (suggestions.length < 2 && fallbackPool.length > 0) {
      suggestions.push(fallbackPool.shift()!);
    }
  }

  if (suggestions.length === 0) {
    suggestions = FALLBACK_SUGGESTIONS.slice(0, 2);
  }

  return {
    score: totalScore,
    dimensions: {
      connectionDensity: {
        label: "Connection Density",
        score: densityScore,
        earnedPoints: densityEarned,
        maxPoints: 30,
      },
      rhymeParticipation: {
        label: "Rhyme Participation",
        score: rhymeScore,
        earnedPoints: rhymeEarned,
        maxPoints: 25,
      },
      motifPresence: {
        label: "Motif Presence",
        score: motifScore,
        earnedPoints: motifEarned,
        maxPoints: 25,
      },
      crossSectionReach: {
        label: "Cross-Section Reach",
        score: crossScore,
        earnedPoints: crossEarned,
        maxPoints: 20,
      },
    },
    perLine,
    orphanLines,
    suggestions,
  };
}
