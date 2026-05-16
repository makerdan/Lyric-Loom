/**
 * RhymeSmith toolkit — pure client-side rhyme suggestion engine.
 *
 * Architecture overview
 * ---------------------
 * The primary rhyme data comes from @workspace/rhyme-data, a phoneme-based
 * index derived from the CMU Pronouncing Dictionary (~3 000 common English
 * words). This replaces the hand-crafted suffix-heuristic dictionary for
 * perfect-rhyme lookups and adds two new first-class categories:
 *
 *   assonance  — words that share the same stressed vowel phoneme
 *   consonance — words that share the same final consonant cluster
 *
 * The legacy RHYME_DICT / SLANT_MAP constants are retained as an offline
 * fallback for words not present in the phoneme index.
 *
 * Lookup pipeline in `RhymeSmithToolkit.getToolkit()`:
 *   1. Grammatically stem the target word (e.g. "fighting" → base "fight",
 *      suffix "ing") via the phoneme module's stemmer.
 *   2. Look up perfect rhymes phonemically; -ing suffix words surface first.
 *   3. Fall back to RHYME_DICT for words not in the phoneme index.
 *   4. Expand slant rhymes via SLANT_MAP → adjacent group words (legacy).
 *   5. Populate assonance and consonance buckets from the phoneme module.
 *   6. Find internal rhymes from other words in the same line.
 *   7. Decorate every candidate with a SuitabilityScore.
 *
 * AI enrichment (AiEnrichmentResult) is handled by the server route; the
 * toolkit returns empty rhymingSynonyms / plainSynonyms arrays filled later.
 *
 * No network requests are made here — every suggestion is derived from the
 * bundled dictionaries, so the toolkit responds synchronously and offline.
 */

export interface SuitabilityScore {
  /** 0–3: how closely the suggestion's syllable count matches the target word. */
  syllableMatch: number;
  /** 0–3: whether any style keyword appears verbatim in the suggestion. */
  thematicFit: number;
  /** 1–3: whether the word appears in an emotional tone cluster matching the style text. */
  emotionalTone: number;
  /**
   * 0–2: whether the word's syllable count exactly matches the target word's slot.
   * 2 = exact match, 1 = ±1 syllable, 0 = further off.
   * Powers the "fits meter" badge in the RhymeSmith UI.
   */
  prosodyFit?: number;
  /**
   * 0–2: how well the word's frequency tier aligns with the style signal.
   * When "sophisticated vocabulary" is requested, common words score 0 and
   * evocative / rarer words score 2. Neutral when no style signal is present.
   */
  frequencyFit?: number;
  /** Sum of all present sub-scores; higher is more suitable. */
  total: number;
}

export interface RhymeSuggestion {
  word: string;
  syllables: number;
  suitability: SuitabilityScore;
  /** Optional example line injected by AI enrichment; absent from toolkit-only results. */
  sampleLine?: string;
}

export interface RhymeToolkitResult {
  /** The normalised (lowercase, letters only) form of the input word. */
  targetWord: string;
  targetSyllables: number;
  /** Words that share the same phonetic group (perfect end-rhymes). */
  perfect: RhymeSuggestion[];
  /** Words from adjacent phonetic groups (near / slant rhymes). */
  slant: RhymeSuggestion[];
  /** Words of 3+ syllables that share the same ending sound. */
  multisyllabic: RhymeSuggestion[];
  /** Words from elsewhere in the line that rhyme with the target (internal rhyme). */
  internal: RhymeSuggestion[];
  /** Words sharing the same stressed vowel but different consonants (assonance). */
  assonance: RhymeSuggestion[];
  /** Words sharing the same final consonant cluster but different vowel (consonance). */
  consonance: RhymeSuggestion[];
  /** Synonyms that also rhyme — filled by AI enrichment, empty from toolkit alone. */
  rhymingSynonyms: RhymeSuggestion[];
  /** Plain synonyms with no rhyme constraint — filled by AI enrichment. */
  plainSynonyms: RhymeSuggestion[];
}

/** Shape of the AI enrichment payload returned by the server route. */
export interface AiEnrichmentResult {
  enrichedSuggestions: {
    perfect?: Partial<RhymeSuggestion>[];
    slant?: Partial<RhymeSuggestion>[];
    multisyllabic?: Partial<RhymeSuggestion>[];
    internal?: Partial<RhymeSuggestion>[];
    assonance?: Partial<RhymeSuggestion>[];
    consonance?: Partial<RhymeSuggestion>[];
    rhymingSynonyms: RhymeSuggestion[];
    plainSynonyms: RhymeSuggestion[];
  };
  /** AI-generated example lines keyed by suggestion word. */
  sampleLines: Record<string, string>;
}

import { countSyllables } from "@workspace/syllables";
import {
  getPerfectRhymes,
  getAssonanceRhymes,
  getConsonanceRhymes,
  getPhonemeKey,
  stemForRhyme,
} from "@workspace/rhyme-data";
import { inferGenre, getGenreVocab, computeFrequencyFit } from "./genre-vocab-index";

/**
 * Perfect-rhyme dictionary (legacy fallback).
 *
 * Used when the phoneme index does not contain the target word.
 * Keys are short phonetic group codes (see `getEndSoundGroup`).
 */
const RHYME_DICT: Record<string, string[]> = {
  AIT: [
    "light",
    "night",
    "right",
    "sight",
    "fight",
    "might",
    "bright",
    "flight",
    "plight",
    "white",
    "quite",
    "write",
    "ignite",
    "invite",
    "delight",
    "despite",
    "tonight",
    "alight",
    "recite",
    "excite",
    "reunite",
    "dynamite",
    "satellite",
    "oversight",
    "infinite",
  ],
  AIN: [
    "rain",
    "pain",
    "train",
    "chain",
    "remain",
    "vain",
    "gain",
    "brain",
    "drain",
    "main",
    "plain",
    "stain",
    "reign",
    "refrain",
    "sustain",
    "explain",
    "contain",
    "obtain",
    "domain",
    "insane",
    "hurricane",
    "champagne",
    "maintain",
    "complain",
    "mundane",
    "disdain",
    "campaign",
    "cocaine",
    "membrane",
  ],
  AIM: [
    "name",
    "fame",
    "flame",
    "game",
    "claim",
    "shame",
    "came",
    "same",
    "blame",
    "frame",
    "tame",
    "proclaim",
    "became",
    "acclaim",
    "reclaim",
    "exclaim",
    "overcame",
    "inflame",
    "disclaim",
  ],
  OR: [
    "more",
    "before",
    "shore",
    "adore",
    "floor",
    "core",
    "store",
    "explore",
    "restore",
    "ignore",
    "soar",
    "pour",
    "implore",
    "therefore",
    "evermore",
    "folklore",
    "deplore",
    "offshore",
    "carnivore",
    "furthermore",
    "metaphor",
    "dinosaur",
  ],
  OLD: [
    "hold",
    "cold",
    "told",
    "gold",
    "bold",
    "fold",
    "unfold",
    "behold",
    "enrolled",
    "controlled",
    "consoled",
    "manifold",
    "threshold",
    "stronghold",
    "foothold",
    "household",
    "blindfold",
  ],
  OUL: [
    "soul",
    "role",
    "whole",
    "control",
    "console",
    "toll",
    "scroll",
    "goal",
    "stroll",
    "patrol",
    "enroll",
    "extol",
    "cajole",
    "parole",
    "loophole",
    "pigeonhole",
  ],
  ING: [
    "sing",
    "ring",
    "bring",
    "spring",
    "thing",
    "king",
    "wing",
    "string",
    "cling",
    "fling",
    "swing",
    "sting",
    "anything",
    "everything",
    "beginning",
    "offering",
    "wandering",
    "wondering",
    "suffering",
    "lingering",
  ],
  EEP: [
    "deep",
    "sleep",
    "keep",
    "weep",
    "leap",
    "cheap",
    "creep",
    "reap",
    "sweep",
    "seep",
    "steep",
    "asleep",
  ],
  IRE: [
    "fire",
    "desire",
    "inspire",
    "higher",
    "wire",
    "entire",
    "aspire",
    "expire",
    "admire",
    "require",
    "empire",
    "transpire",
    "misfire",
    "gunfire",
    "vampire",
    "crossfire",
  ],
  AY: [
    "day",
    "way",
    "stay",
    "betray",
    "play",
    "say",
    "pray",
    "stray",
    "away",
    "sway",
    "relay",
    "convey",
    "display",
    "yesterday",
    "portray",
    "delay",
    "decay",
    "essay",
    "gateway",
    "runway",
    "birthday",
    "halfway",
    "pathway",
    "stairway",
    "highway",
    "faraway",
    "disarray",
  ],
  EST: [
    "rest",
    "best",
    "quest",
    "test",
    "chest",
    "west",
    "blessed",
    "pressed",
    "nest",
    "zest",
    "protest",
    "request",
    "contest",
    "unrest",
    "confessed",
    "manifest",
    "interest",
    "suggest",
    "possess",
    "suppress",
    "progress",
    "obsessed",
    "addressed",
    "distressed",
  ],
  EAR: [
    "near",
    "fear",
    "hear",
    "clear",
    "dear",
    "year",
    "tear",
    "gear",
    "appear",
    "sincere",
    "mere",
    "disappear",
    "atmosphere",
    "frontier",
    "pioneer",
    "volunteer",
    "persevere",
    "engineer",
    "chandelier",
    "career",
    "cashier",
  ],
  OWN: [
    "own",
    "known",
    "shown",
    "thrown",
    "stone",
    "bone",
    "alone",
    "tone",
    "phone",
    "groan",
    "grown",
    "blown",
    "zone",
    "unknown",
    "overthrown",
    "cornerstone",
    "cobblestone",
    "microphone",
    "saxophone",
    "monotone",
    "cyclone",
    "headstone",
  ],
  EAM: [
    "dream",
    "stream",
    "team",
    "seem",
    "cream",
    "beam",
    "scheme",
    "theme",
    "gleam",
    "scream",
    "esteem",
    "extreme",
    "supreme",
    "redeem",
    "downstream",
    "upstream",
    "daydream",
    "mainstream",
    "self-esteem",
  ],
  ONG: [
    "long",
    "song",
    "strong",
    "wrong",
    "along",
    "belong",
    "prolong",
    "throng",
    "lifelong",
    "headstrong",
    "sarong",
    "singsong",
  ],
  IDE: [
    "side",
    "guide",
    "ride",
    "hide",
    "pride",
    "inside",
    "stride",
    "abide",
    "divide",
    "collide",
    "provide",
    "wide",
    "tide",
    "worldwide",
    "subside",
    "decide",
    "override",
    "reside",
    "confide",
    "backside",
    "beside",
    "fireside",
  ],
  AKE: [
    "take",
    "make",
    "wake",
    "shake",
    "sake",
    "lake",
    "fake",
    "break",
    "forsake",
    "mistake",
    "awake",
    "heartbreak",
    "earthquake",
    "snowflake",
    "cupcake",
    "daybreak",
    "overtake",
    "undertake",
  ],
  OOL: [
    "cool",
    "fool",
    "rule",
    "school",
    "tool",
    "pool",
    "drool",
    "fuel",
    "cruel",
    "jewel",
    "renewal",
    "molecule",
    "overrule",
    "vestibule",
  ],
  OOD: [
    "mood",
    "food",
    "crude",
    "rude",
    "include",
    "exclude",
    "pursued",
    "subdued",
    "renewed",
    "attitude",
    "gratitude",
    "solitude",
    "latitude",
    "interlude",
    "magnitude",
    "platitude",
    "fortitude",
    "multitude",
    "amplitude",
  ],
  OOM: [
    "room",
    "bloom",
    "doom",
    "gloom",
    "loom",
    "tomb",
    "womb",
    "zoom",
    "mushroom",
    "bedroom",
    "ballroom",
    "perfume",
    "consume",
    "resume",
    "assume",
    "presume",
  ],
  OWN2: [
    "town",
    "down",
    "crown",
    "brown",
    "gown",
    "frown",
    "drown",
    "underground",
    "breakdown",
    "letdown",
    "sundown",
    "countdown",
    "rundown",
    "showdown",
    "meltdown",
    "clown",
    "renown",
  ],
  RUN: [
    "run",
    "sun",
    "fun",
    "done",
    "gun",
    "begun",
    "overcome",
    "undone",
    "everyone",
    "overrun",
    "outrun",
    "spun",
    "won",
    "none",
    "ton",
    "someone",
    "anyone",
  ],
  ELL: [
    "tell",
    "well",
    "fell",
    "spell",
    "shell",
    "bell",
    "sell",
    "dwell",
    "compel",
    "rebel",
    "excel",
    "farewell",
    "propel",
    "yell",
    "dispel",
    "seashell",
    "nutshell",
    "bombshell",
  ],
  INE: [
    "line",
    "fine",
    "wine",
    "shine",
    "divine",
    "mine",
    "combine",
    "design",
    "decline",
    "define",
    "intertwine",
    "borderline",
    "valentine",
    "moonshine",
    "storyline",
    "underline",
    "crystalline",
    "serpentine",
    "genuine",
    "discipline",
  ],
  OUND: [
    "sound",
    "found",
    "ground",
    "bound",
    "round",
    "around",
    "surround",
    "profound",
    "background",
    "compound",
    "rebound",
    "astound",
    "abound",
    "resound",
    "playground",
    "underground",
  ],
  ART: [
    "heart",
    "start",
    "apart",
    "smart",
    "art",
    "chart",
    "restart",
    "depart",
    "impart",
    "sweetheart",
    "counterpart",
    "upstart",
    "headstart",
  ],
  OVE: ["love", "above", "dove", "shove", "hand in glove"],
  MOVE: ["move", "groove", "prove", "approve", "remove", "improve", "behoove", "disprove"],
  INT: [
    "mint",
    "hint",
    "print",
    "sprint",
    "glint",
    "tint",
    "squint",
    "blueprint",
    "fingerprint",
    "footprint",
    "imprint",
  ],
  ILD: ["wild", "mild", "child", "compiled", "reconciled", "beguiled", "exiled"],
  IVER: [
    "river",
    "deliver",
    "shiver",
    "quiver",
    "silver",
    "forever",
    "endeavor",
    "wherever",
    "however",
    "whoever",
  ],
  ATION: [
    "creation",
    "salvation",
    "sensation",
    "foundation",
    "imagination",
    "revelation",
    "desperation",
    "generation",
    "inspiration",
    "transformation",
    "celebration",
    "domination",
    "temptation",
    "liberation",
    "confrontation",
    "situation",
    "devastation",
    "elimination",
    "conversation",
    "determination",
  ],
  ORROW: ["tomorrow", "sorrow", "borrow", "hollow", "follow", "swallow", "wallow"],
};

const SLANT_MAP: Record<string, string[]> = {
  AIT: ["AIN", "AY", "IRE", "IDE"],
  AIN: ["AIM", "AIT", "INE", "EAR"],
  AIM: ["AIN", "AY", "AKE"],
  OR: ["OLD", "OUL", "ART", "ONG"],
  OLD: ["OR", "OUL", "OWN", "OUND"],
  OUL: ["OLD", "OR", "OWN", "OOM"],
  ING: ["INE", "EAR", "AIN"],
  EEP: ["EAM", "EAR", "OOM"],
  IRE: ["AIT", "IDE", "AY"],
  AY: ["AIT", "AIM", "AIN"],
  EST: ["ELL", "EAR", "EAM"],
  EAR: ["EAM", "EEP", "IRE", "AIN"],
  OWN: ["ONG", "OOM", "OUL", "OLD"],
  EAM: ["EEP", "EAR", "EST", "OOM"],
  ONG: ["OWN", "OUND", "OR"],
  IDE: ["AIT", "INE", "IRE"],
  AKE: ["AIM", "AY", "EAR"],
  OOL: ["OOM", "OOD"],
  OOD: ["OOM", "OOL", "MOVE"],
  OOM: ["OOL", "OOD", "EAM", "OWN"],
  OWN2: ["OUND", "ONG", "OWN"],
  RUN: ["ONG", "OUND"],
  ELL: ["EST", "AIN", "AIM"],
  INE: ["AIN", "IDE", "IRE", "ING"],
  OUND: ["OWN2", "ONG", "OLD"],
  ART: ["OR", "AIN"],
  OVE: ["MOVE", "OOM"],
  MOVE: ["OOL", "OOM", "OVE"],
  INT: ["ING", "INE"],
  ILD: ["IDE", "AIT"],
  ATION: ["AIN", "AIM", "ORROW"],
  ORROW: ["ATION", "OR"],
};

const EMOTIONAL_MAP: Record<string, string[]> = {
  dark: [
    "shadow",
    "void",
    "ashes",
    "grave",
    "hollow",
    "cold",
    "dark",
    "death",
    "ghost",
    "silence",
    "fade",
    "empty",
    "alone",
    "lost",
    "broken",
  ],
  hopeful: [
    "rise",
    "bloom",
    "glow",
    "renew",
    "light",
    "dream",
    "soar",
    "shine",
    "begin",
    "reach",
    "climb",
    "spark",
    "dawn",
    "believe",
    "forward",
  ],
  melancholy: [
    "fade",
    "rain",
    "lonely",
    "echo",
    "tears",
    "sorrow",
    "gray",
    "weep",
    "ache",
    "drift",
    "pale",
    "mist",
    "wilt",
    "longing",
    "whisper",
  ],
  fierce: [
    "fire",
    "burn",
    "fight",
    "storm",
    "rage",
    "thunder",
    "crash",
    "break",
    "shatter",
    "blaze",
    "strike",
    "bold",
    "raw",
    "fierce",
    "defy",
  ],
  tender: [
    "soft",
    "warm",
    "hold",
    "gentle",
    "still",
    "safe",
    "home",
    "near",
    "dear",
    "peace",
    "quiet",
    "breathe",
    "rest",
    "calm",
    "sweet",
  ],
  longing: [
    "miss",
    "wait",
    "away",
    "far",
    "gone",
    "memory",
    "remember",
    "yesterday",
    "return",
    "time",
    "never",
    "again",
    "remain",
    "before",
  ],
};

/**
 * Maps a word to its phonetic group key (legacy suffix-heuristic).
 * Used as a fallback when the phoneme index does not cover the word.
 */
function getEndSoundGroup(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");

  if (w.endsWith("ation") || w.endsWith("tion") || w.endsWith("sion")) return "ATION";
  if (w.endsWith("orrow")) return "ORROW";
  if (w.endsWith("ight")) return "AIT";
  if (w.endsWith("ound") || w.endsWith("oun")) return "OUND";
  if (w.endsWith("iver") || w.endsWith("ever") || w.endsWith("over")) return "IVER";
  if (w.endsWith("oom") || w.endsWith("ume")) return "OOM";
  if (w.endsWith("ool") || w.endsWith("ule") || w.endsWith("uel")) return "OOL";
  if (w.endsWith("ood") || w.endsWith("ude") || w.endsWith("ued")) return "OOD";
  if (w.endsWith("ild")) return "ILD";
  if (w.endsWith("int")) return "INT";
  if (w.endsWith("art") || w.endsWith("eart")) return "ART";
  if (w.endsWith("ove") && !w.endsWith("love") && !w.endsWith("dove") && !w.endsWith("shove"))
    return "MOVE";
  if (w.endsWith("love") || w.endsWith("dove") || w.endsWith("shove")) return "OVE";
  if (w.endsWith("ide") || w.endsWith("ied")) return "IDE";
  if (w.endsWith("ire") || w.endsWith("ier") || w.endsWith("yre")) return "IRE";
  if (w.endsWith("eam") || w.endsWith("eem")) return "EAM";
  if (w.endsWith("ear") || w.endsWith("eer") || w.endsWith("ere")) return "EAR";
  if (w.endsWith("eep") || w.endsWith("eat") || w.endsWith("eet")) return "EEP";
  if (w.endsWith("ell") || w.endsWith("eal")) return "ELL";
  if (w.endsWith("est") || w.endsWith("essed") || w.endsWith("ess")) return "EST";
  if (w.endsWith("ong")) return "ONG";
  if (w.endsWith("ing") || w.endsWith("ings")) return "ING";
  if (w.endsWith("ake") || w.endsWith("eak")) return "AKE";
  if (w.endsWith("ame") || w.endsWith("aim") || w.endsWith("laim")) return "AIM";
  if (w.endsWith("ine") || w.endsWith("ign")) return "INE";
  if (w.endsWith("ain") || w.endsWith("ane") || w.endsWith("eign")) return "AIN";
  if (w.endsWith("ay") || w.endsWith("ey") || w.endsWith("eigh")) return "AY";
  if (w.endsWith("ole") || w.endsWith("oul") || w.endsWith("oal") || w.endsWith("oll"))
    return "OUL";
  if (w.endsWith("old") || w.endsWith("olled")) return "OLD";
  if (w.endsWith("ore") || w.endsWith("oor") || w.endsWith("oar")) return "OR";
  if (w.endsWith("own") || w.endsWith("oan") || w.endsWith("one") || w.endsWith("ome"))
    return "OWN";
  if (w.endsWith("un") || w.endsWith("on") || w.endsWith("um")) return "RUN";
  return w.slice(-3).toUpperCase();
}

function toneScore(word: string, styleText: string): number {
  const lw = word.toLowerCase();
  for (const [, words] of Object.entries(EMOTIONAL_MAP)) {
    if (words.includes(lw)) {
      const tonePatterns = /dark|sad|melanch|hope|fierce|tender|longing|love/;
      return tonePatterns.test(styleText) ? 3 : 2;
    }
  }
  return 1;
}

function calculateSuitability(
  suggestion: string,
  targetWord: string,
  styleKeywords: string[],
  genreWords?: ReadonlySet<string>,
): SuitabilityScore {
  const sylDiff = Math.abs(countSyllables(suggestion) - countSyllables(targetWord));
  const syllableMatch = sylDiff === 0 ? 3 : sylDiff === 1 ? 2 : sylDiff === 2 ? 1 : 0;
  const prosodyFit = sylDiff === 0 ? 2 : sylDiff === 1 ? 1 : 0;
  const styleText = styleKeywords.join(" ").toLowerCase();
  const lw = suggestion.toLowerCase();
  let thematicFit = styleText && styleText.split(/\s+/).some((kw) => lw.includes(kw)) ? 3 : 1;
  if (genreWords?.has(lw)) {
    thematicFit = Math.min(3, thematicFit + 1);
  }
  const emotionalTone = toneScore(suggestion, styleText);
  const frequencyFit = computeFrequencyFit(suggestion, styleText);
  return {
    syllableMatch,
    thematicFit,
    emotionalTone,
    prosodyFit,
    frequencyFit,
    total: syllableMatch + thematicFit + emotionalTone + prosodyFit + frequencyFit,
  };
}

function decorate(
  word: string,
  targetWord: string,
  styleKeywords: string[],
  genreWords?: ReadonlySet<string>,
): RhymeSuggestion {
  return {
    word,
    syllables: countSyllables(word),
    suitability: calculateSuitability(word, targetWord, styleKeywords, genreWords),
  };
}

function getMultisyllabic(word: string): string[] {
  const w = word.toLowerCase();
  if (w.endsWith("ation") || w.endsWith("tion")) return RHYME_DICT["ATION"] ?? [];
  if (w.endsWith("orrow")) return RHYME_DICT["ORROW"] ?? [];
  if (w.endsWith("ing"))
    return [
      "gathering",
      "wandering",
      "suffering",
      "lingering",
      "whispering",
      "thundering",
      "shimmering",
      "smoldering",
      "plundering",
      "wondering",
    ];
  if (w.endsWith("iver") || w.endsWith("ever")) return RHYME_DICT["IVER"] ?? [];
  const syls = countSyllables(word);
  if (syls >= 3) {
    const group = getEndSoundGroup(word);
    return (RHYME_DICT[group] ?? []).filter((r) => countSyllables(r) >= 3 && r !== w);
  }
  return [];
}

function getInternalRhymes(lineText: string, targetWord: string): string[] {
  const out: string[] = [];
  const words = (lineText.match(/[a-zA-Z']+/g) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => w !== targetWord.toLowerCase() && w.length > 2);
  words.forEach((w) => {
    // Try phoneme-based lookup first, then fall back to RHYME_DICT
    const phonemeRhymes = getPerfectRhymes(w);
    if (phonemeRhymes.length > 0) {
      phonemeRhymes.slice(0, 3).forEach((r) => {
        if (!out.includes(r) && r !== targetWord.toLowerCase()) out.push(r);
      });
    } else {
      const g = getEndSoundGroup(w);
      (RHYME_DICT[g] ?? []).slice(0, 3).forEach((r) => {
        if (!out.includes(r) && r !== targetWord.toLowerCase()) out.push(r);
      });
    }
  });
  return out;
}

/** The main rhyme toolkit entry point — instantiate once and reuse. */
export class RhymeSmithToolkit {
  /**
   * Build a full `RhymeToolkitResult` for `targetWord` in the context of
   * `lineText` and the lyric's `styleKeywords`.
   *
   * The phoneme-based module is used as the primary source for perfect rhymes,
   * with grammatical stemming so "fighting" surfaces -ing rhymes first.
   * Assonance and consonance are new phoneme-derived categories.
   *
   * Every bucket is decorated with SuitabilityScore, then sorted by
   * `suitability.total` descending so the most genre-relevant, metrically
   * fitting, and appropriately-rare words surface first.
   *
   * Results are capped after ranking:
   *   perfect       → 25 entries
   *   slant         → 14 entries
   *   multisyllabic → 10 entries
   *   internal      → 8 entries
   *   assonance     → 20 entries
   *   consonance    → 16 entries
   */
  getToolkit(
    lineText: string,
    targetWord: string,
    styleKeywords: string[] = [],
  ): RhymeToolkitResult {
    const cleanTarget = targetWord.toLowerCase().replace(/[^a-z']/g, "");

    // ── Perfect rhymes ─────────────────────────────────────────────────
    // Primary: phoneme-based lookup (handles break/steak, enough/stuff, etc.)
    const phonemePerfect = getPerfectRhymes(cleanTarget);
    const usingPhoneme = phonemePerfect.length > 0;

    // Fallback: legacy RHYME_DICT when word not in phoneme index
    const legacyGroup = usingPhoneme ? null : getEndSoundGroup(cleanTarget);
    const perfectWords = usingPhoneme
      ? phonemePerfect.filter((w) => w !== cleanTarget)
      : (RHYME_DICT[legacyGroup ?? ""] ?? []).filter((w) => w !== cleanTarget);

    // ── Slant rhymes (legacy SLANT_MAP — still valuable for curated adjacency) ──
    const group = legacyGroup ?? getEndSoundGroup(cleanTarget);
    const slantWords: string[] = [];
    (SLANT_MAP[group] ?? []).forEach((g) => {
      (RHYME_DICT[g] ?? []).forEach((w) => {
        if (w !== cleanTarget && !perfectWords.includes(w) && !slantWords.includes(w)) {
          slantWords.push(w);
        }
      });
    });

    // ── Assonance & consonance (phoneme module only) ───────────────────
    const assonanceWords = usingPhoneme
      ? getAssonanceRhymes(cleanTarget).filter(
          (w) => w !== cleanTarget && !perfectWords.includes(w),
        )
      : [];
    const consonanceWords = usingPhoneme
      ? getConsonanceRhymes(cleanTarget).filter(
          (w) => w !== cleanTarget && !perfectWords.includes(w) && !assonanceWords.includes(w),
        )
      : [];

    // ── Multisyllabic & internal ───────────────────────────────────────
    const multisyllabicWords = getMultisyllabic(cleanTarget).filter(
      (w) => w !== cleanTarget && !perfectWords.includes(w),
    );
    const internalWords = getInternalRhymes(lineText, cleanTarget).filter(
      (w) => !perfectWords.includes(w) && !slantWords.includes(w),
    );

    // ── Genre vocabulary for thematic boost ───────────────────────────────
    const genre = inferGenre(styleKeywords);
    const genreWords = getGenreVocab(genre);

    // ── Cross-category deduplication (Priority: Perfect > Slant > Assonance
    //    > Consonance > Multisyllabic > Internal) ───────────────────────────
    const seen = new Set<string>();
    function dedup(words: string[]): string[] {
      const kept = words.filter((w) => !seen.has(w));
      kept.forEach((w) => seen.add(w));
      return kept;
    }
    const dedupedPerfect = dedup(perfectWords);
    const dedupedSlant = dedup(slantWords);
    const dedupedAssonance = dedup(assonanceWords);
    const dedupedConsonance = dedup(consonanceWords);
    const dedupedMultisyllabic = dedup(multisyllabicWords);
    const dedupedInternal = dedup(internalWords);

    const dec = (w: string) => decorate(w, cleanTarget, styleKeywords, genreWords);

    // Sort each bucket by suitability total descending so genre-relevant,
    // metrically fitting, and appropriately-rare words surface first.
    const rank = (arr: string[]) =>
      arr.map(dec).sort((a, b) => b.suitability.total - a.suitability.total);

    return {
      targetWord: cleanTarget,
      targetSyllables: countSyllables(cleanTarget),
      perfect: rank(dedupedPerfect).slice(0, 25),
      slant: rank(dedupedSlant).slice(0, 14),
      multisyllabic: rank(dedupedMultisyllabic).slice(0, 10),
      internal: rank(dedupedInternal).slice(0, 8),
      assonance: rank(dedupedAssonance).slice(0, 20),
      consonance: rank(dedupedConsonance).slice(0, 16),
      rhymingSynonyms: [],
      plainSynonyms: [],
    };
  }
}

// ── Rhyme-scheme preservation ─────────────────────────────────────────────────

/**
 * Computes how well a variant's end-rhyme scheme preserves the original's.
 *
 * Returns a ratio (0–1):
 *   1.0 = every rhyme pair that existed in the original is still rhyming in the variant
 *   0.0 = no original rhyme pairs survive
 *   1.0 = returned when the original has no rhyme pairs (nothing to break)
 *
 * Uses phoneme keys (with a 3-char suffix fallback for unknown words) to
 * identify rhyming pairs rather than raw string suffix matching.
 */
export function computeRhymeSchemePreservation(
  originalLines: string[],
  variantLines: string[],
): number {
  function lastWord(line: string): string {
    const words = line.trim().split(/\s+/);
    return words[words.length - 1]?.replace(/[^a-zA-Z']/g, "").toLowerCase() ?? "";
  }
  function isHeader(line: string): boolean {
    const t = line.trim();
    return t.startsWith("[") && t.endsWith("]");
  }

  const pairs: Array<{ origKey: string; variantKey: string }> = [];
  for (let i = 0; i < originalLines.length; i++) {
    const orig = originalLines[i] ?? "";
    if (isHeader(orig)) continue;
    const origWord = lastWord(orig);
    if (!origWord) continue;
    const variantWord = lastWord(variantLines[i] ?? "");
    const origKey = getPhonemeKey(origWord) || origWord.slice(-3);
    const variantKey = getPhonemeKey(variantWord) || variantWord.slice(-3);
    if (origKey) pairs.push({ origKey, variantKey });
  }

  let totalPairs = 0;
  let preservedPairs = 0;
  for (let a = 0; a < pairs.length; a++) {
    for (let b = a + 1; b < pairs.length; b++) {
      const pa = pairs[a]!;
      const pb = pairs[b]!;
      if (pa.origKey === pb.origKey) {
        totalPairs++;
        if (pa.variantKey && pb.variantKey && pa.variantKey === pb.variantKey) {
          preservedPairs++;
        }
      }
    }
  }
  return totalPairs === 0 ? 1 : preservedPairs / totalPairs;
}

export { countSyllables, getEndSoundGroup, getPhonemeKey, stemForRhyme };
export {
  inferGenre,
  getGenreVocab,
  isGenreWord,
  computeFrequencyFit,
  getFrequencyTier,
} from "./genre-vocab-index";
