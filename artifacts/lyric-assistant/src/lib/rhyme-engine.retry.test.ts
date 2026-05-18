/**
 * Tests for the automatic retry behaviour in RhymeSmithToolkit.getToolkit().
 *
 * Coverage:
 *  1. RETRY_COUNT is exported and equals 2.
 *  2. RETRY_BASE_DELAY_MS is exported and equals 500.
 *  3. First-attempt success — _sleep is never called.
 *  4. All attempts fail (network error) — fetch is called RETRY_COUNT + 1 times.
 *  5. All attempts fail (non-OK status) — fetch is called RETRY_COUNT + 1 times.
 *  6. Succeeds on the first retry (second attempt) — fetch called 2 times.
 *  7. Succeeds on the second retry (third attempt) — fetch called 3 times.
 *  8. console.warn is emitted exactly once — only after all retries are exhausted.
 *  9. _sleep is called with exponential backoff delays (500 ms then 1 000 ms).
 * 10. All retries fail with no cache → rhymesUnavailable: true.
 * 11. All retries fail with stale cache → fromStaleCache: true with stale data.
 * 12. A successful retry result does not carry fromStaleCache.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RhymeSmithToolkit } from "./rhyme-engine";

/* ── Helpers ─────────────────────────────────────────────────────────────── */

type ToolkitInternal = {
  _sleep: (ms: number) => Promise<void>;
  _apiCache: Map<unknown, unknown>;
};

function asInternal() {
  return RhymeSmithToolkit as unknown as typeof RhymeSmithToolkit & ToolkitInternal;
}

function clearApiCache() {
  asInternal()._apiCache.clear();
}

function makeOkFetch(perfect: string[] = ["moon", "tune", "spoon"]) {
  return vi.fn(async () => ({
    ok: true,
    json: async () => ({ perfect, assonance: [], consonance: [], internal: [] }),
  }));
}

/** Returns a mock fetch that throws for the first `failCount` calls, then succeeds. */
function makeFailThenSucceedFetch(failCount: number, perfect = ["bright"]) {
  let calls = 0;
  return vi.fn(async () => {
    calls++;
    if (calls <= failCount) throw new Error("network down");
    return {
      ok: true,
      json: async () => ({ perfect, assonance: [], consonance: [], internal: [] }),
    };
  });
}

/** Returns a mock fetch that returns non-OK for the first `failCount` calls, then succeeds. */
function makeNonOkThenSucceedFetch(failCount: number, status = 503) {
  let calls = 0;
  return vi.fn(async () => {
    calls++;
    if (calls <= failCount) return { ok: false, status, json: async () => ({}) };
    return {
      ok: true,
      json: async () => ({ perfect: ["bright"], assonance: [], consonance: [], internal: [] }),
    };
  });
}

/* ── Setup ───────────────────────────────────────────────────────────────── */

beforeEach(() => {
  clearApiCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/* ── Tests ───────────────────────────────────────────────────────────────── */

describe("RhymeSmithToolkit — retry constants", () => {
  it("1. RETRY_COUNT is exported and equals 2", () => {
    expect(RhymeSmithToolkit.RETRY_COUNT).toBe(2);
  });

  it("2. RETRY_BASE_DELAY_MS is exported and equals 500", () => {
    expect(RhymeSmithToolkit.RETRY_BASE_DELAY_MS).toBe(500);
  });
});

describe("RhymeSmithToolkit — retry behaviour", () => {
  beforeEach(() => {
    // Make _sleep instant so tests run without real delays.
    vi.spyOn(asInternal(), "_sleep").mockResolvedValue(undefined);
  });

  it("3. first-attempt success — _sleep is never called", async () => {
    vi.stubGlobal("fetch", makeOkFetch());
    const sleepSpy = vi.spyOn(asInternal(), "_sleep").mockResolvedValue(undefined);

    await new RhymeSmithToolkit().getToolkit("", "rain");

    expect(sleepSpy).not.toHaveBeenCalled();
  });

  it("4. all attempts fail (network error) — fetch called RETRY_COUNT + 1 times", async () => {
    const mockFetch = vi.fn(async () => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", mockFetch);

    await new RhymeSmithToolkit().getToolkit("", "star");

    expect(mockFetch).toHaveBeenCalledTimes(RhymeSmithToolkit.RETRY_COUNT + 1);
  });

  it("5. all attempts fail (non-OK status) — fetch called RETRY_COUNT + 1 times", async () => {
    const mockFetch = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }));
    vi.stubGlobal("fetch", mockFetch);

    await new RhymeSmithToolkit().getToolkit("", "star");

    expect(mockFetch).toHaveBeenCalledTimes(RhymeSmithToolkit.RETRY_COUNT + 1);
  });

  it("6. succeeds on first retry (2nd attempt) — fetch called 2 times", async () => {
    const mockFetch = makeFailThenSucceedFetch(1);
    vi.stubGlobal("fetch", mockFetch);

    const result = await new RhymeSmithToolkit().getToolkit("", "light");

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(result.perfect.map((s) => s.word)).toContain("bright");
  });

  it("7. succeeds on second retry (3rd attempt) — fetch called 3 times", async () => {
    const mockFetch = makeFailThenSucceedFetch(2);
    vi.stubGlobal("fetch", mockFetch);

    const result = await new RhymeSmithToolkit().getToolkit("", "light");

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(result.perfect.map((s) => s.word)).toContain("bright");
  });

  it("8. console.warn is emitted exactly once — only after all retries exhausted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await new RhymeSmithToolkit().getToolkit("", "moon");

    expect(warnSpy).toHaveBeenCalledOnce();
  });

  it("9. _sleep is called with exponential backoff delays", async () => {
    const sleepSpy = vi.spyOn(asInternal(), "_sleep").mockResolvedValue(undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );

    await new RhymeSmithToolkit().getToolkit("", "wind");

    expect(sleepSpy).toHaveBeenCalledTimes(RhymeSmithToolkit.RETRY_COUNT);
    expect(sleepSpy).toHaveBeenNthCalledWith(1, RhymeSmithToolkit.RETRY_BASE_DELAY_MS);
    expect(sleepSpy).toHaveBeenNthCalledWith(2, RhymeSmithToolkit.RETRY_BASE_DELAY_MS * 2);
  });

  it("10. all retries fail with no cache → rhymesUnavailable: true", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await new RhymeSmithToolkit().getToolkit("", "moon");

    expect(result.rhymesUnavailable).toBe(true);
    expect(result.perfect).toHaveLength(0);
  });

  it("11. all retries fail with stale cache → fromStaleCache: true with stale data", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", makeOkFetch(["moon", "tune", "spoon"]));
    const toolkit = new RhymeSmithToolkit();

    await toolkit.getToolkit("", "moon");
    vi.advanceTimersByTime(RhymeSmithToolkit.CACHE_TTL_MS + 1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await toolkit.getToolkit("", "moon");

    expect(result.fromStaleCache).toBe(true);
    expect(result.perfect.map((s) => s.word)).toContain("tune");
    expect(result.rhymesUnavailable).toBeFalsy();
  });

  it("12. a successful retry result does not carry fromStaleCache", async () => {
    const mockFetch = makeNonOkThenSucceedFetch(1);
    vi.stubGlobal("fetch", mockFetch);

    const result = await new RhymeSmithToolkit().getToolkit("", "fire");

    expect(result.fromStaleCache).toBeFalsy();
    expect(result.perfect.map((s) => s.word)).toContain("bright");
  });
});
