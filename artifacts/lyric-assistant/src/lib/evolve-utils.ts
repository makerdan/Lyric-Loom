import type { ParsedLyrics } from "./lyric-parser";

export interface MotifCluster {
  name: string;
  occurrences: number;
  sections: string[];
}

export interface RhymeDensityResult {
  totalLines: number;
  rhymingLines: number;
  density: number;
  dominantScheme: string;
}

export interface SongEvolveMetadata {
  sectionCount: number;
  sectionTypes: string[];
  hasBridge: boolean;
  hasChorus: boolean;
  totalLines: number;
  motifClusters: MotifCluster[];
  rhymeDensity: RhymeDensityResult;
}

const MOTIF_PATTERNS: Record<string, RegExp> = {
  "water/rain":
    /rain|river|ocean|flood|drown|wave|stream|pour|tears|wash|current|tide|wet|drops?/gi,
  "fire/heat": /fire|flame|burn|ash|ember|heat|smoke|blaze|spark|inferno|torch|ignite/gi,
  "light/dark": /light|dark|shadow|glow|shine|bright|dim|fade|candle|lantern|blind|eclipse/gi,
  "digital/tech":
    /digital|pixel|screen|code|data|binary|signal|algorithm|network|glitch|static|neon/gi,
  "nature/earth": /earth|soil|tree|root|seed|bloom|forest|mountain|stone|ground|grow|leaf|field/gi,
  "time/memory":
    /memory|remember|forget|past|future|moment|yesterday|tomorrow|always|never|forever|once/gi,
  "journey/motion":
    /road|path|walk|run|fly|drift|lost|found|wander|journey|travel|arrive|leave|go|come/gi,
  "love/longing": /love|heart|miss|yearn|ache|desire|want|need|hold|touch|kiss|embrace/gi,
};

export function detectMotifs(parsed: ParsedLyrics): MotifCluster[] {
  const clusters: MotifCluster[] = [];

  for (const [motifName, pattern] of Object.entries(MOTIF_PATTERNS)) {
    let totalOccurrences = 0;
    const sectionsWithMotif: string[] = [];

    for (const section of parsed.sections) {
      const sectionText = section.lines.map((l) => l.text).join(" ");
      const matches = sectionText.match(new RegExp(pattern.source, "gi")) ?? [];
      if (matches.length > 0) {
        totalOccurrences += matches.length;
        sectionsWithMotif.push(section.label);
      }
    }

    if (totalOccurrences >= 2) {
      clusters.push({
        name: motifName,
        occurrences: totalOccurrences,
        sections: sectionsWithMotif,
      });
    }
  }

  return clusters.sort((a, b) => b.occurrences - a.occurrences).slice(0, 5);
}

function getEndSound(word: string): string {
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return "";
  const endings: Record<string, string> = {
    ight: "AIT",
    ain: "AIN",
    ame: "AIM",
    ore: "OR",
    old: "OLD",
    ing: "ING",
    eep: "EEP",
    ire: "IRE",
    ay: "AY",
    est: "EST",
    ove: "OV",
    ound: "OUND",
    ong: "ONG",
    ide: "ID",
    ine: "IN",
  };
  for (let l = 5; l >= 2; l--) {
    const e = word.slice(-l);
    if (endings[e]) return endings[e];
  }
  return word.slice(-3).toUpperCase();
}

function getLastWord(line: string): string {
  return (line.match(/[a-zA-Z']+/g) ?? []).slice(-1)[0] ?? "";
}

export function estimateRhymeDensity(parsed: ParsedLyrics): RhymeDensityResult {
  const allLines = parsed.sections.flatMap((s) => s.lines.map((l) => l.text));
  const totalLines = allLines.length;
  if (totalLines === 0) {
    return { totalLines: 0, rhymingLines: 0, density: 0, dominantScheme: "none" };
  }

  const endSounds = allLines.map((l) => getEndSound(getLastWord(l)));
  const soundCounts = new Map<string, number>();
  for (const s of endSounds) {
    if (s) soundCounts.set(s, (soundCounts.get(s) ?? 0) + 1);
  }

  let rhymingLines = 0;
  for (const count of soundCounts.values()) {
    if (count > 1) rhymingLines += count;
  }

  const density = Math.round((rhymingLines / totalLines) * 100);

  let dominantScheme = "free verse";
  if (density >= 80) dominantScheme = "AABB couplets";
  else if (density >= 60) dominantScheme = "ABAB alternating";
  else if (density >= 40) dominantScheme = "partial rhyme";
  else if (density >= 20) dominantScheme = "sparse rhyme";

  return { totalLines, rhymingLines, density, dominantScheme };
}

export function buildSongMetadata(parsed: ParsedLyrics): SongEvolveMetadata {
  const sectionTypes = [...new Set(parsed.sections.map((s) => s.type))];
  return {
    sectionCount: parsed.sections.length,
    sectionTypes,
    hasBridge: sectionTypes.includes("bridge"),
    hasChorus: sectionTypes.includes("chorus"),
    totalLines: parsed.totalLines,
    motifClusters: detectMotifs(parsed),
    rhymeDensity: estimateRhymeDensity(parsed),
  };
}
