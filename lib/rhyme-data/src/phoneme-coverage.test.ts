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
import { getPhonemeKey } from "./index";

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
