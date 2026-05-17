/**
 * Tests for usePrefetchRhymes and extractTopWords.
 *
 * Coverage:
 *  A. extractTopWords
 *     1.  Returns words sorted by descending frequency.
 *     2.  Excludes stop words.
 *     3.  Excludes words shorter than 3 characters.
 *     4.  Returns at most `max` results.
 *     5.  Returns an empty array for empty input.
 *     6.  Case-folds words before counting.
 *  B. usePrefetchRhymes — hook lifecycle
 *     7.  Does not call getToolkit when lyrics is empty.
 *     8.  Calls getToolkit for each top word after the debounce.
 *     9.  Throttles calls: each word is separated by PREFETCH_THROTTLE_MS.
 *    10.  Cancels pending prefetch when lyrics changes.
 *    11.  Does not call getToolkit while inside the debounce window.
 *    12.  Starts a fresh prefetch cycle when lyrics changes after completion.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import {
  usePrefetchRhymes,
  extractTopWords,
  MAX_PREFETCH_WORDS,
  PREFETCH_THROTTLE_MS,
  PREFETCH_DEBOUNCE_MS,
} from "./use-prefetch-rhymes";

/* ── Mock rhyme-engine ──────────────────────────────────────────────── */

const mockGetToolkit = vi.fn().mockResolvedValue({
  targetWord: "",
  targetSyllables: 0,
  perfect: [],
  slant: [],
  multisyllabic: [],
  internal: [],
  assonance: [],
  consonance: [],
  homophones: [],
  rhymingSynonyms: [],
  plainSynonyms: [],
});

vi.mock("@/lib/rhyme-engine", () => ({
  RhymeSmithToolkit: vi.fn().mockImplementation(() => ({
    getToolkit: mockGetToolkit,
  })),
}));

/* ── Setup / teardown ───────────────────────────────────────────────── */

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/* ─────────────────────────────────────────────────────────────────────
   A. extractTopWords
   ───────────────────────────────────────────────────────────────────── */

describe("extractTopWords", () => {
  it("1. returns words sorted by descending frequency", () => {
    const lyrics = "love love love rain rain fire";
    const result = extractTopWords(lyrics, 10);
    expect(result[0]).toBe("love");
    expect(result[1]).toBe("rain");
    expect(result[2]).toBe("fire");
  });

  it("2. excludes stop words", () => {
    const lyrics = "the and but for are was with this that";
    const result = extractTopWords(lyrics, 10);
    expect(result).toHaveLength(0);
  });

  it("3. excludes words shorter than 3 characters", () => {
    const lyrics = "up go so my on at in";
    const result = extractTopWords(lyrics, 10);
    expect(result).toHaveLength(0);
  });

  it("4. returns at most max results", () => {
    // 10 unique words, ask for 3
    const lyrics = "song love rain fire dawn hope dream soul path light";
    const result = extractTopWords(lyrics, 3);
    expect(result).toHaveLength(3);
  });

  it("5. returns an empty array for empty input", () => {
    expect(extractTopWords("", 10)).toHaveLength(0);
  });

  it("6. case-folds words before counting (Rain == rain)", () => {
    const lyrics = "Rain rain RAIN";
    const result = extractTopWords(lyrics, 10);
    expect(result).toHaveLength(1);
    expect(result[0]).toBe("rain");
  });
});

/* ─────────────────────────────────────────────────────────────────────
   B. usePrefetchRhymes — hook lifecycle
   ───────────────────────────────────────────────────────────────────── */

const LYRICS = "dream dream dream light light fire hope soul";

describe("usePrefetchRhymes", () => {
  it("7. does not call getToolkit when lyrics is empty", async () => {
    renderHook(() => usePrefetchRhymes(""));
    await vi.runAllTimersAsync();
    expect(mockGetToolkit).not.toHaveBeenCalled();
  });

  it("8. calls getToolkit for each top word after the debounce fires", async () => {
    renderHook(() => usePrefetchRhymes(LYRICS));

    // Before debounce — nothing should have fired yet
    expect(mockGetToolkit).not.toHaveBeenCalled();

    // Advance past debounce + enough throttle ticks for all words
    const topWords = extractTopWords(LYRICS, MAX_PREFETCH_WORDS);
    const totalTime = PREFETCH_DEBOUNCE_MS + topWords.length * PREFETCH_THROTTLE_MS + 100;
    await vi.advanceTimersByTimeAsync(totalTime);

    expect(mockGetToolkit).toHaveBeenCalledTimes(topWords.length);
    for (const word of topWords) {
      expect(mockGetToolkit).toHaveBeenCalledWith("", word, []);
    }
  });

  it("9. throttles calls: each word is separated by PREFETCH_THROTTLE_MS", async () => {
    renderHook(() => usePrefetchRhymes(LYRICS));

    // Advance just past debounce — first word fires immediately
    await vi.advanceTimersByTimeAsync(PREFETCH_DEBOUNCE_MS + 10);
    expect(mockGetToolkit).toHaveBeenCalledTimes(1);

    // One throttle tick → second word
    await vi.advanceTimersByTimeAsync(PREFETCH_THROTTLE_MS);
    expect(mockGetToolkit).toHaveBeenCalledTimes(2);

    // One more tick → third word
    await vi.advanceTimersByTimeAsync(PREFETCH_THROTTLE_MS);
    expect(mockGetToolkit).toHaveBeenCalledTimes(3);
  });

  it("10. cancels pending prefetch when lyrics changes to empty", async () => {
    const { rerender } = renderHook(({ lyrics }) => usePrefetchRhymes(lyrics), {
      initialProps: { lyrics: LYRICS },
    });

    // Advance past debounce so the first word fires immediately
    await vi.advanceTimersByTimeAsync(PREFETCH_DEBOUNCE_MS + 10);
    expect(mockGetToolkit).toHaveBeenCalledTimes(1);

    // Setting lyrics to empty: cleanup cancels all remaining throttle timers
    // and the new effect is a no-op (empty string guard).
    rerender({ lyrics: "" });

    // Advance well past where remaining words would have fired without cancellation.
    await vi.advanceTimersByTimeAsync(MAX_PREFETCH_WORDS * PREFETCH_THROTTLE_MS + 100);

    // Still only 1 call — old cycle was fully cancelled.
    expect(mockGetToolkit).toHaveBeenCalledTimes(1);
  });

  it("11. does not call getToolkit while inside the debounce window", async () => {
    renderHook(() => usePrefetchRhymes(LYRICS));

    // Advance to just before debounce fires
    await vi.advanceTimersByTimeAsync(PREFETCH_DEBOUNCE_MS - 50);
    expect(mockGetToolkit).not.toHaveBeenCalled();
  });

  it("12. starts a fresh prefetch cycle when lyrics changes after the first cycle completes", async () => {
    const { rerender } = renderHook(({ lyrics }) => usePrefetchRhymes(lyrics), {
      initialProps: { lyrics: LYRICS },
    });

    // Complete first cycle
    const topWords = extractTopWords(LYRICS, MAX_PREFETCH_WORDS);
    await vi.advanceTimersByTimeAsync(
      PREFETCH_DEBOUNCE_MS + topWords.length * PREFETCH_THROTTLE_MS + 100,
    );
    const firstCycleCalls = mockGetToolkit.mock.calls.length;
    expect(firstCycleCalls).toBe(topWords.length);

    // New lyrics — second cycle should start fresh
    const newLyrics = "night sky star moon glow spark";
    rerender({ lyrics: newLyrics });
    const newTopWords = extractTopWords(newLyrics, MAX_PREFETCH_WORDS);

    await vi.advanceTimersByTimeAsync(
      PREFETCH_DEBOUNCE_MS + newTopWords.length * PREFETCH_THROTTLE_MS + 100,
    );

    expect(mockGetToolkit).toHaveBeenCalledTimes(firstCycleCalls + newTopWords.length);
  });
});
