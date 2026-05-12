/**
 * Unit tests for the songToText() export helper.
 *
 * Strategy: call the exported pure function directly with hand-crafted
 * song fixtures — no database connection or HTTP round-trip needed.
 * The key behaviours under test:
 *   1. sunoUrls are rendered as a list when present (txt and md formats).
 *   2. The section is omitted entirely when sunoUrls is null/empty.
 *   3. The folder ZIP path (songToText(song, "md")) also renders sunoUrls —
 *      since folders.ts now uses songToText rather than its own helper, the
 *      md-format tests below double as coverage for the folder ZIP export.
 */

import { describe, it, expect } from "vitest";
import { songToText } from "./songs";

type MinimalSong = Parameters<typeof songToText>[0];

function makeSong(overrides: Partial<MinimalSong> = {}): MinimalSong {
  return {
    id: 1,
    userId: "u1",
    songTitle: "Test Song",
    lyrics: "verse one",
    keywordStyles: "",
    styleDescription: "",
    notes: "",
    excludeStyles: "",
    createdAt: new Date("2024-01-01"),
    folderId: null,
    isStarred: false,
    lastOpenedAt: null,
    isDeleted: false,
    deletedAt: null,
    originalFolderId: null,
    originalFolderName: null,
    explainer: null,
    explainerGeneratedAt: null,
    sunoUrls: null,
    isIdea: false,
    ftsVector: "",
    searchTags: null,
    lastIndexedAt: null,
    indexerVersion: null,
    tagPromptVersion: 0,
    lyricEmbedding: null,
    styleEmbedding: null,
    embeddingModel: null,
    embeddingVersion: null,
    indexedLyricHash: null,
    indexedStyleHash: null,
    ...overrides,
  } as MinimalSong;
}

describe("songToText — txt format", () => {
  it("omits Suno Links section when sunoUrls is null", () => {
    const out = songToText(makeSong({ sunoUrls: null }), "txt");
    expect(out).not.toContain("SUNO LINKS");
  });

  it("omits Suno Links section when sunoUrls is an empty array", () => {
    const out = songToText(makeSong({ sunoUrls: [] }), "txt");
    expect(out).not.toContain("SUNO LINKS");
  });

  it("renders a single Suno link under SUNO LINKS heading", () => {
    const out = songToText(makeSong({ sunoUrls: ["https://suno.com/song/abc123"] }), "txt");
    expect(out).toContain("SUNO LINKS:");
    expect(out).toContain("https://suno.com/song/abc123");
  });

  it("renders multiple Suno links as separate lines", () => {
    const out = songToText(
      makeSong({
        sunoUrls: ["https://suno.com/song/aaaa", "https://suno.com/song/bbbb"],
      }),
      "txt",
    );
    expect(out).toContain("SUNO LINKS:");
    expect(out).toContain("https://suno.com/song/aaaa");
    expect(out).toContain("https://suno.com/song/bbbb");
  });
});

describe("songToText — md format", () => {
  it("omits Suno Links section when sunoUrls is null", () => {
    const out = songToText(makeSong({ sunoUrls: null }), "md");
    expect(out).not.toContain("Suno Links");
  });

  it("omits Suno Links section when sunoUrls is an empty array", () => {
    const out = songToText(makeSong({ sunoUrls: [] }), "md");
    expect(out).not.toContain("Suno Links");
  });

  it("renders a single Suno link as a markdown list item", () => {
    const out = songToText(makeSong({ sunoUrls: ["https://suno.com/song/abc123"] }), "md");
    expect(out).toContain("## Suno Links");
    expect(out).toContain("- https://suno.com/song/abc123");
  });

  it("renders multiple Suno links each as a markdown list item", () => {
    const out = songToText(
      makeSong({
        sunoUrls: ["https://suno.com/song/aaaa", "https://suno.com/song/bbbb"],
      }),
      "md",
    );
    expect(out).toContain("## Suno Links");
    expect(out).toContain("- https://suno.com/song/aaaa");
    expect(out).toContain("- https://suno.com/song/bbbb");
  });
});
