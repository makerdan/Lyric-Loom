/**
 * RhymeSmith toolkit — pure client-side rhyme suggestion engine.
 *
 * Architecture overview
 * ---------------------
 * All rhyme data lives in three compile-time dictionaries:
 *
 *   RHYME_DICT   — maps a phonetic group key (e.g. "AIT") to the canonical
 *                  list of perfect-rhyme words for that sound.
 *   SLANT_MAP    — maps each group key to adjacent keys whose words produce
 *                  slant / near-rhymes (shared vowel or final consonant).
 *   EMOTIONAL_MAP — maps emotional tone labels to words that evoke them;
 *                  used to boost suitability scores when the lyric's style
 *                  keywords suggest a particular mood.
 *
 * The main entry point is `RhymeSmithToolkit.getToolkit()`, which:
 *   1. Maps the target word to its phonetic group via `getEndSoundGroup`.
 *   2. Looks up perfect rhymes from RHYME_DICT[group].
 *   3. Expands to slant rhymes via SLANT_MAP[group] → adjacent group words.
 *   4. Finds multisyllabic matches (≥3 syllables) via `getMultisyllabic`.
 *   5. Finds words from the rest of the line that could become internal rhymes.
 *   6. Decorates every candidate with a `SuitabilityScore` (syllable match,
 *      thematic fit, emotional tone) so the UI can rank them.
 *
 * AI enrichment (`AiEnrichmentResult`) is handled by the server route; the
 * toolkit returns empty `rhymingSynonyms` / `plainSynonyms` arrays that the
 * route fills in after the AI call completes.
 *
 * No network requests are made here — every suggestion is derived from the
 * bundled dictionaries, so the toolkit responds synchronously and works
 * offline.
 */

export interface SuitabilityScore {
  /** 0–3: how closely the suggestion's syllable count matches the target word. */
  syllableMatch: number;
  /** 0–3: whether any style keyword appears verbatim in the suggestion. */
  thematicFit: number;
  /** 1–3: whether the word appears in an emotional tone cluster matching the style text. */
  emotionalTone: number;
  /** Sum of the three sub-scores; higher is more suitable. */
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
    rhymingSynonyms: RhymeSuggestion[];
    plainSynonyms: RhymeSuggestion[];
  };
  /** AI-generated example lines keyed by suggestion word. */
  sampleLines: Record<string, string>;
}

import { countSyllables } from "@workspace/syllables";

/**
 * Perfect-rhyme dictionary.
 *
 * Keys are short phonetic group codes derived from the ending sound of a word
 * (see `getEndSoundGroup`). Values are curated word lists ordered roughly from
 * most-common to most-evocative so the first slice shown in the UI tends to be
 * immediately useful.
 *
 * Adding a new group requires:
 *   1. A new entry here.
 *   2. A new branch in `getEndSoundGroup` to map words to the key.
 *   3. Optionally, entries in `SLANT_MAP` to connect it to adjacent groups.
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
    "cocaine",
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
    "watering hole",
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
    "heartbeat",
    "retreat",
    "concrete",
    "complete",
    "deplete",
    "discrete",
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
    "heartfire",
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
    "overlook",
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
    "milkstone",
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
    "ping-pong",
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
    "sunrise",
    "suicidal",
    "decide",
    "override",
    "reside",
    "confide",
    "backside",
    "beside",
    "poolside",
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
    "unsung",
    "someone",
    "anyone",
    "become",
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
    "wishing well",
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
    "concubine",
    "porcupine",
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
    "marketplace",
    "counterpart",
    "upstart",
    "headstart",
  ],
  OVE: ["love", "above", "dove", "shove", "heaven above", "push and shove", "hand in glove"],
  MOVE: [
    "move",
    "groove",
    "prove",
    "approve",
    "remove",
    "improve",
    "behoove",
    "disprove",
    "disapprove",
    "smoove",
  ],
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
  ILD: ["wild", "mild", "child", "compiled", "reconciled", "beguiled", "exiled", "undefiled"],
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
  ORROW: ["tomorrow", "sorrow", "borrow", "hollow", "follow", "swallow", "wallow", "Apollo"],
};

/**
 * Slant-rhyme adjacency map.
 *
 * For each phonetic group, lists the groups whose words share a vowel sound or
 * final consonant but not the full ending. These are offered as "near rhymes"
 * that can work in contemporary genres where strict perfect rhymes feel forced.
 *
 * The relationships are bidirectional by convention but are not programmatically
 * enforced — if A lists B, B should also list A to keep results symmetric.
 */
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

/**
 * Emotional tone word clusters used by `toneScore`.
 *
 * When a suggestion word appears in a cluster whose label matches the lyric's
 * style keywords, its emotional tone score is boosted to signal that it
 * reinforces the song's mood — not just that it rhymes.
 */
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
 * Maps a word to its phonetic group key by inspecting the word's ending.
 *
 * Rules are ordered from most-specific (longer suffixes first) to
 * least-specific so a word like "oration" matches "ATION" before it could
 * accidentally match "AIN" (which also ends in 'n'). When no rule matches,
 * the last 3 letters (uppercased) are used as a best-effort key — this keeps
 * one-off words from returning undefined.
 *
 * Special cases:
 *   - "love" / "dove" / "shove" → OVE (short-u vowel) vs. MOVE (long-oo vowel)
 *   - "town" / "down" → OWN2 (diphthong ow) vs. OWN (long-o)
 *   - Words ending in "-tion" / "-sion" are collapsed into ATION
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
  if (w.endsWith("ine") || w.endsWith("ign") || w.endsWith("ign")) return "INE";
  if (w.endsWith("ain") || w.endsWith("ane") || w.endsWith("eign")) return "AIN";
  if (w.endsWith("ay") || w.endsWith("ey") || w.endsWith("eigh")) return "AY";
  if (w.endsWith("ole") || w.endsWith("oul") || w.endsWith("oal") || w.endsWith("oll"))
    return "OUL";
  if (w.endsWith("old") || w.endsWith("olled")) return "OLD";
  if (w.endsWith("ore") || w.endsWith("oor") || w.endsWith("oar")) return "OR";
  if (w.endsWith("own") || w.endsWith("oan") || w.endsWith("one") || w.endsWith("ome"))
    return "OWN";
  if (w.endsWith("own") && (w.includes("t") || w.includes("d"))) return "OWN2";
  if (w.endsWith("un") || w.endsWith("on") || w.endsWith("one") || w.endsWith("um")) return "RUN";

  // Fallback: last 3 characters as a raw key. May not match any dictionary
  // group, but at least returns something consistent for unknown words.
  return w.slice(-3).toUpperCase();
}

/**
 * Returns an emotional tone score (1–3) for a suggestion word.
 *
 * 3 — the word is in a tone cluster AND the style text mentions a matching mood.
 * 2 — the word is in any tone cluster (mood may not match, but the word carries weight).
 * 1 — the word does not appear in any cluster.
 */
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

/**
 * Computes a `SuitabilityScore` for a rhyme suggestion relative to the target
 * word and the lyric's style keywords.
 *
 * syllableMatch: 3 = exact match, 2 = ±1, 1 = ±2, 0 = ≥3 off.
 * thematicFit:   3 = any style keyword appears in the suggestion; 1 otherwise.
 * emotionalTone: see `toneScore` above.
 */
function calculateSuitability(
  suggestion: string,
  targetWord: string,
  styleKeywords: string[],
): SuitabilityScore {
  const sylDiff = Math.abs(countSyllables(suggestion) - countSyllables(targetWord));
  const syllableMatch = sylDiff === 0 ? 3 : sylDiff === 1 ? 2 : sylDiff === 2 ? 1 : 0;
  const styleText = styleKeywords.join(" ").toLowerCase();
  const thematicFit =
    styleText && styleText.split(/\s+/).some((kw) => suggestion.toLowerCase().includes(kw)) ? 3 : 1;
  const emotionalTone = toneScore(suggestion, styleText);
  return {
    syllableMatch,
    thematicFit,
    emotionalTone,
    total: syllableMatch + thematicFit + emotionalTone,
  };
}

/** Wraps a raw suggestion word into a fully decorated `RhymeSuggestion`. */
function decorate(word: string, targetWord: string, styleKeywords: string[]): RhymeSuggestion {
  return {
    word,
    syllables: countSyllables(word),
    suitability: calculateSuitability(word, targetWord, styleKeywords),
  };
}

/**
 * Returns multisyllabic (≥3 syllable) rhymes for a word.
 *
 * For common multisyllabic suffixes (e.g. "-ation", "-ing") we return
 * dedicated curated lists rather than filtering RHYME_DICT, because the
 * curated lists are tuned for singability. For other words we filter
 * RHYME_DICT[group] to only those entries with ≥3 syllables.
 */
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

/**
 * Finds words in `lineText` that could serve as internal rhymes with
 * `targetWord` — i.e. non-target words elsewhere in the same line that share
 * a phonetic group with words in RHYME_DICT.
 *
 * This is intentionally a lightweight heuristic: for each non-target word we
 * look up its rhyme group and add the first three entries of that group. The
 * result is deduplicated and the target word itself is excluded.
 */
function getInternalRhymes(lineText: string, targetWord: string): string[] {
  const out: string[] = [];
  const words = (lineText.match(/[a-zA-Z']+/g) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => w !== targetWord.toLowerCase() && w.length > 2);
  words.forEach((w) => {
    const g = getEndSoundGroup(w);
    (RHYME_DICT[g] ?? []).slice(0, 3).forEach((r) => {
      if (!out.includes(r) && r !== targetWord.toLowerCase()) out.push(r);
    });
  });
  return out;
}

/** The main rhyme toolkit entry point — instantiate once and reuse. */
export class RhymeSmithToolkit {
  /**
   * Build a full `RhymeToolkitResult` for `targetWord` in the context of
   * `lineText` and the lyric's `styleKeywords`.
   *
   * Results are capped before decoration to keep the UI from being flooded:
   *   perfect       → 14 entries
   *   slant         → 12 entries
   *   multisyllabic → 10 entries
   *   internal      → 8 entries
   *
   * `rhymingSynonyms` and `plainSynonyms` are always returned empty; they are
   * filled by the server's AI enrichment call and merged on the client.
   */
  getToolkit(
    lineText: string,
    targetWord: string,
    styleKeywords: string[] = [],
  ): RhymeToolkitResult {
    const cleanTarget = targetWord.toLowerCase().replace(/[^a-z']/g, "");
    const group = getEndSoundGroup(cleanTarget);

    // Perfect rhymes: all words in the same phonetic group except the target itself.
    const perfectWords = (RHYME_DICT[group] ?? []).filter((w) => w !== cleanTarget);

    // Slant rhymes: words from adjacent groups, deduplicated against perfect rhymes.
    const slantWords: string[] = [];
    (SLANT_MAP[group] ?? []).forEach((g) => {
      (RHYME_DICT[g] ?? []).forEach((w) => {
        if (w !== cleanTarget && !perfectWords.includes(w) && !slantWords.includes(w)) {
          slantWords.push(w);
        }
      });
    });

    const multisyllabicWords = getMultisyllabic(cleanTarget).filter(
      (w) => w !== cleanTarget && !perfectWords.includes(w),
    );

    const internalWords = getInternalRhymes(lineText, cleanTarget).filter(
      (w) => !perfectWords.includes(w) && !slantWords.includes(w),
    );

    const dec = (w: string) => decorate(w, cleanTarget, styleKeywords);

    return {
      targetWord: cleanTarget,
      targetSyllables: countSyllables(cleanTarget),
      perfect: perfectWords.slice(0, 14).map(dec),
      slant: slantWords.slice(0, 12).map(dec),
      multisyllabic: multisyllabicWords.slice(0, 10).map(dec),
      internal: internalWords.slice(0, 8).map(dec),
      rhymingSynonyms: [],
      plainSynonyms: [],
    };
  }
}

export { countSyllables, getEndSoundGroup };
