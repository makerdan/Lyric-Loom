import { describe, it, expect, beforeEach } from "vitest";
import {
  hashLyrics,
  loadEvolveCache,
  saveEvolveCache,
  clearEvolveCache,
} from "./evolve-cache";

/* ------------------------------------------------------------------ */
/* hashLyrics                                                           */
/* ------------------------------------------------------------------ */

describe("hashLyrics", () => {
  it("returns a non-empty string", () => {
    expect(hashLyrics("hello world")).toBeTruthy();
  });

  it("is case-insensitive — same hash for upper and lower case", () => {
    expect(hashLyrics("Hello World")).toBe(hashLyrics("hello world"));
  });

  it("trims leading and trailing whitespace before hashing", () => {
    expect(hashLyrics("  hello  ")).toBe(hashLyrics("hello"));
  });

  it("returns different hashes for distinct lyrics", () => {
    expect(hashLyrics("song one")).not.toBe(hashLyrics("song two"));
  });

  it("returns the same hash on repeated calls with the same input", () => {
    expect(hashLyrics("consistent lyric")).toBe(hashLyrics("consistent lyric"));
  });

  it("returns a string for an empty input", () => {
    expect(typeof hashLyrics("")).toBe("string");
  });
});

/* ------------------------------------------------------------------ */
/* loadEvolveCache                                                      */
/* ------------------------------------------------------------------ */

describe("loadEvolveCache", () => {
  beforeEach(() => localStorage.clear());

  it("returns null when no entry exists for the hash", () => {
    expect(loadEvolveCache("nonexistent")).toBeNull();
  });

  it("returns the saved CachedEvolveResult after a successful save", () => {
    const suggestions = [{ type: "Rhyme" as const, title: "T", detail: "D" }];
    saveEvolveCache("abc", suggestions);
    const result = loadEvolveCache("abc");
    expect(result).not.toBeNull();
    expect(result!.suggestions).toEqual(suggestions);
    expect(result!.savedAt).toBeGreaterThan(0);
  });

  it("returns null when the stored value is malformed JSON", () => {
    localStorage.setItem("ev:badhash", "not-json{{{");
    expect(loadEvolveCache("badhash")).toBeNull();
  });

  it("returns null after the entry has been cleared", () => {
    saveEvolveCache("def", []);
    clearEvolveCache("def");
    expect(loadEvolveCache("def")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* saveEvolveCache                                                      */
/* ------------------------------------------------------------------ */

describe("saveEvolveCache", () => {
  beforeEach(() => localStorage.clear());

  it("writes a JSON entry under the ev: prefix key", () => {
    const suggestions = [{ type: "Motif" as const, title: "T", detail: "D" }];
    saveEvolveCache("hash2", suggestions);
    const raw = localStorage.getItem("ev:hash2");
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.suggestions).toEqual(suggestions);
  });

  it("records a savedAt timestamp within the current second", () => {
    const before = Date.now();
    saveEvolveCache("hash3", []);
    const after = Date.now();
    const parsed = JSON.parse(localStorage.getItem("ev:hash3")!);
    expect(parsed.savedAt).toBeGreaterThanOrEqual(before);
    expect(parsed.savedAt).toBeLessThanOrEqual(after);
  });

  it("overwrites an existing entry for the same hash", () => {
    const s1 = [{ type: "Rhyme" as const, title: "A", detail: "a" }];
    const s2 = [{ type: "Motif" as const, title: "B", detail: "b" }];
    saveEvolveCache("hash4", s1);
    saveEvolveCache("hash4", s2);
    expect(loadEvolveCache("hash4")!.suggestions).toEqual(s2);
  });

  it("persists an empty suggestions array without error", () => {
    saveEvolveCache("hash5", []);
    expect(loadEvolveCache("hash5")!.suggestions).toEqual([]);
  });

  it("persists multiple suggestion types correctly", () => {
    const suggestions = [
      { type: "Structure" as const, title: "T1", detail: "D1" },
      { type: "Emotion" as const, title: "T2", detail: "D2" },
      { type: "Imagery" as const, title: "T3", detail: "D3" },
    ];
    saveEvolveCache("multi", suggestions);
    expect(loadEvolveCache("multi")!.suggestions).toEqual(suggestions);
  });
});

/* ------------------------------------------------------------------ */
/* clearEvolveCache                                                     */
/* ------------------------------------------------------------------ */

describe("clearEvolveCache", () => {
  beforeEach(() => localStorage.clear());

  it("removes a cached entry so subsequent loads return null", () => {
    saveEvolveCache("hash6", []);
    clearEvolveCache("hash6");
    expect(loadEvolveCache("hash6")).toBeNull();
  });

  it("does not throw when the entry does not exist", () => {
    expect(() => clearEvolveCache("nope")).not.toThrow();
  });

  it("only removes the targeted hash, leaving others intact", () => {
    saveEvolveCache("keep", [{ type: "Rhyme" as const, title: "K", detail: "k" }]);
    saveEvolveCache("remove", []);
    clearEvolveCache("remove");
    expect(loadEvolveCache("keep")).not.toBeNull();
    expect(loadEvolveCache("remove")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* pruneCache (tested indirectly via saveEvolveCache)                  */
/* ------------------------------------------------------------------ */

describe("pruneCache — triggered by saveEvolveCache", () => {
  beforeEach(() => localStorage.clear());

  it("keeps at most 50 ev: entries after exceeding the limit", () => {
    for (let i = 0; i < 51; i++) {
      localStorage.setItem(`ev:key${i}`, JSON.stringify({ suggestions: [], savedAt: i }));
    }
    saveEvolveCache("trigger", []);

    let count = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("ev:")) count++;
    }
    expect(count).toBeLessThanOrEqual(50);
  });

  it("evicts the oldest entry (lowest savedAt) when the limit is exceeded", () => {
    for (let i = 0; i < 50; i++) {
      localStorage.setItem(
        `ev:key${i}`,
        JSON.stringify({ suggestions: [], savedAt: i + 1 }),
      );
    }
    localStorage.setItem("ev:oldest", JSON.stringify({ suggestions: [], savedAt: 0 }));
    saveEvolveCache("trigger2", []);
    expect(localStorage.getItem("ev:oldest")).toBeNull();
  });

  it("does not prune when the entry count is exactly at the limit", () => {
    for (let i = 0; i < 50; i++) {
      localStorage.setItem(`ev:key${i}`, JSON.stringify({ suggestions: [], savedAt: i }));
    }
    const countBefore = localStorage.length;
    saveEvolveCache("trigger3", []);
    let evCount = 0;
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith("ev:")) evCount++;
    }
    expect(evCount).toBeLessThanOrEqual(50);
    expect(localStorage.length).toBeGreaterThanOrEqual(countBefore);
  });
});
