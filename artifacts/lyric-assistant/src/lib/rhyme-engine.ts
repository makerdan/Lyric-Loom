/**
 * RhymeSmith toolkit — client-side rhyme suggestion engine.
 *
 * Architecture overview
 * ---------------------
 * Raw phoneme lookups are performed by the API server (/api/local-rhymes),
 * which holds the full CMU Pronouncing Dictionary 0.7a (~133 000 entries).
 * The phoneme index is never shipped to the browser; only the lightweight
 * scoring and ranking code lives client-side.
 *
 * Six rhyme categories are returned by the server and decorated here:
 *
 *   perfect      — words sharing the same stressed-vowel-onward phoneme tail
 *   slant        — near rhymes: assonance union consonance pool
 *   multisyllabic— perfect rhymes with ≥ 3 syllables
 *   internal     — perfect rhymes found elsewhere in the same lyric line
 *   assonance    — words sharing only the stressed vowel (different consonant)
 *   consonance   — words sharing only the final consonant cluster (different vowel)
 *
 * Pipeline in `RhymeSmithToolkit.getToolkit()`:
 *   1. POST /api/local-rhymes with the target word and line text.
 *      Responses are cached in-memory for CACHE_TTL_MS to avoid redundant
 *      round-trips when the same word is looked up more than once.
 *   2. Split the server result into the six categories above.
 *   3. Multisyllabic = perfect rhymes filtered to ≥ 3 syllables.
 *   4. Decorate every candidate with a SuitabilityScore (syllable match,
 *      genre vocabulary, emotional tone, prosody fit, frequency tier).
 *   5. Rank by total score; cap each category before returning.
 *
 * AI enrichment (AiEnrichmentResult) is handled by a separate server route;
 * the toolkit returns empty rhymingSynonyms / plainSynonyms arrays filled
 * later by the caller.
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
  /**
   * When this suggestion was matched via an alternate pronunciation, a short
   * representative word from the matched phoneme bucket (e.g. "led") so the
   * UI can show "matched as /led/". Absent for primary-pronunciation matches.
   */
  matchedAs?: string;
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
  /**
   * True homophone siblings — distinct words that share the exact same full
   * phoneme sequence as the target (e.g. querying "to" yields ["too", "two"]).
   * Empty array when the target has no known homophones.
   */
  homophones: RhymeSuggestion[];
  /** Synonyms that also rhyme — filled by AI enrichment, empty from toolkit alone. */
  rhymingSynonyms: RhymeSuggestion[];
  /** Plain synonyms with no rhyme constraint — filled by AI enrichment. */
  plainSynonyms: RhymeSuggestion[];
  /**
   * True when the API server was unreachable and the result was served from an
   * expired (stale) cache entry rather than a fresh network response.
   * Absent (or false) in all other cases.
   */
  fromStaleCache?: boolean;
  /**
   * True when the API server returned a non-OK response or was unreachable AND
   * no stale cache entry was available. All rhyme category arrays will be empty.
   * The UI should surface a "temporarily unavailable" notice to the user.
   * Absent (or false) when suggestions were served normally or from stale cache.
   */
  rhymesUnavailable?: boolean;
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
import { stemForRhyme } from "@workspace/rhyme-data/stemmer";
import { inferGenres, getGenresVocab, computeFrequencyFit, type Genre } from "./genre-vocab-index";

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

export function calculateSuitability(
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
  matchedAs?: string,
): RhymeSuggestion {
  return {
    word,
    syllables: countSyllables(word),
    suitability: calculateSuitability(word, targetWord, styleKeywords, genreWords),
    ...(matchedAs ? { matchedAs } : {}),
  };
}

/** Shape of the raw response from /api/local-rhymes — used for the in-memory cache. */
type LocalRhymesApiResult = {
  perfect: string[];
  assonance: string[];
  consonance: string[];
  internal: string[];
  homophones?: string[];
  perfectAlt?: Record<string, string>;
  assonanceAlt?: Record<string, string>;
  consonanceAlt?: Record<string, string>;
};

/** The main rhyme toolkit entry point — instantiate once and reuse. */
export class RhymeSmithToolkit {
  /**
   * Time-to-live (ms) for in-memory /api/local-rhymes response cache entries.
   * Exported so tests can override via vi.spyOn / vi.stubEnv or read the value
   * without duplicating the constant.
   */
  static readonly CACHE_TTL_MS = 60_000;

  /**
   * Number of additional fetch attempts made after an initial failure.
   * Total attempts per lookup = RETRY_COUNT + 1.
   */
  static readonly RETRY_COUNT = 2;

  /**
   * Base delay in milliseconds before the first retry.
   * Subsequent retries use exponential backoff: RETRY_BASE_DELAY_MS × 2^(attempt−1).
   * e.g. 500 ms → 1 000 ms for RETRY_COUNT = 2.
   */
  static readonly RETRY_BASE_DELAY_MS = 500;

  /**
   * Resolves after `ms` milliseconds.
   * @internal Exposed as a static method so tests can spy on it to eliminate
   *   real delays: `vi.spyOn(RhymeSmithToolkit as any, '_sleep').mockResolvedValue(undefined)`.
   */
  static _sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * In-memory cache for /api/local-rhymes API responses, keyed by the
   * normalised target word.  Shared across all toolkit instances within a
   * browser session so a word looked up in one component is immediately
   * available to another without a second round-trip.
   */
  private static _apiCache = new Map<string, { data: LocalRhymesApiResult; expiresAt: number }>();

  /**
   * Evict all expired entries from the in-memory cache.
   * Called automatically after every cache write to prevent unbounded growth.
   */
  private static _pruneApiCache(): void {
    const now = Date.now();
    for (const [key, entry] of RhymeSmithToolkit._apiCache) {
      if (now >= entry.expiresAt) {
        RhymeSmithToolkit._apiCache.delete(key);
      }
    }
  }

  /**
   * Build a full `RhymeToolkitResult` for `targetWord` in the context of
   * `lineText` and the lyric's `styleKeywords`.
   *
   * Raw phoneme lookups (perfect, assonance, consonance, internal rhymes) are
   * fetched from the API server so the 3.18 MB phoneme dictionary is never
   * bundled into the browser.  Responses are cached in memory by word for
   * {@link CACHE_TTL_MS} milliseconds so repeated lookups for the same word
   * return immediately without a network round-trip.
   *
   * Suitability scoring (syllable matching, genre vocabulary, emotional tone)
   * is applied locally after the fetch.
   *
   * Results are capped after ranking:
   *   perfect       → 25 entries
   *   slant         → 14 entries
   *   multisyllabic → 10 entries
   *   internal      → 8 entries
   *   assonance     → 20 entries
   *   consonance    → 16 entries
   */
  async getToolkit(
    lineText: string,
    targetWord: string,
    styleKeywords: string[] = [],
    genreOverride?: Genre[],
  ): Promise<RhymeToolkitResult> {
    const cleanTarget = targetWord.toLowerCase().replace(/[^a-z']/g, "");

    const empty: RhymeToolkitResult = {
      targetWord: cleanTarget,
      targetSyllables: countSyllables(cleanTarget),
      perfect: [],
      slant: [],
      multisyllabic: [],
      internal: [],
      assonance: [],
      consonance: [],
      homophones: [],
      rhymingSynonyms: [],
      plainSynonyms: [],
    };

    let apiResult: LocalRhymesApiResult;
    let fromStaleCache = false;
    const cached = RhymeSmithToolkit._apiCache.get(cleanTarget);
    if (cached && Date.now() < cached.expiresAt) {
      apiResult = cached.data;
    } else {
      /* ── Fetch with exponential-backoff retries ─────────────────────── */
      let fetchedResult: LocalRhymesApiResult | undefined;
      let lastFailStatus: number | undefined;
      let lastFailErr: unknown;

      for (let attempt = 0; attempt <= RhymeSmithToolkit.RETRY_COUNT; attempt++) {
        if (attempt > 0) {
          await RhymeSmithToolkit._sleep(
            RhymeSmithToolkit.RETRY_BASE_DELAY_MS * 2 ** (attempt - 1),
          );
        }
        try {
          const resp = await fetch("/api/local-rhymes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ word: cleanTarget, lineText }),
          });
          if (resp.ok) {
            fetchedResult = (await resp.json()) as LocalRhymesApiResult;
            break;
          }
          lastFailStatus = resp.status;
          lastFailErr = undefined;
        } catch (err) {
          lastFailErr = err;
          lastFailStatus = undefined;
        }
      }

      /* ── Outcome: success / stale-cache fallback / empty fallback ────── */
      if (fetchedResult !== undefined) {
        apiResult = fetchedResult;
        RhymeSmithToolkit._apiCache.set(cleanTarget, {
          data: fetchedResult,
          expiresAt: Date.now() + RhymeSmithToolkit.CACHE_TTL_MS,
        });
        RhymeSmithToolkit._pruneApiCache();
      } else if (cached) {
        if (lastFailStatus !== undefined) {
          // eslint-disable-next-line no-console
          console.warn(
            `[rhyme-engine] /api/local-rhymes returned ${lastFailStatus} for "${cleanTarget}" — serving stale cache`,
          );
        } else {
          // eslint-disable-next-line no-console
          console.warn(
            `[rhyme-engine] /api/local-rhymes unreachable for "${cleanTarget}" — serving stale cache`,
            lastFailErr,
          );
        }
        apiResult = cached.data;
        fromStaleCache = true;
      } else {
        if (lastFailStatus !== undefined) {
          // eslint-disable-next-line no-console
          console.warn(
            `[rhyme-engine] /api/local-rhymes returned ${lastFailStatus} for "${cleanTarget}" — falling back to empty suggestions`,
          );
        } else {
          // eslint-disable-next-line no-console
          console.warn(
            `[rhyme-engine] /api/local-rhymes unreachable for "${cleanTarget}" — falling back to empty suggestions`,
            lastFailErr,
          );
        }
        return { ...empty, rhymesUnavailable: true };
      }
    }

    // ── Perfect rhymes ────────────────────────────────────────────────
    const allPerfectWords = (apiResult.perfect ?? []).filter((w) => w !== cleanTarget);
    const perfectSet = new Set(allPerfectWords);

    // ── Multisyllabic: 3+ syllable subset of the perfect pool ─────────
    const multisyllabicWords = allPerfectWords.filter((w) => countSyllables(w) >= 3);
    const multisyllabicSet = new Set(multisyllabicWords);
    const perfectWords = allPerfectWords.filter((w) => !multisyllabicSet.has(w));

    // ── Assonance & consonance ─────────────────────────────────────────
    const assonanceWords = (apiResult.assonance ?? []).filter(
      (w) => w !== cleanTarget && !perfectSet.has(w),
    );
    const consonanceWords = (apiResult.consonance ?? []).filter(
      (w) => w !== cleanTarget && !perfectSet.has(w),
    );

    // ── Slant = assonance ∪ consonance ────────────────────────────────
    const slantSet = new Set([...assonanceWords, ...consonanceWords]);
    const slantWords = [...slantSet];

    // ── Internal rhymes ────────────────────────────────────────────────
    const internalWords = (apiResult.internal ?? []).filter(
      (w) => !perfectSet.has(w) && !slantSet.has(w),
    );

    // ── Genre vocabulary for thematic boost (multi-genre support) ─────
    const genres =
      genreOverride && genreOverride.length > 0 ? genreOverride : inferGenres(styleKeywords);
    const genreWords = getGenresVocab(genres);

    // ── Cross-category deduplication ───────────────────────────────────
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

    const dedupedAssonance = assonanceWords;
    const dedupedConsonance = consonanceWords;

    const pAlt = apiResult.perfectAlt ?? {};
    const aAlt = apiResult.assonanceAlt ?? {};
    const cAlt = apiResult.consonanceAlt ?? {};
    const slantAlt = { ...aAlt, ...cAlt };

    // ── Homophones ─────────────────────────────────────────────────────────
    const homophoneWords = (apiResult.homophones ?? []).filter((w) => w !== cleanTarget);

    const dec = (w: string, altMap?: Record<string, string>) =>
      decorate(w, cleanTarget, styleKeywords, genreWords, altMap?.[w]);
    const rank = (arr: string[], altMap?: Record<string, string>) =>
      arr.map((w) => dec(w, altMap)).sort((a, b) => b.suitability.total - a.suitability.total);

    return {
      targetWord: cleanTarget,
      targetSyllables: countSyllables(cleanTarget),
      perfect: rank(dedupedPerfect, pAlt).slice(0, 25),
      slant: rank(dedupedSlant, slantAlt).slice(0, 14),
      multisyllabic: rank(dedupedMultisyllabic, pAlt).slice(0, 10),
      internal: rank(dedupedInternal).slice(0, 8),
      assonance: rank(dedupedAssonance, aAlt).slice(0, 20),
      consonance: rank(dedupedConsonance, cAlt).slice(0, 16),
      homophones: rank(homophoneWords),
      rhymingSynonyms: [],
      plainSynonyms: [],
      ...(fromStaleCache ? { fromStaleCache: true } : {}),
    };
  }
}

// ── Rhyme-scheme preservation ─────────────────────────────────────────────────

// Re-exported from the thin phoneme-utils module so that callers in rhyme-engine
// consumers (tests, server routes) continue to resolve via this path.
// Main-thread components (Lyric Coach, Variant Forge) import directly from
// "@/lib/rhyme-phoneme-utils" to avoid pulling in the heavy scoring pipeline.
export { computeRhymeSchemePreservation, detectRhymeScheme } from "./rhyme-phoneme-utils";

export { countSyllables, stemForRhyme };
export {
  type Genre,
  inferGenre,
  inferGenres,
  getGenreVocab,
  getGenresVocab,
  isGenreWord,
  computeFrequencyFit,
  getFrequencyTier,
} from "./genre-vocab-index";
