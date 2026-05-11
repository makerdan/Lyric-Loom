/**
 * Variant quality metrics — lightweight, dependency-free scoring functions
 * used by the variant-forge route to compare a lyric variant against its
 * source song.
 *
 * Both metrics return a 0–100 integer where 100 means "identical to the
 * original" and 0 means "maximally different". They are intentionally simple
 * heuristics rather than phoneme-level analysis: they run on the server per
 * variant request and need to be fast.
 */

import { lineSyllables } from "@workspace/syllables";

export { lineSyllables };

/**
 * Extracts the last alphabetic word from a lyric line, lowercased and with all
 * non-alpha characters stripped. Used as the unit for rhyme comparison.
 */
function endWord(line: string): string {
  const words = line
    .trim()
    .replace(/[^a-zA-Z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  return words[words.length - 1]?.toLowerCase() ?? "";
}

/**
 * Reduces a word to the substring starting at its last vowel. This gives a
 * phonetic fingerprint of the ending sound without full phoneme encoding.
 *
 * Examples:
 *   "night"  → "ight"
 *   "dream"  → "eam"
 *   "rhythm" → "ym"  (no traditional vowel, falls back to last 2 chars)
 *
 * The vowel set includes 'y' because in many English words it acts as a vowel
 * in the syllable coda (e.g. "fly", "cry").
 */
function lastTwoPhonemes(word: string): string {
  const vowels = "aeiouy";
  let lastVowelIdx = -1;
  for (let i = word.length - 1; i >= 0; i--) {
    if (vowels.includes(word[i]!)) {
      lastVowelIdx = i;
      break;
    }
  }
  return lastVowelIdx >= 0 ? word.slice(lastVowelIdx) : word.slice(-2);
}

/**
 * Measures how closely the variant's syllable counts mirror the original's,
 * line by line.
 *
 * Algorithm:
 *   For each matched line pair compute `|origSyl - varSyl| / origSyl` (relative
 *   deviation). Average the deviations, then convert to a 0–100 score with
 *   `(1 − avgDiff) × 100`.
 *
 * Lines where the original count is 0 (e.g. blank lines, section headers) are
 * skipped to avoid divide-by-zero and to stop empty spacer lines from
 * dragging down the score. Only the first `min(orig.length, variant.length)`
 * lines are compared; extra lines in the longer version are ignored.
 *
 * Returns 100 when origLines is empty (no lines to compare).
 */
export function computeSyllableConsistency(origLines: string[], variantLines: string[]): number {
  if (origLines.length === 0) return 100;
  const len = Math.min(origLines.length, variantLines.length);
  let totalDiff = 0;
  for (let i = 0; i < len; i++) {
    const origSyl = lineSyllables(origLines[i]!);
    const varSyl = lineSyllables(variantLines[i]!);
    if (origSyl === 0) continue;
    const diff = Math.abs(origSyl - varSyl) / origSyl;
    totalDiff += diff;
  }
  const avgDiff = totalDiff / len;
  return Math.round(Math.max(0, Math.min(100, (1 - avgDiff) * 100)));
}

/**
 * Estimates end-rhyme density across adjacent line pairs in a lyric section.
 *
 * For each consecutive pair (line i, line i+1):
 *   - Identical end words are excluded (trivial / accidental repetition).
 *   - Exact phoneme match (`lastTwoPhonemes(a) === lastTwoPhonemes(b)`) scores 1.
 *   - Shared final character only scores 0.5 (weak / consonant rhyme).
 *   - No match scores 0.
 *
 * The final score is `(rhymeCount / validPairs) × 100`, capped at 100.
 * Returns 50 when there are fewer than 2 lines — a neutral "unknown" value
 * that does not penalise very short sections.
 */
export function computeRhymeStrength(lines: string[]): number {
  if (lines.length < 2) return 50;
  let rhymeCount = 0;
  let pairs = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    const a = endWord(lines[i]!);
    const b = endWord(lines[i + 1]!);
    // Skip blank end-words and identical words (not a meaningful rhyme).
    if (!a || !b || a === b) continue;
    pairs++;
    const phonA = lastTwoPhonemes(a);
    const phonB = lastTwoPhonemes(b);
    if (phonA === phonB) {
      rhymeCount++;
    } else if (phonA.slice(-1) === phonB.slice(-1)) {
      rhymeCount += 0.5;
    }
  }
  if (pairs === 0) return 50;
  return Math.round(Math.min(100, (rhymeCount / pairs) * 100));
}
