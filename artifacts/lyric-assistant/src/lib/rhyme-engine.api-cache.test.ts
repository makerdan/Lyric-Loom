/**
 * Tests for the in-memory /api/local-rhymes response cache in RhymeSmithToolkit.
 *
 * Coverage:
 *  1. First call for a word fetches from the network.
 *  2. Repeated call within the TTL returns from cache (fetch is NOT called again).
 *  3. Two different words each trigger their own fetch.
 *  4. Cache hit returns the same result as the original fetch.
 *  5. Cache entry expires after the TTL — next call fetches again.
 *  6. A failed fetch (network error) is NOT cached; the next call retries.
 *  7. A failed fetch (non-OK status) is NOT cached; the next call retries.
 *  8. CACHE_TTL_MS is exported and equals 60 000 ms.
 *  9. A network error emits a console.warn with the word and error.
 * 10. A non-OK response emits a console.warn with the word and status code.
 * 11. A successful fetch does NOT emit a console.warn.
 * 12. Network error + stale cache → returns stale data with fromStaleCache: true.
 * 13. Non-OK response + stale cache → returns stale data with fromStaleCache: true.
 * 14. Stale-cache fallback emits a console.warn containing the target word.
 * 15. After connectivity is restored, the next successful fetch returns fresh data
 *     and fromStaleCache is absent/false.
 * 16. fromStaleCache is absent on a within-TTL cache hit.
 * 17. fromStaleCache is absent on a first fresh fetch.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RhymeSmithToolkit } from "./rhyme-engine";

/* ── Minimal stub response for /api/local-rhymes ────────────────────────── */

function makeOkFetch(overrides: Partial<Record<string, string[]>> = {}) {
  return vi.fn(async () => ({
    ok: true,
    json: async () => ({
      perfect: ["moon", "tune", "spoon"],
      assonance: ["cool", "pool"],
      consonance: ["sun", "run"],
      internal: [],
      ...overrides,
    }),
  }));
}

/* ── Helpers ─────────────────────────────────────────────────────────────── */

/** Clear the private static cache between tests without importing the type. */
function clearApiCache() {
  // Access via bracket notation to avoid a TS error on the private member.
  (RhymeSmithToolkit as unknown as { _apiCache: Map<unknown, unknown> })._apiCache.clear();
}

/* ── Setup ───────────────────────────────────────────────────────────────── */

beforeEach(() => {
  clearApiCache();
  // Eliminate real retry delays in all cache tests — retry timing is covered
  // separately in rhyme-engine.retry.test.ts.
  vi.spyOn(
    RhymeSmithToolkit as unknown as { _sleep: (ms: number) => Promise<void> },
    "_sleep",
  ).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/* ── Tests ───────────────────────────────────────────────────────────────── */

describe("RhymeSmithToolkit — /api/local-rhymes in-memory cache", () => {
  it("1. first call for a word issues exactly one fetch", async () => {
    const mockFetch = makeOkFetch();
    vi.stubGlobal("fetch", mockFetch);
    const toolkit = new RhymeSmithToolkit();
    await toolkit.getToolkit("", "moon");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("2. repeated call within TTL does not issue a second fetch", async () => {
    const mockFetch = makeOkFetch();
    vi.stubGlobal("fetch", mockFetch);
    const toolkit = new RhymeSmithToolkit();
    await toolkit.getToolkit("", "moon");
    await toolkit.getToolkit("", "moon");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("3. repeated call across different instances also hits the cache (static map)", async () => {
    const mockFetch = makeOkFetch();
    vi.stubGlobal("fetch", mockFetch);
    await new RhymeSmithToolkit().getToolkit("", "fire");
    await new RhymeSmithToolkit().getToolkit("", "fire");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("4. two different words each trigger their own fetch", async () => {
    const mockFetch = makeOkFetch();
    vi.stubGlobal("fetch", mockFetch);
    const toolkit = new RhymeSmithToolkit();
    await toolkit.getToolkit("", "moon");
    await toolkit.getToolkit("", "rain");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("5. cache hit returns the same perfect rhymes as the original fetch", async () => {
    vi.stubGlobal("fetch", makeOkFetch({ perfect: ["hope", "rope", "cope"] }));
    const toolkit = new RhymeSmithToolkit();
    const first = await toolkit.getToolkit("", "hope");
    const firstWords = first.perfect.map((s) => s.word).sort();

    vi.stubGlobal("fetch", makeOkFetch({ perfect: ["DIFFERENT", "WORDS"] }));
    const second = await toolkit.getToolkit("", "hope");
    const secondWords = second.perfect.map((s) => s.word).sort();

    expect(secondWords).toEqual(firstWords);
  });

  it("6. cache entry is expired after CACHE_TTL_MS — next call fetches again", async () => {
    vi.useFakeTimers();
    const mockFetch = makeOkFetch();
    vi.stubGlobal("fetch", mockFetch);
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "star");
    expect(mockFetch).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(RhymeSmithToolkit.CACHE_TTL_MS + 1);

    await toolkit.getToolkit("", "star");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("7. entry is still valid 1 ms before TTL expires", async () => {
    vi.useFakeTimers();
    const mockFetch = makeOkFetch();
    vi.stubGlobal("fetch", mockFetch);
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "sky");
    vi.advanceTimersByTime(RhymeSmithToolkit.CACHE_TTL_MS - 1);
    await toolkit.getToolkit("", "sky");

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("8. a network-error fetch is not cached; the next call retries", async () => {
    // All RETRY_COUNT + 1 attempts of the first getToolkit call must fail so
    // that the result is empty and nothing is cached before the second call.
    let callCount = 0;
    const mockFetch = vi.fn(async () => {
      callCount++;
      if (callCount <= RhymeSmithToolkit.RETRY_COUNT + 1) throw new Error("network down");
      return {
        ok: true,
        json: async () => ({ perfect: ["bright"], assonance: [], consonance: [], internal: [] }),
      };
    });
    vi.stubGlobal("fetch", mockFetch);
    const toolkit = new RhymeSmithToolkit();

    const first = await toolkit.getToolkit("", "light");
    expect(first.perfect).toHaveLength(0);

    const second = await toolkit.getToolkit("", "light");
    expect(second.perfect.map((s) => s.word)).toContain("bright");
    // RETRY_COUNT + 1 failed attempts on the first call, 1 success on the second.
    expect(mockFetch).toHaveBeenCalledTimes(RhymeSmithToolkit.RETRY_COUNT + 2);
  });

  it("9. a non-OK response is not cached; the next call retries", async () => {
    // All RETRY_COUNT + 1 attempts of the first getToolkit call must fail so
    // that the result is empty and nothing is cached before the second call.
    let callCount = 0;
    const mockFetch = vi.fn(async () => {
      callCount++;
      if (callCount <= RhymeSmithToolkit.RETRY_COUNT + 1)
        return { ok: false, status: 503, json: async () => ({}) };
      return {
        ok: true,
        json: async () => ({ perfect: ["bright"], assonance: [], consonance: [], internal: [] }),
      };
    });
    vi.stubGlobal("fetch", mockFetch);
    const toolkit = new RhymeSmithToolkit();

    const first = await toolkit.getToolkit("", "light");
    expect(first.perfect).toHaveLength(0);

    const second = await toolkit.getToolkit("", "light");
    expect(second.perfect.map((s) => s.word)).toContain("bright");
    // RETRY_COUNT + 1 failed attempts on the first call, 1 success on the second.
    expect(mockFetch).toHaveBeenCalledTimes(RhymeSmithToolkit.RETRY_COUNT + 2);
  });

  it("10. CACHE_TTL_MS is exported and equals 60 000 ms", () => {
    expect(RhymeSmithToolkit.CACHE_TTL_MS).toBe(60_000);
  });

  it("11. a network error emits a console.warn containing the target word and the error", async () => {
    const networkError = new Error("network down");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw networkError;
      }),
    );
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "star");

    expect(warnSpy).toHaveBeenCalledOnce();
    const [msg, err] = warnSpy.mock.calls[0];
    expect(msg).toContain("star");
    expect(err).toBe(networkError);
    warnSpy.mockRestore();
  });

  it("12. a non-OK response emits a console.warn containing the target word and the status code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })),
    );
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "moon");

    expect(warnSpy).toHaveBeenCalledOnce();
    const [msg] = warnSpy.mock.calls[0];
    expect(msg).toContain("moon");
    expect(msg).toContain("503");
    warnSpy.mockRestore();
  });

  it("13. a successful fetch does NOT emit a console.warn", async () => {
    vi.stubGlobal("fetch", makeOkFetch());
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "rain");

    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("14. network error + stale cache → returns stale data with fromStaleCache: true", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", makeOkFetch({ perfect: ["moon", "tune", "spoon"] }));
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "moon");
    vi.advanceTimersByTime(RhymeSmithToolkit.CACHE_TTL_MS + 1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    const result = await toolkit.getToolkit("", "moon");

    expect(result.fromStaleCache).toBe(true);
    expect(result.perfect.map((s) => s.word)).toContain("tune");
  });

  it("15. non-OK response + stale cache → returns stale data with fromStaleCache: true", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", makeOkFetch({ perfect: ["moon", "tune", "spoon"] }));
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "moon");
    vi.advanceTimersByTime(RhymeSmithToolkit.CACHE_TTL_MS + 1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })),
    );
    const result = await toolkit.getToolkit("", "moon");

    expect(result.fromStaleCache).toBe(true);
    expect(result.perfect.map((s) => s.word)).toContain("tune");
  });

  it("16. stale-cache fallback emits a console.warn containing the target word and the error", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", makeOkFetch());
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "moon");
    vi.advanceTimersByTime(RhymeSmithToolkit.CACHE_TTL_MS + 1);

    const networkError = new Error("network down");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw networkError;
      }),
    );
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await toolkit.getToolkit("", "moon");

    expect(warnSpy).toHaveBeenCalledOnce();
    const [msg, err] = warnSpy.mock.calls[0];
    expect(msg).toContain("moon");
    expect(err).toBe(networkError);
    warnSpy.mockRestore();
  });

  it("17. after connectivity is restored the next successful fetch returns fresh data (fromStaleCache absent)", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", makeOkFetch({ perfect: ["moon", "tune"] }));
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "moon");
    vi.advanceTimersByTime(RhymeSmithToolkit.CACHE_TTL_MS + 1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const staleResult = await toolkit.getToolkit("", "moon");
    expect(staleResult.fromStaleCache).toBe(true);

    vi.stubGlobal("fetch", makeOkFetch({ perfect: ["bright", "light", "night"] }));
    const freshResult = await toolkit.getToolkit("", "moon");

    expect(freshResult.fromStaleCache).toBeFalsy();
    expect(freshResult.perfect.map((s) => s.word)).toContain("bright");
    expect(freshResult.perfect.map((s) => s.word)).not.toContain("tune");
  });

  it("18. fromStaleCache is absent on a within-TTL cache hit", async () => {
    vi.stubGlobal("fetch", makeOkFetch());
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "moon");
    const result = await toolkit.getToolkit("", "moon");

    expect(result.fromStaleCache).toBeFalsy();
  });

  it("19. fromStaleCache is absent on a first successful fetch", async () => {
    vi.stubGlobal("fetch", makeOkFetch());
    const toolkit = new RhymeSmithToolkit();

    const result = await toolkit.getToolkit("", "moon");

    expect(result.fromStaleCache).toBeFalsy();
  });
});
