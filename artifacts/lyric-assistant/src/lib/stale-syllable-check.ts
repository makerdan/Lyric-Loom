/**
 * Stale-syllable detection for words whose counts changed in task #902.
 *
 * Task #902 fixed collision pairs so that bare ASCII words whose accented
 * loanword counterparts were already in ACCENTED_SYLLABLE_EXCEPTIONS now
 * correctly route to their English syllable count:
 *
 *   rose    : 2 → 1  (English flower; "rosé" the wine still counts as 2)
 *   coupe   : 2 → 1  (English/hip-hop car 'koop'; "coupé" still counts as 2)
 *   coupes  : 2 → 1  (plural of above)
 *   resume  : 3 → 2  (English verb re-SUME; "résumé" still counts as 3)
 *   expose  : 3 → 2  (English verb ex-POSE; "exposé" still counts as 3)
 *
 * Any song saved before this fix may have had syllable counts computed using
 * the old (incorrect) values.  Writers should be told so they can re-check
 * their line lengths.
 */

export interface StaleSyllableWord {
  word: string;
  oldCount: number;
  newCount: number;
}

/**
 * Complete list of words whose English syllable count changed in task #902.
 * Order is stable so the toast message is deterministic.
 */
const STALE_SYLLABLE_WORDS: readonly StaleSyllableWord[] = [
  { word: "rose", oldCount: 2, newCount: 1 },
  { word: "coupe", oldCount: 2, newCount: 1 },
  { word: "coupes", oldCount: 2, newCount: 1 },
  { word: "resume", oldCount: 3, newCount: 2 },
  { word: "expose", oldCount: 3, newCount: 2 },
];

/**
 * Scans `lyrics` for any word whose syllable count changed in task #902.
 *
 * Matching is whole-word and case-insensitive so "Rose", "ROSE", and "rose"
 * all match, but "rosed" or "exposed" do not.
 *
 * Returns only the entries that are actually present in the lyrics.
 */
export function findStaleSyllableWords(lyrics: string): StaleSyllableWord[] {
  if (!lyrics.trim()) return [];
  return STALE_SYLLABLE_WORDS.filter(({ word }) => new RegExp(`\\b${word}\\b`, "i").test(lyrics));
}
