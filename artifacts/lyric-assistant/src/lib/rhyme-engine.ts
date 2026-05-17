/**
 * RhymeSmith toolkit — pure client-side rhyme suggestion engine.
 *
 * Architecture overview
 * ---------------------
 * All rhyme data comes from @workspace/rhyme-data, a phoneme index built from
 * the full CMU Pronouncing Dictionary 0.7a (~123 000 entries).  The spelling-
 * heuristic fallback (RHYME_DICT / SLANT_MAP / getEndSoundGroup) has been
 * removed; every English word is resolved via phoneme lookup.
 *
 * Six rhyme categories are computed:
 *
 *   perfect      — words sharing the same stressed-vowel-onward phoneme tail
 *   slant        — near rhymes: assonance union consonance pool
 *   multisyllabic— perfect rhymes with ≥ 3 syllables
 *   internal     — perfect rhymes found elsewhere in the same lyric line
 *   assonance    — words sharing only the stressed vowel (different consonant)
 *   consonance   — words sharing only the final consonant cluster (different vowel)
 *
 * Lookup pipeline in `RhymeSmithToolkit.getToolkit()`:
 *   1. Grammatically stem the target word (e.g. "fighting" → base "fight",
 *      suffix "ing") via the phoneme module's stemmer.
 *   2. Look up perfect rhymes phonemically; -ing suffix words surface first.
 *   3. Populate assonance and consonance from the phoneme module.
 *   4. Slant = assonance ∪ consonance (broad near-rhyme category).
 *   5. Multisyllabic = perfect rhymes filtered to ≥ 3 syllables.
 *   6. Find internal rhymes from other words in the same line.
 *   7. Decorate every candidate with a SuitabilityScore.
 *
 * AI enrichment (AiEnrichmentResult) is handled by the server route; the
 * toolkit returns empty rhymingSynonyms / plainSynonyms arrays filled later.
 *
 * No network requests are made here — every suggestion is derived from the
 * bundled dictionary, so the toolkit responds synchronously and offline.
 */

export interface SuitabilityScore {
  /** 0–3: how closely the suggestion's syllable count matches the target word. */
  syllableMatch: number;
  /** 0–3: whether any style keyword appears verbatim in the suggestion. */
  thematicFit: number;
  /** 1–3: whether the word appears in an emotional tone cluster matching the style text. */
  emotionalTone: number;
  /**
   * 0–2: whether the word's syllable count exactly matches the target word's slot.
   * 2 = exact match, 1 = ±1 syllable, 0 = further off.
   * Powers the "fits meter" badge in the RhymeSmith UI.
   */
  prosodyFit?: number;
  /**
   * 0–2: how well the word's frequency tier aligns with the style signal.
   * When "sophisticated vocabulary" is requested, common words score 0 and
   * evocative / rarer words score 2. Neutral when no style signal is present.
   */
  frequencyFit?: number;
  /** Sum of all present sub-scores; higher is more suitable. */
  total: number;
}

export interface RhymeSuggestion {
  word: string;
  syllables: number;
  suitability: SuitabilityScore;
  /** Optional example line injected by AI enrichment; absent from toolkit-only results. */
  sampleLine?: string;
}

export interface RhymeToolkitResult {
  /** The normalised (lowercase, letters only) form of the input word. */
  targetWord: string;
  targetSyllables: number;
  /** Words that share the same phonetic group (perfect end-rhymes). */
  perfect: RhymeSuggestion[];
  /** Words from adjacent phonetic groups (near / slant rhymes). */
  slant: RhymeSuggestion[];
  /** Words of 3+ syllables that share the same ending sound. */
  multisyllabic: RhymeSuggestion[];
  /** Words from elsewhere in the line that rhyme with the target (internal rhyme). */
  internal: RhymeSuggestion[];
  /** Words sharing the same stressed vowel but different consonants (assonance). */
  assonance: RhymeSuggestion[];
  /** Words sharing the same final consonant cluster but different vowel (consonance). */
  consonance: RhymeSuggestion[];
  /** Synonyms that also rhyme — filled by AI enrichment, empty from toolkit alone. */
  rhymingSynonyms: RhymeSuggestion[];
  /** Plain synonyms with no rhyme constraint — filled by AI enrichment. */
  plainSynonyms: RhymeSuggestion[];
}

/** Shape of the AI enrichment payload returned by the server route. */
export interface AiEnrichmentResult {
  enrichedSuggestions: {
    perfect?: Partial<RhymeSuggestion>[];
    slant?: Partial<RhymeSuggestion>[];
    multisyllabic?: Partial<RhymeSuggestion>[];
    internal?: Partial<RhymeSuggestion>[];
    assonance?: Partial<RhymeSuggestion>[];
    consonance?: Partial<RhymeSuggestion>[];
    rhymingSynonyms: RhymeSuggestion[];
    plainSynonyms: RhymeSuggestion[];
  };
  /** AI-generated example lines keyed by suggestion word. */
  sampleLines: Record<string, string>;
}

import { countSyllables } from "@workspace/syllables";
import {
  getPerfectRhymes,
  getAssonanceRhymes,
  getConsonanceRhymes,
  getPhonemeKey,
  stemForRhyme,
} from "@workspace/rhyme-data";
import { inferGenre, getGenreVocab, computeFrequencyFit } from "./genre-vocab-index";

const EMOTIONAL_MAP: Record<string, string[]> = {
  dark: [
    "shadow",
    "void",
    "ashes",
    "grave",
    "hollow",
    "cold",
    "dark",
    "death",
    "ghost",
    "silence",
    "fade",
    "empty",
    "alone",
    "lost",
    "broken",
  ],
  hopeful: [
    "rise",
    "bloom",
    "glow",
    "renew",
    "light",
    "dream",
    "soar",
    "shine",
    "begin",
    "reach",
    "climb",
    "spark",
    "dawn",
    "believe",
    "forward",
  ],
  melancholy: [
    "fade",
    "rain",
    "lonely",
    "echo",
    "tears",
    "sorrow",
    "gray",
    "weep",
    "ache",
    "drift",
    "pale",
    "mist",
    "wilt",
    "longing",
    "whisper",
  ],
  fierce: [
    "fire",
    "burn",
    "fight",
    "storm",
    "rage",
    "thunder",
    "crash",
    "break",
    "shatter",
    "blaze",
    "strike",
    "bold",
    "raw",
    "fierce",
    "defy",
  ],
  tender: [
    "soft",
    "warm",
    "hold",
    "gentle",
    "still",
    "safe",
    "home",
    "near",
    "dear",
    "peace",
    "quiet",
    "breathe",
    "rest",
    "calm",
    "sweet",
  ],
  longing: [
    "miss",
    "wait",
    "away",
    "far",
    "gone",
    "memory",
    "remember",
    "yesterday",
    "return",
    "time",
    "never",
    "again",
    "remain",
    "before",
  ],
};

function toneScore(word: string, styleText: string): number {
  const lw = word.toLowerCase();
  for (const [, words] of Object.entries(EMOTIONAL_MAP)) {
    if (words.includes(lw)) {
      const tonePatterns = /dark|sad|melanch|hope|fierce|tender|longing|love/;
      return tonePatterns.test(styleText) ? 3 : 2;
    }
  }
  return 1;
}

function calculateSuitability(
  suggestion: string,
  targetWord: string,
  styleKeywords: string[],
  genreWords?: ReadonlySet<string>,
): SuitabilityScore {
  const sylDiff = Math.abs(countSyllables(suggestion) - countSyllables(targetWord));
  const syllableMatch = sylDiff === 0 ? 3 : sylDiff === 1 ? 2 : sylDiff === 2 ? 1 : 0;
  const prosodyFit = sylDiff === 0 ? 2 : sylDiff === 1 ? 1 : 0;
  const styleText = styleKeywords.join(" ").toLowerCase();
  const lw = suggestion.toLowerCase();
  let thematicFit = styleText && styleText.split(/\s+/).some((kw) => lw.includes(kw)) ? 3 : 1;
  if (genreWords?.has(lw)) {
    thematicFit = Math.min(3, thematicFit + 1);
  }
  const emotionalTone = toneScore(suggestion, styleText);
  const frequencyFit = computeFrequencyFit(suggestion, styleText);
  return {
    syllableMatch,
    thematicFit,
    emotionalTone,
    prosodyFit,
    frequencyFit,
    total: syllableMatch + thematicFit + emotionalTone + prosodyFit + frequencyFit,
  };
}

function decorate(
  word: string,
  targetWord: string,
  styleKeywords: string[],
  genreWords?: ReadonlySet<string>,
): RhymeSuggestion {
  return {
    word,
    syllables: countSyllables(word),
    suitability: calculateSuitability(word, targetWord, styleKeywords, genreWords),
  };
}

function getInternalRhymes(lineText: string, targetWord: string): string[] {
  const out: string[] = [];
  const words = (lineText.match(/[a-zA-Z']+/g) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => w !== targetWord.toLowerCase() && w.length > 2);
  words.forEach((w) => {
    getPerfectRhymes(w)
      .slice(0, 3)
      .forEach((r) => {
        if (!out.includes(r) && r !== targetWord.toLowerCase()) out.push(r);
      });
  });
  return out;
}

/** The main rhyme toolkit entry point — instantiate once and reuse. */
export class RhymeSmithToolkit {
  /**
   * Build a full `RhymeToolkitResult` for `targetWord` in the context of
   * `lineText` and the lyric's `styleKeywords`.
   *
   * The phoneme-based module is used as the primary source for perfect rhymes,
   * with grammatical stemming so "fighting" surfaces -ing rhymes first.
   * Assonance and consonance are new phoneme-derived categories.
   *
   * Every bucket is decorated with SuitabilityScore, then sorted by
   * `suitability.total` descending so the most genre-relevant, metrically
   * fitting, and appropriately-rare words surface first.
   *
   * Results are capped after ranking:
   *   perfect       → 25 entries
   *   slant         → 14 entries
   *   multisyllabic → 10 entries
   *   internal      → 8 entries
   *   assonance     → 20 entries
   *   consonance    → 16 entries
   */
  getToolkit(
    lineText: string,
    targetWord: string,
    styleKeywords: string[] = [],
  ): RhymeToolkitResult {
    const cleanTarget = targetWord.toLowerCase().replace(/[^a-z']/g, "");

    // ── Perfect rhymes (phoneme-based, no spelling fallback) ───────────
    // getPerfectRhymes handles grammatical stemming internally so that
    // "fighting" surfaces -ing rhymes first, then base-form rhymes.
    const allPerfectWords = getPerfectRhymes(cleanTarget).filter((w) => w !== cleanTarget);
    // perfectSet covers ALL perfect rhymes (short + long) so assonance /
    // consonance lookups correctly exclude them regardless of syllable count.
    const perfectSet = new Set(allPerfectWords);

    // ── Multisyllabic: 3+ syllable subset of the perfect pool ──────────
    // Split at the source so the two buckets are cleanly disjoint —
    // multisyllabic words are removed from the short-rhyme perfect list.
    const multisyllabicWords = allPerfectWords.filter((w) => countSyllables(w) >= 3);
    const multisyllabicSet = new Set(multisyllabicWords);
    const perfectWords = allPerfectWords.filter((w) => !multisyllabicSet.has(w));

    // ── Assonance & consonance (phoneme module) ────────────────────────
    const assonanceWords = getAssonanceRhymes(cleanTarget).filter(
      (w) => w !== cleanTarget && !perfectSet.has(w),
    );
    const consonanceWords = getConsonanceRhymes(cleanTarget).filter(
      (w) => w !== cleanTarget && !perfectSet.has(w),
    );

    // ── Slant = near-rhyme pool: assonance ∪ consonance ───────────────
    // Words that share either the stressed vowel (assonance) or the final
    // consonant cluster (consonance) with the target qualify as slant /
    // near rhymes.  The assonance and consonance buckets are populated
    // independently so they remain non-empty as labelled sub-categories.
    const slantSet = new Set([...assonanceWords, ...consonanceWords]);
    const slantWords = [...slantSet];

    // ── Internal rhymes ────────────────────────────────────────────────
    const internalWords = getInternalRhymes(lineText, cleanTarget).filter(
      (w) => !perfectSet.has(w) && !slantSet.has(w),
    );

    // ── Genre vocabulary for thematic boost ───────────────────────────
    const genre = inferGenre(styleKeywords);
    const genreWords = getGenreVocab(genre);

    // ── Cross-category deduplication ───────────────────────────────────
    // Priority: Perfect > Multisyllabic > Slant > Internal.
    // Assonance and consonance are not deduped against slant so they
    // remain useful as labelled sub-views of the near-rhyme pool.
    const seen = new Set<string>();
    function dedup(words: string[]): string[] {
      const kept = words.filter((w) => !seen.has(w));
      kept.forEach((w) => seen.add(w));
      return kept;
    }
    const dedupedPerfect = dedup(perfectWords);
    const dedupedMultisyllabic = dedup(multisyllabicWords);
    const dedupedSlant = dedup(slantWords);
    const dedupedInternal = dedup(internalWords);

    // Assonance and consonance: only exclude words already in perfectSet
    // (they may overlap with slant — that is intentional).
    const dedupedAssonance = assonanceWords;
    const dedupedConsonance = consonanceWords;

    const dec = (w: string) => decorate(w, cleanTarget, styleKeywords, genreWords);

    // Sort each bucket by suitability total descending so genre-relevant,
    // metrically fitting, and appropriately-rare words surface first.
    const rank = (arr: string[]) =>
      arr.map(dec).sort((a, b) => b.suitability.total - a.suitability.total);

    return {
      targetWord: cleanTarget,
      targetSyllables: countSyllables(cleanTarget),
      perfect: rank(dedupedPerfect).slice(0, 25),
      slant: rank(dedupedSlant).slice(0, 14),
      multisyllabic: rank(dedupedMultisyllabic).slice(0, 10),
      internal: rank(dedupedInternal).slice(0, 8),
      assonance: rank(dedupedAssonance).slice(0, 20),
      consonance: rank(dedupedConsonance).slice(0, 16),
      rhymingSynonyms: [],
      plainSynonyms: [],
    };
  }
}

// ── Rhyme-scheme preservation ─────────────────────────────────────────────────

// Re-exported from the thin phoneme-utils module so that callers in rhyme-engine
// consumers (tests, server routes) continue to resolve via this path.
// Main-thread components (Lyric Coach, Variant Forge) import directly from
// "@/lib/rhyme-phoneme-utils" to avoid pulling in the heavy scoring pipeline.
export { computeRhymeSchemePreservation, detectRhymeScheme } from "./rhyme-phoneme-utils";

export { countSyllables, getPhonemeKey, stemForRhyme };
export {
  inferGenre,
  getGenreVocab,
  isGenreWord,
  computeFrequencyFit,
  getFrequencyTier,
} from "./genre-vocab-index";
