import { lineSyllables } from "./flow-analyzer";
import { analyzeSingability } from "./singability-engine";
import type { ParsedLyrics, LyricSection, SectionType } from "./lyric-parser";
import { getPhonemeKey } from "@workspace/rhyme-data";

export type NarrativeRole =
  | "Setup"
  | "Development"
  | "Emotional Peak"
  | "Perspective Shift"
  | "Resolution"
  | "Outro"
  | "Contrast";

export type ArcSource = "algorithmic" | "ai" | "user";

export interface ArcSection {
  sectionId: string;
  sectionLabel: string;
  lineCount: number;
  role: NarrativeRole;
  rationale: string;
  source: ArcSource;
}

export interface NarrativeArc {
  sections: ArcSection[];
}

export interface MotifEntry {
  word: string;
  count: number;
  sections: string[];
}

export interface RhymeLine {
  lineText: string;
  letter: string;
  colorIndex: number;
}

export interface RhymeSchemeSection {
  sectionLabel: string;
  lines: RhymeLine[];
  pattern: string;
}

export interface RhymeSchemeMap {
  sections: RhymeSchemeSection[];
  overallDensity: number;
  dominantPattern: string;
  anomalousSection: string | null;
}

export interface GlobalStats {
  sectionCount: number;
  totalLines: number;
  totalWords: number;
  avgSyllablesPerLine: number;
  estimatedDurationSec: number;
  singabilityScore: number;
  singabilityLabel: string;
}

export interface SongOverview {
  globalStats: GlobalStats;
  motifs: MotifEntry[];
  rhymeMap: RhymeSchemeMap;
  arc: NarrativeArc;
}

const STOPWORDS = new Set([
  "that",
  "with",
  "from",
  "they",
  "have",
  "been",
  "this",
  "your",
  "their",
  "when",
  "then",
  "what",
  "will",
  "just",
  "into",
  "like",
  "over",
  "some",
  "more",
  "than",
  "here",
  "there",
  "every",
  "never",
  "where",
  "which",
  "while",
  "about",
  "after",
  "before",
  "again",
  "these",
  "those",
  "other",
  "could",
  "would",
  "should",
  "shall",
  "being",
  "going",
  "doing",
  "said",
  "know",
  "come",
  "came",
  "make",
  "made",
  "take",
  "took",
  "give",
  "gave",
  "only",
  "even",
  "much",
  "many",
  "most",
  "also",
  "very",
  "want",
  "need",
  "feel",
  "felt",
  "find",
  "found",
  "tell",
  "told",
  "back",
  "away",
  "down",
  "still",
  "through",
  "around",
  "another",
  "always",
  "without",
  "nothing",
  "something",
  "everything",
  "someone",
  "anyone",
  "everyone",
  "because",
  "though",
]);

const ALGO_RATIONALES: Record<NarrativeRole, string> = {
  Setup: "Opens the song and establishes the narrative context.",
  Development: "Builds on the opening, developing the story or theme.",
  "Emotional Peak": "The recurring hook — the song's emotional centre.",
  "Perspective Shift": "Shifts the narrative angle or introduces contrast.",
  Resolution: "Brings the song's arc to a satisfying close.",
  Outro: "Closes out the song, winding down the energy.",
  Contrast: "Provides variety or counterpoint to the main narrative.",
};

function endRhymeKey(lineText: string): string {
  const words = lineText.trim().split(/\s+/);
  const last = (words[words.length - 1] ?? "").replace(/[^a-z]/gi, "").toLowerCase();
  if (last.length < 2) return "";
  // Prefer the phoneme-based key for accurate cross-spelling detection
  // (e.g. "break" and "steak" share a key; "enough" and "stuff" share a key).
  const phonemeKey = getPhonemeKey(last);
  if (phonemeKey) return phonemeKey;
  // Fallback: spelling-based vowel-onward extraction
  const match = last.match(/[aeiouy].*/);
  return match ? match[0] : last.slice(-2);
}

function detectSectionPattern(letters: string[]): string {
  const s = letters.join("");
  if (letters.length === 2) return s;
  if (letters.length === 4) {
    if (s[0] === s[2] && s[1] === s[3] && s[0] !== s[1]) return "ABAB";
    if (s[0] === s[1] && s[2] === s[3] && s[0] !== s[2]) return "AABB";
    if (s[1] === s[3] && s[0] !== s[1] && s[2] !== s[1]) return "ABCB";
    if (s[0] === s[1] && s[1] === s[2] && s[2] === s[3]) return "AAAA";
  }
  const hasAnyRhyme = letters.some((l, i) =>
    letters.slice(0, i).some((prev) => prev === l && l !== "?"),
  );
  return hasAnyRhyme ? "mixed" : "free";
}

function inferRole(
  section: LyricSection,
  index: number,
  total: number,
  typeIndices: Map<SectionType, number[]>,
): NarrativeRole {
  const type = section.type;
  const allOfType = typeIndices.get(type) ?? [];
  const isFirstOfType = allOfType[0] === index;
  const isLastOfType = allOfType[allOfType.length - 1] === index;
  const isFirstOverall = index === 0;
  const isLastOverall = index === total - 1;

  if (type === "intro") return "Setup";
  if (type === "outro") return "Outro";
  if (type === "bridge") return "Perspective Shift";
  if (type === "prechorus") return "Development";
  if (type === "chorus") {
    if (isFirstOfType) return "Emotional Peak";
    if (isLastOfType) return "Resolution";
    return "Emotional Peak";
  }
  if (type === "verse") {
    if (isFirstOverall) return "Setup";
    if (isLastOverall) return "Development";
    return "Development";
  }
  return "Contrast";
}

export function inferNarrativeArc(parsed: ParsedLyrics): NarrativeArc {
  const typeIndices = new Map<SectionType, number[]>();
  parsed.sections.forEach((s, i) => {
    const existing = typeIndices.get(s.type) ?? [];
    existing.push(i);
    typeIndices.set(s.type, existing);
  });

  const sections: ArcSection[] = parsed.sections.map((s, i) => {
    const role = inferRole(s, i, parsed.sections.length, typeIndices);
    return {
      sectionId: s.id,
      sectionLabel: s.label,
      lineCount: s.lines.length,
      role,
      rationale: ALGO_RATIONALES[role],
      source: "algorithmic",
    };
  });

  return { sections };
}

export function detectMotifs(parsed: ParsedLyrics): MotifEntry[] {
  const freq = new Map<string, number>();
  const sectionMap = new Map<string, Set<string>>();

  for (const section of parsed.sections) {
    for (const line of section.lines) {
      const words = line.text
        .toLowerCase()
        .replace(/[^a-z\s']/g, "")
        .split(/\s+/)
        .filter((w) => w.length > 3 && !STOPWORDS.has(w));

      for (const word of words) {
        freq.set(word, (freq.get(word) ?? 0) + 1);
        const existing = sectionMap.get(word) ?? new Set<string>();
        existing.add(section.label);
        sectionMap.set(word, existing);
      }
    }
  }

  return Array.from(freq.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word, count]) => ({
      word,
      count,
      sections: Array.from(sectionMap.get(word) ?? []),
    }));
}

export function buildRhymeSchemeMap(parsed: ParsedLyrics): RhymeSchemeMap {
  const rhymeKeyToLetter = new Map<string, string>();
  let letterCode = 65; // 'A'

  const assignLetter = (key: string): { letter: string; colorIndex: number } => {
    if (!key || key.length < 2) return { letter: "?", colorIndex: -1 };
    if (!rhymeKeyToLetter.has(key)) {
      const letter = letterCode <= 72 ? String.fromCharCode(letterCode++) : "?";
      rhymeKeyToLetter.set(key, letter);
    }
    const letter = rhymeKeyToLetter.get(key)!;
    const colorIndex = letter === "?" ? -1 : letter.charCodeAt(0) - 65;
    return { letter, colorIndex: Math.min(7, colorIndex) };
  };

  const sections: RhymeSchemeSection[] = parsed.sections.map((section) => {
    const lines: RhymeLine[] = section.lines.map((line) => {
      const key = endRhymeKey(line.text);
      const { letter, colorIndex } = assignLetter(key);
      return { lineText: line.text, letter, colorIndex };
    });
    const pattern = detectSectionPattern(lines.map((l) => l.letter));
    return { sectionLabel: section.label, lines, pattern };
  });

  // Overall density
  const allLines = parsed.sections.flatMap((s) => s.lines);
  const allKeys = allLines.map((l) => endRhymeKey(l.text));
  let matchPairs = 0;
  for (let i = 0; i < allKeys.length; i++) {
    for (let j = i + 1; j < allKeys.length; j++) {
      const ki = allKeys[i] ?? "";
      const kj = allKeys[j] ?? "";
      if (ki && kj && ki === kj && ki.length >= 2) matchPairs++;
    }
  }
  const maxPairs = (allLines.length * (allLines.length - 1)) / 2;
  const overallDensity = Math.min(100, Math.round((matchPairs / Math.max(1, maxPairs)) * 100));

  // Dominant pattern
  const patternCounts = new Map<string, number>();
  for (const sec of sections) {
    patternCounts.set(sec.pattern, (patternCounts.get(sec.pattern) ?? 0) + 1);
  }
  const dominantPattern =
    Array.from(patternCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "free";

  // Anomalous section
  let anomalousSection: string | null = null;
  const dominantCount = patternCounts.get(dominantPattern) ?? 0;
  if (dominantCount >= 3) {
    const odd = sections.find((s) => s.pattern !== dominantPattern);
    anomalousSection = odd?.sectionLabel ?? null;
  }

  return { sections, overallDensity, dominantPattern, anomalousSection };
}

export function computeGlobalStats(parsed: ParsedLyrics, rawLyrics: string): GlobalStats {
  const allLines = parsed.sections.flatMap((s) => s.lines);
  const totalLines = allLines.length;
  const totalWords = allLines.reduce((n, l) => n + (l.text.match(/[a-zA-Z']+/g)?.length ?? 0), 0);
  const syllableCounts = allLines.map((l) => lineSyllables(l.text));
  const totalSyllables = syllableCounts.reduce((a, b) => a + b, 0);
  const avgSyllablesPerLine = totalLines ? +(totalSyllables / totalLines).toFixed(1) : 0;
  const estimatedDurationSec = Math.round(totalSyllables * 0.28);

  const report = analyzeSingability(parsed, rawLyrics);

  return {
    sectionCount: parsed.sections.length,
    totalLines,
    totalWords,
    avgSyllablesPerLine,
    estimatedDurationSec,
    singabilityScore: report.score,
    singabilityLabel: report.label,
  };
}

export function buildSongOverview(parsed: ParsedLyrics, rawLyrics: string): SongOverview {
  return {
    globalStats: computeGlobalStats(parsed, rawLyrics),
    motifs: detectMotifs(parsed),
    rhymeMap: buildRhymeSchemeMap(parsed),
    arc: inferNarrativeArc(parsed),
  };
}
