import { describe, it, expect } from "vitest";
import { parseSunoLabel } from "./suno-url";

describe("parseSunoLabel", () => {
  it("extracts and capitalizes a slug from a /song/ path", () => {
    expect(parseSunoLabel("https://suno.com/song/my-cool-song", "Suno 1")).toBe("My cool song");
  });

  it("extracts a short-id slug from a /s/ path", () => {
    expect(parseSunoLabel("https://suno.com/s/abc1234", "Suno 2")).toBe("Abc1234");
  });

  it("handles app.suno.ai hostname", () => {
    expect(parseSunoLabel("https://app.suno.ai/song/neon-rain", "Suno 1")).toBe("Neon rain");
  });

  it("truncates slugs longer than 32 characters", () => {
    const longSlug = "this-is-a-very-long-song-title-that-exceeds-the-limit";
    const result = parseSunoLabel(`https://suno.com/song/${longSlug}`, "Suno 1");
    expect(result.length).toBeLessThanOrEqual(33);
    expect(result.endsWith("…")).toBe(true);
  });

  it("falls back to the provided fallback for an unparseable URL", () => {
    expect(parseSunoLabel("not-a-url", "Suno 1")).toBe("Suno 1");
  });

  it("falls back when pathname has no non-empty segments", () => {
    expect(parseSunoLabel("https://suno.com/", "Suno 1")).toBe("Suno 1");
  });

  it("replaces all hyphens with spaces", () => {
    expect(parseSunoLabel("https://suno.com/song/lost-in-the-rain-tonight", "x")).toBe(
      "Lost in the rain tonight",
    );
  });
});
