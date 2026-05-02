/**
 * Stale-detection fingerprints for the Lyric Explainer feature.
 *
 * The same hashing function is used in `artifacts/api-server/src/routes/overview.ts`
 * so the client can decide whether stored explainer data is stale without
 * round-tripping to the server.
 */
import type { LyricSection } from "./lyric-parser";

function djb2Hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i);
    h = h >>> 0;
  }
  return h.toString(36);
}

/**
 * Whole-song fingerprint — changes ONLY when section structure changes
 * (sections added, removed, reordered, or relabeled). Stable when line
 * text or line count within a section changes, so editing a line does
 * not invalidate the song-summary level.
 */
export function songFingerprint(sections: ReadonlyArray<LyricSection>): string {
  return djb2Hash(sections.map((s) => `${s.id}::${s.label}`).join("|"));
}

/**
 * Per-section fingerprint — changes ONLY when section structure changes
 * (lines added, removed, reordered, or section relabeled). Stable when
 * line *text* changes, so editing a line only invalidates that line's
 * paraphrase (detected separately via the stored `quote` vs current
 * line text). This matches Task #356's contract: line edits should not
 * invalidate the section paragraph.
 */
export function sectionFingerprint(section: LyricSection): string {
  return djb2Hash(`${section.label}|${section.lines.map((l) => l.id).join(",")}`);
}
