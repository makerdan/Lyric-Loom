/**
 * Tests for the phoneme-based RhymeSmith engine.
 *
 * Coverage:
 *  A. stemForRhyme — inflection stripping (15+ cases)
 *  B. getPerfectRhymes — cross-spelling phoneme accuracy (30+ words)
 *  C. getAssonanceRhymes — shared-vowel grouping
 *  D. getConsonanceRhymes — shared-consonant grouping
 *  E. RhymeSmithToolkit — full toolkit shape, assonance/consonance fields present
 *  F. getPhonemeKey — downstream consumer regression (deconstructor / song-overview)
 */

import { describe, it, expect } from "vitest";
import { RhymeSmithToolkit, getEndSoundGroup, getPhonemeKey, stemForRhyme } from "./rhyme-engine";
import { getPerfectRhymes, getAssonanceRhymes, getConsonanceRhymes } from "@workspace/rhyme-data";

/* ─────────────────────────────────────────────────────────────────────────── */
/* A. stemForRhyme                                                              */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("stemForRhyme — regular suffixes", () => {
  it("strips -ing and un-doubles consonant: running → run", () => {
    const r = stemForRhyme("running");
    expect(r.base).toBe("run");
    expect(r.suffix).toBe("ing");
  });

  it("strips -ing: fighting → fight", () => {
    const r = stemForRhyme("fighting");
    expect(r.base).toBe("fight");
    expect(r.suffix).toBe("ing");
  });

  it("strips -ing: singing → sing", () => {
    const r = stemForRhyme("singing");
    expect(r.base).toBe("sing");
    expect(r.suffix).toBe("ing");
  });

  it("strips -ing: calling → call", () => {
    const r = stemForRhyme("calling");
    expect(r.base).toBe("call");
    expect(r.suffix).toBe("ing");
  });

  it("strips -ed and un-doubles: stopped → stop", () => {
    const r = stemForRhyme("stopped");
    expect(r.base).toBe("stop");
    expect(r.suffix).toBe("ed");
  });

  it("strips -ed: walked → walk", () => {
    const r = stemForRhyme("walked");
    expect(r.base).toBe("walk");
    expect(r.suffix).toBe("ed");
  });

  it("strips -ied → y: cried → cry", () => {
    const r = stemForRhyme("cried");
    expect(r.base).toBe("cry");
    expect(r.suffix).toBe("ed");
  });

  it("strips -ies → y: tries → try", () => {
    const r = stemForRhyme("tries");
    expect(r.base).toBe("try");
    expect(r.suffix).toBe("s");
  });

  it("strips -s: rivers → river", () => {
    const r = stemForRhyme("rivers");
    expect(r.base).toBe("river");
    expect(r.suffix).toBe("s");
  });

  it("strips -er: fighter → fight", () => {
    const r = stemForRhyme("fighter");
    expect(r.base).toBe("fight");
    expect(r.suffix).toBe("er");
  });

  it("strips -est: brightest → bright", () => {
    const r = stemForRhyme("brightest");
    expect(r.base).toBe("bright");
    expect(r.suffix).toBe("est");
  });

  it("strips -iest → y: happiest → happy", () => {
    const r = stemForRhyme("happiest");
    expect(r.base).toBe("happy");
    expect(r.suffix).toBe("est");
  });

  it("strips -ness: darkness → dark", () => {
    const r = stemForRhyme("darkness");
    expect(r.base).toBe("dark");
    expect(r.suffix).toBe("ness");
  });

  it("strips -ly: slowly → slow", () => {
    const r = stemForRhyme("slowly");
    expect(r.base).toBe("slow");
    expect(r.suffix).toBe("ly");
  });

  it("preserves base with no suffix: fight → fight", () => {
    const r = stemForRhyme("fight");
    expect(r.base).toBe("fight");
    expect(r.suffix).toBe("");
  });
});

describe("stemForRhyme — irregular forms", () => {
  it("fought → fight", () => expect(stemForRhyme("fought").base).toBe("fight"));
  it("brought → bring", () => expect(stemForRhyme("brought").base).toBe("bring"));
  it("caught → catch", () => expect(stemForRhyme("caught").base).toBe("catch"));
  it("sang → sing", () => expect(stemForRhyme("sang").base).toBe("sing"));
  it("broke → break", () => expect(stemForRhyme("broke").base).toBe("break"));
  it("rode → ride", () => expect(stemForRhyme("rode").base).toBe("ride"));
  it("wrote → write", () => expect(stemForRhyme("wrote").base).toBe("write"));
  it("flew → fly", () => expect(stemForRhyme("flew").base).toBe("fly"));
  it("drew → draw", () => expect(stemForRhyme("drew").base).toBe("draw"));
  it("knew → know", () => expect(stemForRhyme("knew").base).toBe("know"));
  it("grew → grow", () => expect(stemForRhyme("grew").base).toBe("grow"));
  it("made → make", () => expect(stemForRhyme("made").base).toBe("make"));
  it("children → child", () => expect(stemForRhyme("children").base).toBe("child"));
  it("leaves → leaf", () => expect(stemForRhyme("leaves").base).toBe("leaf"));
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* B. getPerfectRhymes — phoneme accuracy (cross-spelling groupings)           */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("getPerfectRhymes — EYK group (break / steak)", () => {
  it("break and steak share the same perfect-rhyme bucket", () => {
    expect(getPerfectRhymes("break")).toContain("steak");
  });
  it("steak rhymes with break", () => {
    expect(getPerfectRhymes("steak")).toContain("break");
  });
  it("make is in the EYK group", () => {
    expect(getPerfectRhymes("break")).toContain("make");
  });
  it("wake is in the EYK group", () => {
    expect(getPerfectRhymes("break")).toContain("wake");
  });
  it("cake is in the EYK group", () => {
    expect(getPerfectRhymes("steak")).toContain("cake");
  });
});

describe("getPerfectRhymes — AHF group (enough / stuff / rough)", () => {
  it("enough rhymes with stuff", () => {
    expect(getPerfectRhymes("enough")).toContain("stuff");
  });
  it("stuff rhymes with enough", () => {
    expect(getPerfectRhymes("stuff")).toContain("enough");
  });
  it("rough is in the same group", () => {
    expect(getPerfectRhymes("enough")).toContain("rough");
  });
  it("tough is in the same group", () => {
    expect(getPerfectRhymes("stuff")).toContain("tough");
  });
});

describe("getPerfectRhymes — UW group (blue / shoe / through)", () => {
  it("blue and shoe share the UW group", () => {
    expect(getPerfectRhymes("blue")).toContain("shoe");
  });
  it("shoe rhymes with blue", () => {
    expect(getPerfectRhymes("shoe")).toContain("blue");
  });
  it("through is in the UW group", () => {
    expect(getPerfectRhymes("blue")).toContain("through");
  });
  it("true is in the UW group", () => {
    expect(getPerfectRhymes("shoe")).toContain("true");
  });
  it("new is in the UW group", () => {
    expect(getPerfectRhymes("blue")).toContain("new");
  });
});

describe("getPerfectRhymes — AYT group (light / night / right / write / bright)", () => {
  it("light rhymes with night", () => expect(getPerfectRhymes("light")).toContain("night"));
  it("right is in the group", () => expect(getPerfectRhymes("light")).toContain("right"));
  it("write is in the group", () => expect(getPerfectRhymes("night")).toContain("write"));
  it("bright is in the group", () => expect(getPerfectRhymes("fight")).toContain("bright"));
  it("delight is in the group", () => expect(getPerfectRhymes("night")).toContain("delight"));
});

describe("getPerfectRhymes — EYN group (rain / pain / train / brain)", () => {
  it("rain rhymes with pain", () => expect(getPerfectRhymes("rain")).toContain("pain"));
  it("train is in the group", () => expect(getPerfectRhymes("rain")).toContain("train"));
  it("brain is in the group", () => expect(getPerfectRhymes("pain")).toContain("brain"));
  it("remain is in the group", () => expect(getPerfectRhymes("rain")).toContain("remain"));
});

describe("getPerfectRhymes — UWM group (room / bloom / doom)", () => {
  it("room rhymes with bloom", () => expect(getPerfectRhymes("room")).toContain("bloom"));
  it("doom is in the group", () => expect(getPerfectRhymes("bloom")).toContain("doom"));
});

describe("getPerfectRhymes — IYM group (dream / stream / team / seem)", () => {
  it("dream rhymes with stream", () => expect(getPerfectRhymes("dream")).toContain("stream"));
  it("team is in the group", () => expect(getPerfectRhymes("dream")).toContain("team"));
  it("seem is in the group", () => expect(getPerfectRhymes("stream")).toContain("seem"));
});

describe("getPerfectRhymes — OWN group (own / stone / phone / alone)", () => {
  it("own rhymes with stone", () => expect(getPerfectRhymes("own")).toContain("stone"));
  it("phone is in the group", () => expect(getPerfectRhymes("stone")).toContain("phone"));
  it("alone is in the group", () => expect(getPerfectRhymes("phone")).toContain("alone"));
});

describe("getPerfectRhymes — AOL group (call / fall / hall / wall)", () => {
  it("call rhymes with fall", () => expect(getPerfectRhymes("call")).toContain("fall"));
  it("hall is in the group", () => expect(getPerfectRhymes("call")).toContain("hall"));
  it("wall is in the group", () => expect(getPerfectRhymes("fall")).toContain("wall"));
  it("small is in the group", () => expect(getPerfectRhymes("call")).toContain("small"));
  it("recall is in the group", () => expect(getPerfectRhymes("fall")).toContain("recall"));
});

describe("getPerfectRhymes — IYL group (feel / real / deal)", () => {
  it("feel rhymes with real", () => expect(getPerfectRhymes("feel")).toContain("real"));
  it("deal is in the group", () => expect(getPerfectRhymes("feel")).toContain("deal"));
  it("heal is in the group", () => expect(getPerfectRhymes("real")).toContain("heal"));
  it("steal is in the group", () => expect(getPerfectRhymes("deal")).toContain("steal"));
});

describe("getPerfectRhymes — OWL group (soul / roll)", () => {
  it("soul rhymes with roll", () => expect(getPerfectRhymes("soul")).toContain("roll"));
  it("hole is in the group", () => expect(getPerfectRhymes("soul")).toContain("hole"));
  it("whole is in the group", () => expect(getPerfectRhymes("roll")).toContain("whole"));
  it("goal is in the group", () => expect(getPerfectRhymes("soul")).toContain("goal"));
});

describe("getPerfectRhymes — OWD group (road / code / load)", () => {
  it("road rhymes with code", () => expect(getPerfectRhymes("road")).toContain("code"));
  it("load is in the group", () => expect(getPerfectRhymes("road")).toContain("load"));
  it("mode is in the group", () => expect(getPerfectRhymes("code")).toContain("mode"));
  it("explode is in the group", () => expect(getPerfectRhymes("road")).toContain("explode"));
});

describe("getPerfectRhymes — OWLD group (cold / hold / fold)", () => {
  it("cold rhymes with hold", () => expect(getPerfectRhymes("cold")).toContain("hold"));
  it("fold is in the group", () => expect(getPerfectRhymes("cold")).toContain("fold"));
  it("bold is in the group", () => expect(getPerfectRhymes("hold")).toContain("bold"));
  it("gold is in the group", () => expect(getPerfectRhymes("cold")).toContain("gold"));
});

describe("getPerfectRhymes — suffix-matching bucket ordering", () => {
  it("fighting surfaces -ing rhymes before base-form rhymes", () => {
    const results = getPerfectRhymes("fighting");
    const ingWords = results.filter((w) => w.endsWith("ing"));
    const nonIng = results.filter((w) => !w.endsWith("ing"));
    if (ingWords.length > 0 && nonIng.length > 0) {
      const firstNonIngIdx = results.indexOf(nonIng[0]!);
      const lastIngIdx = results.lastIndexOf(ingWords[ingWords.length - 1]!);
      expect(lastIngIdx).toBeLessThan(firstNonIngIdx);
    }
  });
});

describe("getPerfectRhymes — excludes input word", () => {
  it("does not include the query word itself in results", () => {
    expect(getPerfectRhymes("light")).not.toContain("light");
    expect(getPerfectRhymes("break")).not.toContain("break");
    expect(getPerfectRhymes("blue")).not.toContain("blue");
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* C. getAssonanceRhymes                                                        */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("getAssonanceRhymes — shared stressed vowel, different consonants", () => {
  it("light (AY) shares assonance with ride (AYD group)", () => {
    const a = getAssonanceRhymes("light");
    expect(a).toContain("ride");
  });

  it("assonance for light does not include night (that's a perfect rhyme)", () => {
    const perfect = getPerfectRhymes("light");
    const assonance = getAssonanceRhymes("light");
    const overlap = assonance.filter((w) => perfect.includes(w));
    expect(overlap.length).toBe(0);
  });

  it("rain (EY) shares assonance with day (EY group)", () => {
    const a = getAssonanceRhymes("rain");
    expect(a).toContain("day");
  });

  it("dream (IY) shares assonance with deep (IYP group)", () => {
    const a = getAssonanceRhymes("dream");
    expect(a).toContain("deep");
  });

  it("returns empty array for unknown word", () => {
    expect(getAssonanceRhymes("xyzqq")).toHaveLength(0);
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* D. getConsonanceRhymes                                                       */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("getConsonanceRhymes — shared final consonant, different vowels", () => {
  it("light (T consonant) shares consonance with other T-final groups (late/great/note/bit)", () => {
    const c = getConsonanceRhymes("light");
    // AYT → keyConsonant "T"; EYT, IHT, OWT, AOT also end in "T" — all non-perfect rhymes
    expect(
      c.some((w) =>
        ["late", "great", "fate", "state", "note", "vote", "bit", "hit", "sit"].includes(w),
      ),
    ).toBe(true);
  });

  it("consonance for break (K) includes words ending in K from other vowel groups", () => {
    const c = getConsonanceRhymes("break");
    const kWords = c.filter((w) => w.match(/[ck]$/));
    expect(kWords.length).toBeGreaterThan(0);
  });

  it("does not include perfect rhymes of the same word", () => {
    const perfect = getPerfectRhymes("break");
    const consonance = getConsonanceRhymes("break");
    const overlap = consonance.filter((w) => perfect.includes(w));
    expect(overlap.length).toBe(0);
  });

  it("returns empty array for unknown word", () => {
    expect(getConsonanceRhymes("xyzqq")).toHaveLength(0);
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* E. RhymeSmithToolkit — full shape including new fields                       */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("RhymeSmithToolkit.getToolkit — result shape", () => {
  const toolkit = new RhymeSmithToolkit();

  it("result has all expected keys", () => {
    const r = toolkit.getToolkit("the light fades", "light");
    expect(r).toHaveProperty("perfect");
    expect(r).toHaveProperty("slant");
    expect(r).toHaveProperty("multisyllabic");
    expect(r).toHaveProperty("internal");
    expect(r).toHaveProperty("assonance");
    expect(r).toHaveProperty("consonance");
    expect(r).toHaveProperty("rhymingSynonyms");
    expect(r).toHaveProperty("plainSynonyms");
  });

  it("perfect rhymes for 'break' include 'steak'", () => {
    const r = toolkit.getToolkit("break", "break");
    const words = r.perfect.map((s) => s.word);
    expect(words).toContain("steak");
  });

  it("perfect rhymes for 'enough' include 'stuff'", () => {
    const r = toolkit.getToolkit("enough", "enough");
    const words = r.perfect.map((s) => s.word);
    expect(words).toContain("stuff");
  });

  it("perfect rhymes for 'blue' include 'shoe'", () => {
    const r = toolkit.getToolkit("blue", "blue");
    const words = r.perfect.map((s) => s.word);
    expect(words).toContain("shoe");
  });

  it("assonance array is present and is an array", () => {
    const r = toolkit.getToolkit("dream", "dream");
    expect(Array.isArray(r.assonance)).toBe(true);
  });

  it("consonance array is present and is an array", () => {
    const r = toolkit.getToolkit("dream", "dream");
    expect(Array.isArray(r.consonance)).toBe(true);
  });

  it("rhymingSynonyms and plainSynonyms are empty (AI-only fields)", () => {
    const r = toolkit.getToolkit("light", "light");
    expect(r.rhymingSynonyms).toHaveLength(0);
    expect(r.plainSynonyms).toHaveLength(0);
  });

  it("each suggestion has word, syllables, and suitability", () => {
    const r = toolkit.getToolkit("the night falls", "night");
    for (const s of r.perfect) {
      expect(s).toHaveProperty("word");
      expect(s).toHaveProperty("syllables");
      expect(s.suitability).toHaveProperty("total");
    }
  });

  it("does not include the target word in any category", () => {
    const r = toolkit.getToolkit("I feel the pain", "pain");
    const allWords = [
      ...r.perfect,
      ...r.slant,
      ...r.multisyllabic,
      ...r.internal,
      ...r.assonance,
      ...r.consonance,
    ].map((s) => s.word);
    expect(allWords).not.toContain("pain");
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* F. getPhonemeKey — downstream regression                                     */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("getPhonemeKey — consistent keys for downstream consumers", () => {
  it("break and steak map to the same key", () => {
    expect(getPhonemeKey("break")).toBe(getPhonemeKey("steak"));
  });

  it("enough and stuff map to the same key", () => {
    expect(getPhonemeKey("enough")).toBe(getPhonemeKey("stuff"));
  });

  it("blue and shoe map to the same key", () => {
    expect(getPhonemeKey("blue")).toBe(getPhonemeKey("shoe"));
  });

  it("light, night, right all map to the same key", () => {
    const k = getPhonemeKey("light");
    expect(k).toBe(getPhonemeKey("night"));
    expect(k).toBe(getPhonemeKey("right"));
  });

  it("rain, pain, brain all map to the same key", () => {
    const k = getPhonemeKey("rain");
    expect(k).toBe(getPhonemeKey("pain"));
    expect(k).toBe(getPhonemeKey("brain"));
  });

  it("dream, stream, team all map to the same key", () => {
    const k = getPhonemeKey("dream");
    expect(k).toBe(getPhonemeKey("stream"));
    expect(k).toBe(getPhonemeKey("team"));
  });

  it("returns a non-empty string for known words", () => {
    expect(getPhonemeKey("light").length).toBeGreaterThan(0);
    expect(getPhonemeKey("rain").length).toBeGreaterThan(0);
    expect(getPhonemeKey("move").length).toBeGreaterThan(0);
  });

  it("returns empty string for unknown gibberish", () => {
    expect(getPhonemeKey("xzqvw")).toBe("");
  });

  it("is case-insensitive", () => {
    expect(getPhonemeKey("Break")).toBe(getPhonemeKey("break"));
    expect(getPhonemeKey("NIGHT")).toBe(getPhonemeKey("night"));
  });

  it("handles inflected forms via stemming: fighting → same key as fight", () => {
    expect(getPhonemeKey("fighting")).toBe(getPhonemeKey("fight"));
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* Legacy fallback — getEndSoundGroup still operates for unknown words          */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("getEndSoundGroup — legacy fallback still works", () => {
  it("maps '-ight' words to AIT group", () => {
    expect(getEndSoundGroup("light")).toBe("AIT");
    expect(getEndSoundGroup("night")).toBe("AIT");
  });
  it("maps '-ing' words to ING group", () => {
    expect(getEndSoundGroup("sing")).toBe("ING");
    expect(getEndSoundGroup("ring")).toBe("ING");
  });
  it("maps '-ation' to ATION group", () => {
    expect(getEndSoundGroup("salvation")).toBe("ATION");
    expect(getEndSoundGroup("creation")).toBe("ATION");
  });
});
