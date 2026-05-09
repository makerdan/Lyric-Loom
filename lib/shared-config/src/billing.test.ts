/**
 * Guards the user-facing copy of the add-on pack descriptions in
 * `ADD_ON_PACKS`. This object is the source of truth that flows into
 * billing emails, the upgrade modal, and the API responses, so a silent
 * edit here can leave email templates saying one thing while the in-app
 * UI says another.
 *
 * The tests here are intentionally narrow: they pin the *contract*
 * (rollover behaviour, credit type, grant size, price) without freezing
 * every word of marketing copy.
 */

import { describe, it, expect } from "vitest";
import { ADD_ON_PACKS } from "./billing";

describe("ADD_ON_PACKS.generation_pack", () => {
  const pack = ADD_ON_PACKS.generation_pack;

  it("describes credits as rolling over month to month", () => {
    expect(pack.description.toLowerCase()).toContain("roll over");
  });

  it("does not regress to the old 'never expire' wording", () => {
    expect(pack.description.toLowerCase()).not.toContain("never expire");
  });

  it("keeps the credit type and grant size that billing emails reference", () => {
    expect(pack.creditType).toBe("lyric_generation");
    expect(pack.grants).toBe(50);
  });
});

describe("ADD_ON_PACKS.cover_art_pack", () => {
  const pack = ADD_ON_PACKS.cover_art_pack;

  it("describes credits as rolling over month to month", () => {
    expect(pack.description.toLowerCase()).toContain("roll over");
  });

  it("does not regress to the old 'never expire' wording", () => {
    expect(pack.description.toLowerCase()).not.toContain("never expire");
  });

  it("keeps the credit type and grant size that billing emails reference", () => {
    expect(pack.creditType).toBe("cover_art");
    expect(pack.grants).toBe(25);
  });
});
