import type { EvolveSuggestion } from "@/components/evolve-panel";
import { normalizeLyricsForHash, legacyNormalizeLyricsForHash } from "./normalize-lyrics";

export interface CachedEvolveResult {
  suggestions: EvolveSuggestion[];
  savedAt: number;
}

const CACHE_PREFIX = "ev:";
const MAX_ENTRIES = 50;

function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i);
    h = h >>> 0;
  }
  return h.toString(36);
}

export function hashLyrics(lyrics: string): string {
  return hashString(normalizeLyricsForHash(lyrics));
}

/**
 * Pre-normalization hash, used purely for backwards-compat cache lookup so
 * existing cached suggestions aren't invalidated on first deploy.
 */
function legacyHashLyrics(lyrics: string): string {
  return hashString(legacyNormalizeLyricsForHash(lyrics));
}

function cacheKey(lyricsHash: string): string {
  return `${CACHE_PREFIX}${lyricsHash}`;
}

export function loadEvolveCache(lyricsHash: string): CachedEvolveResult | null {
  try {
    const raw = localStorage.getItem(cacheKey(lyricsHash));
    if (!raw) return null;
    return JSON.parse(raw) as CachedEvolveResult;
  } catch {
    return null;
  }
}

/**
 * Backwards-compat lookup. Tries the current hash first, then the legacy
 * (pre-normalization) hash, transparently re-keying any hit under the new
 * hash so future reads are O(1).
 */
export function loadEvolveCacheWithLegacy(
  lyrics: string,
  currentHash: string,
): CachedEvolveResult | null {
  const direct = loadEvolveCache(currentHash);
  if (direct) return direct;
  try {
    const legacyHash = legacyHashLyrics(lyrics);
    if (legacyHash === currentHash) return null;
    const legacyRaw = localStorage.getItem(cacheKey(legacyHash));
    if (!legacyRaw) return null;
    const parsed = JSON.parse(legacyRaw) as CachedEvolveResult;
    try {
      localStorage.setItem(cacheKey(currentHash), legacyRaw);
      localStorage.removeItem(cacheKey(legacyHash));
    } catch {
      /* keep legacy entry on storage failure */
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveEvolveCache(lyricsHash: string, suggestions: EvolveSuggestion[]): void {
  try {
    const entry: CachedEvolveResult = { suggestions, savedAt: Date.now() };
    localStorage.setItem(cacheKey(lyricsHash), JSON.stringify(entry));
    pruneCache();
  } catch {
    // Storage quota exceeded or unavailable — silently skip
  }
}

export function clearEvolveCache(lyricsHash: string): void {
  try {
    localStorage.removeItem(cacheKey(lyricsHash));
  } catch {
    // Silently skip
  }
}

function pruneCache(): void {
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
