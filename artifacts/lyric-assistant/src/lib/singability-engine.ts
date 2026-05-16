/**
 * Singability engine — heuristic analysis of lyrics for vocal performability.
 *
 * Produces a 0–100 score and a list of typed issues. Each check targets a
 * specific performance hazard:
 *
 *   cluster   — consonant clusters (4+ consecutive consonants) are hard to
 *               articulate cleanly at singing tempo.
 *   long      — lines above 14 syllables require controlled breath support and
 *               are likely to feel rushed.
 *   short     — lines below 3 syllables create abrupt pauses and may feel
 *               unfinished unless intentional.
 *   rhythm    — high syllable variance (std dev > 3.5) within a section makes
 *               the phrasing feel uneven against a steady beat.
 *   rhyme     — sections of 4+ lines where ≥75% are unrhymed lack the
 *               memorability and cohesion listeners expect.
 *   breath    — long lines (>9 words) without any punctuation pause leave no
 *               natural place to breathe.
 *   plosive   — ≥3 plosive-initial words in a 4-word window cause tongue-tripping
 *               in quick succession.
 *   symmetry  — sections of the same type (e.g. two verses) with very different
 *               line counts feel inconsistent when repeated.
 *   sibilance — ≥3 hissing sounds in one line become fatiguing to record and
 *               distracting to listen to.
 *
 * Scoring model
 * -------------
 * Each issue type carries a weight (WEIGHTS). Line-level issues deduct
 * `weight × √(affected_lines / total_lines)` — the square root compresses the
 * penalty for widespread but mild problems so a score of 0 is genuinely
 * catastrophic. Section-level issues deduct `weight × (failing_sections /
 * total_sections)` — a linear proportion because section-level issues are
 * already coarse-grained.
 */

import { lineSyllables } from "./flow-analyzer";
import type { ParsedLyrics } from "./lyric-parser";
import { getPhonemeKey } from "@workspace/rhyme-data";

export type IssueType =
  | "cluster"
  | "long"
  | "short"
  | "rhythm"
  | "rhyme"
  | "breath"
  | "plosive"
  | "symmetry"
  | "sibilance";

export type IssueSeverity = "high" | "medium" | "low";

export interface SingabilityIssue {
  type: IssueType;
  severity: IssueSeverity;
  section: string;
  lineId: string | null;
  /** Character offset of the flagged line within the raw lyric string, or null for section-level issues. */
  lineCharOffset: number | null;
  /** Length in characters of the flagged line, for range highlighting. */
  lineLength: number | null;
  detail: string;
}

export interface SingabilityReport {
  /** 0–100 score: 85+ Excellent, 70+ Good, 50+ Fair, <50 Needs Work. */
  score: number;
  label: "Excellent" | "Good" | "Fair" | "Needs Work";
  issues: SingabilityIssue[];
}

/**
 * Per-issue penalty weights. The sum of all weights is 100, which means a
 * song that triggers every check at full severity would score exactly 0.
 * Consonant clusters and rhythm/rhyme carry the highest weights because they
 * are the most directly audible to listeners.
 */
const WEIGHTS: Record<IssueType, number> = {
  cluster: 18,
  rhythm: 14,
  rhyme: 14,
  long: 12,
  breath: 12,
  plosive: 8,
  symmetry: 8,
  sibilance: 8,
  short: 6,
};

function mean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
}

/**
 * Extracts the end-rhyme key from the last word of a line.
 *
 * Prefers the phoneme-based key from @workspace/rhyme-data which correctly
 * groups words with deceptive spelling (e.g. "break" / "steak" → "EYK").
 * Falls back to a vowel-anchored spelling heuristic for words not in the index.
 * Keys shorter than 2 characters are excluded (too broad to be meaningful).
 */
function endRhymeKey(line: string): string {
  const words = line.trim().split(/\s+/);
  const last = (words[words.length - 1] ?? "").replace(/[^a-z]/gi, "").toLowerCase();
  if (!last) return "";
  const phonemeKey = getPhonemeKey(last);
  if (phonemeKey) return phonemeKey;
  const match = last.match(/[aeiouy].*/);
  return match ? match[0] : last.slice(-2);
}

function scoreLabel(score: number): SingabilityReport["label"] {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Good";
  if (score >= 50) return "Fair";
  return "Needs Work";
}

/**
 * Finds the character offset of each lyric line within the raw lyric string
 * by scanning sequentially. We scan forward from the last match position so
 * duplicate lines (e.g. a repeated chorus) resolve to their correct occurrence.
 */
function findLineOffsets(rawLyrics: string, lineTexts: string[]): number[] {
  const offsets: number[] = [];
  let searchFrom = 0;
  for (const text of lineTexts) {
    const idx = rawLyrics.indexOf(text, searchFrom);
    if (idx !== -1) {
      offsets.push(idx);
      searchFrom = idx + text.length;
    } else {
      offsets.push(-1);
    }
  }
  return offsets;
}

/**
 * Sibilance detector: matches word-initial or word-internal sibilant
 * sounds (s, z, sh, ch+vowel, soft-c) commonly associated with vocal
 * hissing artefacts in recordings.
 */
const SIBILANT_RE = /\b(?:[szx][aeiou]|sh|ch[aeiou]|[aeiou]s(?!t)|ce|ci)/i;

/**
 * Run all singability checks across every section of `parsed` and return a
 * combined score and issue list.
 *
 * `rawLyrics` is the original un-parsed string used only to compute character
 * offsets for the UI highlighter — it is never modified.
 */
export function analyzeSingability(parsed: ParsedLyrics, rawLyrics: string): SingabilityReport {
  const issues: SingabilityIssue[] = [];

  const allLines = parsed.sections.flatMap((s) => s.lines);
  const totalLines = allLines.length || 1;
  const allOffsets = findLineOffsets(
    rawLyrics,
    allLines.map((l) => l.text),
  );
  // Pre-build an offset lookup keyed by line ID so each check can attach
  // precise character ranges without a second scan of the raw string.
  const offsetMap = new Map<string, { offset: number; length: number }>();
  allLines.forEach((line, i) => {
    offsetMap.set(line.id, {
      offset: allOffsets[i] ?? -1,
      length: line.text.length,
    });
  });

  // Tracking sets used by the scorer. Line-level issues record which line IDs
  // are affected (so we score by unique lines, not by issue count — a single
  // bad line doesn't multiply the penalty if it triggers multiple checks).
  // Section-level issues simply count how many sections failed.
  const affectedLineIds: Partial<Record<IssueType, Set<string>>> = {};
  const failingSectionCounts: Partial<Record<IssueType, number>> = {};

  function flagLine(
    type: IssueType,
    severity: IssueSeverity,
    sectionLabel: string,
    line: { id: string; text: string },
    detail: string,
  ) {
    if (!affectedLineIds[type]) affectedLineIds[type] = new Set();
    affectedLineIds[type]!.add(line.id);
    const loc = offsetMap.get(line.id);
    issues.push({
      type,
      severity,
      section: sectionLabel,
      lineId: line.id,
      lineCharOffset: loc?.offset ?? null,
      lineLength: loc?.length ?? null,
      detail,
    });
  }

  function flagSection(
    type: IssueType,
    severity: IssueSeverity,
    sectionLabel: string,
    detail: string,
  ) {
    failingSectionCounts[type] = (failingSectionCounts[type] ?? 0) + 1;
    issues.push({
      type,
      severity,
      section: sectionLabel,
      lineId: null,
      lineCharOffset: null,
      lineLength: null,
      detail,
    });
  }

  for (const section of parsed.sections) {
    const lines = section.lines;
    if (lines.length === 0) continue;
    const syllables = lines.map((l) => lineSyllables(l.text));

    /* 1 — Consonant clusters
     * 4+ consecutive consonants are genuinely hard to articulate; 3 or fewer
     * are common in English (e.g. "str-", "spl-") and do not warrant a flag. */
    for (const line of lines) {
      const match = line.text.match(/[bcdfghjklmnpqrstvwxyz]{4,}/gi);
      if (match) {
        flagLine(
          "cluster",
          "high",
          section.label,
          line,
          `Hard consonant cluster "${match[0]}" may be difficult to sing smoothly.`,
        );
      }
    }

    /* 2 — Rhythm variance
     * Std dev > 3.5 syllables means the shortest and longest lines in the
     * section differ by roughly 7+ syllables — enough to feel noticeably
     * uneven against a fixed meter. Only flagged for sections with >2 lines
     * because std dev is unreliable for very small samples. */
    const sd = stdDev(syllables);
    if (sd > 3.5 && lines.length > 2) {
      flagSection(
        "rhythm",
        "medium",
        section.label,
        `Uneven rhythm in ${section.label} (std dev ${sd.toFixed(1)} syl) — consider normalising line lengths.`,
      );
    }

    /* 3 — Rhyme density
     * If ≥75% of lines in a section of 4+ share no end-rhyme with any other
     * line, the section lacks the sonic anchoring listeners expect. The 75%
     * threshold is intentionally generous to allow free-verse bridges. */
    if (lines.length >= 4) {
      const keys = lines.map((l) => endRhymeKey(l.text));
      const keyCounts = new Map<string, number>();
      for (const k of keys) {
        // Exclude keys shorter than 2 characters — they represent monosyllabic
        // words whose "rhyme" is too broad to be meaningful.
        if (k.length >= 2) keyCounts.set(k, (keyCounts.get(k) ?? 0) + 1);
      }
      const unrhymed = keys.filter((k) => (keyCounts.get(k) ?? 0) < 2).length;
      if (unrhymed >= lines.length * 0.75) {
        flagSection(
          "rhyme",
          "medium",
          section.label,
          `${section.label} has few end-rhymes (${unrhymed}/${lines.length} lines unanchored) — add rhyme pairs to give listeners something to hold onto.`,
        );
      }
    }

    /* 4 — Long lines
     * Beyond 14 syllables, most singers need to rush or sacrifice phrasing.
     * The 6–12 range in the detail message represents a comfortable default
     * for most contemporary genres. */
    lines.forEach((line, i) => {
      if ((syllables[i] ?? 0) > 14) {
        flagLine(
          "long",
          "medium",
          section.label,
          line,
          `Line ${i + 1} has ${syllables[i]} syllables — consider trimming to 6–12 for easier delivery.`,
        );
      }
    });

    /* 5 — Breath point deficit
     * A line of more than 9 words without any punctuation pause (comma,
     * semicolon, period, em/en dash, ellipsis, ! or ?) forces the singer
     * to hold a single breath across the entire line — difficult and often
     * audible as strain. */
    for (const line of lines) {
      const words = line.text.trim().split(/\s+/).filter(Boolean);
      const hasPause = /[,;.\u2014\u2013\u2026!?]/.test(line.text);
      if (words.length > 9 && !hasPause) {
        const preview = line.text.length > 32 ? line.text.slice(0, 32) + "…" : line.text;
        flagLine(
          "breath",
          "medium",
          section.label,
          line,
          `"${preview}" has no natural breath point (${words.length} words, no punctuation).`,
        );
      }
    }

    /* 6 — Plosive clustering
     * Sliding a 4-word window across the line: if 3 or more words start with
     * a plosive consonant (p, b, t, d, k, g) the tongue must make hard
     * stops in rapid succession, risking stumbles at tempo. */
    for (const line of lines) {
      const words = line.text.split(/\s+/).filter(Boolean);
      let flagged = false;
      for (let i = 0; i <= words.length - 4 && !flagged; i++) {
        const window = words.slice(i, i + 4);
        const plosiveCount = window.filter((w) => /^[pbtdkg]/i.test(w)).length;
        if (plosiveCount >= 3) {
          flagLine(
            "plosive",
            "low",
            section.label,
            line,
            `Plosive cluster: "${window.join(" ")}" — hard stops in quick succession can trip the tongue.`,
          );
          flagged = true;
        }
      }
    }

    /* 8 — Sibilance density
     * Three or more sibilant-containing words in a single line create an
     * audible hissing effect that is fatiguing to both singer and listener. */
    for (const line of lines) {
      const words = line.text.split(/\s+/).filter(Boolean);
      const sibilantCount = words.filter((w) => SIBILANT_RE.test(w)).length;
      if (sibilantCount >= 3) {
        flagLine(
          "sibilance",
          "low",
          section.label,
          line,
          `High sibilance — ${sibilantCount} hissing sounds in one line can distract from the music.`,
        );
      }
    }

    /* 9 — Very short lines
     * Lines below 3 syllables are not inherently bad, but if they appear
     * alongside longer lines they create an abrupt rhythmic jolt. Only
     * flagged in sections with more than 2 lines so an intentional
     * two-line couplet of short lines is not penalised. */
    if (lines.length > 2) {
      lines.forEach((line, i) => {
        if ((syllables[i] ?? 0) < 3) {
          flagLine(
            "short",
            "low",
            section.label,
            line,
            `Line ${i + 1} is very short (${syllables[i]} syl) — abrupt pause unless intentional.`,
          );
        }
      });
    }
  }

  /* 7 — Section symmetry (checked after the per-section loop because we need
   * all sections to be processed first so we can compare same-type groups)
   *
   * Recurring section types (verse, chorus, bridge) that have wildly different
   * line counts across their occurrences feel inconsistent when the song
   * repeats — e.g. a 6-line first verse followed by a 2-line second verse.
   * A difference of more than 2 lines triggers the flag. "Other" sections are
   * excluded because they are too diverse to compare. */
  const byType = new Map<string, typeof parsed.sections>();
  for (const section of parsed.sections) {
    const bucket = byType.get(section.type) ?? [];
    bucket.push(section);
    byType.set(section.type, bucket);
  }
  for (const [type, sections] of byType) {
    if (sections.length < 2 || type === "other") continue;
    const counts = sections.map((s) => s.lines.length);
    if (Math.max(...counts) - Math.min(...counts) > 2) {
      flagSection(
        "symmetry",
        "low",
        sections[0]!.label,
        `${type.charAt(0).toUpperCase() + type.slice(1)} sections have uneven line counts (${counts.join(" vs ")}) — may feel inconsistent on repeat.`,
      );
    }
  }

  /* Scoring
   *
   * Line-level checks: deduction = weight × √(affected_unique_lines / total_lines)
   *   The square root caps the penalty for widespread issues. If 100% of lines
   *   have a cluster the deduction is weight × 1.0 (full), but 25% of lines
   *   only deducts weight × 0.5 rather than a full quarter of the weight.
   *
   * Section-level checks: deduction = weight × (failing_sections / total_sections)
   *   Linear proportion; a section-level issue already represents a broader
   *   problem so no dampening is needed. */
  const totalSections = parsed.sections.length || 1;
  const lineCheckTypes: IssueType[] = [
    "cluster",
    "long",
    "short",
    "breath",
    "plosive",
    "sibilance",
  ];
  const sectionCheckTypes: IssueType[] = ["rhythm", "rhyme", "symmetry"];

  let deduction = 0;
  for (const type of lineCheckTypes) {
    const affected = affectedLineIds[type]?.size ?? 0;
    const ratio = Math.min(1, affected / totalLines);
    deduction += WEIGHTS[type] * Math.sqrt(ratio);
  }
  for (const type of sectionCheckTypes) {
    const failing = failingSectionCounts[type] ?? 0;
    deduction += WEIGHTS[type] * (failing / totalSections);
  }

  const score = Math.max(0, Math.round(100 - deduction));
  return { score, label: scoreLabel(score), issues };
}
