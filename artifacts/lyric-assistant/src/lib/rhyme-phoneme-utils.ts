/**
 * Thin phoneme utility module — no heavy scoring dependencies.
 *
 * Exports only the lightweight utilities that main-thread components
 * (Lyric Coach, Variant Forge) need:
 *   - getPhonemeKey  (re-exported from @workspace/rhyme-data)
 *   - computeRhymeSchemePreservation  (phoneme-only logic defined here)
 *
 * This module intentionally does NOT import genre-vocab-index or
 * word-freq-index so that importing it on the main thread does not
 * pull the heavy scoring data bundles into the initial chunk.  The full
 * scoring pipeline (decorate, RhymeSmithToolkit) lives in rhyme-engine.ts
 * and is only loaded inside the rhyme Web Worker.
 */

import { getPhonemeKey } from "@workspace/rhyme-data";

export { getPhonemeKey };

/**
 * Computes how well a variant's end-rhyme scheme preserves the original's.
 *
 * Returns a ratio (0–1):
 *   1.0 = every rhyme pair that existed in the original is still rhyming
 *   0.0 = no original rhyme pairs survive
 *   1.0 = returned when the original has no rhyme pairs (nothing to break)
 *
 * Uses phoneme keys (with a 3-char suffix fallback for unknown words) to
 * identify rhyming pairs rather than raw string suffix matching.
 *
 * Intentionally kept dependency-free of genre-vocab/word-freq data so this
 * can be imported on the main thread without loading the full scoring pipeline.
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
