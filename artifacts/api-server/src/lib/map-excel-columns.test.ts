import { describe, it, expect } from "vitest";
import { mapExcelRow, mapExcelRows } from "./map-excel-columns";

describe("mapExcelRow", () => {
  describe("standard column names", () => {
    it("maps lowercase column names", () => {
      const result = mapExcelRow({
        keyword: "synthwave",
        definition: "A retro-futuristic electronic music genre",
        category: "genre",
      });
      expect(result).toEqual({
        keyword: "synthwave",
        definition: "A retro-futuristic electronic music genre",
        category: "genre",
      });
    });

    it("maps Title Case column names", () => {
      const result = mapExcelRow({
        Keyword: "trap",
        Definition: "Hip-hop subgenre with heavy 808 bass",
        Category: "genre",
      });
      expect(result).toEqual({
        keyword: "trap",
        definition: "Hip-hop subgenre with heavy 808 bass",
        category: "genre",
      });
    });

    it("maps UPPERCASE column names", () => {
      const result = mapExcelRow({
        KEYWORD: "reverb",
        DEFINITION: "An audio effect simulating room echo",
        CATEGORY: "effect",
      });
      expect(result).toEqual({
        keyword: "reverb",
        definition: "An audio effect simulating room echo",
        category: "effect",
      });
    });

    it("maps 'term' as an alias for keyword", () => {
      const result = mapExcelRow({
        term: "lo-fi",
        definition: "Low-fidelity audio aesthetic",
      });
      expect(result?.keyword).toBe("lo-fi");
    });

    it("maps 'description' as an alias for definition", () => {
      const result = mapExcelRow({
        keyword: "ambient",
        description: "Atmospheric background music without strong beats",
      });
      expect(result?.definition).toBe("Atmospheric background music without strong beats");
    });
  });

  describe("missing required columns", () => {
    it("returns null when keyword is missing", () => {
      const result = mapExcelRow({
        definition: "A definition without a keyword",
        category: "genre",
      });
      expect(result).toBeNull();
    });

    it("returns null when definition is missing", () => {
      const result = mapExcelRow({
        keyword: "some term",
        category: "genre",
      });
      expect(result).toBeNull();
    });

    it("returns null for an empty row", () => {
      const result = mapExcelRow({});
      expect(result).toBeNull();
    });

    it("returns null when keyword is empty string", () => {
      const result = mapExcelRow({
        keyword: "",
        definition: "some definition",
      });
      expect(result).toBeNull();
    });

    it("returns null when definition is empty string", () => {
      const result = mapExcelRow({
        keyword: "some keyword",
        definition: "",
      });
      expect(result).toBeNull();
    });

    it("returns null when keyword is whitespace only", () => {
      const result = mapExcelRow({
        keyword: "   ",
        definition: "some definition",
      });
      expect(result).toBeNull();
    });
  });

  describe("optional category", () => {
    it("sets category to null when not provided", () => {
      const result = mapExcelRow({
        keyword: "pop",
        definition: "Popular music",
      });
      expect(result?.category).toBeNull();
    });

    it("sets category to null when category is empty string", () => {
      const result = mapExcelRow({
        keyword: "pop",
        definition: "Popular music",
        category: "",
      });
      expect(result?.category).toBeNull();
    });

    it("preserves non-empty category", () => {
      const result = mapExcelRow({
        keyword: "808",
        definition: "Roland TR-808 drum machine",
        category: "instrument",
      });
      expect(result?.category).toBe("instrument");
    });
  });

  describe("whitespace trimming", () => {
    it("trims whitespace from keyword and definition", () => {
      const result = mapExcelRow({
        keyword: "  jazz  ",
        definition: "  Improvisational music genre  ",
        category: "  genre  ",
      });
      expect(result?.keyword).toBe("jazz");
      expect(result?.definition).toBe("Improvisational music genre");
      expect(result?.category).toBe("genre");
    });
  });

  describe("non-string values", () => {
    it("converts numeric values to strings", () => {
      const result = mapExcelRow({
        keyword: 808,
        definition: "Roland drum machine",
      });
      expect(result?.keyword).toBe("808");
    });

    it("returns null for null/undefined row", () => {
      expect(mapExcelRow(null as unknown as Record<string, unknown>)).toBeNull();
    });
  });
});

describe("mapExcelRows", () => {
  it("returns empty terms and zero skipped for empty input", () => {
    const result = mapExcelRows([]);
    expect(result.terms).toEqual([]);
    expect(result.skipped).toBe(0);
  });

  it("maps multiple valid rows", () => {
    const rows = [
      { keyword: "pop", definition: "Popular music" },
      { keyword: "rock", definition: "Guitar-driven music" },
      { keyword: "jazz", definition: "Improvisational music" },
    ];
    const result = mapExcelRows(rows);
    expect(result.terms).toHaveLength(3);
    expect(result.skipped).toBe(0);
  });

  it("counts skipped rows with missing required fields", () => {
    const rows = [
      { keyword: "pop", definition: "Popular music" },
      { keyword: "incomplete" }, // missing definition
      {}, // empty row
      { keyword: "rock", definition: "Guitar-driven music" },
    ];
    const result = mapExcelRows(rows);
    expect(result.terms).toHaveLength(2);
    expect(result.skipped).toBe(2);
  });

  it("preserves order of valid rows", () => {
    const rows = [
      { keyword: "alpha", definition: "First letter" },
      { keyword: "beta", definition: "Second letter" },
    ];
    const result = mapExcelRows(rows);
    expect(result.terms[0]?.keyword).toBe("alpha");
    expect(result.terms[1]?.keyword).toBe("beta");
  });
});
