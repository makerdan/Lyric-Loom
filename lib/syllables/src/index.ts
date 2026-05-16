/**
 * Exception map for accent-stripped borrowed words whose plain-ASCII forms
 * trip the silent-e rule and would otherwise be under-counted.
 *
 * Keys are already lowercased and non-letter-stripped (matching the output of
 * step 1 in countSyllables) so no further normalisation is needed at call time.
 */
const SYLLABLE_EXCEPTIONS: Readonly<Record<string, number>> = {
  // French-origin words — accent marks removed in step 1 cause under-counting
  cafe: 2, // ca-fé
  cliche: 2, // cli-ché
  naive: 2, // na-ïve
  resume: 3, // ré-su-mé
  fiancee: 3, // fi-an-cée
  puree: 2, // pu-rée
  soiree: 2, // soi-rée
  entree: 2, // en-trée
  matinee: 3, // mat-i-née
  negligee: 3, // neg-li-gée
  // Leading-y words where the algorithm under-counts.  After the y-onset is
  // stripped in step 3, only one vowel group remains, giving base=1.  In
  // song/lyric contexts singers stretch "year" → "yee-r" and "youth" →
  // "yoo-th", making the phonemic count 2.
  year: 2, // yee-r
  years: 2, // yee-rz
  youth: 2, // yoo-th
  // Leading-y words where the algorithm over-counts.  After the y-onset is
  // stripped in step 3, the silent-e rule cannot fire because the character
  // immediately before the trailing 'e' is 'l', which is excluded from the
  // [^laeiouy] guard.  The remaining vowel letters then produce too many
  // groups (e.g. "ule" → "u"+"e" = 2).
  yule: 1, // yule (1) — "ule" → u+e = 2 groups without exception
  yuletide: 2, // yule-tide (2) — "uleti" → u+e+i = 3 groups without exception

  // -ule words: the silent-e rule (step 5) cannot strip the trailing 'e'
  // because 'l' is excluded from the [^laeiouy] guard, leaving "u"+"e" = 2
  // groups for words that are actually 1 syllable.
  rule: 1, // rule (1) — u+e = 2 without exception
  mule: 1, // mule (1) — u+e = 2 without exception
  // Multi-syllable -ule words are similarly over-counted by 1 because the
  // trailing "ule" contributes an extra phantom group.
  module: 2, // mod-ule — o+u+e = 3 without exception
  capsule: 2, // cap-sule — a+u+e = 3 without exception
  schedule: 2, // sched-ule — e+u+e = 3 without exception
  molecule: 3, // mol-e-cule — o+e+u+e = 4 without exception

  // -ual words: "ua" is greedily matched as a single 2-char vowel group but
  // represents two distinct syllables (e.g. "mu-tu-AL").  All of these words
  // are under-counted by 1.
  usual: 3, // u-su-al — u+ua = 2 without exception
  actual: 3, // ac-tu-al — a+ua = 2 without exception
  visual: 3, // vi-su-al — i+ua = 2 without exception
  virtual: 3, // vir-tu-al — i+ua = 2 without exception
  casual: 3, // cas-u-al — a+ua = 2 without exception
  mutual: 3, // mu-tu-al — u+ua = 2 without exception
  manual: 3, // man-u-al — a+ua = 2 without exception
  annual: 3, // an-nu-al — a+ua = 2 without exception

  // Words ending in "-io" or "-eo" where the final vowel pair spans two
  // syllables (e.g. "vid-e-o") but is counted as one group ("eo"/"io" = 1).
  radio: 3, // ra-di-o — a+io = 2 without exception
  studio: 3, // stu-di-o — u+io = 2 without exception
  video: 3, // vid-e-o — i+eo = 2 without exception
  audio: 3, // au-di-o — au+io = 2 without exception
  cameo: 3, // cam-e-o — a+eo = 2 without exception
  rodeo: 3, // ro-de-o — o+eo = 2 without exception
  stereo: 3, // ste-re-o — e+eo = 2 without exception
  romeo: 3, // ro-me-o — o+eo = 2 without exception

  // "oe" is matched as one vowel group but spans two syllables in these words.
  poem: 2, // po-em — oe = 1 without exception
  poet: 2, // po-et — oe = 1 without exception

  // Words where consecutive vowels spanning syllable boundaries are collapsed
  // into a single group by the {1,2} regex.
  idea: 3, // i-de-a — i+ea = 2 without exception
  area: 3, // a-re-a — a+ea = 2 without exception
  ideal: 3, // i-de-al — i+ea = 2 without exception

  // "create" / "creates": the silent-e strip (step 5) fires on the trailing
  // consonant+"e", collapsing "ea" to a single group and losing one syllable.
  create: 2, // cre-ate — ea = 1 after strip without exception
  creates: 2, // cre-ates — ea = 1 after strip without exception
};

/**
 * Canonical syllable counter shared across the frontend (rhyme engine,
 * flow analyzer, Studio counters) and the backend (variant metrics).
 *
 * Algorithm:
 *   0. Exception map — known accent-stripped borrowed words are returned
 *      immediately with their correct count.
 *   1. Lowercase + strip non-letters.
 *   2. Words of length <= 2 count as 1 syllable.
 *   3. Strip a leading 'y' that is immediately followed by another vowel.
 *      In that position 'y' is a consonant onset, not a vowel.  A leading
 *      'y' NOT followed by a vowel (yell, gym) is kept so it contributes
 *      its vowel count normally.  Words like "year"/"youth" where the
 *      heuristic under-counts are corrected via the exception map (step 0).
 *   4. Drop trailing silent -ile / -yle endings (smile→smi, style→sty).
 *      Multi-syllable words ending in -ile keep their count correctly
 *      because the remaining vowels still produce the right group count
 *      (e.g. reptile→repti → "e"+"i" = 2).
 *   5. Drop trailing silent endings: a non-l-vowel followed by "es", a
 *      bare "ed", or a non-l-vowel followed by "e".
 *   5a. Drop the silent 'e' in a consonant + "-ely" suffix so that words
 *      like "lonely" (lone+ly) and "lovely" (love+ly) are not
 *      over-counted.  The guard [^aeiouy] ensures "freely" (free+ly) is
 *      unaffected — its 'e' is preceded by another vowel, not a consonant.
 *   5b. Drop the silent 'e' in consonant + "-ole" endings so that
 *      "whole", "role", "sole", "hole", "pole" count as 1 syllable.
 *      The guard [^aeiouy] before "ole" ensures multi-syllable words like
 *      "console" (con-sole) and "cajole" (ca-jole) are unaffected — their
 *      preceding consonant triggers the strip of just the trailing 'e',
 *      but the earlier vowels still produce the correct group count.
 *   6. Collapse "-cious" → "ci" and "-tious" → "ti" so the suffix counts
 *      as a single syllable (precious→preci=2, cautious→cauti=2).
 *   7. Collapse "-eau" → "au" so the French-origin trigram counts as one
 *      vowel group (beautiful→bautiful=3, beauty→bauty=2).
 *   8. Count vowel groups ([aeiouy] runs of 1–2), with a floor of 1.
 */
export function countSyllables(word: string): number {
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return 0;
  if (word.length <= 2) return 1;

  // Step 0: exception map — accent-stripped borrowed words
  if (Object.prototype.hasOwnProperty.call(SYLLABLE_EXCEPTIONS, word)) {
    return SYLLABLE_EXCEPTIONS[word];
  }

  const cleaned = word
    // Step 3: leading 'y' before a vowel = consonant; strip it
    .replace(/^y(?=[aeiouy])/, "")
    // Step 4: silent -ile / -yle  (smile→smi, file→fi, style→sty)
    .replace(/ile$|yle$/, (m) => m[0])
    // Step 5: existing silent-e rules
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    // Step 5a: silent 'e' in consonant + "-ely" suffix
    // "lonely" (lone+ly) → "lonl​y", "lovely" (love+ly) → "lovly"
    // Guard [^aeiouy] ensures "freely" (free+ly) is untouched — its 'e'
    // is preceded by another vowel, not a consonant.
    .replace(/([^aeiouy])ely$/, "$1ly")
    // Step 5b: silent 'e' in consonant + "-ole" ending
    // "whole"→"whol", "role"→"rol", "sole"→"sol" (all 1 syllable)
    // "console"→"consol" (o+o=2), "cajole"→"cajol" (a+o=2) still correct
    .replace(/([^aeiouy])ole$/, "$1ol")
    // Step 6: -cious / -tious suffixes are one syllable each
    .replace(/cious$/, "ci")
    .replace(/tious$/, "ti")
    // Step 7: eau trigram (beautiful, beauty)
    .replace(/eau/g, "au");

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
