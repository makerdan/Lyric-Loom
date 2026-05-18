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

import { PHONEME_DATA } from "./phoneme-data";
export { stemForRhyme, type StemResult } from "./stemmer";
import { stemForRhyme } from "./stemmer";

/* ─── Build reverse-lookup maps at module init ─────────────────────────── */

/** word → perfect-rhyme key */
const wordToPerfectKey = new Map<string, string>();
/** word → assonance (vowel) key — first two chars of the perfect key */
const wordToAssonanceKey = new Map<string, string>();
/** word → consonance (final-consonant) key — chars after the first two */
const wordToConsonanceKey = new Map<string, string>();

/**
 * Returned by the `*WithMeta` rhyme functions.
 * `altLabel` is present only when the suggestion was matched via an alternate
 * pronunciation; it holds a short representative word from the matched bucket
 * so the UI can show a hint like "matched as /led/".
 */
export interface RhymeMatch {
  word: string;
  altLabel?: string;
}

/** assonance key → word list (all words sharing that stressed vowel) */
const assonanceMap = new Map<string, Set<string>>();
/** consonance key → word list (all words sharing that final consonant) */
const consonanceMap = new Map<string, Set<string>>();

/**
 * word → all perfect-rhyme keys it appears in across PHONEME_DATA.
 * A word with alternate pronunciations (e.g. "either") will have multiple
 * keys here — one per pronunciation bucket.  Used by getPerfectRhymes to
 * union results from all valid pronunciations.
 */
const wordToAllPerfectKeys = new Map<string, Set<string>>();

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

    // Accumulate ALL keys so getPerfectRhymes can union across pronunciations.
    if (!wordToAllPerfectKeys.has(w)) wordToAllPerfectKeys.set(w, new Set());
    wordToAllPerfectKeys.get(w)!.add(key);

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

/* ─── Lazy alt-primary overlay ─────────────────────────────────────────── */

/**
 * Whether PHONEME_ALT_PRIMARY has already been merged into the lookup maps.
 * Guarded so the patch is applied at most once even if `loadAltPrimary` is
 * called concurrently from multiple places.
 */
let _altPrimaryLoaded = false;
let _altPrimaryLoading: Promise<void> | null = null;

/**
 * Patch the in-memory lookup maps with the alt-primary data.
 * Exported for testing; prefer `loadAltPrimary()` in application code.
 *
 * PHONEME_DATA keys are sorted alphabetically, so the module-init loop may
 * have overwritten a word's primary key with a later-alphabet alternate key
 * (e.g. "read" primary = EHD but alternate = IYD, and IYD > EHD).
 * PHONEME_ALT_PRIMARY records the correct primary key for each such word.
 */
export function applyAltPrimary(data: Record<string, string>): void {
  if (_altPrimaryLoaded) return;
  _altPrimaryLoaded = true;
  for (const [word, primaryKey] of Object.entries(data)) {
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
}

/**
 * Asynchronously load the alternate-pronunciation primary-key overlay and
 * merge it into the in-memory lookup maps.  Safe to call multiple times —
 * the import and patch happen at most once.
 *
 * Callers that need guaranteed accuracy for words with alternate
 * pronunciations should `await` this; others may fire-and-forget.
 */
export async function loadAltPrimary(): Promise<void> {
  if (_altPrimaryLoaded) return;
  if (_altPrimaryLoading) return _altPrimaryLoading;
  _altPrimaryLoading = (async () => {
    const { PHONEME_ALT_PRIMARY } = await import("./phoneme-alt-primary");
    applyAltPrimary(PHONEME_ALT_PRIMARY);
  })();
  return _altPrimaryLoading;
}

/* ─── Lazy homophones overlay ──────────────────────────────────────────── */

/**
 * In-memory store for homophone siblings.  Starts empty so the
 * 31 k-entry PHONEME_HOMOPHONES file can be imported lazily after
 * the primary phoneme index is in place.
 */
let _homophonesData: Record<string, string[]> = {};
let _homophonesLoaded = false;
let _homophonesLoading: Promise<void> | null = null;

/**
 * Populate the in-memory homophone store from the provided data.
 * Exported for testing; prefer `loadHomophones()` in application code.
 * Idempotent — subsequent calls are no-ops.
 */
export function applyHomophones(data: Record<string, string[]>): void {
  if (_homophonesLoaded) return;
  _homophonesLoaded = true;
  _homophonesData = data;
}

/**
 * Asynchronously load the homophone overlay and store it in memory.
 * Safe to call multiple times — the import and patch happen at most once.
 *
 * `getHomophones()` calls this automatically; application code normally
 * does not need to call `loadHomophones()` directly.  It is exported so
 * callers can pre-warm the cache (e.g. at server startup) or in tests.
 */
export async function loadHomophones(): Promise<void> {
  if (_homophonesLoaded) return;
  if (_homophonesLoading) return _homophonesLoading;
  _homophonesLoading = (async () => {
    const { PHONEME_HOMOPHONES } = await import("./phoneme-homophones");
    applyHomophones(PHONEME_HOMOPHONES);
  })();
  return _homophonesLoading;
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

/**
 * Returns the shortest word whose PRIMARY perfect-rhyme key equals `matchKey`,
 * excluding `excludeWord`. Used to build a human-readable pronunciation label
 * (e.g. "led" for the EHD bucket) when a suggestion was matched via an alt
 * pronunciation. Returns `undefined` if no suitable representative is found.
 */
function repWordForPerfectKey(matchKey: string, excludeWord: string): string | undefined {
  const bucket = PHONEME_DATA[matchKey] ?? [];
  let best: string | undefined;
  for (const w of bucket) {
    const lw = w.toLowerCase();
    if (lw === excludeWord) continue;
    if (!/^[a-z]{2,}$/.test(lw)) continue;
    if (wordToPerfectKey.get(lw) !== matchKey) continue;
    if (!best || lw.length < best.length) best = lw;
  }
  return best;
}

/**
 * Memoised cache: vowelKey → top-3 shortest valid representative words.
 * Pre-computed lazily per vowel key to avoid O(n²) work when the
 * `*WithMeta` functions are called for multi-pronunciation words that
 * generate many suggestions from an alternate vowel bucket.
 */
const _repVowelCache = new Map<string, readonly string[]>();

function _buildRepVowelCache(vowelKey: string): readonly string[] {
  const bucket = assonanceMap.get(vowelKey) ?? new Set<string>();
  const candidates: string[] = [];
  for (const lw of bucket) {
    if (!/^[a-z]{2,}$/.test(lw)) continue;
    if (wordToAssonanceKey.get(lw) !== vowelKey) continue;
    candidates.push(lw);
  }
  candidates.sort((a, b) => a.length - b.length || a.localeCompare(b));
  const top = candidates.slice(0, 3);
  _repVowelCache.set(vowelKey, top);
  return top;
}

/**
 * Returns the shortest word (≥ 2 letters) whose PRIMARY vowel key (first 2
 * chars of its perfect key) equals `vowelKey`, excluding `excludeWord`.
 *
 * Results are memoised per vowelKey (top-3 candidates precomputed) so that
 * bulk calls over large suggestion lists remain O(1) per invocation.
 */
function repWordForVowelKey(vowelKey: string, excludeWord: string): string | undefined {
  const candidates = _repVowelCache.get(vowelKey) ?? _buildRepVowelCache(vowelKey);
  return candidates.find((w) => w !== excludeWord);
}

/**
 * Memoised cache: consonantKey → top-3 shortest valid representative words.
 */
const _repConsonantCache = new Map<string, readonly string[]>();

function _buildRepConsonantCache(consonantKey: string): readonly string[] {
  const bucket = consonanceMap.get(consonantKey) ?? new Set<string>();
  const candidates: string[] = [];
  for (const lw of bucket) {
    if (!/^[a-z]{2,}$/.test(lw)) continue;
    if (wordToConsonanceKey.get(lw) !== consonantKey) continue;
    candidates.push(lw);
  }
  candidates.sort((a, b) => a.length - b.length || a.localeCompare(b));
  const top = candidates.slice(0, 3);
  _repConsonantCache.set(consonantKey, top);
  return top;
}

/**
 * Returns the shortest word (≥ 2 letters) whose PRIMARY consonant key (chars
 * after the first two of its perfect key) equals `consonantKey`, excluding
 * `excludeWord`.
 *
 * Results are memoised per consonantKey (top-3 candidates precomputed) so that
 * bulk calls over large suggestion lists remain O(1) per invocation.
 */
function repWordForConsonantKey(consonantKey: string, excludeWord: string): string | undefined {
  const candidates = _repConsonantCache.get(consonantKey) ?? _buildRepConsonantCache(consonantKey);
  return candidates.find((w) => w !== excludeWord);
}

/* ─── Public API ────────────────────────────────────────────────────────── */

/**
 * Returns perfect rhymes for `word` — words sharing the same phoneme tail
 * (stressed vowel + all following consonants).
 *
 * When the input word has multiple valid pronunciations (e.g. "either",
 * "aunt"), results are unioned across ALL of its pronunciation buckets so
 * that rhymes for every accepted dialect variant are surfaced.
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

  const allKeys = wordToAllPerfectKeys.get(lookupWord);
  if (!allKeys || allKeys.size === 0) return [];

  // Union results from every pronunciation bucket for the lookup word.
  const combined = new Set<string>();
  for (const key of allKeys) {
    for (const r of PHONEME_DATA[key] ?? []) {
      const rLow = r.toLowerCase();
      if (rLow !== w && rLow !== lookupWord) combined.add(rLow);
    }
  }

  if (!suffix) return [...combined];

  // Partition: suffix-matching first, then base-form
  const withSuffix = [...combined].filter((r) => r.endsWith(suffix));
  const withoutSuffix = [...combined].filter((r) => !r.endsWith(suffix));
  return [...new Set([...withSuffix, ...withoutSuffix])];
}

/**
 * Returns assonance matches — words sharing the same stressed vowel phoneme
 * but *not* necessarily the same final consonant cluster.
 * Excludes words that are already perfect rhymes of `word`.
 *
 * When the input word has multiple valid pronunciations (e.g. "read", "either"),
 * results are unioned across ALL of its vowel keys so that assonance matches
 * for every accepted dialect variant are surfaced, matching the pattern used
 * in `getPerfectRhymes`.
 */
export function getAssonanceRhymes(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);

  const allKeys = wordToAllPerfectKeys.get(lookupWord);
  if (!allKeys || allKeys.size === 0) return [];

  // Union perfect rhymes from ALL pronunciations so they can be excluded below.
  const allPerfect = new Set<string>();
  for (const key of allKeys) {
    for (const r of PHONEME_DATA[key] ?? []) {
      allPerfect.add(r.toLowerCase());
    }
  }

  // Union assonance results from every vowel key of the query word.
  const combined = new Set<string>();
  for (const key of allKeys) {
    const vowelKey = key.slice(0, 2);
    for (const r of assonanceMap.get(vowelKey) ?? []) {
      combined.add(r);
    }
  }

  return [...combined].filter((r) => r !== w && r !== lookupWord && !allPerfect.has(r)).sort();
}

/**
 * Returns consonance matches — words sharing the same final consonant cluster
 * but *not* necessarily the same stressed vowel.
 * Excludes words that are already perfect rhymes of `word`.
 *
 * When the input word has multiple valid pronunciations, results are unioned
 * across ALL of its consonant keys, matching the pattern used in `getPerfectRhymes`.
 */
export function getConsonanceRhymes(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);

  const allKeys = wordToAllPerfectKeys.get(lookupWord);
  if (!allKeys || allKeys.size === 0) return [];

  // Union perfect rhymes from ALL pronunciations so they can be excluded below.
  const allPerfect = new Set<string>();
  for (const key of allKeys) {
    for (const r of PHONEME_DATA[key] ?? []) {
      allPerfect.add(r.toLowerCase());
    }
  }

  // Union consonance results from every consonant key of the query word.
  const combined = new Set<string>();
  for (const key of allKeys) {
    const consonantKey = key.slice(2);
    if (consonantKey) {
      for (const r of consonanceMap.get(consonantKey) ?? []) {
        combined.add(r);
      }
    }
  }

  return [...combined].filter((r) => r !== w && r !== lookupWord && !allPerfect.has(r)).sort();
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

/**
 * Like `getPerfectRhymes` but returns `RhymeMatch` objects.
 * `altLabel` is set on any suggestion whose PRIMARY pronunciation differs
 * from the query bucket (i.e. it was matched via an alternate pronunciation).
 * The label is a short representative word from the matched bucket so the UI
 * can show a hint like "matched as /led/".
 */
export function getPerfectRhymesWithMeta(word: string): RhymeMatch[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);
  const key = wordToPerfectKey.get(lookupWord);
  const words = getPerfectRhymes(word);
  if (!key) return words.map((r) => ({ word: r }));
  return words.map((r) => {
    const primaryKey = wordToPerfectKey.get(r);
    if (primaryKey && primaryKey !== key) {
      const altLabel = repWordForPerfectKey(key, r);
      return altLabel ? { word: r, altLabel } : { word: r };
    }
    return { word: r };
  });
}

/**
 * Like `getAssonanceRhymes` but returns `RhymeMatch` objects.
 * `altLabel` is set when a suggestion's primary vowel key differs from
 * the query's vowel key (matched via an alternate vowel pronunciation).
 */
export function getAssonanceRhymesWithMeta(word: string): RhymeMatch[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);
  const queryVowelKey = wordToAssonanceKey.get(lookupWord);
  const words = getAssonanceRhymes(word);
  if (!queryVowelKey) return words.map((r) => ({ word: r }));
  return words.map((r) => {
    const primaryVowelKey = wordToAssonanceKey.get(r);
    if (primaryVowelKey && primaryVowelKey !== queryVowelKey) {
      const altLabel = repWordForVowelKey(queryVowelKey, r);
      return altLabel ? { word: r, altLabel } : { word: r };
    }
    return { word: r };
  });
}

/**
 * Like `getConsonanceRhymes` but returns `RhymeMatch` objects.
 * `altLabel` is set when a suggestion's primary consonant key differs from
 * the query's consonant key (matched via an alternate final-consonant pronunciation).
 */
export function getConsonanceRhymesWithMeta(word: string): RhymeMatch[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  const { lookupWord } = resolve(w);
  const queryConsonantKey = wordToConsonanceKey.get(lookupWord);
  const words = getConsonanceRhymes(word);
  if (!queryConsonantKey) return words.map((r) => ({ word: r }));
  return words.map((r) => {
    const primaryConsonantKey = wordToConsonanceKey.get(r);
    if (primaryConsonantKey && primaryConsonantKey !== queryConsonantKey) {
      const altLabel = repWordForConsonantKey(queryConsonantKey, r);
      return altLabel ? { word: r, altLabel } : { word: r };
    }
    return { word: r };
  });
}

/**
 * Returns the homophone siblings of `word` — other distinct headwords that
 * share the exact same full phoneme sequence (all phonemes stripped of stress).
 *
 * This function is async and self-triggers the lazy load of PHONEME_HOMOPHONES
 * on first call.  Callers do not need to pre-call `loadHomophones()`.
 *
 * Examples:
 *   await getHomophones("to")    → ["too", "two"]
 *   await getHomophones("there") → ["their", "they're"]
 *   await getHomophones("write") → ["right", "rite", "wright"]
 *
 * Returns an empty array for words with no known homophones or unknown words.
 * Results are alphabetically sorted.
 */
export async function getHomophones(word: string): Promise<string[]> {
  await loadHomophones();
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  return _homophonesData[w] ?? [];
}
