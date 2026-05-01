import { lineSyllables } from "./flow-analyzer";
import type { ParsedLyrics } from "./lyric-parser";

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
  lineCharOffset: number | null;
  lineLength: number | null;
  detail: string;
}

export interface SingabilityReport {
  score: number;
  label: "Excellent" | "Good" | "Fair" | "Needs Work";
  issues: SingabilityIssue[];
}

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

function endRhymeKey(line: string): string {
  const words = line.trim().split(/\s+/);
  const last = (words[words.length - 1] ?? "").replace(/[^a-z]/gi, "").toLowerCase();
  const match = last.match(/[aeiouy].*/);
  return match ? match[0] : last.slice(-2);
}

function scoreLabel(score: number): SingabilityReport["label"] {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Good";
  if (score >= 50) return "Fair";
  return "Needs Work";
}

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

const SIBILANT_RE = /\b(?:[szx][aeiou]|sh|ch[aeiou]|[aeiou]s(?!t)|ce|ci)/i;

export function analyzeSingability(
  parsed: ParsedLyrics,
  rawLyrics: string,
): SingabilityReport {
  const issues: SingabilityIssue[] = [];

  const allLines = parsed.sections.flatMap((s) => s.lines);
  const totalLines = allLines.length || 1;
  const allOffsets = findLineOffsets(
    rawLyrics,
    allLines.map((l) => l.text),
  );
  const offsetMap = new Map<string, { offset: number; length: number }>();
  allLines.forEach((line, i) => {
    offsetMap.set(line.id, {
      offset: allOffsets[i] ?? -1,
      length: line.text.length,
    });
  });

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

    /* 1 — Consonant clusters */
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

    /* 2 — Rhythm variance */
    const sd = stdDev(syllables);
    if (sd > 3.5 && lines.length > 2) {
      flagSection(
        "rhythm",
        "medium",
        section.label,
        `Uneven rhythm in ${section.label} (std dev ${sd.toFixed(1)} syl) — consider normalising line lengths.`,
      );
    }

    /* 3 — Rhyme density: flag if ≥75% of lines share no end-rhyme with another line */
    if (lines.length >= 4) {
      const keys = lines.map((l) => endRhymeKey(l.text));
      const keyCounts = new Map<string, number>();
      for (const k of keys) {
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

    /* 4 — Long lines */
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

    /* 5 — Breath point deficit */
    for (const line of lines) {
      const words = line.text.trim().split(/\s+/).filter(Boolean);
      const hasPause = /[,;.\u2014\u2013\u2026!?]/.test(line.text);
      if (words.length > 9 && !hasPause) {
        const preview =
          line.text.length > 32 ? line.text.slice(0, 32) + "…" : line.text;
        flagLine(
          "breath",
          "medium",
          section.label,
          line,
          `"${preview}" has no natural breath point (${words.length} words, no punctuation).`,
        );
      }
    }

    /* 6 — Plosive clustering */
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

    /* 8 — Sibilance density */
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

    /* 9 — Very short lines */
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

  /* 7 — Section symmetry */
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

  /* Scoring */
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
