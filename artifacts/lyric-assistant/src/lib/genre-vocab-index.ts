/**
 * Genre vocabulary index and word-frequency tier utilities.
 *
 * Used by the RhymeSmith scoring pipeline to:
 *  1. Infer the song's genre from style keywords.
 *  2. Identify genre-relevant words for thematic boost (+1 to thematicFit).
 *  3. Classify word frequency tier for frequencyFit scoring.
 */

export type Genre = "hip-hop" | "country" | "folk" | "pop" | "r&b" | "rock" | "unknown";

// ── Genre inference ───────────────────────────────────────────────────────────

const GENRE_KEYWORD_MAP: Array<[string, Genre]> = [
  ["hip-hop", "hip-hop"],
  ["hip hop", "hip-hop"],
  ["hiphop", "hip-hop"],
  ["rap", "hip-hop"],
  ["trap", "hip-hop"],
  ["drill", "hip-hop"],
  ["bars", "hip-hop"],
  ["freestyle", "hip-hop"],
  ["cipher", "hip-hop"],
  ["urban", "hip-hop"],
  ["boom bap", "hip-hop"],
  ["country", "country"],
  ["americana", "country"],
  ["bluegrass", "country"],
  ["cowboy", "country"],
  ["western", "country"],
  ["southern", "country"],
  ["twang", "country"],
  ["folk country", "country"],
  ["folk", "folk"],
  ["acoustic", "folk"],
  ["troubadour", "folk"],
  ["pastoral", "folk"],
  ["singer-songwriter", "folk"],
  ["fingerpicking", "folk"],
  ["indie folk", "folk"],
  ["pop", "pop"],
  ["radio", "pop"],
  ["mainstream", "pop"],
  ["dance pop", "pop"],
  ["synth pop", "pop"],
  ["electropop", "pop"],
  ["top 40", "pop"],
  ["r&b", "r&b"],
  ["rnb", "r&b"],
  ["soul", "r&b"],
  ["funk", "r&b"],
  ["groove", "r&b"],
  ["neo-soul", "r&b"],
  ["neo soul", "r&b"],
  ["motown", "r&b"],
  ["rhythm and blues", "r&b"],
  ["smooth", "r&b"],
  ["rock", "rock"],
  ["indie rock", "rock"],
  ["alternative", "rock"],
  ["punk", "rock"],
  ["metal", "rock"],
  ["hard rock", "rock"],
  ["classic rock", "rock"],
  ["grunge", "rock"],
];

export function inferGenre(styleKeywords: string[]): Genre {
  const text = styleKeywords.join(" ").toLowerCase();
  for (const [kw, genre] of GENRE_KEYWORD_MAP) {
    if (text.includes(kw)) return genre;
  }
  return "unknown";
}

// ── Genre vocabularies ────────────────────────────────────────────────────────

const GENRE_VOCAB: Record<Genre, ReadonlySet<string>> = {
  "hip-hop": new Set([
    "hustle",
    "grind",
    "cipher",
    "bars",
    "flow",
    "spit",
    "trap",
    "bounce",
    "flex",
    "streets",
    "game",
    "vibe",
    "crown",
    "throne",
    "mic",
    "freestyle",
    "hood",
    "block",
    "lyric",
    "swagger",
    "gritty",
    "dope",
    "legendary",
    "iconic",
    "legacy",
    "struggle",
    "triumph",
    "underground",
    "platinum",
    "gold",
    "king",
    "queen",
    "boss",
    "warrior",
    "soldier",
    "real",
    "hard",
    "raw",
    "blaze",
    "zone",
    "rhyme",
    "crime",
    "prime",
    "grime",
    "sublime",
    "loyalty",
    "royalty",
    "poverty",
    "victory",
    "glory",
    "story",
    "territory",
    "authority",
    "verse",
    "hook",
    "heat",
    "concrete",
    "elite",
    "defeat",
    "rhythm",
    "mentality",
    "reality",
    "morality",
    "brutality",
    "ferocity",
    "velocity",
    "atrocity",
    "clarity",
    "duality",
    "finality",
    "locality",
    "totality",
    "formality",
    "drip",
    "stack",
    "rack",
    "pack",
    "track",
    "crack",
    "slack",
    "knack",
    "plaque",
  ]),

  country: new Set([
    "highway",
    "pickup",
    "porch",
    "boots",
    "fiddle",
    "twang",
    "heartache",
    "hometown",
    "dirt",
    "barn",
    "field",
    "harvest",
    "creek",
    "hollow",
    "moonshine",
    "denim",
    "flannel",
    "cattle",
    "tractor",
    "lasso",
    "rodeo",
    "honky",
    "tonk",
    "saloon",
    "lonesome",
    "wanderer",
    "bluegrass",
    "banjo",
    "mandolin",
    "gospel",
    "hymn",
    "church",
    "faith",
    "mama",
    "daddy",
    "freedom",
    "americana",
    "heartland",
    "tailgate",
    "firepit",
    "bonfire",
    "campfire",
    "sunrise",
    "sunset",
    "prairie",
    "railroad",
    "pasture",
    "farmland",
    "dusty",
    "gravel",
    "whiskey",
    "bourbon",
    "jukebox",
    "neon",
    "rambler",
    "drifter",
    "holler",
    "working",
    "southern",
    "pickup",
    "muddy",
    "rusted",
    "faded",
    "tattered",
    "weathered",
    "winding",
    "longing",
    "homesick",
    "rootsy",
    "twangy",
    "pedal",
    "steel",
    "dobro",
  ]),

  folk: new Set([
    "wandering",
    "pilgrim",
    "ballad",
    "ancient",
    "hollow",
    "hearth",
    "ember",
    "lantern",
    "vessel",
    "traveler",
    "wilderness",
    "homestead",
    "stream",
    "meadow",
    "orchard",
    "thicket",
    "harvest",
    "solstice",
    "equinox",
    "covenant",
    "sacred",
    "passage",
    "lament",
    "elegy",
    "hymn",
    "pastoral",
    "rustic",
    "weave",
    "loom",
    "wheel",
    "spindle",
    "thatch",
    "timber",
    "murmur",
    "whisper",
    "echo",
    "reverie",
    "wander",
    "roam",
    "drift",
    "journey",
    "quest",
    "pilgrimage",
    "threshold",
    "crossing",
    "winter",
    "autumn",
    "birch",
    "willow",
    "oak",
    "pine",
    "brook",
    "mountain",
    "valley",
    "mist",
    "frost",
    "candle",
    "flicker",
    "gathering",
    "kinship",
    "cobblestone",
    "serenity",
    "bramble",
    "thorn",
    "briar",
    "fallow",
    "meadow",
    "foxglove",
    "heather",
    "clover",
    "lichen",
    "bramble",
    "raven",
    "sparrow",
  ]),

  pop: new Set([
    "catchy",
    "chorus",
    "bridge",
    "upbeat",
    "sparkle",
    "glow",
    "confetti",
    "weekend",
    "party",
    "forever",
    "tonight",
    "together",
    "anybody",
    "somebody",
    "everybody",
    "miracle",
    "beautiful",
    "magical",
    "wonderful",
    "incredible",
    "unstoppable",
    "unforgettable",
    "breathtaking",
    "heartbreaking",
    "heartwarming",
    "soulmate",
    "destiny",
    "fairytale",
    "fantasy",
    "paradise",
    "euphoria",
    "sensation",
    "fascination",
    "celebration",
    "dedication",
    "liberation",
    "inspiration",
    "imagination",
    "hesitation",
    "vibration",
    "elation",
    "elevation",
    "superstar",
    "spotlight",
    "anthem",
    "electric",
    "neon",
    "glitter",
    "dazzling",
    "radiant",
    "luminous",
    "shining",
    "gleaming",
    "blazing",
    "soaring",
    "captivate",
    "motivate",
    "levitate",
    "illuminate",
    "resonate",
    "escalate",
  ]),

  "r&b": new Set([
    "groove",
    "smooth",
    "silky",
    "sultry",
    "tender",
    "soulful",
    "velvet",
    "caress",
    "embrace",
    "warmth",
    "desire",
    "devotion",
    "passion",
    "surrender",
    "intimate",
    "cherish",
    "adore",
    "worship",
    "midnight",
    "candlelight",
    "moonlight",
    "starlight",
    "twilight",
    "murmur",
    "longing",
    "yearning",
    "craving",
    "wanting",
    "needing",
    "pleasing",
    "teasing",
    "believing",
    "achieving",
    "receiving",
    "perceiving",
    "relief",
    "grief",
    "belief",
    "silhouette",
    "heartbeat",
    "breathless",
    "timeless",
    "speechless",
    "endless",
    "restless",
    "flawless",
    "boundless",
    "effortless",
    "devotion",
    "emotion",
    "commotion",
    "ocean",
    "notion",
    "potion",
    "satin",
    "rhythm",
    "sensual",
    "intoxicating",
    "hypnotic",
  ]),

  rock: new Set([
    "anthem",
    "rebel",
    "riff",
    "shred",
    "thrash",
    "rage",
    "thunder",
    "storm",
    "lightning",
    "crash",
    "burn",
    "blaze",
    "electric",
    "voltage",
    "surge",
    "power",
    "chord",
    "solo",
    "distortion",
    "feedback",
    "reverb",
    "amplify",
    "resonate",
    "ignite",
    "revolt",
    "defy",
    "resist",
    "insist",
    "persist",
    "exist",
    "relentless",
    "ferocious",
    "vicious",
    "audacious",
    "tenacious",
    "voracious",
    "outrageous",
    "courageous",
    "contagious",
    "defiance",
    "reliance",
    "alliance",
    "vengeance",
    "resilience",
    "obsession",
    "aggression",
    "progression",
    "confession",
    "oppression",
    "possession",
    "expression",
    "transgression",
    "revolution",
    "evolution",
    "absolution",
    "dissolution",
    "momentum",
    "mayhem",
    "bedlam",
    "chaos",
    "anarchy",
    "fury",
    "wrath",
  ]),

  unknown: new Set(),
};

export function getGenreVocab(genre: Genre): ReadonlySet<string> {
  return GENRE_VOCAB[genre];
}

export function isGenreWord(word: string, genre: Genre): boolean {
  if (genre === "unknown") return false;
  return GENRE_VOCAB[genre].has(word.toLowerCase());
}

// ── Word-frequency JSON index ──────────────────────────────────────────────

/**
 * Normalised word-frequency scores (0–1) for ~1 300 common English words.
 * Generated by `scripts/build-word-freq-index.mjs` using a Zipf-based formula:
 *   score = max(0.01, 1 − log(rank) / log(totalWords + 1))
 *
 * Source: representative BNC/COCA hybrid frequency ordering covering the
 * top ~3 000 English words plus all lyric-engine vocabulary (genre-vocab,
 * rhyme-dict, emotional-map).
 *
 * Re-generate with:  node scripts/build-word-freq-index.mjs
 *
 * This file is lazy-loaded via the rhyme Web Worker (rhyme-worker.ts imports
 * rhyme-engine.ts, which imports this module).
 */
import WORD_FREQ_DATA from "./word-freq-index.json";

const WORD_FREQ = WORD_FREQ_DATA as Record<string, number>;

/**
 * Returns the normalised frequency score (0–1) for a word.
 *   1.0 = most common English word ("the")
 *   0.5 = approximately rank 600 ("night", "light")
 *   0.1 = approximately rank 2 400 (genre-specific vocab)
 *   0.05 = rare / not in the index (default)
 *
 * Lazy-loaded alongside the CMU phoneme data inside the rhyme Web Worker,
 * keeping it off the main-thread startup critical path.
 */
export function getWordFrequency(word: string): number {
  return WORD_FREQ[word.toLowerCase()] ?? 0.05;
}

export type FrequencyTier = "common" | "neutral";

/**
 * Backward-compatible tier classifier built on top of getWordFrequency.
 * Words scoring ≥ 0.5 (approx. top ~600 most-common) are "common";
 * everything else is "neutral".
 */
export function getFrequencyTier(word: string): FrequencyTier {
  return getWordFrequency(word) >= 0.5 ? "common" : "neutral";
}

/**
 * Compute frequencyFit (0–2) for a suggestion word given the style text.
 *
 * Uses the continuous 0–1 frequency score for more nuanced ranking than a
 * simple binary common/neutral split:
 *
 * - "sophisticated vocabulary" / "elevated" / "poetic" / "literary" in style:
 *     high-freq  (score ≥ 0.7) → 0  (penalised — too plain)
 *     mid-freq   (0.3 – 0.69) → 1  (neutral)
 *     low-freq   (score < 0.3) → 2  (boosted  — more evocative / rare)
 * - "simple" / "conversational" / "everyday" / "casual" in style:
 *     high-freq  (score ≥ 0.4) → 2  (boosted  — accessible)
 *     low-freq   (score < 0.4) → 1  (no signal)
 * - Otherwise → 1 (neutral; frequency is not a factor)
 */
export function computeFrequencyFit(word: string, styleText: string): number {
  const freq = getWordFrequency(word.toLowerCase());
  const lower = styleText.toLowerCase();
  if (/sophisticated|elevated|poetic|literary|complex|vocab|vocabulary/.test(lower)) {
    return freq >= 0.7 ? 0 : freq >= 0.3 ? 1 : 2;
  }
  if (/simple|conversational|everyday|casual|plain|accessible/.test(lower)) {
    return freq >= 0.4 ? 2 : 1;
  }
  return 1;
}
