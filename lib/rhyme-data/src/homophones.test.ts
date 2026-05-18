/**
 * Tests for getHomophones — surfaces sibling words that share the exact same
 * full phoneme sequence as the query word (true homophones, e.g. to/too/two).
 *
 * getHomophones() is async and self-triggers the lazy load of PHONEME_HOMOPHONES
 * on first call; no prior loadHomophones() call is needed.
 *
 * Run: pnpm vitest run --project api-server lib/rhyme-data/src/homophones.test.ts
 */

import { describe, it, expect } from "vitest";
import { getHomophones } from "./index";

/* ─── known homophone clusters ─────────────────────────────────────────── */

describe("getHomophones — to / too / two cluster", () => {
  it("'to' returns 'too' and 'two' as homophones", async () => {
    const result = await getHomophones("to");
    expect(result).toContain("too");
    expect(result).toContain("two");
  });

  it("'too' returns 'to' and 'two' as homophones", async () => {
    const result = await getHomophones("too");
    expect(result).toContain("to");
    expect(result).toContain("two");
  });

  it("'two' returns 'to' and 'too' as homophones", async () => {
    const result = await getHomophones("two");
    expect(result).toContain("to");
    expect(result).toContain("too");
  });

  it("never includes the query word itself in the result", async () => {
    for (const word of ["to", "too", "two"]) {
      expect(
        await getHomophones(word),
        `query word '${word}' should not appear in its own homophones`,
      ).not.toContain(word);
    }
  });
});

describe("getHomophones — there / their cluster", () => {
  it("'there' returns 'their' as a homophone", async () => {
    const result = await getHomophones("there");
    expect(result).toContain("their");
  });

  it("'their' returns 'there' as a homophone", async () => {
    const result = await getHomophones("their");
    expect(result).toContain("there");
  });
});

describe("getHomophones — write / right / rite cluster", () => {
  it("'write' returns 'right' as a homophone", async () => {
    const result = await getHomophones("write");
    expect(result).toContain("right");
  });

  it("'right' returns 'write' as a homophone", async () => {
    const result = await getHomophones("right");
    expect(result).toContain("write");
  });
});

describe("getHomophones — rain / reign / rein cluster", () => {
  it("'rain' returns 'reign' as a homophone", async () => {
    const result = await getHomophones("rain");
    expect(result).toContain("reign");
  });

  it("'reign' returns 'rain' as a homophone", async () => {
    const result = await getHomophones("reign");
    expect(result).toContain("rain");
  });
});

describe("getHomophones — hear / here cluster", () => {
  it("'hear' returns 'here' as a homophone", async () => {
    const result = await getHomophones("hear");
    expect(result).toContain("here");
  });

  it("'here' returns 'hear' as a homophone", async () => {
    const result = await getHomophones("here");
    expect(result).toContain("hear");
  });
});

describe("getHomophones — edge cases", () => {
  it("returns empty array for a word with no homophones", async () => {
    expect(await getHomophones("unique")).toEqual([]);
    expect(await getHomophones("dream")).toEqual([]);
  });

  it("returns empty array for an unknown word", async () => {
    expect(await getHomophones("xyznonexistent999")).toEqual([]);
  });

  it("is case-insensitive: 'To' and 'TO' resolve the same as 'to'", async () => {
    expect(await getHomophones("To")).toEqual(await getHomophones("to"));
    expect(await getHomophones("TO")).toEqual(await getHomophones("to"));
  });

  it("symmetry: if B is in homophones(A) then A is in homophones(B)", async () => {
    const pairs = [
      ["to", "two"],
      ["there", "their"],
      ["write", "right"],
      ["hear", "here"],
    ] as const;
    for (const [a, b] of pairs) {
      expect(await getHomophones(a), `${a} should list ${b}`).toContain(b);
      expect(await getHomophones(b), `${b} should list ${a}`).toContain(a);
    }
  });

  it("returned siblings are all alphabetically sorted", async () => {
    for (const word of ["to", "there", "write", "rain"]) {
      const result = await getHomophones(word);
      const sorted = [...result].sort();
      expect(result).toEqual(sorted);
    }
  });
});
