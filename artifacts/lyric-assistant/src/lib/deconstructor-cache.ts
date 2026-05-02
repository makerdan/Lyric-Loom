import type { FiveDResult } from "./deconstructor";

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
  return hashString(lyrics.trim().toLowerCase());
}

function cacheKey(lyricsHash: string, lineId: string): string {
  return `${CACHE_PREFIX}${lyricsHash}:${lineId}`;
}

export function loadCachedAnalysis(lyricsHash: string, lineId: string): CachedAnalysis | null {
  try {
    const raw = localStorage.getItem(cacheKey(lyricsHash, lineId));
    if (!raw) return null;
    return JSON.parse(raw) as CachedAnalysis;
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
