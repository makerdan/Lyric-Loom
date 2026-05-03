/**
 * Normalize a lyrics blob for hashing so semantically-equivalent edits
 * (extra whitespace, blank lines, casing differences, line-ending swaps)
 * do not change the resulting hash.
 *
 * Intentionally NOT exported as the actual hash — callers still hash the
 * normalized string with their own hashing function so cache key shapes
 * remain unchanged.
 */
export function normalizeLyricsForHash(lyrics: string): string {
  return lyrics
    .replace(/\r\n?/g, "\n") // normalize line endings (CRLF / CR -> LF)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim()) // collapse intra-line whitespace
    .filter((line) => line.length > 0) // drop blank lines (incl. trailing/leading)
    .join("\n")
    .toLowerCase();
}

/**
 * The legacy normalization used before `normalizeLyricsForHash` existed:
 * just `trim().toLowerCase()`. Exposed so cache lookups can compute the
 * legacy hash on a miss to transparently re-key existing entries.
 */
export function legacyNormalizeLyricsForHash(lyrics: string): string {
  return lyrics.trim().toLowerCase();
}
