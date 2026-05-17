/**
 * Tests for getHomophones — surfaces sibling words that share the exact same
 * full phoneme sequence as the query word (true homophones, e.g. to/too/two).
 *
 * Run: pnpm vitest run --project api-server lib/rhyme-data/src/homophones.test.ts
 */

import { describe, it, expect } from "vitest";
import { getHomophones } from "./index";

/* ─── known homophone clusters ─────────────────────────────────────────── */

describe("getHomophones — to / too / two cluster", () => {
  it("'to' returns 'too' and 'two' as homophones", () => {
    const result = getHomophones("to");
    expect(result).toContain("too");
    expect(result).toContain("two");
  });

  it("'too' returns 'to' and 'two' as homophones", () => {
    const result = getHomophones("too");
    expect(result).toContain("to");
    expect(result).toContain("two");
  });

  it("'two' returns 'to' and 'too' as homophones", () => {
    const result = getHomophones("two");
    expect(result).toContain("to");
    expect(result).toContain("too");
  });

  it("never includes the query word itself in the result", () => {
    for (const word of ["to", "too", "two"]) {
      expect(
        getHomophones(word),
        `query word '${word}' should not appear in its own homophones`,
      ).not.toContain(word);
    }
  });
});

describe("getHomophones — there / their cluster", () => {
  it("'there' returns 'their' as a homophone", () => {
    const result = getHomophones("there");
    expect(result).toContain("their");
  });

  it("'their' returns 'there' as a homophone", () => {
    const result = getHomophones("their");
    expect(result).toContain("there");
  });
});

describe("getHomophones — write / right / rite cluster", () => {
  it("'write' returns 'right' as a homophone", () => {
    const result = getHomophones("write");
    expect(result).toContain("right");
  });

  it("'right' returns 'write' as a homophone", () => {
    const result = getHomophones("right");
    expect(result).toContain("write");
  });
});

describe("getHomophones — rain / reign / rein cluster", () => {
  it("'rain' returns 'reign' as a homophone", () => {
    const result = getHomophones("rain");
    expect(result).toContain("reign");
  });

  it("'reign' returns 'rain' as a homophone", () => {
    const result = getHomophones("reign");
    expect(result).toContain("rain");
  });
});

describe("getHomophones — hear / here cluster", () => {
  it("'hear' returns 'here' as a homophone", () => {
    const result = getHomophones("hear");
    expect(result).toContain("here");
  });

  it("'here' returns 'hear' as a homophone", () => {
    const result = getHomophones("here");
    expect(result).toContain("hear");
  });
});

describe("getHomophones — edge cases", () => {
  it("returns empty array for a word with no homophones", () => {
    expect(getHomophones("unique")).toEqual([]);
    expect(getHomophones("dream")).toEqual([]);
  });

  it("returns empty array for an unknown word", () => {
    expect(getHomophones("xyznonexistent999")).toEqual([]);
  });

  it("is case-insensitive: 'To' and 'TO' resolve the same as 'to'", () => {
    expect(getHomophones("To")).toEqual(getHomophones("to"));
    expect(getHomophones("TO")).toEqual(getHomophones("to"));
  });

  it("symmetry: if B is in homophones(A) then A is in homophones(B)", () => {
    const pairs = [
      ["to", "two"],
      ["there", "their"],
      ["write", "right"],
      ["hear", "here"],
    ] as const;
    for (const [a, b] of pairs) {
      expect(getHomophones(a), `${a} should list ${b}`).toContain(b);
      expect(getHomophones(b), `${b} should list ${a}`).toContain(a);
    }
  });

  it("returned siblings are all alphabetically sorted", () => {
    for (const word of ["to", "there", "write", "rain"]) {
      const result = getHomophones(word);
      const sorted = [...result].sort();
      expect(result).toEqual(sorted);
    }
  });
});
