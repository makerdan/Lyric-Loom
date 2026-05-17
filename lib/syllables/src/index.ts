/**
 * Accent-aware exception table checked in pre-step 0 (before diacritics are
 * stripped in step 1).  Keys are NFC-normalised and lowercased.
 *
 * This table exists to resolve collision pairs where the bare ASCII form of
 * a loanword is also a common English word with a different syllable count:
 *
 *   • "rose" (English flower, 1 syl) vs "rosé" (wine, 2 syl)
 *   • "resume" (English verb re-SUME, 2 syl) vs "résumé" (CV, 3 syl)
 *   • "expose" (English verb ex-POSE, 2 syl) vs "exposé" (news piece, 3 syl)
 *   • "coupe" (English/hip-hop car 'koop', 1 syl) vs "coupé" (French, 2 syl)
 *   • "forte" (English music dynamic FORT, 1 syl) vs "forté" (strong suit, 2 syl)
 *   • "mate" (English partner, 1 syl) vs "maté" (South American tea, 2 syl)
 *   • "pate" (English scalp/head, 1 syl) vs "pâté" (French spread, 2 syl)
 *
 * When the caller passes the correctly-accented form the count is exact; when
 * they pass the bare ASCII form the English count is returned (see SYLLABLE_EXCEPTIONS).
 *
 * Task #955 audit: all ~40 entries in SYLLABLE_EXCEPTIONS were checked for
 * this collision pattern.  None of the existing entries required moving — the
 * three new pairs above were identified as gaps not yet in either table.
 */
const ACCENTED_SYLLABLE_EXCEPTIONS: Readonly<Record<string, number>> = {
  // French collision pairs (Task #902)
  rosé: 2, // ro-sé
  résumé: 3, // ré-su-mé
  résumés: 3, // ré-su-més — plural; heuristic strips "es" and loses a syllable
  exposé: 3, // ex-po-sé
  exposés: 3, // ex-po-sés — already correct via SYLLABLE_EXCEPTIONS but kept here for symmetry
  coupé: 2, // cou-pé
  coupés: 2, // cou-pés
  // Task #955 — new collision pairs identified in the full SYLLABLE_EXCEPTIONS audit
  // In each case the bare ASCII form is a common English word with 1 syllable;
  // the heuristic correctly returns 1 for the bare form, but without an entry here
  // the accented loanword form would also resolve to 1 (wrong).
  forté: 2, // for-TAY — strong suit/skill (Italian/French); bare "forte" = music dynamic FORT (1 syl)
  maté: 2, // ma-TAY — South American tea; bare "mate" = English partner (1 syl)
  pâté: 2, // pah-TAY — French meat/fish spread; bare "pate" = English scalp/head (1 syl)
  // Spanish tilde words (Task #903)
  // "ñ" (U+00F1) sits within U+00C0–U+024F so it is preserved in pre-step 0's
  // character-class strip and reaches the lookup intact.  Without this entry the
  // ñ would be removed in step 1, merging the surrounding vowels into one group:
  // "piñata" → "piata" → [ia]+[a] = 2 (should be 3).
  piñata: 3, // pi-ña-ta — ñ stripped in step 1 → "piata" → ia+a = 2
  piñatas: 3, // pi-ña-tas — same; heuristic gives 2 without this entry
};

/**
 * Exception map for accent-stripped borrowed words whose plain-ASCII forms
 * trip the silent-e rule and would otherwise be under-counted.
 *
 * Keys are already lowercased and non-letter-stripped (matching the output of
 * step 1 in countSyllables) so no further normalisation is needed at call time.
 *
 * Collision pairs (words whose ASCII form is also a common English word) are
 * intentionally NOT listed here.  They are handled by ACCENTED_SYLLABLE_EXCEPTIONS
 * (pre-step 0) so that the accented loanword form returns the correct loanword
 * count and the bare ASCII form returns the correct English count.
 * Affected words: rose / rosé, resume / résumé, expose / exposé, coupe / coupé,
 * forte / forté, mate / maté, pate / pâté.
 * (Task #955 full audit: no further collision pairs were found among the ~40
 * entries below.)
 */
const SYLLABLE_EXCEPTIONS: Readonly<Record<string, number>> = {
  // French-origin words — accent marks removed in step 1 cause under-counting
  cafe: 2, // ca-fé
  cliche: 2, // cli-ché
  naive: 2, // na-ïve
  fiancee: 3, // fi-an-cée
  puree: 2, // pu-rée
  soiree: 2, // soi-rée
  entree: 2, // en-trée
  matinee: 3, // mat-i-née
  negligee: 3, // neg-li-gée
  // More French-origin loanwords common in song lyrics — all follow the same
  // accent-stripping pattern: the bare ASCII form triggers step 5's silent-e
  // rule and collapses to one too few vowel groups.
  // NOTE: rose, resume, expose, coupe are NOT listed here — they are collision
  // pairs handled by ACCENTED_SYLLABLE_EXCEPTIONS (see above).
  touche: 2, // tou-ché — step 5 strips consonant+e → "touch" → ou = 1
  blase: 2, // bla-sé  — step 5 strips consonant+e → "blas" → a = 1
  passe: 2, // pas-sé  — step 5 strips consonant+e → "pass" → a = 1
  saute: 2, // sau-té  — step 5 strips consonant+e → "saut" → au = 1
  sautes: 2, // sau-tés — step 5 strips consonant+es → "sau" → au = 1
  sauteed: 2, // sau-téed — step 5 strips "ed" → "saut" → au = 1
  sauteing: 3, // sau-te-ing — vowel-group regex greedily matches "ei" as one group → 2 without exception
  genre: 2, // gen-re  — step 5 strips consonant+e → "genr" → e = 1
  genres: 2, // gen-res — step 5 strips consonant+es → "gen" → e = 1
  fiance: 3, // fi-an-cé  — step 5 strips consonant+e → "fianc"; ia = 1 → 1
  fiances: 3, // fi-an-cés — step 5 strips consonant+es → "fian"; ia = 1 → 1
  attache: 3, // at-ta-ché  — step 5 strips consonant+e → "attach" → a+a = 2
  protege: 3, // pro-té-gé  — step 5 strips consonant+e → "proteg" → o+e = 2
  proteges: 3, // pro-té-gés — step 5 strips consonant+es → "prote" → o+e = 2
  exposes: 3, // ex-po-sés — step 5 strips consonant+es → "expo" → e+o = 2
  //            (also the correct count for the English verb "exposes" = ex-pos-es)

  // ─── Spanish-origin loanwords (Task #903 audit) ──────────────────────────
  //
  // Most Spanish-origin words need no exception because their vowel structure
  // survives diacritic removal intact — the tilde (ñ) and stress accents appear
  // on consonants or between non-adjacent vowels, so the silent-e rule (step 5)
  // never fires incorrectly.  Verified correct without an exception:
  //   amor(2) papi(2) mami(2) corazón→corazon(3) fiesta(2) siesta(2)
  //   loco(2) fuego(2) muchacho(3) querida(3) mañana→manana(3)
  //   jalapeño→jalapeno(4) señor→senor(2) hermano(3) bonita(3) chica(2)
  //   hola(2) nena(2) salsa(2) merengue(3) cumbia(2)
  //
  // Known edge cases — NOT added as exceptions:
  //   "suave" → step 5 strips "ve" → 1; but English "suave" is also 1 syllable
  //             (collision pair with no diacritic to distinguish; document only)
  //   "barrio" → heuristic gives 2 (bar + io); Spanish = 2 (bar-rio diphthong),
  //              American-English lyric pronunciation varies (2 or 3); ambiguous
  //
  // The following words DO trigger step 5's silent-e collapse on their bare
  // ASCII form and must be corrected via exception:
  caliente: 3, // ca-lien-te — step 5 strips consonant+e → "calien" → a+ie = 2
  calientes: 3, // ca-lien-tes — step 5 strips consonant+es → "calien" → a+ie = 2
  noche: 2, // no-che — step 5 strips consonant+e (h+e) → "noc" → o = 1
  noches: 2, // no-ches — step 5 strips consonant+es (h+es) → "noc" → o = 1
  grande: 2, // gran-de — step 5 strips consonant+e → "gran" → a = 1
  grandes: 2, // gran-des — step 5 strips consonant+es → "gran" → a = 1
  picante: 3, // pi-can-te — step 5 strips consonant+e → "pican" → i+a = 2
  picantes: 3, // pi-can-tes — step 5 strips consonant+es → "pican" → i+a = 2

  // Leading-y words where the algorithm under-counts.  After the y-onset is
  // stripped in step 3, only one vowel group remains, giving base=1.  In
  // song/lyric contexts singers stretch "year" → "yee-r" and "youth" →
  // "yoo-th", making the phonemic count 2.
  year: 2, // yee-r
  years: 2, // yee-rz
  youth: 2, // yoo-th
  // Leading-y words where the algorithm over-counts.  After the y-onset is
  // stripped in step 3, the remaining string is "ule".  Step-5c would
  // normally fix consonant+"-ule" endings, but in "ule" there is no
  // preceding consonant for the [^aeiouy] guard to anchor to, so the strip
  // cannot fire and the vowels u+e are still counted as 2 groups.
  // "yuletide" is beyond step-5c's reach because after the y-strip and the
  // silent-de strip (step 5), the intermediate form does not end in "-ule".
  yule: 1, // yule (1) — after y-strip: "ule"; guard has no anchor → u+e = 2
  yuletide: 2, // yule-tide (2) — step-5c cannot reach; u+e+i = 3 without exception

  // Plurals of -ule words: step-5c only matches the bare "-ule" suffix;
  // adding 's' changes the tail to "-ules", which the step cannot strip.
  // The phantom "u"+"e" vowel groups therefore survive in these forms.
  rules: 1, // rules (1) — u+e = 2 without exception
  mules: 1, // mules (1) — u+e = 2 without exception
  modules: 2, // mod-ules (2) — o+u+e = 3 without exception
  capsules: 2, // cap-sules (2) — a+u+e = 3 without exception
  schedules: 2, // sched-ules (2) — e+u+e = 3 without exception
  molecules: 3, // mol-e-cules (3) — o+e+u+e = 4 without exception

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
  // "-ually" adverbs: appending "-ly" adds one vowel group ('y') but the
  // greedy "ua" match still collapses the -ual boundary, giving 3 instead of 4.
  usually: 4, // u-su-al-ly — u+ua+y = 3 without exception
  actually: 4, // ac-tu-al-ly — a+ua+y = 3 without exception
  visually: 4, // vi-su-al-ly — i+ua+y = 3 without exception
  virtually: 4, // vir-tu-al-ly — i+ua+y = 3 without exception
  casually: 4, // cas-u-al-ly — a+ua+y = 3 without exception
  mutually: 4, // mu-tu-al-ly — u+ua+y = 3 without exception
  manually: 4, // man-u-al-ly — a+ua+y = 3 without exception
  annually: 4, // an-nu-al-ly — a+ua+y = 3 without exception
  // Plurals of common -ual words: appending 's' leaves "ua" still greedily
  // matched as one group, keeping the count one too low.
  visuals: 3, // vi-su-als — i+ua = 2 without exception
  manuals: 3, // man-u-als — a+ua = 2 without exception
  annuals: 3, // an-nu-als — a+ua = 2 without exception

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
  // Plurals of the -io/-eo words: appending 's' leaves the "io"/"eo"
  // digraph intact so the count is still one too low.
  radios: 3, // ra-di-os — a+io = 2 without exception
  studios: 3, // stu-di-os — u+io = 2 without exception
  videos: 3, // vid-e-os — i+eo = 2 without exception
  audios: 3, // au-di-os — au+io = 2 without exception
  cameos: 3, // cam-e-os — a+eo = 2 without exception
  rodeos: 3, // ro-de-os — o+eo = 2 without exception
  stereos: 3, // ste-re-os — e+eo = 2 without exception
  romeos: 3, // ro-me-os — o+eo = 2 without exception

  // "oe" is matched as one vowel group but spans two syllables in these words.
  poem: 2, // po-em — oe = 1 without exception
  poet: 2, // po-et — oe = 1 without exception
  // Inflected forms of poem/poet: the "oe" digraph persists through
  // plurals and derivatives, keeping the count one too low.
  poems: 2, // po-ems — oe = 1 without exception
  poets: 2, // po-ets — oe = 1 without exception
  poetry: 3, // po-et-ry — oe+y = 2 without exception
  poetic: 3, // po-et-ic — oe+i = 2 without exception

  // Words where consecutive vowels spanning syllable boundaries are collapsed
  // into a single group by the {1,2} regex.
  idea: 3, // i-de-a — i+ea = 2 without exception
  area: 3, // a-re-a — a+ea = 2 without exception
  ideal: 3, // i-de-al — i+ea = 2 without exception
  // Inflected forms: the "ea" / "i+ea" collapse persists through plurals
  // and the adverb suffix.
  ideas: 3, // i-de-as — i+ea = 2 without exception
  areas: 3, // a-re-as — a+ea = 2 without exception
  ideals: 3, // i-de-als — i+ea = 2 without exception
  ideally: 4, // i-de-al-ly — i+ea+y = 3 without exception

  // "create" / "creates": the silent-e strip (step 5) fires on the trailing
  // consonant+"e", collapsing "ea" to a single group and losing one syllable.
  create: 2, // cre-ate — ea = 1 after strip without exception
  creates: 2, // cre-ates — ea = 1 after strip without exception
  // Inflected forms of "create": the "ea" vowel boundary persists across
  // tense, voice, and derivational suffixes, each dropping 1-2 groups.
  // "created": the `ed` strip fires first → "creat"; "ea" = 1 group.
  created: 3, // cre-at-ed — ea = 1 after ed-strip without exception
  // "creating": no strip fires; "ea"+"i" = 2 groups.
  creating: 3, // cre-at-ing — ea+i = 2 without exception
  // "creation": no strip fires; "ea"+"io" = 2 groups.
  creation: 3, // cre-a-tion — ea+io = 2 without exception
  // "creations": same digraph collapse as "creation".
  creations: 3, // cre-a-tions — ea+io = 2 without exception
  // "creative": the [^laeiouy]e strip fires on "ve" → "creati"; ea+i = 2.
  creative: 3, // cre-a-tive — ea+i = 2 after strip without exception
  creatives: 3, // cre-a-tives — ea+i = 2 after strip without exception
  // "creator/creators": no strip fires; "ea"+"o" = 2 groups.
  creator: 3, // cre-a-tor — ea+o = 2 without exception
  creators: 3, // cre-a-tors — ea+o = 2 without exception

  // -ial words: the {1,2} vowel regex greedily matches "ia" as a single
  // 2-char group, but in consonant+rial/nial/vial endings the 'i' is a
  // distinct syllable (e.g. ma-te-ri-al, de-ni-al, tri-al).  Words where
  // "ia" genuinely spans one syllable — "special" (spe-cial), "social"
  // (so-cial), "partial" (par-tial) — are unaffected: their consonant
  // clusters (ci, ti, si) produce the correct group count without an entry.
  trial: 2, // tri-al (2) — ia = 1 without exception
  denial: 3, // de-ni-al (3) — e+ia = 2 without exception
  serial: 3, // se-ri-al (3) — e+ia = 2 without exception
  material: 4, // ma-te-ri-al (4) — a+e+ia = 3 without exception
  memorial: 4, // me-mo-ri-al (4) — e+o+ia = 3 without exception
  burial: 3, // bu-ri-al (3) — u+ia = 2 without exception
  jovial: 3, // jo-vi-al (3) — o+ia = 2 without exception
  trivial: 3, // triv-i-al (3) — i+ia = 2 without exception
  aerial: 3, // ae-ri-al (3) — ae+ia = 2 without exception
  imperial: 4, // im-pe-ri-al (4) — i+e+ia = 3 without exception
  // Plurals of -ial words: appending 's' leaves the "ia" digraph intact.
  trials: 2, // tri-als (2) — ia = 1 without exception
  denials: 3, // de-ni-als (3) — e+ia = 2 without exception
  materials: 4, // ma-te-ri-als (4) — a+e+ia = 3 without exception
  memorials: 4, // me-mo-ri-als (4) — e+o+ia = 3 without exception
  burials: 3, // bu-ri-als (3) — u+ia = 2 without exception

  // -ier words: the "ie" digraph is matched as a single vowel group, but in
  // consonant+rier/nier/zier endings the 'i' is a distinct syllable
  // (bar-ri-er, scar-i-er, ea-si-er).  Words where "ie" genuinely spans
  // one syllable — "glacier" (gla-cier), "frontier" (fron-tier), "premier"
  // (pre-mier) — are correctly counted and need no entry.
  barrier: 3, // bar-ri-er (3) — a+ie = 2 without exception
  carrier: 3, // car-ri-er (3) — a+ie = 2 without exception
  scarier: 3, // scar-i-er (3) — a+ie = 2 without exception
  happier: 3, // hap-pi-er (3) — a+ie = 2 without exception
  easier: 3, // ea-si-er (3) — ea+ie = 2 without exception
  heavier: 3, // heav-i-er (3) — ea+ie = 2 without exception
  prettier: 3, // pret-ti-er (3) — e+ie = 2 without exception
  crazier: 3, // cra-zi-er (3) — a+ie = 2 without exception
  // Plurals of -ier nouns: appending 's' leaves the "ie" digraph intact.
  barriers: 3, // bar-ri-ers (3) — a+ie = 2 without exception
  carriers: 3, // car-ri-ers (3) — a+ie = 2 without exception

  // -ien/-ience/-ient words: "ie" collapses what should be two syllable
  // groups.  For "-ience" words, step 5 additionally strips the trailing
  // 'ce' (the 'c' satisfies the [^laeiouy] guard), leaving only "ie" as
  // the sole vowel group where there should be two.
  science: 2, // sci-ence (2) — after step-5 strip: ie = 1 without exception
  audience: 3, // au-di-ence (3) — after step-5 strip: au+ie = 2 without exception
  experience: 4, // ex-pe-ri-ence (4) — after step-5 strip: e+e+ie = 3 without exception
  lenient: 3, // le-ni-ent (3) — e+ie = 2 without exception
  convenient: 4, // con-ve-ni-ent (4) — o+e+ie = 3 without exception
  ingredient: 4, // in-gre-di-ent (4) — i+e+ie = 3 without exception
  transient: 3, // tran-si-ent (3) — a+ie = 2 without exception
  // Plurals of -ience words: step 5 still strips trailing "ces" and the
  // "ie" digraph still collapses the syllable boundary.
  sciences: 2, // sci-ences (2) — after step-5 strip: ie = 1 without exception
  audiences: 3, // au-di-ences (3) — after step-5 strip: au+ie = 2 without exception
  experiences: 4, // ex-pe-ri-ences (4) — after step-5 strip: e+e+ie = 3 without exception
};

/**
 * Strips diacritic combining marks from `word` and returns plain ASCII.
 *
 * NFD decomposes each accented code-point into a base letter + a combining
 * mark (U+0300–U+036F); stripping the combining range leaves plain ASCII.
 * Callers must apply this AFTER any accent-aware table lookups (which need
 * the original accented form) and BEFORE the heuristic steps that assume
 * ASCII input.
 */
function normaliseDiacritics(word: string): string {
  return word.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Canonical syllable counter shared across the frontend (rhyme engine,
 * flow analyzer, Studio counters) and the backend (variant metrics).
 *
 * Algorithm:
 *  -1. Accent-aware lookup — check the raw (still-accented) form against
 *      ACCENTED_SYLLABLE_EXCEPTIONS before diacritics are removed.  This lets
 *      "rosé" (2) and "rose" (1) resolve to different counts.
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
 *   5c. Drop the silent 'e' in consonant + "-ule" endings so that
 *      "rule", "mule", "module", "capsule", "schedule", "molecule" are
 *      counted correctly.  The root cause is identical to the -ole gap:
 *      'l' is excluded from the [^laeiouy] guard in step 5, so trailing
 *      "-ule" was never stripped.  The [^aeiouy] guard here ensures the
 *      step fires only when a consonant precedes "ule"; words like "yule"
 *      (where the y-onset strip leaves a bare "ule" with no preceding
 *      consonant to anchor the guard) remain in the exception map.
 *   6. Collapse "-cious" → "ci" and "-tious" → "ti" so the suffix counts
 *      as a single syllable (precious→preci=2, cautious→cauti=2).
 *   7. Collapse "-eau" → "au" so the French-origin trigram counts as one
 *      vowel group (beautiful→bautiful=3, beauty→bauty=2).
 *   8. Count vowel groups ([aeiouy] runs of 1–2), with a floor of 1.
 */
export function countSyllables(word: string): number {
  // Pre-step -1: accent-aware lookup — must run BEFORE step 1 strips diacritics.
  // Normalise to NFC so that "é" typed as e+combining-acute matches the map key.
  // Strip only ASCII punctuation/spaces while keeping accented Latin characters
  // (U+00C0–U+024F covers the full Latin Extended block).
  const rawNormalized = word
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^a-z\u00C0-\u024F]/g, "");
  if (Object.prototype.hasOwnProperty.call(ACCENTED_SYLLABLE_EXCEPTIONS, rawNormalized)) {
    return ACCENTED_SYLLABLE_EXCEPTIONS[rawNormalized]!;
  }

  // Pre-step: normalise diacritics to their ASCII base letters so that
  // accented input ("café", "naïve", "cliché") is treated identically to its
  // accent-stripped form before the exception map and heuristic run.
  word = normaliseDiacritics(word);
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return 0;
  if (word.length <= 2) return 1;

  // Step 0: exception map — accent-stripped borrowed words
  if (Object.prototype.hasOwnProperty.call(SYLLABLE_EXCEPTIONS, word)) {
    return SYLLABLE_EXCEPTIONS[word]!;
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
    // Step 5c: silent 'e' in consonant + "-ule" ending
    // "rule"→"rul", "mule"→"mul" (1 syllable each)
    // "module"→"modul" (o+u=2), "capsule"→"capsul" (a+u=2) still correct
    .replace(/([^aeiouy])ule$/, "$1ul")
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
