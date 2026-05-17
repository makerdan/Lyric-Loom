/**
 * @workspace/rhyme-data — phoneme-based rhyme lookup module.
 *
 * Backed by the full CMU Pronouncing Dictionary 0.7a (~123 000 entries),
 * this module provides three lookup functions and a grammatical stemmer
 * that together power the RhymeSmith engine.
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

import { PHONEME_DATA, PHONEME_ALT_PRIMARY } from "./phoneme-data";
export { stemForRhyme, type StemResult } from "./stemmer";
import { stemForRhyme } from "./stemmer";

/* ─── Build reverse-lookup maps at module init ─────────────────────────── */

/** word → perfect-rhyme key */
const wordToPerfectKey = new Map<string, string>();
/** word → assonance (vowel) key — first two chars of the perfect key */
const wordToAssonanceKey = new Map<string, string>();
/** word → consonance (final-consonant) key — chars after the first two */
const wordToConsonanceKey = new Map<string, string>();

/** assonance key → word list (all words sharing that stressed vowel) */
const assonanceMap = new Map<string, Set<string>>();
/** consonance key → word list (all words sharing that final consonant) */
const consonanceMap = new Map<string, Set<string>>();

for (const [key, words] of Object.entries(PHONEME_DATA)) {
  // Vowel key = first two chars of the phoneme-tail key (e.g. "AY" from "AYT")
  // Consonant key = remainder (e.g. "T" from "AYT", "" from "UW")
  const vowelKey = key.slice(0, 2);
  const consonantKey = key.slice(2);

  for (const word of words) {
    const w = word.toLowerCase();
    // Note: a word with alternate pronunciations appears in multiple buckets.
    // We set all maps here (letting later keys overwrite) and then fix up the
    // primary key below using PHONEME_ALT_PRIMARY.  The assonanceMap and
    // consonanceMap intentionally accumulate the word in ALL of its buckets so
    // it surfaces as a rhyme candidate for any of its valid pronunciations.
    wordToPerfectKey.set(w, key);

    wordToAssonanceKey.set(w, vowelKey);
    if (!assonanceMap.has(vowelKey)) assonanceMap.set(vowelKey, new Set());
    assonanceMap.get(vowelKey)!.add(w);

    if (consonantKey) {
      wordToConsonanceKey.set(w, consonantKey);
      if (!consonanceMap.has(consonantKey)) consonanceMap.set(consonantKey, new Set());
      consonanceMap.get(consonantKey)!.add(w);
    }
  }
}

// Restore primary-pronunciation keys for words with alternate pronunciations.
// PHONEME_DATA keys are sorted alphabetically, so the iteration above may have
// overwritten a word's primary key with a later-alphabet alternate key (e.g.
// "read" primary = EHD but alternate = IYD, and IYD > EHD alphabetically).
// PHONEME_ALT_PRIMARY records the correct primary key for each such word.
for (const [word, primaryKey] of Object.entries(PHONEME_ALT_PRIMARY)) {
  const w = word.toLowerCase();
  wordToPerfectKey.set(w, primaryKey);

  const vowelKey = primaryKey.slice(0, 2);
  const consonantKey = primaryKey.slice(2);
  wordToAssonanceKey.set(w, vowelKey);
  if (consonantKey) {
    wordToConsonanceKey.set(w, consonantKey);
  } else {
    wordToConsonanceKey.delete(w);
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

  const group = (PHONEME_DATA[key] ?? [])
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
    perfectKey ? (PHONEME_DATA[perfectKey] ?? []).map((r) => r.toLowerCase()) : [],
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
    perfectKey ? (PHONEME_DATA[perfectKey] ?? []).map((r) => r.toLowerCase()) : [],
  );

  return [...(consonanceMap.get(consonantKey) ?? [])]
    .filter((r) => r !== w && r !== lookupWord && !perfectSet.has(r))
    .sort();
}

/**
 * Returns the phoneme tail key for a word (e.g. "fight" → "AYT").
 * Returns an empty string only for words absent from the CMU dictionary
 * (very rare neologisms / proper nouns); the spelling-heuristic fallback
 * is no longer needed for any standard English word.
 * Used by downstream consumers (rhyme-scheme map, singability, cohesion,
 * deconstructor) to replace spelling-based `endRhymeKey` heuristics.
 */
export function getPhonemeKey(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);
  return wordToPerfectKey.get(lookupWord) ?? wordToPerfectKey.get(w) ?? "";
}
