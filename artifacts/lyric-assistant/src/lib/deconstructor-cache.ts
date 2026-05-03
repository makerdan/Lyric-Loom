import type { FiveDResult } from "./deconstructor";
import { normalizeLyricsForHash, legacyNormalizeLyricsForHash } from "./normalize-lyrics";

export interface CachedAIEnrichment {
  literalMeaning?: string;
  metaphorEngine?: { deviceType: string; explanation: string };
  literaryDevices?: string[];
  emotionalContribution?: { mood: string; intensity: number; role: string };
  cohesion?: { score: number; summary: string };
}

export interface CachedAnalysis {
  heuristic: FiveDResult;
  ai: CachedAIEnrichment;
  savedAt: number;
  /** Line text at the time of analysis — used to detect staleness after edits. */
  quote?: string;
}

const CACHE_PREFIX = "dc:";
const MAX_ENTRIES = 200;

function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i);
    h = h >>> 0;
  }
  return h.toString(36);
}

export function makeLyricsHash(lyrics: string): string {
  return hashString(normalizeLyricsForHash(lyrics));
}

/**
 * Pre-normalization hash, used purely for backwards-compat cache lookup so
 * we can transparently re-key entries written before normalization changed.
 */
function makeLegacyLyricsHash(lyrics: string): string {
  return hashString(legacyNormalizeLyricsForHash(lyrics));
}

function cacheKey(lyricsHash: string, lineId: string): string {
  return `${CACHE_PREFIX}${lyricsHash}:${lineId}`;
}

export function loadCachedAnalysis(lyricsHash: string, lineId: string): CachedAnalysis | null {
  try {
    const raw = localStorage.getItem(cacheKey(lyricsHash, lineId));
    if (raw) return JSON.parse(raw) as CachedAnalysis;
    return null;
  } catch {
    return null;
  }
}

/**
 * Backwards-compat lookup: tries the new normalized hash first, then the
 * pre-normalization hash. On a legacy hit, the entry is re-keyed under the
 * new hash so subsequent reads short-circuit.
 *
 * Callers that already know the current hash should pass `lyrics` so the
 * helper can compute the legacy hash without redoing it themselves.
 */
export function loadCachedAnalysisWithLegacy(
  lyrics: string,
  currentHash: string,
  lineId: string,
): CachedAnalysis | null {
  const direct = loadCachedAnalysis(currentHash, lineId);
  if (direct) return direct;
  try {
    const legacyHash = makeLegacyLyricsHash(lyrics);
    if (legacyHash === currentHash) return null;
    const legacyRaw = localStorage.getItem(cacheKey(legacyHash, lineId));
    if (!legacyRaw) return null;
    const parsed = JSON.parse(legacyRaw) as CachedAnalysis;
    // Re-key under the new hash and drop the stale legacy entry so we
    // don't keep paying the scan on every line.
    try {
      localStorage.setItem(cacheKey(currentHash, lineId), legacyRaw);
      localStorage.removeItem(cacheKey(legacyHash, lineId));
    } catch {
      /* storage full / unavailable — original entry remains under legacy */
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Scans all cached entries to find one matching the given lineId, regardless of
 * which lyricsHash it was stored under. Used for stale-analysis detection when
 * lyrics are edited and the hash changes.
 */
export function findAnalysisAcrossHashes(
  lineId: string,
  currentLyricsHash: string,
): { analysis: CachedAnalysis; lyricsHash: string } | null {
  try {
    const suffix = `:${lineId}`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(CACHE_PREFIX) || !k.endsWith(suffix)) continue;
      const parts = k.split(":");
      // key structure: "dc:{hash}:{lineId}" → parts = ["dc", hash, lineId]
      // lineId itself has no colons so parts.length === 3
      if (parts.length !== 3) continue;
      const storedHash = parts[1];
      if (storedHash === currentLyricsHash) continue; // skip current hash — already checked
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      return { analysis: JSON.parse(raw) as CachedAnalysis, lyricsHash: storedHash };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearCacheForLyrics(lyricsHash: string): number {
  try {
    const prefix = `${CACHE_PREFIX}${lyricsHash}:`;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
    return keys.length;
  } catch {
    return 0;
  }
}

export function saveCachedAnalysis(
  lyricsHash: string,
  lineId: string,
  analysis: CachedAnalysis,
): void {
  try {
    const key = cacheKey(lyricsHash, lineId);
    localStorage.setItem(key, JSON.stringify(analysis));
    pruneCache();
  } catch {
    // Storage quota exceeded or unavailable — silently skip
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
