import { describe, it, expect } from "vitest";
import { normalizeLyricsForHash, legacyNormalizeLyricsForHash } from "./normalize-lyrics";

describe("normalizeLyricsForHash", () => {
  it("treats trailing spaces as no-ops", () => {
    expect(normalizeLyricsForHash("hello world   ")).toBe(normalizeLyricsForHash("hello world"));
  });

  it("collapses runs of internal whitespace", () => {
    expect(normalizeLyricsForHash("hello    world")).toBe(normalizeLyricsForHash("hello world"));
    expect(normalizeLyricsForHash("hello\tworld")).toBe(normalizeLyricsForHash("hello world"));
  });

  it("ignores blank lines", () => {
    expect(normalizeLyricsForHash("line one\n\n\nline two")).toBe(
      normalizeLyricsForHash("line one\nline two"),
    );
  });

  it("normalizes CRLF and CR line endings to LF", () => {
    expect(normalizeLyricsForHash("a\r\nb\r\nc")).toBe(normalizeLyricsForHash("a\nb\nc"));
    expect(normalizeLyricsForHash("a\rb\rc")).toBe(normalizeLyricsForHash("a\nb\nc"));
  });

  it("is case-insensitive", () => {
    expect(normalizeLyricsForHash("Heart of Stone")).toBe(normalizeLyricsForHash("heart of stone"));
  });

  it("returns different output for real word changes", () => {
    expect(normalizeLyricsForHash("heart of stone")).not.toBe(
      normalizeLyricsForHash("heart of glass"),
    );
  });

  it("returns different output when a word is added or removed", () => {
    expect(normalizeLyricsForHash("hello world")).not.toBe(
      normalizeLyricsForHash("hello cruel world"),
    );
    expect(normalizeLyricsForHash("hello cruel world")).not.toBe(
      normalizeLyricsForHash("hello world"),
    );
  });

  it("returns an empty string for whitespace-only input", () => {
    expect(normalizeLyricsForHash("   \n\n   ")).toBe("");
  });
});

describe("legacyNormalizeLyricsForHash", () => {
  it("matches the prior trim().toLowerCase() behavior", () => {
    expect(legacyNormalizeLyricsForHash("  Hello World  ")).toBe("hello world");
  });
});
