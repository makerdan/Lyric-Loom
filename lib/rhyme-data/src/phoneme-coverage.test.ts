/**
 * Phoneme dictionary coverage tests.
 *
 * These tests verify that a curated set of songwriter-vocabulary words all
 * resolve to a non-empty phoneme key via `getPhonemeKey`.  A missing key
 * means the word is absent from the CMU dictionary index, which causes the
 * rhyme engine to silently return no suggestions for that word.
 *
 * Failure output names every missing word at once so gaps are easy to fix
 * without running the suite repeatedly.
 *
 * To add coverage for a new word, append it to one of the category lists
 * below and re-run: `pnpm vitest run lib/rhyme-data/src/phoneme-coverage.test.ts`
 */

import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { getPhonemeKey } from "./index";

const _require = createRequire(import.meta.url);
/** Frequency-ranked common English words (≈10 000 entries, score 0–1). */
const WORD_FREQ_INDEX: Record<string, number> = _require(
  "../../../artifacts/lyric-assistant/src/lib/word-freq-index.json",
);

/* ─── Curated songwriter vocabulary ───────────────────────────────────────── */
// ~250 words chosen to cover:
//   • high-frequency lyric vocabulary (emotions, nature, relationships)
//   • common rhyming words across every major vowel/consonant pattern
//   • words that previously fell through spelling-heuristic gaps
//   • inflected forms that resolve via stemForRhyme

const EMOTIONS = [
  "love",
  "hate",
  "fear",
  "hope",
  "pain",
  "joy",
  "trust",
  "doubt",
  "shame",
  "pride",
  "faith",
  "grief",
  "rage",
  "calm",
  "peace",
  "anger",
  "sorrow",
  "wonder",
  "guilt",
  "longing",
];

const ACTIONS = [
  "run",
  "fall",
  "break",
  "make",
  "take",
  "know",
  "feel",
  "see",
  "say",
  "come",
  "go",
  "live",
  "die",
  "rise",
  "shine",
  "burn",
  "fly",
  "fight",
  "sing",
  "dance",
  "cry",
  "smile",
  "laugh",
  "dream",
  "wake",
  "sleep",
  "speak",
  "hold",
  "touch",
  "reach",
  "give",
  "find",
  "lose",
  "keep",
  "call",
  "stand",
  "move",
  "grow",
  "change",
  "heal",
  "save",
  "hurt",
  "leave",
  "stay",
  "wait",
  "breathe",
  "pull",
  "push",
  "walk",
  "run",
  "climb",
  "fall",
  "bend",
  "lift",
  "turn",
];

const NATURE = [
  "fire",
  "rain",
  "moon",
  "star",
  "sun",
  "sky",
  "wind",
  "storm",
  "ocean",
  "river",
  "night",
  "day",
  "light",
  "dark",
  "earth",
  "stone",
  "tree",
  "wave",
  "snow",
  "cloud",
  "dust",
  "sand",
  "sea",
  "tide",
  "gold",
  "silver",
  "leaf",
  "frost",
  "thunder",
  "lightning",
];

const PEOPLE_AND_CONCEPTS = [
  "heart",
  "mind",
  "soul",
  "time",
  "life",
  "death",
  "world",
  "home",
  "road",
  "door",
  "wall",
  "war",
  "truth",
  "lie",
  "dream",
  "ghost",
  "angel",
  "shadow",
  "voice",
  "name",
  "blood",
  "bone",
  "skin",
  "hand",
  "eye",
  "face",
  "breath",
  "smile",
  "tear",
  "scar",
  "king",
  "queen",
];

const COMMON_RHYMING_WORDS = [
  // -AT family
  "cat",
  "bat",
  "hat",
  "flat",
  "that",
  // -OG / -OT family
  "dog",
  "fog",
  "hot",
  "not",
  "lot",
  // -AY family
  "day",
  "say",
  "play",
  "stay",
  "way",
  "pay",
  "pray",
  // -EE family
  "free",
  "tree",
  "see",
  "me",
  "key",
  // -IGH family
  "high",
  "sky",
  "fly",
  "cry",
  "try",
  "why",
  // -OLD family
  "cold",
  "bold",
  "old",
  "told",
  "hold",
  // -IGHT family
  "light",
  "night",
  "right",
  "might",
  "fight",
  "sight",
  // -IND family
  "find",
  "mind",
  "kind",
  "bind",
  // -UV / -UVE family
  "love",
  "above",
  "dove",
  // -ORE family
  "more",
  "store",
  "core",
  "floor",
  "pour",
  // -AIR family
  "care",
  "dare",
  "fair",
  "share",
  "wear",
  "air",
  "pair",
  // -OON/-ONG family
  "song",
  "long",
  "strong",
  "wrong",
  // -UN family
  "run",
  "fun",
  "sun",
  "gun",
  "done",
  // -OW (rhymes with "go") family
  "show",
  "glow",
  "flow",
  "slow",
  "grow",
  // -OW (rhymes with "now") family
  "now",
  "how",
  "bow",
  "wow",
  // -AIN family
  "rain",
  "pain",
  "main",
  "gain",
  "chain",
  "plain",
  // -AKE family
  "make",
  "take",
  "break",
  "shake",
  "wake",
  // -EAR family
  "hear",
  "near",
  "fear",
  "clear",
  "tear",
];

const ADJECTIVES = [
  "bright",
  "dark",
  "cold",
  "warm",
  "lost",
  "free",
  "true",
  "alone",
  "broken",
  "sacred",
  "silent",
  "hollow",
  "heavy",
  "gentle",
  "wild",
  "empty",
  "open",
  "deep",
  "wide",
  "long",
  "short",
  "hard",
  "soft",
  "young",
  "old",
  "new",
  "last",
  "next",
  "real",
  "pure",
];

const INFLECTED_FORMS = [
  // These resolve through stemForRhyme; coverage confirms the stem is in the index
  "running",
  "falling",
  "breaking",
  "singing",
  "dancing",
  "crying",
  "flying",
  "fighting",
  "loving",
  "burning",
  "leaving",
  "staying",
  "dreaming",
  "sleeping",
  "laughing",
  "breathing",
  "holding",
];

const ALL_WORDS = [
  ...EMOTIONS,
  ...ACTIONS,
  ...NATURE,
  ...PEOPLE_AND_CONCEPTS,
  ...COMMON_RHYMING_WORDS,
  ...ADJECTIVES,
  ...INFLECTED_FORMS,
];

/* ─── Tests ────────────────────────────────────────────────────────────────── */

describe("Phoneme dictionary coverage — songwriter vocabulary", () => {
  it("resolves every word in the curated list to a non-empty phoneme key", () => {
    const missing: string[] = [];
    for (const word of ALL_WORDS) {
      if (!getPhonemeKey(word)) {
        missing.push(word);
      }
    }
    // Report all missing words at once so failures are easy to diagnose.
    expect(
      missing,
      `${missing.length} word(s) returned an empty phoneme key — add them to the CMU dictionary or the phoneme-data generator:\n  ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("all words in each category resolve", () => {
    const categories: Record<string, string[]> = {
      EMOTIONS,
      ACTIONS,
      NATURE,
      PEOPLE_AND_CONCEPTS,
      COMMON_RHYMING_WORDS,
      ADJECTIVES,
      INFLECTED_FORMS,
    };

    for (const [category, words] of Object.entries(categories)) {
      const missing = words.filter((w) => !getPhonemeKey(w));
      expect(
        missing,
        `Category ${category}: ${missing.length} word(s) missing a phoneme key: ${missing.join(", ")}`,
      ).toEqual([]);
    }
  });

  it("returns distinct non-empty keys for words in different phoneme buckets", () => {
    // Spot-checks that key variety exists — guards against a bug where all
    // words incorrectly collapse to the same key.
    const samplePairs: [string, string][] = [
      ["fight", "rain"],
      ["cold", "love"],
      ["sky", "door"],
      ["tree", "song"],
    ];
    for (const [a, b] of samplePairs) {
      const keyA = getPhonemeKey(a);
      const keyB = getPhonemeKey(b);
      expect(keyA).toBeTruthy();
      expect(keyB).toBeTruthy();
      expect(keyA).not.toBe(keyB);
    }
  });

  it("covers all major CMU stressed-vowel families", () => {
    // Each entry is a representative word followed by its expected phoneme
    // vowel prefix (verified against the live phoneme index via tsx).
    // Words were chosen to have a single unambiguous pronunciation in the
    // CMU dictionary so the key is deterministic across index rebuilds.
    const vowelRepresentatives: Array<[string, string]> = [
      ["flat", "AE"], // AE (trap vowel)   — "flat" unambiguously AET
      ["fight", "AY"], // AY (price vowel)
      ["moon", "UW"], // UW (goose vowel)
      ["cold", "OW"], // OW (goat vowel)
      ["rain", "EY"], // EY (face vowel)
      ["free", "IY"], // IY (fleece vowel)
      ["love", "AH"], // AH (strut vowel)
      ["song", "AO"], // AO (thought vowel)
      ["car", "AA"], // AA (father vowel)
      ["book", "UH"], // UH (foot vowel)
      ["bird", "ER"], // ER (nurse vowel)
      ["boy", "OY"], // OY (choice vowel)
      ["loud", "AW"], // AW (mouth vowel)
    ];

    for (const [word, expectedVowel] of vowelRepresentatives) {
      const key = getPhonemeKey(word);
      expect(key, `'${word}' should have a phoneme key`).toBeTruthy();
      expect(
        key.slice(0, 2),
        `'${word}' expected vowel prefix '${expectedVowel}' but got '${key.slice(0, 2)}'`,
      ).toBe(expectedVowel);
    }
  });
});

/* ─── Top-500 frequency-index coverage ────────────────────────────────────── */

/**
 * Top-500 most common English content words (length >= 3) drawn from
 * word-freq-index.json, which contains ~10 000 frequency-ranked words.
 * Function words shorter than 3 letters (a, an, I, in, …) are skipped
 * because they are rarely the target word in a rhyme search.
 *
 * If this test fails after a dictionary update, document known gaps with a
 * comment above the word and add it to the `KNOWN_GAPS` set below.
 */
const TOP_500_CONTENT_WORDS: string[] = Object.entries(WORD_FREQ_INDEX)
  .sort((a, b) => b[1] - a[1])
  .filter(([w]) => w.length >= 3)
  .slice(0, 500)
  .map(([w]) => w);

/**
 * Words in the top-500 that the CMU dictionary genuinely does not contain
 * and for which no spelling-heuristic fallback exists.  Document the reason
 * so future maintainers know whether to add a dictionary entry or ignore it.
 *
 * Currently empty — all top-500 content words resolve successfully.
 */
const KNOWN_GAPS = new Set<string>([
  // Example entry format:
  // "someword", // reason: abbreviation / proper noun / …
]);

describe("Phoneme dictionary coverage — top-500 frequency-index words", () => {
  it("resolves every top-500 content word (length >= 3) to a non-empty phoneme key", () => {
    const missing: string[] = [];
    for (const word of TOP_500_CONTENT_WORDS) {
      if (KNOWN_GAPS.has(word)) continue;
      if (!getPhonemeKey(word)) {
        missing.push(word);
      }
    }
    expect(
      missing,
      `${missing.length} top-500 word(s) returned an empty phoneme key — add them to the CMU dictionary or document them in KNOWN_GAPS:\n  ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("top-500 word list contains exactly 500 entries", () => {
    expect(TOP_500_CONTENT_WORDS.length).toBe(500);
  });
});

/* ─── Top-501–1000 frequency-index coverage ───────────────────────────────── */

/**
 * Words ranked 501–1000 by frequency (length >= 3) drawn from
 * word-freq-index.json.  This extends the top-500 block above to catch
 * songwriter-relevant terms (emotions, nature words, slang, compound forms)
 * that appear in the second frequency tier before writers encounter gaps in
 * production.
 *
 * If this test fails after a dictionary update, document known gaps with a
 * comment above the word and add it to the `KNOWN_GAPS_501_1000` set below.
 */
const TOP_501_1000_CONTENT_WORDS: string[] = Object.entries(WORD_FREQ_INDEX)
  .sort((a, b) => b[1] - a[1])
  .filter(([w]) => w.length >= 3)
  .slice(500, 1000)
  .map(([w]) => w);

/**
 * Words in the 501–1000 band that the CMU dictionary genuinely does not
 * contain and for which no spelling-heuristic fallback exists.  Document the
 * reason so future maintainers know whether to add a dictionary entry or
 * ignore it.
 *
 * 4 entries documented below — compound words, a genericised brand name, and
 * informal slang absent from cmudict 0.7a.
 */
const KNOWN_GAPS_501_1000 = new Set<string>([
  // compound words absent from CMU as single entries;
  // their component stems ("sing"/"song", "fire"/"pit") resolve individually
  "singsong", // compound: SING + SONG — not in cmudict 0.7a as one headword
  "firepit", // compound: FIRE + PIT — not in cmudict 0.7a as one headword
  // brand name / proper noun
  "dobro", // genericised brand name for a resonator guitar; only DOBRO* proper-noun
  //   variants appear in cmudict (e.g. DOBROWOLSKI)
  // informal / slang — not in cmudict 0.7a
  "rootsy", // informal adjective meaning raw/earthy; absent from standard CMU entries
]);

describe("Phoneme dictionary coverage — words ranked 501–1000", () => {
  it("resolves every 501–1000 content word (length >= 3) to a non-empty phoneme key", () => {
    const missing: string[] = [];
    for (const word of TOP_501_1000_CONTENT_WORDS) {
      if (KNOWN_GAPS_501_1000.has(word)) continue;
      if (!getPhonemeKey(word)) {
        missing.push(word);
      }
    }
    expect(
      missing,
      `${missing.length} word(s) in the 501–1000 band returned an empty phoneme key — add them to the CMU dictionary or document them in KNOWN_GAPS_501_1000:\n  ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("501–1000 word list contains exactly 500 entries", () => {
    expect(TOP_501_1000_CONTENT_WORDS.length).toBe(500);
  });
});

/* ─── Top-501–1000 snapshot drift detection ───────────────────────────────── */

/**
 * Guards against silent changes to word-freq-index.json shifting which words
 * land in the 501–1000 band.
 *
 * When word-freq-index.json is intentionally updated and the band changes:
 *   1. Verify the coverage test above still passes (or fix any new gaps).
 *   2. Regenerate the snapshot:
 *        node lib/rhyme-data/src/__snapshots__/update-top-1000-snapshot.js
 *   3. Commit both word-freq-index.json and the updated snapshot together.
 */
describe("Top-501–1000 snapshot — drift detection", () => {
  const SNAPSHOT_1000: { words: string[] } = _require("./__snapshots__/top-1000-words.snap.json");

  it("501–1000 word list matches the committed snapshot (run update script to refresh)", () => {
    const snapshotSet = new Set(SNAPSHOT_1000.words);
    const currentSet = new Set(TOP_501_1000_CONTENT_WORDS);

    const added = TOP_501_1000_CONTENT_WORDS.filter((w) => !snapshotSet.has(w));
    const removed = SNAPSHOT_1000.words.filter((w) => !currentSet.has(w));

    const hasDrift = added.length > 0 || removed.length > 0;

    const diffMessage = [
      `The 501–1000 word list has drifted from the committed snapshot.`,
      `This usually means word-freq-index.json was updated.`,
      ``,
      added.length > 0
        ? `  NEW entries now in 501–1000 (${added.length}): ${added.join(", ")}`
        : null,
      removed.length > 0
        ? `  REMOVED entries no longer in 501–1000 (${removed.length}): ${removed.join(", ")}`
        : null,
      ``,
      `To accept these changes:`,
      `  1. Verify the phoneme-coverage test above still passes for the new words.`,
      `  2. Regenerate the snapshot:`,
      `       node lib/rhyme-data/src/__snapshots__/update-top-1000-snapshot.js`,
      `  3. Commit both word-freq-index.json and the updated snapshot together.`,
    ]
      .filter((line) => line !== null)
      .join("\n");

    expect(hasDrift, diffMessage).toBe(false);
  });

  it("snapshot contains exactly 500 words", () => {
    expect(SNAPSHOT_1000.words.length).toBe(500);
  });
});

/* ─── Top-500 snapshot drift detection ────────────────────────────────────── */

/**
 * Guards against silent changes to word-freq-index.json shifting which words
 * land in the top-500 (new additions, re-rankings, removals).
 *
 * When word-freq-index.json is intentionally updated and the top-500 changes:
 *   1. Verify the coverage test above still passes (or fix any new gaps).
 *   2. Regenerate the snapshot:
 *        node lib/rhyme-data/src/__snapshots__/update-top-500-snapshot.js
 *   3. Commit both word-freq-index.json and the updated snapshot together.
 */
describe("Top-500 snapshot — drift detection", () => {
  const SNAPSHOT: { words: string[] } = _require("./__snapshots__/top-500-words.snap.json");

  it("top-500 word list matches the committed snapshot (run update script to refresh)", () => {
    const snapshotSet = new Set(SNAPSHOT.words);
    const currentSet = new Set(TOP_500_CONTENT_WORDS);

    const added = TOP_500_CONTENT_WORDS.filter((w) => !snapshotSet.has(w));
    const removed = SNAPSHOT.words.filter((w) => !currentSet.has(w));

    const hasDrift = added.length > 0 || removed.length > 0;

    const diffMessage = [
      `The top-500 word list has drifted from the committed snapshot.`,
      `This usually means word-freq-index.json was updated.`,
      ``,
      added.length > 0
        ? `  NEW entries now in top-500 (${added.length}): ${added.join(", ")}`
        : null,
      removed.length > 0
        ? `  REMOVED entries no longer in top-500 (${removed.length}): ${removed.join(", ")}`
        : null,
      ``,
      `To accept these changes:`,
      `  1. Verify the phoneme-coverage test above still passes for the new words.`,
      `  2. Regenerate the snapshot:`,
      `       node lib/rhyme-data/src/__snapshots__/update-top-500-snapshot.js`,
      `  3. Commit both word-freq-index.json and the updated snapshot together.`,
    ]
      .filter((line) => line !== null)
      .join("\n");

    expect(hasDrift, diffMessage).toBe(false);
  });

  it("snapshot contains exactly 500 words", () => {
    expect(SNAPSHOT.words.length).toBe(500);
  });
});
