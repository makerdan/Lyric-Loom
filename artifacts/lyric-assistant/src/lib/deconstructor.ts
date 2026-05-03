import type { LyricLine, LyricSection, ParsedLyrics } from "./lyric-parser";

export interface ConnectionLink {
  type: "rhyme" | "echo" | "motif" | "theme" | "structure";
  lineId: string;
  sectionId: string;
  sectionLabel: string;
  detail: string;
  /** Numeric connection strength 1 (weakest) – 5 (strongest) */
  strength: number;
}

export interface EmotionalContribution {
  mood: string;
  intensity: number;
  role: "Anchor" | "Pivot" | "Builder" | "Release";
}

export interface MetaphorEngine {
  deviceType: string;
  explanation: string;
}

export interface SingabilityResult {
  syllables: number;
  score: number;
  idealMin: number;
  idealMax: number;
}

export interface CohesionResult {
  score: number;
  hasRhyme: boolean;
  hasMotifEcho: boolean;
  crossSectionCount: number;
}

export interface FiveDResult {
  lineId: string;
  quote: string;
  sectionLabel: string;
  dimensions: {
    literalMeaning: string;
    metaphorEngine: MetaphorEngine;
    literaryDevices: string[];
    emotionalContribution: EmotionalContribution;
    cohesionSummary: string;
  };
  singability: SingabilityResult;
  connectionMap: ConnectionLink[];
  cohesion: CohesionResult;
}

const THEME_FIELDS: Record<string, RegExp> = {
  technology: /digital|pixel|binary|screen|data|code|algorithm|signal|static|neon|circuit/i,
  nature: /sun|moon|star|rain|wind|flower|tree|ocean|sea|sky|earth|storm|river|seed|root|bloom/i,
  emotion: /love|heart|soul|tears|pain|hope|dream|fear|joy|lonely|broken|grief|ache/i,
  sound: /whisper|scream|echo|silence|song|voice|call|music|rhythm|beat/i,
  time: /yesterday|tomorrow|moment|always|never|forever|night|day|morning|evening/i,
  motion: /run|walk|fly|fall|rise|drift|chase|carry|move|rush|leap|crawl/i,
};

const MOTIF_FIELDS: Record<string, RegExp> = {
  "water/rain": /rain|river|ocean|flood|drown|wave|stream|pour|tears|wash|current|tide|wet|drops?/i,
  "fire/heat": /fire|flame|burn|ash|ember|heat|smoke|blaze|spark|inferno|torch|ignite/i,
  "light/dark": /light|dark|shadow|glow|shine|bright|dim|fade|candle|lantern|blind|eclipse/i,
  "digital/tech":
    /digital|pixel|screen|code|data|binary|signal|algorithm|network|glitch|static|neon/i,
  "nature/earth": /earth|soil|tree|root|seed|bloom|forest|mountain|stone|ground|grow|leaf|field/i,
  "time/memory":
    /memory|remember|forget|past|future|moment|yesterday|tomorrow|always|never|forever|once/i,
  "journey/motion":
    /road|path|walk|run|fly|drift|lost|found|wander|journey|travel|arrive|leave|go|come/i,
};

/**
 * Deliberately divergent from the canonical `@workspace/syllables`
 * counter: the deconstructor additionally strips a leading "y" before
 * counting vowel groups (so "yellow" → 1 vowel run instead of 2). This
 * tweak is load-bearing for the existing 5D / connection-map outputs
 * and their cached results, so it stays local. If the shared algorithm
 * ever changes, mirror only the parts that should drift; otherwise keep
 * this implementation byte-for-byte stable.
 */
function countSyllables(word: string): number {
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return 0;
  if (word.length <= 2) return 1;
  word = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const m = word.match(/[aeiouy]{1,2}/g);
  return m ? Math.max(1, m.length) : 1;
}

function lineSyllables(text: string): number {
  return text.split(/\s+/).reduce((s, w) => s + countSyllables(w), 0);
}

function getLastWord(line: string): string {
  return (line.match(/[a-zA-Z']+/g) ?? []).slice(-1)[0] ?? "";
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
    ight2: "AIT",
    ight3: "AIT",
    ong: "ONG",
    ide: "ID",
    ine: "IN",
    ight4: "AIT",
  };
  for (let l = 5; l >= 2; l--) {
    const e = word.slice(-l);
    if (endings[e]) return endings[e];
  }
  return word.slice(-3).toUpperCase();
}

/** Count how many keyword tokens from a pattern appear across both lines (global scan). */
function countPatternOverlap(rx: RegExp, textA: string, textB: string): number {
  const global = new RegExp(rx.source, rx.flags.includes("g") ? rx.flags : rx.flags + "g");
  const matchesA = textA.match(global) ?? [];
  const matchesB = textB.match(global) ?? [];
  return matchesA.length + matchesB.length;
}

function significantWords(t: string): string[] {
  return t
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 3);
}

function inferDevices(text: string): string[] {
  const out: string[] = [];
  if (/\blike\b|\bas\b/i.test(text)) out.push("Simile");
  if (/\b(\w+)\b.*\b\1\b/i.test(text)) out.push("Repetition");
  const words = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  const firstLetters = words.map((w) => w[0]);
  if (firstLetters.length >= 2 && firstLetters.slice(0, 3).some((l, i, a) => a.indexOf(l) !== i))
    out.push("Alliteration");
  if (/echo|whisper|silence|shadow|ghost|mist|veil/i.test(text)) out.push("Imagery");
  if (/[aeiou]{2,}/i.test(text.replace(/\s/g, ""))) out.push("Assonance");
  if (/([bcdfghjklmnpqrstvwxyz])\1/i.test(text.replace(/[aeiou\s]/gi, ""))) out.push("Consonance");
  if (/\b(\w+)\b\s+\b\1\b/i.test(text)) out.push("Anaphora");
  if (text.includes("—") || text.includes("--")) out.push("Em-dash pause");
  if (/[?!]{2,}/.test(text)) out.push("Emphasis");
  if (/\.\.\./g.test(text)) out.push("Ellipsis");
  if (out.length === 0) out.push("Imagery");
  return [...new Set(out)];
}

function inferMoodAndRole(
  text: string,
  sectionType: string,
  lineIdx: number,
  totalLines: number,
): EmotionalContribution {
  const moods: Array<[RegExp, string]> = [
    [/love|adore|cherish|tender/i, "Tender"],
    [/pain|hurt|ache|broken|cry|tear/i, "Melancholic"],
    [/hope|rise|light|bright|shine/i, "Hopeful"],
    [/fire|rage|fury|anger|fight/i, "Intense"],
    [/lost|alone|empty|void|silence/i, "Introspective"],
    [/joy|happy|dance|laugh|celebrate/i, "Joyful"],
    [/fear|dark|shadow|nightmare/i, "Anxious"],
    [/dream|wonder|magic|float/i, "Ethereal"],
  ];

  let mood = "Neutral";
  for (const [rx, label] of moods) {
    if (rx.test(text)) {
      mood = label;
      break;
    }
  }

  const syllables = lineSyllables(text);
  const rawIntensity = Math.min(10, Math.max(1, Math.round(5 + (syllables - 8) * 0.3)));

  const roleMap: Record<string, "Anchor" | "Pivot" | "Builder" | "Release"> = {
    chorus: "Anchor",
    bridge: "Pivot",
    outro: "Release",
    prechorus: "Builder",
    intro: "Builder",
    verse: lineIdx < totalLines / 2 ? "Builder" : "Anchor",
    hook: "Anchor",
    other: "Builder",
  };

  return {
    mood,
    intensity: rawIntensity,
    role: roleMap[sectionType] ?? "Builder",
  };
}

function generateHeuristicAnalysis(
  text: string,
  sectionType: string,
  lineIdx: number,
  totalLines: number,
) {
  const hasSimile = /\blike\b|\bas\b/i.test(text);

  const roleDescriptions: Record<string, string> = {
    verse: "narrative development",
    prechorus: "escalation toward the chorus",
    chorus: "thematic declaration",
    bridge: "perspective pivot",
    outro: "resolution",
    intro: "scene-setting",
    hook: "core thematic hook",
    other: "narrative contribution",
  };

  return {
    literal: `On the surface: "${text.length > 100 ? text.slice(0, 97) + "…" : text}" — this line ${sectionType === "chorus" ? "declares a core theme" : "advances the narrative"} within the ${sectionType}.`,
    metaphorical: hasSimile
      ? {
          deviceType: "Simile / Figurative",
          explanation:
            "This line uses comparative language ('like' or 'as'), drawing a figurative bridge between two ideas to deepen meaning.",
        }
      : {
          deviceType: /[A-Z]{2,}/.test(text) ? "Emphasis" : "Conceptual",
          explanation:
            "This line operates with a more direct voice; the subtext is embedded in its imagery and word choices rather than explicit comparison.",
        },
    devices: inferDevices(text),
    emotion: inferMoodAndRole(text, sectionType, lineIdx, totalLines),
    cohesionSummary: `Supports the ${sectionType}'s role of ${roleDescriptions[sectionType] ?? "narrative contribution"} (line ${lineIdx + 1}).`,
  };
}

export function buildConnections(
  line: LyricLine,
  section: LyricSection,
  song: ParsedLyrics,
): ConnectionLink[] {
  const out: ConnectionLink[] = [];
  const lineWords = significantWords(line.text);
  const lineEndSound = getEndSound(getLastWord(line.text));

  for (const sec of song.sections) {
    for (const ln of sec.lines) {
      if (ln.id === line.id) continue;

      if (lineEndSound && getEndSound(getLastWord(ln.text)) === lineEndSound) {
        const shared = significantWords(ln.text).filter((w) => lineWords.includes(w));
        const rhymeStrength = Math.min(5, 3 + Math.floor(shared.length / 2));
        out.push({
          type: "rhyme",
          lineId: ln.id,
          sectionId: sec.id,
          sectionLabel: sec.label,
          detail: `End rhyme with "${getLastWord(ln.text)}"`,
          strength: rhymeStrength,
        });
      }

      const shared = significantWords(ln.text).filter((w) => lineWords.includes(w));
      if (shared.length > 0) {
        const echoStrength = Math.min(5, shared.length);
        out.push({
          type: "echo",
          lineId: ln.id,
          sectionId: sec.id,
          sectionLabel: sec.label,
          detail: `Shared words: ${shared.slice(0, 3).join(", ")}`,
          strength: echoStrength,
        });
      }

      if (sec.id !== section.id) {
        for (const [theme, rx] of Object.entries(THEME_FIELDS)) {
          if (rx.test(line.text) && rx.test(ln.text)) {
            const overlap = countPatternOverlap(rx, line.text, ln.text);
            const themeStrength = Math.min(5, Math.max(1, Math.ceil(overlap / 2)));
            out.push({
              type: "theme",
              lineId: ln.id,
              sectionId: sec.id,
              sectionLabel: sec.label,
              detail: `Shared theme: ${theme}`,
              strength: themeStrength,
            });
          }
        }
      }

      for (const [motif, rx] of Object.entries(MOTIF_FIELDS)) {
        if (rx.test(line.text) && rx.test(ln.text)) {
          const overlap = countPatternOverlap(rx, line.text, ln.text);
          const motifStrength = Math.min(5, Math.max(1, Math.ceil(overlap / 2)));
          out.push({
            type: "motif",
            lineId: ln.id,
            sectionId: sec.id,
            sectionLabel: sec.label,
            detail: `Motif cluster: ${motif}`,
            strength: motifStrength,
          });
        }
      }

      if (sec.id !== section.id && sec.type === section.type) {
        const li = sec.lines.indexOf(ln);
        if (li === line.lineIndex) {
          out.push({
            type: "structure",
            lineId: ln.id,
            sectionId: sec.id,
            sectionLabel: sec.label,
            detail: `Parallel position in matching section`,
            strength: 2,
          });
        }
      }
    }
  }

  return out.slice(0, 12);
}

function calculateCohesion(connections: ConnectionLink[], section: LyricSection): CohesionResult {
  const hasRhyme = connections.some((c) => c.type === "rhyme");
  const hasMotifEcho = connections.some(
    (c) => c.type === "echo" || c.type === "theme" || c.type === "motif",
  );
  const cross = connections.filter((c) => c.sectionId !== section.id).length;

  const score = Math.min(
    100,
    Math.min(30, connections.length * 6) +
      (hasRhyme ? 25 : 0) +
      (hasMotifEcho ? 25 : 10) +
      Math.min(20, cross * 7),
  );

  return { score, hasRhyme, hasMotifEcho, crossSectionCount: cross };
}

export function analyzeLineFiveD(
  line: LyricLine,
  section: LyricSection,
  song: ParsedLyrics,
): FiveDResult {
  const heuristic = generateHeuristicAnalysis(
    line.text,
    section.type,
    line.lineIndex,
    section.lines.length,
  );
  const connections = buildConnections(line, section, song);
  const cohesion = calculateCohesion(connections, section);

  const syllables = lineSyllables(line.text);
  const idealMin = 6;
  const idealMax = 10;
  const idealCenter = (idealMin + idealMax) / 2;
  const singabilityScore = Math.max(0, Math.min(10, 10 - Math.abs(syllables - idealCenter) * 0.8));

  return {
    lineId: line.id,
    quote: line.text,
    sectionLabel: section.label,
    dimensions: {
      literalMeaning: heuristic.literal,
      metaphorEngine: heuristic.metaphorical,
      literaryDevices: heuristic.devices,
      emotionalContribution: heuristic.emotion,
      cohesionSummary: heuristic.cohesionSummary,
    },
    singability: {
      syllables,
      score: Math.round(singabilityScore * 10) / 10,
      idealMin,
      idealMax,
    },
    connectionMap: connections,
    cohesion,
  };
}

export function buildConnectionsAll(
  line: LyricLine,
  section: LyricSection,
  song: ParsedLyrics,
): ConnectionLink[] {
  const out: ConnectionLink[] = [];
  const lineWords = significantWords(line.text);
  const lineEndSound = getEndSound(getLastWord(line.text));

  for (const sec of song.sections) {
    for (const ln of sec.lines) {
      if (ln.id === line.id) continue;

      if (lineEndSound && getEndSound(getLastWord(ln.text)) === lineEndSound) {
        const sharedForRhyme = significantWords(ln.text).filter((w) => lineWords.includes(w));
        const rhymeStrength = Math.min(5, 3 + Math.floor(sharedForRhyme.length / 2));
        out.push({
          type: "rhyme",
          lineId: ln.id,
          sectionId: sec.id,
          sectionLabel: sec.label,
          detail: `End rhyme with "${getLastWord(ln.text)}"`,
          strength: rhymeStrength,
        });
      }

      const shared = significantWords(ln.text).filter((w) => lineWords.includes(w));
      if (shared.length > 0) {
        const echoStrength = Math.min(5, shared.length);
        out.push({
          type: "echo",
          lineId: ln.id,
          sectionId: sec.id,
          sectionLabel: sec.label,
          detail: `Shared words: ${shared.slice(0, 3).join(", ")}`,
          strength: echoStrength,
        });
      }

      if (sec.id !== section.id) {
        for (const [theme, rx] of Object.entries(THEME_FIELDS)) {
          if (rx.test(line.text) && rx.test(ln.text)) {
            const overlap = countPatternOverlap(rx, line.text, ln.text);
            const themeStrength = Math.min(5, Math.max(1, Math.ceil(overlap / 2)));
            out.push({
              type: "theme",
              lineId: ln.id,
              sectionId: sec.id,
              sectionLabel: sec.label,
              detail: `Shared theme: ${theme}`,
              strength: themeStrength,
            });
          }
        }
      }

      for (const [motif, rx] of Object.entries(MOTIF_FIELDS)) {
        if (rx.test(line.text) && rx.test(ln.text)) {
          const overlap = countPatternOverlap(rx, line.text, ln.text);
          const motifStrength = Math.min(5, Math.max(1, Math.ceil(overlap / 2)));
          out.push({
            type: "motif",
            lineId: ln.id,
            sectionId: sec.id,
            sectionLabel: sec.label,
            detail: `Motif cluster: ${motif}`,
            strength: motifStrength,
          });
        }
      }

      if (sec.id !== section.id && sec.type === section.type) {
        const li = sec.lines.indexOf(ln);
        if (li === line.lineIndex) {
          out.push({
            type: "structure",
            lineId: ln.id,
            sectionId: sec.id,
            sectionLabel: sec.label,
            detail: `Parallel position in matching section`,
            strength: 2,
          });
        }
      }
    }
  }

  return out;
}

export function buildConnectionCountMap(song: ParsedLyrics): Map<string, number> {
  const counts = new Map<string, number>();
  for (const section of song.sections) {
    for (const line of section.lines) {
      const connections = buildConnections(line, section, song);
      counts.set(line.id, connections.length);
    }
  }
  return counts;
}
