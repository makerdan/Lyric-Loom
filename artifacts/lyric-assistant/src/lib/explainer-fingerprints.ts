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
 * Whole-song fingerprint — changes when the section labels or section
 * counts change. Used to invalidate the song-summary level of the explainer.
 */
export function songFingerprint(sections: ReadonlyArray<LyricSection>): string {
  return djb2Hash(sections.map((s) => `${s.label}#${s.lines.length}`).join("|"));
}

/**
 * Per-section fingerprint — changes when any line text in this section
 * changes. Used to invalidate the per-section paragraph.
 */
export function sectionFingerprint(section: LyricSection): string {
  return djb2Hash(`${section.label}|${section.lines.map((l) => l.text).join("|")}`);
}
