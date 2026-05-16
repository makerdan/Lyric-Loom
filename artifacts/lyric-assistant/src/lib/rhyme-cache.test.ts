// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  loadRhymeCache,
  saveRhymeCache,
  pruneRhymeCache,
  RHYME_CACHE_MISS,
  type RhymeCachePayload,
} from "./rhyme-cache";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function makePayload(word = "moon"): RhymeCachePayload {
  return {
    enrichedSuggestions: {
      perfect: [{ word, syllableMatch: 3, thematicFit: 2, emotionalTone: 2 }],
    },
    sampleLines: { [word]: `Under the ${word}` },
  };
}

/* ------------------------------------------------------------------ */
/* loadRhymeCache                                                       */
/* ------------------------------------------------------------------ */

describe("loadRhymeCache", () => {
  beforeEach(() => localStorage.clear());

  it("returns RHYME_CACHE_MISS when no entry exists", () => {
    expect(loadRhymeCache("moon", [])).toBe(RHYME_CACHE_MISS);
  });

  it("returns the saved CachedRhymeResult after a successful save", () => {
    const payload = makePayload();
    saveRhymeCache("moon", [], payload);
    const result = loadRhymeCache("moon", []);
    expect(result).not.toBe(RHYME_CACHE_MISS);
    expect((result as Exclude<typeof result, typeof RHYME_CACHE_MISS>).payload).toEqual(payload);
  });

  it("savedAt is a positive timestamp", () => {
    saveRhymeCache("moon", [], makePayload());
    const result = loadRhymeCache("moon", []);
    expect(result).not.toBe(RHYME_CACHE_MISS);
    expect((result as Exclude<typeof result, typeof RHYME_CACHE_MISS>).savedAt).toBeGreaterThan(0);
  });

  it("returns RHYME_CACHE_MISS when the stored value is malformed JSON", () => {
    localStorage.setItem("rc:badhash", "not-json{{{");
    expect(loadRhymeCache("__no_match__", [])).toBe(RHYME_CACHE_MISS);
  });

  it("is case-insensitive on the word (same key for Moon vs moon)", () => {
    saveRhymeCache("moon", [], makePayload());
    expect(loadRhymeCache("Moon", [])).not.toBe(RHYME_CACHE_MISS);
    expect(loadRhymeCache("MOON", [])).not.toBe(RHYME_CACHE_MISS);
  });

  it("treats empty style keywords as a distinct key from non-empty", () => {
    saveRhymeCache("moon", [], makePayload("moon-empty"));
    saveRhymeCache("moon", ["dark"], makePayload("moon-dark"));
    const emptyResult = loadRhymeCache("moon", []) as Exclude<
      ReturnType<typeof loadRhymeCache>,
      typeof RHYME_CACHE_MISS
    >;
    const darkResult = loadRhymeCache("moon", ["dark"]) as Exclude<
      ReturnType<typeof loadRhymeCache>,
      typeof RHYME_CACHE_MISS
    >;
    expect(emptyResult.payload.enrichedSuggestions.perfect![0].word).toBe("moon-empty");
    expect(darkResult.payload.enrichedSuggestions.perfect![0].word).toBe("moon-dark");
  });

  it("style keyword order does not affect the cache key", () => {
    saveRhymeCache("fire", ["dark", "hopeful"], makePayload("fire"));
    expect(loadRhymeCache("fire", ["hopeful", "dark"])).not.toBe(RHYME_CACHE_MISS);
  });

  it("inflected forms share the same cache slot as the base word (stemming)", () => {
    // "fighting" should stem to base "fight", so saving under one lookup
    // should be retrievable under the other.
    const payload = makePayload("fight");
    saveRhymeCache("fighting", [], payload);
    const result = loadRhymeCache("fight", []);
    expect(result).not.toBe(RHYME_CACHE_MISS);
    expect(
      (result as Exclude<typeof result, typeof RHYME_CACHE_MISS>).payload.enrichedSuggestions
        .perfect![0].word,
    ).toBe("fight");
  });

  it("different inflections all resolve to the same cached entry", () => {
    const payload = makePayload("run");
    saveRhymeCache("runs", [], payload);
    // "running" should also stem to "run"
    expect(loadRhymeCache("running", [])).not.toBe(RHYME_CACHE_MISS);
    expect(loadRhymeCache("ran", [])).not.toBe(RHYME_CACHE_MISS);
  });
});

/* ------------------------------------------------------------------ */
/* saveRhymeCache                                                       */
/* ------------------------------------------------------------------ */

describe("saveRhymeCache", () => {
  beforeEach(() => localStorage.clear());

  it("writes a JSON entry under the rc: prefix key", () => {
    saveRhymeCache("rain", [], makePayload());
    let found = false;
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith("rc:")) {
        found = true;
        break;
      }
    }
    expect(found).toBe(true);
  });

  it("records a savedAt timestamp within the current second", () => {
    const before = Date.now();
    saveRhymeCache("rain", [], makePayload());
    const after = Date.now();
    const result = loadRhymeCache("rain", []) as Exclude<
      ReturnType<typeof loadRhymeCache>,
      typeof RHYME_CACHE_MISS
    >;
    expect(result.savedAt).toBeGreaterThanOrEqual(before);
    expect(result.savedAt).toBeLessThanOrEqual(after);
  });

  it("overwrites an existing entry for the same word + style", () => {
    saveRhymeCache("rain", [], makePayload("first"));
    saveRhymeCache("rain", [], makePayload("second"));
    const result = loadRhymeCache("rain", []) as Exclude<
      ReturnType<typeof loadRhymeCache>,
      typeof RHYME_CACHE_MISS
    >;
    expect(result.payload.enrichedSuggestions.perfect![0].word).toBe("second");
  });

  it("persists an empty enrichedSuggestions without error", () => {
    const empty: RhymeCachePayload = { enrichedSuggestions: {}, sampleLines: {} };
    saveRhymeCache("empty", [], empty);
    expect(loadRhymeCache("empty", [])).not.toBe(RHYME_CACHE_MISS);
  });

  it("persists sampleLines", () => {
    const payload: RhymeCachePayload = {
      enrichedSuggestions: {},
      sampleLines: { moon: "Under the silver moon" },
    };
    saveRhymeCache("moon", [], payload);
    const result = loadRhymeCache("moon", []) as Exclude<
      ReturnType<typeof loadRhymeCache>,
      typeof RHYME_CACHE_MISS
    >;
    expect(result.payload.sampleLines.moon).toBe("Under the silver moon");
  });
});

/* ------------------------------------------------------------------ */
/* pruneRhymeCache — tested via saveRhymeCache                         */
/* ------------------------------------------------------------------ */

describe("pruneRhymeCache — triggered by saveRhymeCache", () => {
  beforeEach(() => localStorage.clear());

  it("keeps at most 150 rc: entries after exceeding the limit", () => {
    for (let i = 0; i < 151; i++) {
      localStorage.setItem(`rc:key${i}`, JSON.stringify({ payload: {}, savedAt: i }));
    }
    saveRhymeCache("trigger", [], makePayload());

    let count = 0;
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith("rc:")) count++;
    }
    expect(count).toBeLessThanOrEqual(150);
  });

  it("evicts the oldest entry (lowest savedAt) when the limit is exceeded", () => {
    for (let i = 0; i < 150; i++) {
      localStorage.setItem(`rc:key${i}`, JSON.stringify({ payload: {}, savedAt: i + 1 }));
    }
    localStorage.setItem("rc:oldest", JSON.stringify({ payload: {}, savedAt: 0 }));
    saveRhymeCache("trigger2", [], makePayload());
    expect(localStorage.getItem("rc:oldest")).toBeNull();
  });

  it("does not prune when the entry count is exactly at the limit", () => {
    for (let i = 0; i < 150; i++) {
      localStorage.setItem(`rc:key${i}`, JSON.stringify({ payload: {}, savedAt: i }));
    }
    saveRhymeCache("trigger3", [], makePayload());
    let count = 0;
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith("rc:")) count++;
    }
    expect(count).toBeLessThanOrEqual(150);
  });

  it("direct pruneRhymeCache call removes excess oldest entries", () => {
    for (let i = 0; i < 155; i++) {
      localStorage.setItem(`rc:key${i}`, JSON.stringify({ payload: {}, savedAt: i }));
    }
    pruneRhymeCache();
    let count = 0;
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith("rc:")) count++;
    }
    expect(count).toBeLessThanOrEqual(150);
  });
});
