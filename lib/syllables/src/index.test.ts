import { describe, it, expect } from "vitest";
import { countSyllables, lineSyllables } from "./index";

describe("countSyllables", () => {
  it("returns 0 for empty / non-letter input", () => {
    expect(countSyllables("")).toBe(0);
    expect(countSyllables("123!?")).toBe(0);
  });

  it("treats short words (<= 2 letters) as 1 syllable", () => {
    expect(countSyllables("a")).toBe(1);
    expect(countSyllables("hi")).toBe(1);
  });

  it("ignores punctuation", () => {
    expect(countSyllables("night,")).toBe(countSyllables("night"));
  });

  it("strips silent trailing 'es' / 'ed' / non-l-vowel + 'e'", () => {
    expect(countSyllables("change")).toBe(1);
    expect(countSyllables("changes")).toBe(countSyllables("change"));
    expect(countSyllables("walked")).toBe(1);
  });

  /* ---------------------------------------------------------------- */
  /* 30-word reference corpus                                          */
  /* ---------------------------------------------------------------- */

  it("counts single-syllable words correctly — classic cases", () => {
    expect(countSyllables("night")).toBe(1);
    expect(countSyllables("dream")).toBe(1);
    expect(countSyllables("strength")).toBe(1);
    expect(countSyllables("words")).toBe(1);
    expect(countSyllables("home")).toBe(1);
    expect(countSyllables("tree")).toBe(1);
    expect(countSyllables("fire")).toBe(1);
  });

  it("counts single-syllable -ile / -yle words correctly (silent e after l)", () => {
    expect(countSyllables("smile")).toBe(1);
    expect(countSyllables("file")).toBe(1);
    expect(countSyllables("while")).toBe(1);
    expect(countSyllables("style")).toBe(1);
    expect(countSyllables("mile")).toBe(1);
  });

  it("keeps multi-syllable -ile words intact", () => {
    expect(countSyllables("reptile")).toBe(2);
    expect(countSyllables("fertile")).toBe(2);
    expect(countSyllables("hostile")).toBe(2);
    expect(countSyllables("mobile")).toBe(2);
    expect(countSyllables("profile")).toBe(2);
    expect(countSyllables("reconcile")).toBe(3);
  });

  it("counts two-syllable words correctly", () => {
    expect(countSyllables("hello")).toBe(2);
    expect(countSyllables("music")).toBe(2);
    expect(countSyllables("table")).toBe(2);
    expect(countSyllables("noble")).toBe(2);
    expect(countSyllables("nation")).toBe(2);
    expect(countSyllables("river")).toBe(2);
    expect(countSyllables("golden")).toBe(2);
  });

  it("counts -cious / -tious suffixes as one syllable (not three vowels)", () => {
    expect(countSyllables("precious")).toBe(2);
    expect(countSyllables("gracious")).toBe(2);
    expect(countSyllables("cautious")).toBe(2);
    expect(countSyllables("vicious")).toBe(2);
    expect(countSyllables("suspicious")).toBe(3);
    expect(countSyllables("ambitious")).toBe(3);
  });

  it("counts -eau trigram as one vowel group (beauty, beautiful)", () => {
    expect(countSyllables("beauty")).toBe(2);
    expect(countSyllables("beautiful")).toBe(3);
  });

  it("counts three-syllable words correctly", () => {
    expect(countSyllables("family")).toBe(3);
    expect(countSyllables("syllable")).toBe(3);
    expect(countSyllables("important")).toBe(3);
    expect(countSyllables("however")).toBe(3);
  });

  it("counts four-syllable words correctly", () => {
    expect(countSyllables("education")).toBe(4);
  });

  it("counts five-syllable words correctly", () => {
    expect(countSyllables("communication")).toBe(5);
  });

  /* ---------------------------------------------------------------- */
  /* Common lyric words — pinned exact counts                          */
  /* These lock the package output independently of integration paths. */
  /* ---------------------------------------------------------------- */

  it("counts common single-syllable lyric words correctly", () => {
    expect(countSyllables("love")).toBe(1);
    expect(countSyllables("heart")).toBe(1);
    expect(countSyllables("light")).toBe(1);
    expect(countSyllables("soul")).toBe(1);
    expect(countSyllables("pain")).toBe(1);
    expect(countSyllables("mine")).toBe(1);
    expect(countSyllables("through")).toBe(1);
  });

  it("counts single-syllable leading-y words correctly (y as consonant before vowel)", () => {
    // A leading 'y' immediately followed by another vowel is a consonant in
    // English — it is stripped before counting vowel groups so these common
    // lyric words are no longer over-counted.
    // "year" and "youth" are special-cased in the exception map (2 syllables
    // in songwriting, where singers stretch "year" to "yee-r").
    expect(countSyllables("year")).toBe(2); // exception map: yee-r = 2
    expect(countSyllables("years")).toBe(2); // exception map: yee-rz = 2
    expect(countSyllables("yearn")).toBe(1); // y+earn → earn (1 group)
    expect(countSyllables("yet")).toBe(1); // y+et → et (1 group)
    expect(countSyllables("yes")).toBe(1); // y+es → es → silent-es strip → floor 1
    expect(countSyllables("you")).toBe(1); // y+ou → ou (1 group)
    expect(countSyllables("your")).toBe(1); // y+our → our (1 group)
    expect(countSyllables("youth")).toBe(2); // exception map: yoo-th = 2
    expect(countSyllables("yeah")).toBe(1); // y+eah → eah (1 group)
    expect(countSyllables("yard")).toBe(1); // y+ard → ard (1 group)
  });

  it("keeps correct counts for leading-y words where y is NOT before a vowel", () => {
    // When the character after the leading 'y' is a consonant, 'y' IS a vowel
    // (e.g. "yell" → one vowel group from 'e'; 'y' stripped only before vowels).
    expect(countSyllables("yell")).toBe(1); // no leading-vowel strip; e = 1 group
  });

  it("counts multi-syllable leading-y words correctly (yellow, yoga, young, yummy)", () => {
    expect(countSyllables("yellow")).toBe(2); // y+ellow → ellow; e+o = 2 groups
    expect(countSyllables("yoga")).toBe(2); // y+oga → oga; o+a = 2 groups
    expect(countSyllables("young")).toBe(1); // y+oung → oung; ou = 1 group
    expect(countSyllables("yummy")).toBe(2); // y+ummy → ummy; u+y = 2 groups
  });

  it("counts common two-syllable lyric words correctly", () => {
    expect(countSyllables("broken")).toBe(2);
    expect(countSyllables("alone")).toBe(2);
    expect(countSyllables("belong")).toBe(2);
    expect(countSyllables("forever")).toBe(3);
    expect(countSyllables("together")).toBe(3);
    expect(countSyllables("remember")).toBe(3);
  });

  /* ---------------------------------------------------------------- */
  /* Expanded corpus audit — 50+ additional common lyric/song words    */
  /*                                                                    */
  /* Categories evaluated (results documented inline):                 */
  /*   A. Silent-letter words         — all correct                    */
  /*   B. Contractions                — all correct (apostrophe strip) */
  /*   C. Common -tion / -sion words  — all correct                    */
  /*   D. -ely suffix (step-5a fix)   — fixed: lonely/lovely/closely…  */
  /*   E. Additional lyric vocabulary — all correct                    */
  /*   F. Known heuristic limits      — documented approximations      */
  /* ---------------------------------------------------------------- */

  /* A: Silent-letter words ----------------------------------------- */

  it("counts single-syllable silent-letter words correctly", () => {
    // gh / k / gn / mb clusters are silent — the heuristic handles these
    // naturally because only vowel groups are counted.
    expect(countSyllables("knight")).toBe(1); // kni → i
    expect(countSyllables("kneel")).toBe(1); // kneel → ee
    expect(countSyllables("know")).toBe(1); // know → o
    expect(countSyllables("gnome")).toBe(1); // gnom(e stripped) → o
    expect(countSyllables("lamb")).toBe(1); // a
    expect(countSyllables("comb")).toBe(1); // o
    expect(countSyllables("climb")).toBe(1); // i
    expect(countSyllables("wraith")).toBe(1); // ai
  });

  /* B: Contractions ------------------------------------------------- */

  it("counts contractions correctly — apostrophe is stripped before counting", () => {
    // Non-letter characters (apostrophes) are removed in step 1, so
    // contractions behave like their stripped forms.
    expect(countSyllables("don't")).toBe(1); // dont → o
    expect(countSyllables("I'll")).toBe(1); // ill  → i
    expect(countSyllables("can't")).toBe(1); // cant → a
    expect(countSyllables("won't")).toBe(1); // wont → o
    expect(countSyllables("ain't")).toBe(1); // aint → ai
    expect(countSyllables("I'm")).toBe(1); // im   → short-word floor
  });

  /* C: Common -tion / -sion words ----------------------------------- */

  it("counts two-syllable -tion / -sion words correctly", () => {
    expect(countSyllables("motion")).toBe(2); // o + io
    expect(countSyllables("passion")).toBe(2); // a + io
    expect(countSyllables("vision")).toBe(2); // i + io
  });

  it("counts three-syllable -tion / -sion words correctly", () => {
    expect(countSyllables("devotion")).toBe(3); // e + o + io
    expect(countSyllables("emotion")).toBe(3); // e + o + io
    expect(countSyllables("attention")).toBe(3); // a + e + io
    expect(countSyllables("reflection")).toBe(3); // e + e + io
    expect(countSyllables("connection")).toBe(3); // o + e + io
    expect(countSyllables("confusion")).toBe(3); // o + u + io
  });

  /* D: -ely suffix (step-5a fix) ------------------------------------ */
  /*                                                                    */
  /* Words formed as <base-ending-in-silent-e> + "-ly" were previously */
  /* over-counted by 1 because the silent 'e' from the base word was   */
  /* not stripped (step 5 only looks at the string end, not at '-ly'). */
  /* Step 5a: /([^aeiouy])ely$/ → "$1ly" fixes this class.            */
  /* Guard [^aeiouy] leaves "freely" (free+ly) untouched.             */

  it("counts -ely suffix words correctly after step-5a fix", () => {
    expect(countSyllables("lonely")).toBe(2); // lone+ly  → lonl​y → o+y
    expect(countSyllables("lovely")).toBe(2); // love+ly  → lovly → o+y
    expect(countSyllables("closely")).toBe(2); // close+ly → closly → o+y
    expect(countSyllables("wisely")).toBe(2); // wise+ly  → wisl​y → i+y
    expect(countSyllables("timely")).toBe(2); // time+ly  → timly → i+y
    expect(countSyllables("likely")).toBe(2); // like+ly  → likly → i+y
  });

  it("does NOT apply step-5a to 'freely' — its 'e' is vowel-preceded", () => {
    // "freely" = free+ly; the 'e' in "ely" is preceded by another 'e'
    // (a vowel), so the [^aeiouy] guard blocks the rule.  Result: "ee"+"y" = 2.
    expect(countSyllables("freely")).toBe(2);
  });

  it("step-5a correctly handles longer -ely words", () => {
    expect(countSyllables("completely")).toBe(3); // com-plete-ly
    expect(countSyllables("absolutely")).toBe(4); // ab-so-lute-ly
    expect(countSyllables("definitely")).toBe(4); // def-i-nite-ly
  });

  /* E: Additional common lyric vocabulary --------------------------- */

  it("counts single-syllable common lyric words correctly", () => {
    expect(countSyllables("breathe")).toBe(1); // breat(he stripped) → ea
    expect(countSyllables("ache")).toBe(1); // ac(he stripped) → short-floor
    expect(countSyllables("grace")).toBe(1); // gr(ace stripped) → short-floor
    expect(countSyllables("stone")).toBe(1); // sto(ne stripped) → o
    expect(countSyllables("scream")).toBe(1); // ea
  });

  it("counts two-syllable common lyric words correctly", () => {
    expect(countSyllables("silence")).toBe(2); // silen(ce stripped) → i+e
    expect(countSyllables("fallen")).toBe(2); // a+e
    expect(countSyllables("heaven")).toBe(2); // ea+e
    expect(countSyllables("alive")).toBe(2); // ali(ve stripped) → a+i
    expect(countSyllables("divine")).toBe(2); // divi(ne stripped) → i+i
    expect(countSyllables("forgive")).toBe(2); // forgi(ve stripped) → o+i
    expect(countSyllables("wonder")).toBe(2); // o+e
    expect(countSyllables("thunder")).toBe(2); // u+e
    expect(countSyllables("believe")).toBe(2); // belie(ve stripped) → e+ie
    expect(countSyllables("survive")).toBe(2); // survi(ve stripped) → u+i
  });

  it("counts three-syllable common lyric words correctly", () => {
    expect(countSyllables("memory")).toBe(3); // e+o+y
    expect(countSyllables("melody")).toBe(3); // e+o+y
    expect(countSyllables("victory")).toBe(3); // i+o+y
    expect(countSyllables("agony")).toBe(3); // a+o+y
  });

  /* F: Known heuristic limits (acceptable approximations) ----------- */
  /*                                                                    */
  /* The algorithm is a heuristic; some words cannot be corrected      */
  /* without large structural changes that would break other words.    */
  /* These tests pin the CURRENT output so regressions are still       */
  /* caught; comments document the true count and the known deviation. */

  it("counts single-syllable consonant + -ole words correctly (step-5b fix)", () => {
    // Step 5b: /([^aeiouy])ole$/ → "$1ol" strips the silent 'e' so these
    // common 1-syllable words are no longer over-counted.
    expect(countSyllables("whole")).toBe(1); // wh+ole → whol → o
    expect(countSyllables("role")).toBe(1); //  r+ole  → rol  → o
    expect(countSyllables("sole")).toBe(1); //  s+ole  → sol  → o
    expect(countSyllables("hole")).toBe(1); //  h+ole  → hol  → o
    expect(countSyllables("pole")).toBe(1); //  p+ole  → pol  → o
    expect(countSyllables("mole")).toBe(1); //  m+ole  → mol  → o
    expect(countSyllables("stole")).toBe(1); // st+ole → stol → o
    expect(countSyllables("dole")).toBe(1); //  d+ole  → dol  → o
  });

  it("step-5b does not affect multi-syllable -ole words (console, cajole)", () => {
    // The earlier vowel groups are still counted after the 'e' is stripped.
    expect(countSyllables("console")).toBe(2); // con-sole  → consol → o+o
    expect(countSyllables("cajole")).toBe(2); //  ca-jole  → cajol  → a+o
    expect(countSyllables("insole")).toBe(2); //  in-sole  → insol  → i+o
  });

  it("counts accent-stripped borrowed words correctly via exception map (step-0 fix)", () => {
    // Accent marks are stripped in step 1 (non-letter removal), which
    // would cause the heuristic to under-count.  The SYLLABLE_EXCEPTIONS
    // map intercepts these words after step 1 and returns the correct count.
    // NOTE: "resume" is intentionally absent here — it is a collision pair
    // (the English verb = 2 syl); use the accented "résumé" form instead.
    expect(countSyllables("cliche")).toBe(2); // cli-ché
    expect(countSyllables("naive")).toBe(2); // na-ïve
    expect(countSyllables("cafe")).toBe(2); // ca-fé
    expect(countSyllables("fiancee")).toBe(3); // fi-an-cée
    expect(countSyllables("puree")).toBe(2); // pu-rée
    expect(countSyllables("soiree")).toBe(2); // soi-rée
    expect(countSyllables("entree")).toBe(2); // en-trée
    expect(countSyllables("matinee")).toBe(3); // mat-i-née
    expect(countSyllables("negligee")).toBe(3); // neg-li-gée
  });

  it("counts expanded set of French-origin loanwords correctly (Task #855)", () => {
    // Each of these words is accent-stripped in step 1, then step 5's
    // silent-e rule fires on the bare ASCII form and collapses one
    // syllable boundary.  The exception map (or pre-step-0 accented map)
    // restores the correct count.
    // NOTE: rose/coupe/expose are collision pairs — use the accented forms
    // here; their bare ASCII forms count as English words (see collision test).

    // 2-syllable loanwords — tested via their correctly-accented spellings
    expect(countSyllables("rosé")).toBe(2); // ro-sé: pre-step 0 → ACCENTED_SYLLABLE_EXCEPTIONS
    expect(countSyllables("touche")).toBe(2); // tou-ché: ou = 1 without exception
    expect(countSyllables("blase")).toBe(2); // bla-sé: a = 1 without exception
    expect(countSyllables("passe")).toBe(2); // pas-sé: a = 1 without exception
    expect(countSyllables("saute")).toBe(2); // sau-té: au = 1 without exception
    expect(countSyllables("genre")).toBe(2); // gen-re: e = 1 without exception
    expect(countSyllables("coupé")).toBe(2); // cou-pé: pre-step 0 → ACCENTED_SYLLABLE_EXCEPTIONS

    // 2-syllable plurals — step 5 strips consonant+es → 1 vowel group
    expect(countSyllables("sautes")).toBe(2); // sau-tés: au = 1 without exception
    expect(countSyllables("genres")).toBe(2); // gen-res: e = 1 without exception
    expect(countSyllables("coupés")).toBe(2); // cou-pés: pre-step 0 → ACCENTED_SYLLABLE_EXCEPTIONS

    // 2-syllable past-tense — step 5 strips "ed" → "saut" → au = 1 without exception
    expect(countSyllables("sauteed")).toBe(2); // sau-téed (sau-teed): ed-strip → "saut" → au = 1

    // 3-syllable present participle — "ei" greedily matched as one group → 2 without exception (Task #952)
    expect(countSyllables("sauteing")).toBe(3); // sau-te-ing: ei group → au+ei = 2 without exception

    // 3-syllable words — step 5 fires; remaining form still under-counted
    expect(countSyllables("fiance")).toBe(3); // fi-an-cé: ia = 1 → 1 without exception
    expect(countSyllables("fiances")).toBe(3); // fi-an-cés: ia = 1 → 1 without exception
    expect(countSyllables("attache")).toBe(3); // at-ta-ché: a+a = 2 without exception
    expect(countSyllables("protege")).toBe(3); // pro-té-gé: o+e = 2 without exception
    expect(countSyllables("proteges")).toBe(3); // pro-té-gés: o+e = 2 without exception
    expect(countSyllables("exposé")).toBe(3); // ex-po-sé: pre-step 0 → ACCENTED_SYLLABLE_EXCEPTIONS
    expect(countSyllables("exposes")).toBe(3); // ex-po-sés / English "exposes": both = 3
  });

  /* ---------------------------------------------------------------- */
  /* Task #902 — collision-pair disambiguation (pre-step 0)           */
  /* ---------------------------------------------------------------- */

  it("counts accented loanword forms correctly via pre-step 0 (accent-aware lookup)", () => {
    // Pre-step 0 checks the raw input before diacritics are stripped so the
    // accented loanword form is routed to ACCENTED_SYLLABLE_EXCEPTIONS instead
    // of colliding with the English homograph in SYLLABLE_EXCEPTIONS.
    expect(countSyllables("rosé")).toBe(2); // ro-sé (2)
    expect(countSyllables("résumé")).toBe(3); // ré-su-mé (3)
    expect(countSyllables("résumés")).toBe(3); // ré-su-més (3)
    expect(countSyllables("exposé")).toBe(3); // ex-po-sé (3)
    expect(countSyllables("exposés")).toBe(3); // ex-po-sés (3)
    expect(countSyllables("coupé")).toBe(2); // cou-pé (2)
    expect(countSyllables("coupés")).toBe(2); // cou-pés (2)
  });

  it("pre-step 0 also matches NFD-encoded accented inputs (e + combining acute)", () => {
    // Users may paste text where é is stored as NFD (e + U+0301).
    // countSyllables normalises to NFC before the lookup, so both encodings
    // resolve to the same accented-exception entry.
    expect(countSyllables("rose\u0301")).toBe(2); // NFD "rosé" → NFC → ACCENTED_SYLLABLE_EXCEPTIONS
    expect(countSyllables("re\u0301sume\u0301")).toBe(3); // NFD "résumé"
    expect(countSyllables("expose\u0301")).toBe(3); // NFD "exposé"
    expect(countSyllables("coupe\u0301")).toBe(2); // NFD "coupé"
  });

  it("English homographs of collision-pair loanwords count as English words", () => {
    // Without the accent, the bare ASCII form falls through to the heuristic
    // (not the exception map) and returns the correct English syllable count.
    expect(countSyllables("rose")).toBe(1); // English flower (1) — was incorrectly 2 before task #902
    expect(countSyllables("resume")).toBe(2); // English verb re-SUME (2) — was incorrectly 3 before task #902
    expect(countSyllables("expose")).toBe(2); // English verb ex-POSE (2) — was incorrectly 3 before task #902
    expect(countSyllables("coupe")).toBe(1); // English/hip-hop car 'koop' (1) — was incorrectly 2 before task #902
    expect(countSyllables("coupes")).toBe(1); // English plural (1)
  });

  /* ---------------------------------------------------------------- */
  /* Task #903 — Spanish-origin loanwords                             */
  /* ---------------------------------------------------------------- */

  it("counts Spanish-origin loanwords that need a SYLLABLE_EXCEPTIONS entry (step-5 silent-e collapse)", () => {
    // These words end with a consonant+e or consonant+es pattern that triggers
    // step 5's silent-e rule on the bare ASCII form, collapsing one syllable.
    // The audit covered the top ~20 Spanish words in English lyrics; only these
    // required exceptions — see the comment block in SYLLABLE_EXCEPTIONS for
    // the full list of verified-correct words.
    expect(countSyllables("caliente")).toBe(3); // ca-lien-te: step 5 strips 'te' → a+ie = 2
    expect(countSyllables("calientes")).toBe(3); // ca-lien-tes: step 5 strips 'tes' → a+ie = 2
    expect(countSyllables("noche")).toBe(2); // no-che: step 5 strips 'he' → o = 1
    expect(countSyllables("noches")).toBe(2); // no-ches: step 5 strips 'hes' → o = 1
    expect(countSyllables("grande")).toBe(2); // gran-de: step 5 strips 'de' → a = 1
    expect(countSyllables("grandes")).toBe(2); // gran-des: step 5 strips 'des' → a = 1
    expect(countSyllables("picante")).toBe(3); // pi-can-te: step 5 strips 'te' → i+a = 2
    expect(countSyllables("picantes")).toBe(3); // pi-can-tes: step 5 strips 'tes' → i+a = 2
  });

  it("counts piñata correctly via pre-step 0 (ñ stripped in step 1 merges surrounding vowels)", () => {
    // "ñ" is U+00F1 — within the U+00C0–U+024F range preserved by pre-step 0.
    // Without the accented entry, step 1 strips ñ → "piata" → [ia]+[a] = 2 (wrong).
    expect(countSyllables("piñata")).toBe(3); // pi-ña-ta (3)
    expect(countSyllables("piñatas")).toBe(3); // pi-ña-tas (3)
  });

  it("counts Spanish-origin loanwords that are already correct without an exception", () => {
    // Audit result: tilde and stress-accent removal does NOT trigger silent-e
    // collapse for these words — the vowel groups survive diacritic stripping.
    expect(countSyllables("amor")).toBe(2); // a-mor (2)
    expect(countSyllables("papi")).toBe(2); // pa-pi (2)
    expect(countSyllables("mami")).toBe(2); // ma-mi (2)
    expect(countSyllables("corazon")).toBe(3); // co-ra-zon (3): from corazón
    expect(countSyllables("fiesta")).toBe(2); // fies-ta (2): ie diphthong
    expect(countSyllables("siesta")).toBe(2); // sies-ta (2)
    expect(countSyllables("loco")).toBe(2); // lo-co (2)
    expect(countSyllables("fuego")).toBe(2); // fue-go (2): ue diphthong
    expect(countSyllables("muchacho")).toBe(3); // mu-cha-cho (3)
    expect(countSyllables("querida")).toBe(3); // que-ri-da (3)
    expect(countSyllables("manana")).toBe(3); // ma-ña-na (3): from mañana
    expect(countSyllables("jalapeno")).toBe(4); // ja-la-pe-ño (4): from jalapeño
    expect(countSyllables("senor")).toBe(2); // se-ñor (2): from señor
    expect(countSyllables("hermano")).toBe(3); // her-ma-no (3)
    expect(countSyllables("bonita")).toBe(3); // bo-ni-ta (3)
    expect(countSyllables("hola")).toBe(2); // ho-la (2)
    expect(countSyllables("merengue")).toBe(3); // me-ren-gue (3): ue not stripped (u in guard set)
    expect(countSyllables("salsa")).toBe(2); // sal-sa (2)
  });

  it("counts leading-y words that the heuristic over-counts via exception map", () => {
    // After stripping the consonant-onset 'y' (step 3), the remaining form
    // is "ule".  Step-5c would fix consonant+"-ule" endings, but "ule" has
    // no preceding consonant for the guard to anchor to, so the strip cannot
    // fire — "u"+"e" are still counted as 2 groups without the exception.
    // "yuletide": step-5c also cannot reach this form after the y-strip and
    // step-5 silent-de strip produce an intermediate that does not end in "-ule".
    expect(countSyllables("yule")).toBe(1); // yule (1): guard has no anchor → u+e = 2 without exception
    expect(countSyllables("yuletide")).toBe(2); // yule-tide (2): step-5c unreachable → u+e+i = 3 without exception
  });

  /* ---------------------------------------------------------------- */
  /* Expanded audit — systematic word-class gaps                       */
  /* ---------------------------------------------------------------- */

  it("counts 1-syllable -ule words correctly via step-5c", () => {
    // Step-5c strips the silent 'e' in consonant+"-ule" endings, fixing the
    // root cause shared by this whole word class: rule→rul, mule→mul.
    expect(countSyllables("rule")).toBe(1); // rule (1): r+ule → rul → u
    expect(countSyllables("mule")).toBe(1); // mule (1): m+ule → mul → u
  });

  it("counts multi-syllable -ule words correctly via step-5c", () => {
    // Same step-5c strip; earlier vowel groups still produce the right count.
    expect(countSyllables("module")).toBe(2); // mod-ule (2): d+ule → modul → o+u
    expect(countSyllables("capsule")).toBe(2); // cap-sule (2): s+ule → capsul → a+u
    expect(countSyllables("schedule")).toBe(2); // sched-ule (2): d+ule → schedul → e+u
    expect(countSyllables("molecule")).toBe(3); // mol-e-cule (3): c+ule → molecul → o+e+u
  });

  it("step-5c does not affect -ule words preceded by a vowel or guarded forms", () => {
    // The [^aeiouy] guard prevents the strip when "ule" is preceded by a
    // vowel.  In practice no common English word has vowel+"ule" at the end,
    // but "yule" exercises the boundary: after the y-onset strip the string
    // is "ule" (no preceding char), so the guard finds nothing to anchor to
    // and the exception map remains the authority.
    expect(countSyllables("yule")).toBe(1); // exception map, not step-5c
  });

  it("counts -ual words correctly via exception map", () => {
    // "ua" is greedily matched as a single 2-char vowel group, losing the
    // syllable boundary between the 'u' and 'a' (e.g. "mu-tu-AL").
    expect(countSyllables("usual")).toBe(3); // u-su-al: u+ua = 2 without exception
    expect(countSyllables("actual")).toBe(3); // ac-tu-al: a+ua = 2 without exception
    expect(countSyllables("visual")).toBe(3); // vi-su-al: i+ua = 2 without exception
    expect(countSyllables("virtual")).toBe(3); // vir-tu-al: i+ua = 2 without exception
    expect(countSyllables("casual")).toBe(3); // cas-u-al: a+ua = 2 without exception
    expect(countSyllables("mutual")).toBe(3); // mu-tu-al: u+ua = 2 without exception
    expect(countSyllables("manual")).toBe(3); // man-u-al: a+ua = 2 without exception
    expect(countSyllables("annual")).toBe(3); // an-nu-al: a+ua = 2 without exception
  });

  it("counts -io / -eo ending words correctly via exception map", () => {
    // The trailing "io" / "eo" digraph is counted as one vowel group,
    // but it spans two syllables in these words (e.g. "vid-e-o").
    expect(countSyllables("radio")).toBe(3); // ra-di-o: a+io = 2 without exception
    expect(countSyllables("studio")).toBe(3); // stu-di-o: u+io = 2 without exception
    expect(countSyllables("video")).toBe(3); // vid-e-o: i+eo = 2 without exception
    expect(countSyllables("audio")).toBe(3); // au-di-o: au+io = 2 without exception
    expect(countSyllables("cameo")).toBe(3); // cam-e-o: a+eo = 2 without exception
    expect(countSyllables("rodeo")).toBe(3); // ro-de-o: o+eo = 2 without exception
    expect(countSyllables("stereo")).toBe(3); // ste-re-o: e+eo = 2 without exception
    expect(countSyllables("romeo")).toBe(3); // ro-me-o: o+eo = 2 without exception
  });

  it("counts 'poem' and 'poet' correctly via exception map", () => {
    // "oe" is matched as a single 2-char vowel group, collapsing po-em → 1.
    expect(countSyllables("poem")).toBe(2); // po-em: oe = 1 without exception
    expect(countSyllables("poet")).toBe(2); // po-et: oe = 1 without exception
  });

  it("counts vowel-pair words where boundaries are lost to greedy matching", () => {
    // "ea" at the end of these words spans two syllables but is matched as
    // one group, losing a syllable.
    expect(countSyllables("idea")).toBe(3); // i-de-a: i+ea = 2 without exception
    expect(countSyllables("area")).toBe(3); // a-re-a: a+ea = 2 without exception
    expect(countSyllables("ideal")).toBe(3); // i-de-al: i+ea = 2 without exception
  });

  it("counts 'create' and 'creates' correctly via exception map", () => {
    // The silent-e strip (step 5) fires on the trailing consonant+"e" / +"es",
    // leaving only "ea" — one group — instead of the correct two syllables.
    expect(countSyllables("create")).toBe(2); // cre-ate: ea = 1 after strip without exception
    expect(countSyllables("creates")).toBe(2); // cre-ates: ea = 1 after strip without exception
  });

  /* ---------------------------------------------------------------- */
  /* Task #867 — inflected forms of task #866 exception-map words     */
  /* ---------------------------------------------------------------- */

  it("counts plurals of -ule words correctly via exception map", () => {
    // Appending 's' to a -ule word preserves the phantom vowel groups:
    // "les" does not satisfy the [^laeiouy]es guard ('l' is excluded),
    // so the trailing "u"+"e" groups survive and over-count by 1.
    expect(countSyllables("rules")).toBe(1); // rules (1) — u+e = 2 without exception
    expect(countSyllables("mules")).toBe(1); // mules (1) — u+e = 2 without exception
    expect(countSyllables("modules")).toBe(2); // mod-ules (2) — o+u+e = 3 without exception
    expect(countSyllables("capsules")).toBe(2); // cap-sules (2) — a+u+e = 3 without exception
    expect(countSyllables("schedules")).toBe(2); // sched-ules (2) — e+u+e = 3 without exception
    expect(countSyllables("molecules")).toBe(3); // mol-e-cules (3) — o+e+u+e = 4 without exception
  });

  it("counts -ually adverbs correctly via exception map", () => {
    // Appending "-ly" to a -ual word adds one 'y' vowel group but the greedy
    // "ua" match still collapses the syllable boundary, giving 3 instead of 4.
    expect(countSyllables("usually")).toBe(4); // u-su-al-ly — u+ua+y = 3 without exception
    expect(countSyllables("actually")).toBe(4); // ac-tu-al-ly — a+ua+y = 3 without exception
    expect(countSyllables("visually")).toBe(4); // vi-su-al-ly — i+ua+y = 3 without exception
    expect(countSyllables("virtually")).toBe(4); // vir-tu-al-ly — i+ua+y = 3 without exception
    expect(countSyllables("casually")).toBe(4); // cas-u-al-ly — a+ua+y = 3 without exception
    expect(countSyllables("mutually")).toBe(4); // mu-tu-al-ly — u+ua+y = 3 without exception
    expect(countSyllables("manually")).toBe(4); // man-u-al-ly — a+ua+y = 3 without exception
    expect(countSyllables("annually")).toBe(4); // an-nu-al-ly — a+ua+y = 3 without exception
  });

  it("counts plurals of common -ual words correctly via exception map", () => {
    // Appending 's' leaves the "ua" digraph intact, so the greedy 2-char
    // match still collapses the syllable boundary.
    expect(countSyllables("visuals")).toBe(3); // vi-su-als — i+ua = 2 without exception
    expect(countSyllables("manuals")).toBe(3); // man-u-als — a+ua = 2 without exception
    expect(countSyllables("annuals")).toBe(3); // an-nu-als — a+ua = 2 without exception
  });

  it("counts plurals of -io / -eo words correctly via exception map", () => {
    // Appending 's' leaves the "io"/"eo" digraph intact, keeping the count
    // one too low — same root cause as the base forms.
    expect(countSyllables("radios")).toBe(3); // ra-di-os — a+io = 2 without exception
    expect(countSyllables("studios")).toBe(3); // stu-di-os — u+io = 2 without exception
    expect(countSyllables("videos")).toBe(3); // vid-e-os — i+eo = 2 without exception
    expect(countSyllables("audios")).toBe(3); // au-di-os — au+io = 2 without exception
    expect(countSyllables("cameos")).toBe(3); // cam-e-os — a+eo = 2 without exception
    expect(countSyllables("rodeos")).toBe(3); // ro-de-os — o+eo = 2 without exception
    expect(countSyllables("stereos")).toBe(3); // ste-re-os — e+eo = 2 without exception
    expect(countSyllables("romeos")).toBe(3); // ro-me-os — o+eo = 2 without exception
  });

  it("counts inflected forms of 'poem' / 'poet' correctly via exception map", () => {
    // The "oe" digraph is still matched as a single group in plurals and
    // derivatives, collapsing the syllable boundary.
    expect(countSyllables("poems")).toBe(2); // po-ems — oe = 1 without exception
    expect(countSyllables("poets")).toBe(2); // po-ets — oe = 1 without exception
    expect(countSyllables("poetry")).toBe(3); // po-et-ry — oe+y = 2 without exception
    expect(countSyllables("poetic")).toBe(3); // po-et-ic — oe+i = 2 without exception
  });

  it("counts inflected forms of 'idea' / 'area' / 'ideal' correctly via exception map", () => {
    // The "ea" collapse persists through plurals; "ideally" loses an
    // additional group because the 'y' suffix cannot restore the boundary.
    expect(countSyllables("ideas")).toBe(3); // i-de-as — i+ea = 2 without exception
    expect(countSyllables("areas")).toBe(3); // a-re-as — a+ea = 2 without exception
    expect(countSyllables("ideals")).toBe(3); // i-de-als — i+ea = 2 without exception
    expect(countSyllables("ideally")).toBe(4); // i-de-al-ly — i+ea+y = 3 without exception
  });

  it("counts inflected forms of 'create' correctly via exception map", () => {
    // The "ea" vowel boundary that causes under-counting in the base form
    // persists through tense, voice, and derivational changes:
    // • "created": the `ed` strip fires first → "creat"; "ea" = 1 group (should be 3).
    // • "creating": no strip fires; "ea"+"i" = 2 groups (should be 3).
    // • "creation/creations": no strip fires; "ea"+"io" = 2 groups (should be 3).
    // • "creative/creatives": the [^laeiouy]e strip removes "ve" → "creati"; ea+i = 2 (should be 3).
    // • "creator/creators": no strip fires; "ea"+"o" = 2 groups (should be 3).
    expect(countSyllables("created")).toBe(3); // cre-at-ed — ea = 1 after ed-strip without exception
    expect(countSyllables("creating")).toBe(3); // cre-at-ing — ea+i = 2 without exception
    expect(countSyllables("creation")).toBe(3); // cre-a-tion — ea+io = 2 without exception
    expect(countSyllables("creations")).toBe(3); // cre-a-tions — ea+io = 2 without exception
    expect(countSyllables("creative")).toBe(3); // cre-a-tive — ea+i = 2 after strip without exception
    expect(countSyllables("creatives")).toBe(3); // cre-a-tives — ea+i = 2 after strip without exception
    expect(countSyllables("creator")).toBe(3); // cre-a-tor — ea+o = 2 without exception
    expect(countSyllables("creators")).toBe(3); // cre-a-tors — ea+o = 2 without exception
  });

  /* ---------------------------------------------------------------- */
  /* Task #869 — -ial / -ier / -ien word-class gaps                   */
  /* ---------------------------------------------------------------- */

  it("counts -ial words correctly via exception map", () => {
    // The {1,2} vowel regex greedily matches "ia" as one 2-char group, but
    // in consonant+rial/nial/vial endings the 'i' is a distinct syllable
    // (e.g. ma-te-ri-al, de-ni-al, tri-al).
    expect(countSyllables("trial")).toBe(2); // tri-al: ia = 1 without exception
    expect(countSyllables("denial")).toBe(3); // de-ni-al: e+ia = 2 without exception
    expect(countSyllables("serial")).toBe(3); // se-ri-al: e+ia = 2 without exception
    expect(countSyllables("material")).toBe(4); // ma-te-ri-al: a+e+ia = 3 without exception
    expect(countSyllables("memorial")).toBe(4); // me-mo-ri-al: e+o+ia = 3 without exception
    expect(countSyllables("burial")).toBe(3); // bu-ri-al: u+ia = 2 without exception
    expect(countSyllables("jovial")).toBe(3); // jo-vi-al: o+ia = 2 without exception
    expect(countSyllables("trivial")).toBe(3); // triv-i-al: i+ia = 2 without exception
    expect(countSyllables("aerial")).toBe(3); // ae-ri-al: ae+ia = 2 without exception
    expect(countSyllables("imperial")).toBe(4); // im-pe-ri-al: i+e+ia = 3 without exception
  });

  it("does NOT miscount -ial words where 'ia' is genuinely one syllable", () => {
    // Words ending in -cial / -tial / -sial: the palatal consonant absorbs
    // the 'i' into a single syllable, so the algorithm's count is correct.
    expect(countSyllables("special")).toBe(2); // spe-cial: e+ia = 2 ✓
    expect(countSyllables("social")).toBe(2); // so-cial: o+ia = 2 ✓
    expect(countSyllables("partial")).toBe(2); // par-tial: a+ia = 2 ✓
    expect(countSyllables("potential")).toBe(3); // po-ten-tial: o+e+ia = 3 ✓
  });

  it("counts plurals of -ial words correctly via exception map", () => {
    // Appending 's' leaves the "ia" digraph intact, keeping the count one too low.
    expect(countSyllables("trials")).toBe(2); // tri-als: ia = 1 without exception
    expect(countSyllables("denials")).toBe(3); // de-ni-als: e+ia = 2 without exception
    expect(countSyllables("materials")).toBe(4); // ma-te-ri-als: a+e+ia = 3 without exception
    expect(countSyllables("memorials")).toBe(4); // me-mo-ri-als: e+o+ia = 3 without exception
    expect(countSyllables("burials")).toBe(3); // bu-ri-als: u+ia = 2 without exception
  });

  it("counts -ier words correctly via exception map", () => {
    // The "ie" digraph is matched as one group, but in consonant+rier/nier/zier
    // endings the 'i' is a distinct syllable (bar-ri-er, hap-pi-er, ea-si-er).
    // Words where "ie" genuinely spans one syllable — "glacier", "frontier",
    // "premier" — are correctly counted and need no entry.
    expect(countSyllables("barrier")).toBe(3); // bar-ri-er: a+ie = 2 without exception
    expect(countSyllables("carrier")).toBe(3); // car-ri-er: a+ie = 2 without exception
    expect(countSyllables("scarier")).toBe(3); // scar-i-er: a+ie = 2 without exception
    expect(countSyllables("happier")).toBe(3); // hap-pi-er: a+ie = 2 without exception
    expect(countSyllables("easier")).toBe(3); // ea-si-er: ea+ie = 2 without exception
    expect(countSyllables("heavier")).toBe(3); // heav-i-er: ea+ie = 2 without exception
    expect(countSyllables("prettier")).toBe(3); // pret-ti-er: e+ie = 2 without exception
    expect(countSyllables("crazier")).toBe(3); // cra-zi-er: a+ie = 2 without exception
  });

  it("counts plurals of -ier nouns correctly via exception map", () => {
    // Appending 's' leaves the "ie" digraph intact, keeping the count one too low.
    expect(countSyllables("barriers")).toBe(3); // bar-ri-ers: a+ie = 2 without exception
    expect(countSyllables("carriers")).toBe(3); // car-ri-ers: a+ie = 2 without exception
  });

  it("counts -ien / -ience / -ient words correctly via exception map", () => {
    // The "ie" digraph collapses what should be two syllable groups.
    // For "-ience" words, step 5 additionally strips trailing 'ce' (the 'c'
    // satisfies the [^laeiouy] guard), leaving only "ie" as the sole group.
    expect(countSyllables("science")).toBe(2); // sci-ence: after step-5 strip ie = 1 without exception
    expect(countSyllables("audience")).toBe(3); // au-di-ence: after step-5 strip au+ie = 2 without exception
    expect(countSyllables("experience")).toBe(4); // ex-pe-ri-ence: after step-5 strip e+e+ie = 3 without exception
    expect(countSyllables("lenient")).toBe(3); // le-ni-ent: e+ie = 2 without exception
    expect(countSyllables("convenient")).toBe(4); // con-ve-ni-ent: o+e+ie = 3 without exception
    expect(countSyllables("ingredient")).toBe(4); // in-gre-di-ent: i+e+ie = 3 without exception
    expect(countSyllables("transient")).toBe(3); // tran-si-ent: a+ie = 2 without exception
  });

  it("counts plurals of -ience words correctly via exception map", () => {
    // Step 5 strips trailing "ces" (the 'c' satisfies [^laeiouy]es), and
    // the "ie" digraph still collapses the boundary — same root cause.
    expect(countSyllables("sciences")).toBe(2); // sci-ences: after step-5 strip ie = 1 without exception
    expect(countSyllables("audiences")).toBe(3); // au-di-ences: after step-5 strip au+ie = 2 without exception
    expect(countSyllables("experiences")).toBe(4); // ex-pe-ri-ences: after step-5 strip e+e+ie = 3 without exception
  });

  /* ---------------------------------------------------------------- */
  /* Task #909 — accented input forms (diacritics still present)      */
  /* ---------------------------------------------------------------- */

  it("counts accented loanwords correctly when accent marks are still in the text", () => {
    // Before the pre-step NFD normalisation fix, the non-ASCII diacritic was
    // stripped by step 1's /[^a-z]/ replace, leaving a shorter base form that
    // missed the exception map and was under-counted by the heuristic.
    // e.g. "café" → step1 stripped to "caf" (3 chars, 1 vowel group = 1), but
    // should be 2 via the exception map keyed on "cafe".
    expect(countSyllables("café")).toBe(2); // ca-fé → "cafe" → exception map
    expect(countSyllables("naïve")).toBe(2); // na-ïve → "naive" → exception map
    expect(countSyllables("cliché")).toBe(2); // cli-ché → "cliche" → exception map
    expect(countSyllables("résumé")).toBe(3); // ré-su-mé → "resume" → exception map
    expect(countSyllables("fiancée")).toBe(3); // fi-an-cée → "fiancee" → exception map
    expect(countSyllables("purée")).toBe(2); // pu-rée → "puree" → exception map
    expect(countSyllables("soirée")).toBe(2); // soi-rée → "soiree" → exception map
    expect(countSyllables("entrée")).toBe(2); // en-trée → "entree" → exception map
    expect(countSyllables("matinée")).toBe(3); // mat-i-née → "matinee" → exception map
    expect(countSyllables("négligée")).toBe(3); // neg-li-gée → "negligee" → exception map
  });

  it("counts accented loanwords with various diacritic types correctly", () => {
    // Covers grave (à), circumflex (â/ê/î/ô/û), umlaut (ü), and acute (é/í/ó/ú).
    // All normalise to their ASCII base letters via NFD + combining-mark strip.
    expect(countSyllables("blasé")).toBe(2); // bla-sé → "blase" → exception map
    expect(countSyllables("passé")).toBe(2); // pas-sé → "passe" → exception map
    expect(countSyllables("sauté")).toBe(2); // sau-té → "saute" → exception map
    expect(countSyllables("fiancé")).toBe(3); // fi-an-cé → "fiance" → exception map
    expect(countSyllables("attaché")).toBe(3); // at-ta-ché → "attache" → exception map
    expect(countSyllables("protégé")).toBe(3); // pro-té-gé → "protege" → exception map
    expect(countSyllables("exposé")).toBe(3); // ex-po-sé → "expose" → exception map
  });

  /* ---------------------------------------------------------------- */
  /* Task #955 — full SYLLABLE_EXCEPTIONS collision audit             */
  /* ---------------------------------------------------------------- */
  /*                                                                  */
  /* Audit result: no existing SYLLABLE_EXCEPTIONS entry is a        */
  /* collision pair.  Every French/Spanish loanword in that table    */
  /* has the same syllable count in both its English borrowed form   */
  /* and its original language — the exception only restores a count */
  /* that the heuristic's silent-e rule incorrectly collapsed.       */
  /*                                                                  */
  /* Three new collision pairs were identified as gaps:              */
  /*   • forte  / forté  — music dynamic (1) vs. strong suit (2)    */
  /*   • mate   / maté   — English partner (1) vs. tea drink (2)    */
  /*   • pate   / pâté   — English scalp (1) vs. French spread (2)  */
  /*                                                                  */
  /* In all three cases the heuristic already returns the correct    */
  /* English count (1) for the bare ASCII form; only the accented    */
  /* loanword form needed a new ACCENTED_SYLLABLE_EXCEPTIONS entry.  */

  it("forte / forté collision pair: bare English = 1, accented loanword = 2 (Task #955)", () => {
    // "forte" (Italian musical dynamic, pronounced FORT) — the heuristic's
    // silent-e rule strips "te" → "for" → 'o' = 1.  No exception needed.
    expect(countSyllables("forte")).toBe(1); // English music dynamic: FORT (1 syl)

    // "forté" (Italian/French for strong suit, pronounced for-TAY) — without
    // the ACCENTED_SYLLABLE_EXCEPTIONS entry, step 1 would strip the accent
    // → "forte" → heuristic → 1 (wrong).  Pre-step 0 intercepts it first.
    expect(countSyllables("forté")).toBe(2); // strong suit: for-TAY (2 syl)

    // NFD-encoded form (e + combining acute U+0301) must also resolve correctly.
    expect(countSyllables("forte\u0301")).toBe(2); // NFD "forté" → NFC → ACCENTED_SYLLABLE_EXCEPTIONS
  });

  it("mate / maté collision pair: bare English = 1, accented loanword = 2 (Task #955)", () => {
    // "mate" (English partner/chess term) — heuristic strips "te" → "ma" → 'a' = 1.
    expect(countSyllables("mate")).toBe(1); // English partner: MATE (1 syl)

    // "maté" (South American tea, pronounced ma-TAY) — without the entry,
    // step 1 strips the accent → "mate" → heuristic → 1 (wrong).
    expect(countSyllables("maté")).toBe(2); // South American tea: ma-TAY (2 syl)

    // NFD-encoded form.
    expect(countSyllables("mate\u0301")).toBe(2); // NFD "maté" → NFC → ACCENTED_SYLLABLE_EXCEPTIONS
  });

  it("pate / pâté collision pair: bare English = 1, accented loanword = 2 (Task #955)", () => {
    // "pate" (English: top of the head) — heuristic strips "te" → "pa" → 'a' = 1.
    expect(countSyllables("pate")).toBe(1); // English scalp/head: PATE (1 syl)

    // "pâté" (French meat/fish spread, pronounced pah-TAY) — without the entry,
    // step 1 strips both â and é → "pate" → heuristic → 1 (wrong).
    expect(countSyllables("pâté")).toBe(2); // French spread: pah-TAY (2 syl)

    // NFD-encoded form (a + combining circumflex U+0302, e + combining acute U+0301).
    expect(countSyllables("pa\u0302te\u0301")).toBe(2); // NFD "pâté" → NFC → ACCENTED_SYLLABLE_EXCEPTIONS
  });

  it("Task #955 audit — existing SYLLABLE_EXCEPTIONS entries are not collision pairs", () => {
    // All French loanwords in SYLLABLE_EXCEPTIONS have the same syllable count
    // in English borrowed usage as they do in the original language.  The
    // exception only repairs the count that the heuristic's silent-e rule
    // collapses; the bare ASCII form is not an independent English word with a
    // different count.
    expect(countSyllables("cafe")).toBe(2); // English café always 2 syl — no collision
    expect(countSyllables("cliche")).toBe(2); // English cliché always 2 syl — no collision
    expect(countSyllables("naive")).toBe(2); // English naïve always 2 syl — no collision
    expect(countSyllables("touche")).toBe(2); // English touché always 2 syl — no collision
    expect(countSyllables("blase")).toBe(2); // English blasé always 2 syl — no collision
    expect(countSyllables("passe")).toBe(2); // English passé always 2 syl — no collision
    expect(countSyllables("saute")).toBe(2); // English sauté always 2 syl — no collision
    expect(countSyllables("genre")).toBe(2); // English genre always 2 syl — no collision
    expect(countSyllables("fiance")).toBe(3); // English fiancé always 3 syl — no collision
    expect(countSyllables("attache")).toBe(3); // English attaché always 3 syl — no collision
    expect(countSyllables("protege")).toBe(3); // English protégé always 3 syl — no collision
  });
});

describe("lineSyllables", () => {
  it("returns 0 for empty / whitespace-only strings", () => {
    expect(lineSyllables("")).toBe(0);
    expect(lineSyllables("   ")).toBe(0);
  });

  it("sums per-word counts", () => {
    expect(lineSyllables("hello world")).toBe(3);
  });

  it("handles a single one-syllable word", () => {
    expect(lineSyllables("night")).toBe(1);
  });

  it("sums across corrected words", () => {
    expect(lineSyllables("smile while")).toBe(2);
    expect(lineSyllables("precious gracious")).toBe(4);
    expect(lineSyllables("beautiful music")).toBe(5);
  });
});
