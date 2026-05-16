/**
 * @workspace/rhyme-data — phoneme-based rhyme lookup module.
 *
 * Backed by a curated subset of the CMU Pronouncing Dictionary (~3 000 common
 * English words), this module provides three lookup functions and a
 * grammatical stemmer that together power the RhymeSmith engine.
 *
 * Public API
 * ----------
 * getPerfectRhymes(word)    — words sharing the same stressed-vowel-onward
 *                             phoneme tail (true end-rhymes, e.g. break/steak).
 *                             Suffix-matching words are returned first when the
 *                             input was inflected (e.g. "fighting" → -ing words
 *                             precede base-form rhymes).
 *
 * getAssonanceRhymes(word)  — words sharing only the stressed vowel (not
 *                             necessarily the final consonants).
 *
 * getConsonanceRhymes(word) — words sharing only the final consonant cluster
 *                             (not necessarily the vowel).
 *
 * getPhonemeKey(word)       — the phoneme tail key for a word; useful for
 *                             downstream rhyme-scheme detection that previously
 *                             used spelling-based heuristics.
 *
 * stemForRhyme(word)        — detects common inflection suffixes and returns
 *                             { base, suffix } so callers can re-apply the
 *                             grammatical ending to filter suggestions.
 */

import { PHONEME_DATA } from "./phoneme-data";
export { stemForRhyme, type StemResult } from "./stemmer";
import { stemForRhyme } from "./stemmer";

/* ─── Build reverse-lookup maps at module init ─────────────────────────── */

/** word → perfect-rhyme key */
const wordToPerfectKey = new Map<string, string>();
/** word → assonance (vowel) key */
const wordToAssonanceKey = new Map<string, string>();
/** word → consonance (final-consonant) key */
const wordToConsonanceKey = new Map<string, string>();

/** assonance key → word list (all words sharing that stressed vowel) */
const assonanceMap = new Map<string, Set<string>>();
/** consonance key → word list (all words sharing that final consonant) */
const consonanceMap = new Map<string, Set<string>>();

for (const [key, words] of Object.entries(PHONEME_DATA.perfectMap)) {
  const vowelKey = PHONEME_DATA.keyVowel[key] ?? "";
  const consonantKey = PHONEME_DATA.keyConsonant[key] ?? "";

  for (const word of words) {
    const w = word.toLowerCase();
    wordToPerfectKey.set(w, key);

    if (vowelKey) {
      wordToAssonanceKey.set(w, vowelKey);
      if (!assonanceMap.has(vowelKey)) assonanceMap.set(vowelKey, new Set());
      assonanceMap.get(vowelKey)!.add(w);
    }

    if (consonantKey) {
      wordToConsonanceKey.set(w, consonantKey);
      if (!consonanceMap.has(consonantKey)) consonanceMap.set(consonantKey, new Set());
      consonanceMap.get(consonantKey)!.add(w);
    }
  }
}

/* ─── Helpers ──────────────────────────────────────────────────────────── */

/**
 * Resolve a lookup word: try the raw form first, then its stemmed base.
 * Returns `{ lookupWord, suffix }` so callers know which suffix was stripped.
 */
function resolve(word: string): { lookupWord: string; suffix: string } {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  // Direct hit first (handles irregulars already in the index)
  if (wordToPerfectKey.has(w)) return { lookupWord: w, suffix: "" };
  const { base, suffix } = stemForRhyme(w);
  return { lookupWord: base, suffix };
}

/* ─── Public API ────────────────────────────────────────────────────────── */

/**
 * Returns perfect rhymes for `word` — words sharing the same phoneme tail
 * (stressed vowel + all following consonants).
 *
 * When the input word was inflected (e.g. "fighting"), the results are
 * partitioned so words sharing the same suffix come first, followed by
 * base-form rhymes.  This lets the UI prioritise "singing/ringing/bringing"
 * over "fight/night/right" for the query "fighting".
 *
 * Results are deduplicated and exclude the input word and its base form.
 */
export function getPerfectRhymes(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord, suffix } = resolve(w);

  const key = wordToPerfectKey.get(lookupWord);
  if (!key) return [];

  const group = (PHONEME_DATA.perfectMap[key] ?? [])
    .map((r) => r.toLowerCase())
    .filter((r) => r !== w && r !== lookupWord);

  if (!suffix) return [...new Set(group)];

  // Partition: suffix-matching first, then base-form
  const withSuffix = group.filter((r) => r.endsWith(suffix));
  const withoutSuffix = group.filter((r) => !r.endsWith(suffix));
  return [...new Set([...withSuffix, ...withoutSuffix])];
}

/**
 * Returns assonance matches — words sharing the same stressed vowel phoneme
 * but *not* necessarily the same final consonant cluster.
 * Excludes words that are already perfect rhymes of `word`.
 */
export function getAssonanceRhymes(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);

  const vowelKey = wordToAssonanceKey.get(lookupWord);
  if (!vowelKey) return [];

  const perfectKey = wordToPerfectKey.get(lookupWord);
  const perfectSet = new Set(
    perfectKey ? (PHONEME_DATA.perfectMap[perfectKey] ?? []).map((r) => r.toLowerCase()) : [],
  );

  return [...(assonanceMap.get(vowelKey) ?? [])]
    .filter((r) => r !== w && r !== lookupWord && !perfectSet.has(r))
    .sort();
}

/**
 * Returns consonance matches — words sharing the same final consonant cluster
 * but *not* necessarily the same stressed vowel.
 * Excludes words that are already perfect rhymes of `word`.
 */
export function getConsonanceRhymes(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);

  const consonantKey = wordToConsonanceKey.get(lookupWord);
  if (!consonantKey) return [];

  const perfectKey = wordToPerfectKey.get(lookupWord);
  const perfectSet = new Set(
    perfectKey ? (PHONEME_DATA.perfectMap[perfectKey] ?? []).map((r) => r.toLowerCase()) : [],
  );

  return [...(consonanceMap.get(consonantKey) ?? [])]
    .filter((r) => r !== w && r !== lookupWord && !perfectSet.has(r))
    .sort();
}

/**
 * Returns the phoneme tail key for a word (e.g. "fight" → "AYT").
 * Falls back to an empty string if the word is not in the index.
 * Used by downstream consumers (rhyme-scheme map, singability, cohesion,
 * deconstructor) to replace spelling-based `endRhymeKey` heuristics.
 */
export function getPhonemeKey(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);
  return wordToPerfectKey.get(lookupWord) ?? wordToPerfectKey.get(w) ?? "";
}
