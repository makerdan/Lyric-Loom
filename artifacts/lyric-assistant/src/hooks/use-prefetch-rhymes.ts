/**
 * usePrefetchRhymes — background pre-warm for the RhymeSmith in-memory cache.
 *
 * When lyrics are loaded into the editor, this hook quietly fetches phoneme
 * data for the top N most-frequent content words in the background.  Because
 * RhymeSmithToolkit._apiCache is a static, shared map, those responses are
 * immediately available to any subsequent getToolkit() call — meaning the
 * first double-click on a pre-warmed word returns results with zero network
 * latency.
 *
 * Behaviour:
 *   - Debounces 500 ms after the last `lyrics` change before starting.
 *   - Fetches at most MAX_PREFETCH_WORDS words, one every THROTTLE_MS ms.
 *   - If `lyrics` changes while pre-warming, all pending timers are cancelled
 *     and a fresh pre-warm cycle starts (after the next debounce).
 *   - Stop words and very short words (< 3 chars) are excluded.
 *   - Uses a plain RhymeSmithToolkit instance on the main thread (not the
 *     Web Worker) so the result lands in the shared static _apiCache.
 */

import { useEffect } from "react";
import { RhymeSmithToolkit } from "@/lib/rhyme-engine";

/** Words too common to be worth pre-warming. */
const STOP_WORDS = new Set([
  "the",
  "and",
  "but",
  "for",
  "are",
  "was",
  "its",
  "with",
  "this",
  "that",
  "from",
  "they",
  "been",
  "have",
  "had",
  "has",
  "not",
  "will",
  "all",
  "can",
  "her",
  "she",
  "his",
  "him",
  "who",
  "you",
  "your",
  "our",
  "their",
  "them",
  "what",
  "when",
  "where",
  "how",
  "just",
  "like",
  "out",
  "into",
  "some",
  "than",
  "then",
  "more",
  "also",
  "would",
  "could",
  "should",
  "about",
  "after",
  "there",
  "here",
  "were",
  "each",
  "which",
  "these",
  "those",
  "one",
  "two",
  "may",
  "now",
  "any",
  "see",
  "did",
  "let",
  "way",
  "even",
  "back",
  "still",
  "only",
  "being",
  "too",
]);

/** Maximum number of words to pre-fetch per lyrics snapshot. */
export const MAX_PREFETCH_WORDS = 20;

/** Delay (ms) between successive pre-fetch calls. */
export const PREFETCH_THROTTLE_MS = 200;

/** Idle time (ms) after last lyrics change before pre-warming starts. */
export const PREFETCH_DEBOUNCE_MS = 500;

/**
 * Extract the top `max` unique content words from `lyrics`, ordered by
 * descending frequency.  Words shorter than 3 characters or matching a stop
 * word are excluded.
 *
 * Exported so tests can verify the extraction logic independently.
 */
export function extractTopWords(lyrics: string, max: number): string[] {
  const freq = new Map<string, number>();
  const matches = lyrics.match(/[a-zA-Z']{3,}/g) ?? [];
  for (const raw of matches) {
    const w = raw.toLowerCase().replace(/[^a-z']/g, "");
    if (w.length < 3 || STOP_WORDS.has(w)) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([w]) => w);
}

/**
 * Pre-warms the RhymeSmithToolkit in-memory cache for the most common content
 * words in `lyrics`.
 *
 * @param lyrics - Current editor content.  Pass an empty string to disable.
 */
export function usePrefetchRhymes(lyrics: string): void {
  useEffect(() => {
    if (!lyrics.trim()) return;

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    /** Schedule getToolkit() calls one by one, separated by THROTTLE_MS. */
    function scheduleNext(toolkit: RhymeSmithToolkit, words: string[], index: number): void {
      if (cancelled || index >= words.length) return;
      const delay = index === 0 ? 0 : PREFETCH_THROTTLE_MS;
      const t = setTimeout(() => {
        if (!cancelled) {
          // Fire-and-forget — we only care about the side-effect on the cache.
          void toolkit.getToolkit("", words[index]!, []);
        }
        scheduleNext(toolkit, words, index + 1);
      }, delay);
      timers.push(t);
    }

    const debounceTimer = setTimeout(() => {
      if (cancelled) return;
      const words = extractTopWords(lyrics, MAX_PREFETCH_WORDS);
      if (words.length === 0) return;
      scheduleNext(new RhymeSmithToolkit(), words, 0);
    }, PREFETCH_DEBOUNCE_MS);

    timers.push(debounceTimer);

    return () => {
      cancelled = true;
      for (const t of timers) clearTimeout(t);
    };
  }, [lyrics]);
}
