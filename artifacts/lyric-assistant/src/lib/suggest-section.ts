import type { SectionType } from "./lyric-parser";

export interface MissingSectionEntry {
  type: SectionType;
  label: string;
  reason: string;
  templateLines: string[];
}

const SECTION_METADATA: Record<
  SectionType,
  { label: string; reason: string; templateLines: string[] }
> = {
  intro: {
    label: "Intro",
    reason: "Sets the mood before the first verse — hooks listeners in the opening bars.",
    templateLines: [
      "A melody begins to rise",
      "Setting the scene before your eyes",
      "Listen close as the story starts",
      "Music speaking to your hearts",
    ],
  },
  verse: {
    label: "Verse",
    reason: "Adds narrative depth — an extra verse develops the story or explores a new angle.",
    templateLines: [
      "Another chapter starts to unfold",
      "A new perspective yet to be told",
      "Words and meaning intertwined",
      "Leaving something for the mind",
    ],
  },
  prechorus: {
    label: "Pre-Chorus",
    reason: "Bridges verse to chorus — builds tension and anticipation before the hook drops.",
    templateLines: [
      "Something is building deep inside",
      "Can't hold back this rising tide",
      "Here it comes, just wait and see",
    ],
  },
  chorus: {
    label: "Chorus",
    reason: "The emotional core of the song — no contrast pivot or repeated hook yet.",
    templateLines: [
      "This is the moment we've been waiting for",
      "The feeling I just can't ignore",
      "Say it loud, say it clear",
      "The heart of everything we hold dear",
    ],
  },
  bridge: {
    label: "Bridge",
    reason: "No contrast pivot yet — a bridge shifts perspective and prevents monotony.",
    templateLines: [
      "Step back and see it from another side",
      "The truth that we've been trying to hide",
      "Everything looks different now",
      "Finding strength I didn't know somehow",
    ],
  },
  outro: {
    label: "Outro",
    reason: "Song ends abruptly without a wind-down — an outro gives the listener closure.",
    templateLines: [
      "As the final notes begin to fade",
      "All the memories we have made",
      "Until we meet again someday",
      "Let the music slowly drift away",
    ],
  },
  hook: {
    label: "Hook",
    reason: "A hook anchors the listener's memory — none detected yet.",
    templateLines: ["Catch this melody, let it stay", "Ringing out throughout the day"],
  },
  other: {
    label: "Section",
    reason: "An unlabelled section could add structure and variety.",
    templateLines: ["New sounds emerge and fill the air", "A moment beyond compare"],
  },
};

const DEFAULT_PRIORITY: SectionType[] = [
  "chorus",
  "bridge",
  "outro",
  "intro",
  "prechorus",
  "verse",
  "hook",
];

const AMBIENT_CLASSICAL_PRIORITY: SectionType[] = [
  "intro",
  "outro",
  "bridge",
  "verse",
  "prechorus",
  "chorus",
  "hook",
];

function getPriorityOrder(keywordStyles?: string): SectionType[] {
  if (!keywordStyles) return DEFAULT_PRIORITY;
  const lower = keywordStyles.toLowerCase();
  const isAmbientClassical =
    /\b(ambient|classical|cinematic|orchestral|neo-classical|minimalist|drone|soundscape|meditation|new age)\b/.test(
      lower,
    );
  return isAmbientClassical ? AMBIENT_CLASSICAL_PRIORITY : DEFAULT_PRIORITY;
}

/**
 * Minimum counts required before a section type is no longer considered "missing".
 * Verse requires at least 2 occurrences so an extra verse is suggested when only
 * one is present. All other section types require at least 1.
 */
const MINIMUM_COUNT: Partial<Record<SectionType, number>> = {
  verse: 2,
};

function isSectionMissing(type: SectionType, counts: Map<SectionType, number>): boolean {
  const required = MINIMUM_COUNT[type] ?? 1;
  return (counts.get(type) ?? 0) < required;
}

function verseReason(verseCount: number): string {
  if (verseCount === 0) {
    return "No verse yet — add one to anchor the narrative.";
  }
  return "Only one verse detected — a second verse deepens the story and adds variety.";
}

export function getAllMissingSections(
  sectionCounts: Map<SectionType, number>,
  keywordStyles?: string,
): MissingSectionEntry[] {
  const priority = getPriorityOrder(keywordStyles);
  const results: MissingSectionEntry[] = [];

  for (const type of priority) {
    if (type === "other") continue;
    if (isSectionMissing(type, sectionCounts)) {
      const meta = SECTION_METADATA[type];
      const reason = type === "verse" ? verseReason(sectionCounts.get("verse") ?? 0) : meta.reason;
      results.push({
        type,
        label: meta.label,
        reason,
        templateLines: meta.templateLines,
      });
    }
  }

  return results;
}

export function determineMissingSection(
  sectionCounts: Map<SectionType, number>,
  keywordStyles?: string,
): MissingSectionEntry | null {
  const all = getAllMissingSections(sectionCounts, keywordStyles);
  return all[0] ?? null;
}

/**
 * Finds all [Section Header] positions in the lyrics string and returns them
 * as an ordered list with their start index and the index where the section body ends.
 */
interface SectionBoundary {
  headerStart: number;
  bodyEnd: number; // exclusive — i.e. the start of the next section header, or lyrics.length
  rawLabel: string;
}

function parseSectionBoundaries(lyrics: string): SectionBoundary[] {
  const boundaries: SectionBoundary[] = [];
  const pattern = /^\s*\[([^\]]+)\]/gm;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(lyrics)) !== null) {
    boundaries.push({
      headerStart: match.index,
      bodyEnd: lyrics.length, // will be corrected below
      rawLabel: match[1]!.trim(),
    });
  }

  // Set each section's bodyEnd to the start of the next section header
  for (let i = 0; i < boundaries.length - 1; i++) {
    boundaries[i]!.bodyEnd = boundaries[i + 1]!.headerStart;
  }

  return boundaries;
}

/**
 * Returns the character index in `lyrics` at which the new section should be inserted.
 *
 * Rules:
 *   - intro  → 0 (very top)
 *   - outro  → lyrics.length (very bottom)
 *   - all others → immediately after the last [Chorus] section;
 *                  if there is no chorus, insert at the end
 */
export function getInsertionPoint(lyrics: string, sectionType: SectionType): number {
  if (sectionType === "intro") {
    return 0;
  }

  if (sectionType === "outro") {
    return lyrics.length;
  }

  // For everything else: find the end of the last Chorus section
  const boundaries = parseSectionBoundaries(lyrics);

  let lastChorusBodyEnd: number | null = null;
  for (const b of boundaries) {
    // Match true choruses only — exclude pre-chorus labels ("Pre-Chorus", "Pre-C", etc.)
    const isPreChorus = /pre[\s-]?chorus|pre-c/i.test(b.rawLabel);
    if (!isPreChorus && /chorus/i.test(b.rawLabel)) {
      lastChorusBodyEnd = b.bodyEnd;
    }
  }

  if (lastChorusBodyEnd !== null) {
    // Trim trailing whitespace within the chorus body so we insert cleanly after it
    const chorusContent = lyrics.slice(0, lastChorusBodyEnd).trimEnd();
    return chorusContent.length;
  }

  // No chorus found — insert at the end
  return lyrics.length;
}

export function buildSectionText(label: string, lines: string[]): string {
  return `[${label}]\n${lines.join("\n")}`;
}

export function insertSectionIntoLyrics(
  lyrics: string,
  sectionType: SectionType,
  label: string,
  lines: string[],
): string {
  const sectionText = buildSectionText(label, lines);
  const insertAt = getInsertionPoint(lyrics, sectionType);

  if (insertAt === 0) {
    const trimmedLyrics = lyrics.trimStart();
    return sectionText + "\n\n" + trimmedLyrics;
  }

  if (insertAt >= lyrics.length) {
    const trimmedLyrics = lyrics.trimEnd();
    return trimmedLyrics + "\n\n" + sectionText;
  }

  const before = lyrics.slice(0, insertAt).trimEnd();
  const after = lyrics.slice(insertAt).trimStart();
  return before + "\n\n" + sectionText + "\n\n" + after;
}
