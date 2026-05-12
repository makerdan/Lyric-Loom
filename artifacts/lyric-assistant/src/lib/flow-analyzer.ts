/**
 * Flow analyser — per-section syllable rhythm analysis.
 *
 * For each section in the parsed lyric we compute:
 *   - The mean syllable count across all lines (a proxy for "line length feel")
 *   - The standard deviation (how evenly paced the section is)
 *   - Which specific lines are statistical outliers (flagged for the UI to
 *     highlight so the writer can decide whether to trim or expand them)
 *
 * "Consistent" means a standard deviation below 2.5 syllables — a threshold
 * that allows the natural variation of speech while still catching sections
 * where one line is dramatically longer or shorter than its neighbours.
 *
 * Results feed both the Lyric Lens sidebar and the singability engine, so
 * changes here propagate to both the visual flow chart and the issue list.
 */

import { countSyllables } from "@workspace/syllables";
import type { ParsedLyrics } from "./lyric-parser";

export interface SectionFlowData {
  sectionId: string;
  /** Mean syllable count per line, rounded to one decimal place. */
  avgSyllables: number;
  /** Population standard deviation, rounded to one decimal place. */
  variance: number;
  /** True when std dev < 2.5 — the section feels rhythmically even. */
  isConsistent: boolean;
  /** Line IDs that deviate from the section mean by more than max(sd×1.3, 2). */
  outlierLineIds: Set<string>;
}

/** Sum the syllable counts of every word in a single lyric line. */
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

/**
 * Analyse the rhythmic flow of every section in `parsed`.
 *
 * Outlier threshold: a line is an outlier when its syllable count differs from
 * the section mean by more than `max(sd × 1.3, 2)`. The `sd × 1.3` factor
 * scales with the natural spread of the section so quiet/uniform sections are
 * still sensitive, while the `2` floor stops a single-syllable deviation from
 * being flagged in very tight sections (e.g. a chorus that varies between 7
 * and 9 syllables is intentional, not an error).
 *
 * Sections with two or fewer lines are skipped for outlier detection because
 * std dev is not meaningful at that scale — both lines could be "the mean".
 */
export function analyzeFlow(parsed: ParsedLyrics): Map<string, SectionFlowData> {
  const result = new Map<string, SectionFlowData>();

  for (const section of parsed.sections) {
    // Skip blank separator lines so they don't drag down avgSyllables or
    // inflate variance — a whitespace-only line carries no rhythmic content.
    const contentLines = section.lines.filter((l) => l.text.trim().length > 0);
    const syllables = contentLines.map((l) => lineSyllables(l.text));
    const avg = mean(syllables);
    const sd = stdDev(syllables);
    const outlierLineIds = new Set<string>();

    if (syllables.length > 2) {
      contentLines.forEach((line, i) => {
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
