export type SectionType =
  | "verse"
  | "chorus"
  | "prechorus"
  | "bridge"
  | "outro"
  | "intro"
  | "hook"
  | "other";

export interface LyricLine {
  id: string;
  text: string;
  lineIndex: number;
}

export interface LyricSection {
  id: string;
  label: string;
  type: SectionType;
  lines: LyricLine[];
}

export interface ParsedLyrics {
  sections: LyricSection[];
  totalLines: number;
}

function classifySectionType(label: string): SectionType {
  const l = label.toLowerCase();
  if (/pre[\s-]?chorus|pre-c/.test(l)) return "prechorus";
  if (/chorus/.test(l)) return "chorus";
  if (/bridge/.test(l)) return "bridge";
  if (/outro/.test(l)) return "outro";
  if (/intro/.test(l)) return "intro";
  if (/hook/.test(l)) return "hook";
  if (/verse/.test(l)) return "verse";
  return "other";
}

export function parseLyrics(raw: string): ParsedLyrics {
  const lines = raw.split("\n");
  const sections: LyricSection[] = [];
  let currentSection: LyricSection | null = null;
  let sectionCounter = 0;
  let globalLineCounter = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    const sectionMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (sectionMatch) {
      const label = sectionMatch[1].trim();
      if (currentSection && currentSection.lines.length > 0) {
        sections.push(currentSection);
      }
      sectionCounter++;
      currentSection = {
        id: `section-${sectionCounter}`,
        label,
        type: classifySectionType(label),
        lines: [],
      };
      continue;
    }

    if (trimmed === "") {
      if (import.meta.env.DEV && currentSection !== null) {
        // eslint-disable-next-line no-console
        console.warn(
          `[lyric-parser] blank line inside section "${currentSection.label}" — stripped`,
        );
      }
      continue;
    }

    if (!currentSection) {
      sectionCounter++;
      currentSection = {
        id: `section-${sectionCounter}`,
        label: "Lyrics",
        type: "verse",
        lines: [],
      };
    }

    globalLineCounter++;
    currentSection.lines.push({
      id: `line-${sectionCounter}-${currentSection.lines.length + 1}`,
      text: trimmed,
      lineIndex: currentSection.lines.length,
    });
  }

  if (currentSection && currentSection.lines.length > 0) {
    sections.push(currentSection);
  }

  return { sections, totalLines: globalLineCounter };
}

export const SECTION_COLORS: Record<
  SectionType,
  { bg: string; border: string; text: string; badge: string }
> = {
  verse: {
    bg: "bg-blue-500/10",
    border: "border-blue-500/30",
    text: "text-blue-400",
    badge: "bg-blue-500/20 text-blue-300",
  },
  chorus: {
    bg: "bg-violet-500/10",
    border: "border-violet-500/30",
    text: "text-violet-400",
    badge: "bg-violet-500/20 text-violet-300",
  },
  prechorus: {
    bg: "bg-amber-500/10",
    border: "border-amber-500/30",
    text: "text-amber-400",
    badge: "bg-amber-500/20 text-amber-300",
  },
  bridge: {
    bg: "bg-rose-500/10",
    border: "border-rose-500/30",
    text: "text-rose-400",
    badge: "bg-rose-500/20 text-rose-300",
  },
  outro: {
    bg: "bg-slate-500/10",
    border: "border-slate-500/30",
    text: "text-slate-400",
    badge: "bg-slate-500/20 text-slate-300",
  },
  intro: {
    bg: "bg-emerald-500/10",
    border: "border-emerald-500/30",
    text: "text-emerald-400",
    badge: "bg-emerald-500/20 text-emerald-300",
  },
  hook: {
    bg: "bg-pink-500/10",
    border: "border-pink-500/30",
    text: "text-pink-400",
    badge: "bg-pink-500/20 text-pink-300",
  },
  other: {
    bg: "bg-zinc-500/10",
    border: "border-zinc-500/30",
    text: "text-zinc-400",
    badge: "bg-zinc-500/20 text-zinc-300",
  },
};
