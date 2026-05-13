import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { parseLyrics } from "./lyric-parser";

// ---------------------------------------------------------------------------
// parseLyrics — blank line filtering and dev-mode warnings
// ---------------------------------------------------------------------------

describe("parseLyrics — blank lines are never included in section.lines", () => {
  it("blank separator lines between sections do not appear in section.lines", () => {
    const raw = ["[Verse 1]", "Hello world", "Another line", "", "[Chorus]", "Sing it loud"].join(
      "\n",
    );

    const parsed = parseLyrics(raw);

    for (const section of parsed.sections) {
      for (const line of section.lines) {
        expect(line.text.trim()).not.toBe("");
      }
    }
  });

  it("multiple consecutive blank lines between sections produce no blank entries", () => {
    const raw = ["[Verse 1]", "Line one", "", "", "", "[Chorus]", "Chorus line"].join("\n");

    const parsed = parseLyrics(raw);

    const allLineTexts = parsed.sections.flatMap((s) => s.lines.map((l) => l.text));
    expect(allLineTexts).toEqual(["Line one", "Chorus line"]);
  });

  it("blank line mid-section does not appear in section.lines", () => {
    const raw = ["[Verse 1]", "First line", "", "Second line"].join("\n");

    const parsed = parseLyrics(raw);
    expect(parsed.sections).toHaveLength(1);
    expect(parsed.sections[0]!.lines.map((l) => l.text)).toEqual(["First line", "Second line"]);
  });

  it("whitespace-only lines (spaces/tabs) are also stripped from section.lines", () => {
    const raw = ["[Verse 1]", "Line A", "   ", "\t", "Line B"].join("\n");

    const parsed = parseLyrics(raw);
    expect(parsed.sections[0]!.lines.map((l) => l.text)).toEqual(["Line A", "Line B"]);
  });

  it("totalLines does not count blank lines", () => {
    const raw = ["[Verse 1]", "One", "", "Two", "", "[Chorus]", "Three"].join("\n");

    const parsed = parseLyrics(raw);
    expect(parsed.totalLines).toBe(3);
  });
});

/* eslint-disable no-console */
describe("parseLyrics — dev-mode warnings for blank lines inside sections", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits a console.warn for each blank line encountered inside an active section", () => {
    const raw = ["[Verse 1]", "Line one", "", "Line two"].join("\n");

    parseLyrics(raw);

    expect(console.warn).toHaveBeenCalledOnce();
    const [msg] = (console.warn as ReturnType<typeof vi.fn>).mock.calls[0] as [string];
    expect(msg).toMatch(/\[lyric-parser\]/);
    expect(msg).toMatch(/blank line/i);
    expect(msg).toMatch(/Verse 1/);
  });

  it("emits one warning per blank line, not one per section or parse call", () => {
    const raw = ["[Verse 1]", "A", "", "", "B"].join("\n");

    parseLyrics(raw);

    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it("includes the section label in the warning message", () => {
    const raw = ["[Bridge]", "Keep it together", "", "Find the way"].join("\n");

    parseLyrics(raw);

    const [msg] = (console.warn as ReturnType<typeof vi.fn>).mock.calls[0] as [string];
    expect(msg).toContain("Bridge");
  });

  it("does NOT warn for blank lines before any section header", () => {
    const raw = ["", "", "[Chorus]", "Sing it"].join("\n");

    parseLyrics(raw);

    expect(console.warn).not.toHaveBeenCalled();
  });

  it("does NOT warn when the input has no blank lines at all", () => {
    const raw = ["[Verse 1]", "Line one", "Line two", "[Chorus]", "Chorus"].join("\n");

    parseLyrics(raw);

    expect(console.warn).not.toHaveBeenCalled();
  });
});
