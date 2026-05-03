/**
 * Canonical syllable counter shared across the frontend (rhyme engine,
 * flow analyzer, Studio counters) and the backend (variant metrics).
 *
 * Algorithm — kept byte-for-byte identical to the original `countSyllables`
 * implementations in `rhyme-engine.ts` / `variant-metrics.ts` so existing
 * outputs are preserved:
 *   1. Lowercase + strip non-letters.
 *   2. Words of length <= 2 count as 1 syllable.
 *   3. Drop trailing silent endings: a non-l-vowel followed by "es", a
 *      bare "ed", or a non-l-vowel followed by "e".
 *   4. Count vowel groups ([aeiouy] runs of 1–2), with a floor of 1.
 *
 * Note: `deconstructor.ts` keeps a *deliberately divergent* variant that
 * additionally strips a leading "y" — see the comment there.
 */
export function countSyllables(word: string): number {
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return 0;
  if (word.length <= 2) return 1;
  const cleaned = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "");
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

/**
 * Sum the syllable count of every whitespace-separated word in `text`.
 * Empty / whitespace-only strings return 0.
 */
export function lineSyllables(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .reduce((sum, w) => sum + countSyllables(w), 0);
}
