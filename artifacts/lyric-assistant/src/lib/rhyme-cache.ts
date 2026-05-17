/**
 * localStorage cache for RhymeSmith AI enrichment results.
 *
 * Key format : rc:{wordHash}:{styleHash}
 *   wordHash  — djb2 hash of the **stemmed base word** (e.g. "fighting" →
 *               "fight") so inflected forms share the same cache slot.
 *   styleHash — djb2 hash of sorted style keywords joined by comma
 *               (empty string when no style keywords are present)
 *
 * Max entries: 150 (LRU by savedAt — oldest pruned on write).
 */

import { stemForRhyme } from "@workspace/rhyme-data/stemmer";

/** Shape of the AI enrichment payload returned by /api/rhymesmith. */
interface AiOverrideItem {
  word: string;
  syllableMatch: number;
  thematicFit: number;
  emotionalTone: number;
  /**
   * When the suggestion was matched via an alternate pronunciation, the short
   * representative word from that bucket (e.g. "led").  Mirrors the same
   * field on RhymeSuggestion so the UI can show the /word/ badge.
   */
  matchedAs?: string;
}

export interface RhymeCachePayload {
  enrichedSuggestions: {
    perfect?: AiOverrideItem[];
    slant?: AiOverrideItem[];
    multisyllabic?: AiOverrideItem[];
    internal?: AiOverrideItem[];
    assonance?: AiOverrideItem[];
    consonance?: AiOverrideItem[];
    rhymingSynonyms?: AiOverrideItem[];
    plainSynonyms?: AiOverrideItem[];
  };
  sampleLines: Record<string, string>;
}

export interface CachedRhymeResult {
  payload: RhymeCachePayload;
  savedAt: number;
}

/** Sentinel returned by loadRhymeCache on a cache miss (distinguishable from empty result). */
export const RHYME_CACHE_MISS: unique symbol = Symbol("RHYME_CACHE_MISS");

const CACHE_PREFIX = "rc:";
const MAX_ENTRIES = 150;

function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i);
    h = h >>> 0;
  }
  return h.toString(36);
}

function wordHash(word: string): string {
  // Use the stemmed base form so inflections share the same cache slot
  // (e.g. "fighting", "fights", "fight" all → base "fight").
  const { base } = stemForRhyme(word);
  return hashString(base || word.toLowerCase().replace(/[^a-z']/g, ""));
}

function styleHash(styleKeywords: string[]): string {
  if (styleKeywords.length === 0) return "";
  return hashString([...styleKeywords].sort().join(",").toLowerCase());
}

function compositeKey(word: string, styleKeywords: string[]): string {
  const wh = wordHash(word);
  const sh = styleHash(styleKeywords);
  return sh ? `${wh}:${sh}` : wh;
}

function storageKey(word: string, styleKeywords: string[]): string {
  return `${CACHE_PREFIX}${compositeKey(word, styleKeywords)}`;
}

export function loadRhymeCache(
  word: string,
  styleKeywords: string[],
): CachedRhymeResult | typeof RHYME_CACHE_MISS {
  try {
    const raw = localStorage.getItem(storageKey(word, styleKeywords));
    if (!raw) return RHYME_CACHE_MISS;
    return JSON.parse(raw) as CachedRhymeResult;
  } catch {
    return RHYME_CACHE_MISS;
  }
}

export function saveRhymeCache(
  word: string,
  styleKeywords: string[],
  payload: RhymeCachePayload,
): void {
  try {
    const entry: CachedRhymeResult = { payload, savedAt: Date.now() };
    localStorage.setItem(storageKey(word, styleKeywords), JSON.stringify(entry));
    pruneRhymeCache();
  } catch {
    // Storage quota exceeded or unavailable — silently skip
  }
}

export function pruneRhymeCache(): void {
  try {
    const keys: Array<{ key: string; savedAt: number }> = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        try {
          const parsed = JSON.parse(localStorage.getItem(k) ?? "{}") as {
            savedAt?: number;
          };
          keys.push({ key: k, savedAt: parsed.savedAt ?? 0 });
        } catch {
          // Skip malformed entries
        }
      }
    }
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => a.savedAt - b.savedAt);
      const toRemove = keys.slice(0, keys.length - MAX_ENTRIES);
      for (const { key } of toRemove) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Silently skip pruning failures
  }
}
