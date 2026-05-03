import { countSyllables } from "@workspace/syllables";
import type { ParsedLyrics } from "./lyric-parser";

export interface SectionFlowData {
  sectionId: string;
  avgSyllables: number;
  variance: number;
  isConsistent: boolean;
  outlierLineIds: Set<string>;
}

export function lineSyllables(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .reduce((sum, w) => sum + countSyllables(w), 0);
}

function mean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
}

export function analyzeFlow(parsed: ParsedLyrics): Map<string, SectionFlowData> {
  const result = new Map<string, SectionFlowData>();

  for (const section of parsed.sections) {
    const syllables = section.lines.map((l) => lineSyllables(l.text));
    const avg = mean(syllables);
    const sd = stdDev(syllables);
    const outlierLineIds = new Set<string>();

    if (syllables.length > 2) {
      section.lines.forEach((line, i) => {
        const diff = Math.abs(syllables[i]! - avg);
        if (diff > Math.max(sd * 1.3, 2)) {
          outlierLineIds.add(line.id);
        }
      });
    }

    result.set(section.id, {
      sectionId: section.id,
      avgSyllables: +avg.toFixed(1),
      variance: +sd.toFixed(1),
      isConsistent: sd < 2.5,
      outlierLineIds,
    });
  }

  return result;
}
