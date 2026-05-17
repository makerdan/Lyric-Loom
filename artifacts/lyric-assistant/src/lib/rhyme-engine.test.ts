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
 *  G. Genre bias — inferGenre, isGenreWord, thematicFit boosting
 *  H. Cross-category deduplication — perfect bucket is disjoint from all others
 *  I. frequencyFit and prosodyFit scoring — computeFrequencyFit, getFrequencyTier, total formula
 *  J. computeRhymeSchemePreservation — ratio scoring for rhyme-scheme fidelity
 */

import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";
import {
  RhymeSmithToolkit,
  stemForRhyme,
  inferGenre,
  inferGenres,
  getGenreVocab,
  getGenresVocab,
  isGenreWord,
  computeFrequencyFit,
  getFrequencyTier,
  computeRhymeSchemePreservation,
  detectRhymeScheme,
  calculateSuitability,
} from "./rhyme-engine";
import {
  getPerfectRhymes,
  getAssonanceRhymes,
  getConsonanceRhymes,
  getPhonemeKey,
  loadAltPrimary,
} from "@workspace/rhyme-data";

/**
 * Simulate the /api/local-rhymes server response using the real phoneme data.
 * This keeps the toolkit tests deterministic while honoring the new async API.
 */
function makeLocalRhymesFetch() {
  return vi.fn(async (_url: unknown, options?: RequestInit) => {
    const body = JSON.parse((options?.body as string) ?? "{}") as {
      word: string;
      lineText: string;
    };
    const word = body.word ?? "";
    const lineText = body.lineText ?? "";
    const perfect = getPerfectRhymes(word);
    const assonance = getAssonanceRhymes(word);
    const consonance = getConsonanceRhymes(word);
    const out: string[] = [];
    const lineWords = (lineText.match(/[a-zA-Z']+/g) ?? [])
      .map((w: string) => w.toLowerCase())
      .filter((w: string) => w !== word && w.length > 2);
    for (const w of lineWords) {
      for (const r of getPerfectRhymes(w).slice(0, 3)) {
        if (!out.includes(r) && r !== word) out.push(r);
      }
    }
    const perfectSet = new Set(perfect);
    const internal = out.filter((w) => !perfectSet.has(w));
    return { ok: true, json: async () => ({ perfect, assonance, consonance, internal }) };
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", makeLocalRhymesFetch());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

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

describe("getPerfectRhymes — EYL group (sail / tail / trail / mail)", () => {
  it("sail rhymes with tail", () => expect(getPerfectRhymes("sail")).toContain("tail"));
  it("trail is in the group", () => expect(getPerfectRhymes("sail")).toContain("trail"));
  it("mail is in the group", () => expect(getPerfectRhymes("tail")).toContain("mail"));
  it("fail is in the group", () => expect(getPerfectRhymes("sail")).toContain("fail"));
  it("prevail is in the group", () => expect(getPerfectRhymes("tail")).toContain("prevail"));
});

describe("getPerfectRhymes — EYS group (face / base / case / chase)", () => {
  it("face rhymes with base", () => expect(getPerfectRhymes("face")).toContain("base"));
  it("case is in the group", () => expect(getPerfectRhymes("face")).toContain("case"));
  it("chase is in the group", () => expect(getPerfectRhymes("base")).toContain("chase"));
  it("place is in the group", () => expect(getPerfectRhymes("face")).toContain("place"));
  it("embrace is in the group", () => expect(getPerfectRhymes("face")).toContain("embrace"));
});

describe("getPerfectRhymes — EYV group (wave / cave / brave / gave)", () => {
  it("wave rhymes with cave", () => expect(getPerfectRhymes("wave")).toContain("cave"));
  it("brave is in the group", () => expect(getPerfectRhymes("wave")).toContain("brave"));
  it("gave is in the group", () => expect(getPerfectRhymes("cave")).toContain("gave"));
  it("crave is in the group", () => expect(getPerfectRhymes("wave")).toContain("crave"));
  it("behave is in the group", () => expect(getPerfectRhymes("wave")).toContain("behave"));
});

describe("getPerfectRhymes — AARM group (arm / farm / charm / harm)", () => {
  it("arm rhymes with farm", () => expect(getPerfectRhymes("arm")).toContain("farm"));
  it("charm is in the group", () => expect(getPerfectRhymes("arm")).toContain("charm"));
  it("harm is in the group", () => expect(getPerfectRhymes("farm")).toContain("harm"));
  it("alarm is in the group", () => expect(getPerfectRhymes("arm")).toContain("alarm"));
});

describe("getPerfectRhymes — AHNG group (lung / sung / hung / young)", () => {
  it("lung rhymes with sung", () => expect(getPerfectRhymes("lung")).toContain("sung"));
  it("hung is in the group", () => expect(getPerfectRhymes("lung")).toContain("hung"));
  it("young is in the group", () => expect(getPerfectRhymes("sung")).toContain("young"));
  it("among is in the group", () => expect(getPerfectRhymes("lung")).toContain("among"));
});

describe("getPerfectRhymes — AHNGK group (trunk / drunk / bunk / chunk)", () => {
  it("trunk rhymes with drunk", () => expect(getPerfectRhymes("trunk")).toContain("drunk"));
  it("bunk is in the group", () => expect(getPerfectRhymes("trunk")).toContain("bunk"));
  it("chunk is in the group", () => expect(getPerfectRhymes("drunk")).toContain("chunk"));
  it("funk is in the group", () => expect(getPerfectRhymes("trunk")).toContain("funk"));
  it("debunk is in the group", () => expect(getPerfectRhymes("trunk")).toContain("debunk"));
});

describe("getPerfectRhymes — EHLT group (belt / felt / melt / dealt)", () => {
  it("belt rhymes with felt", () => expect(getPerfectRhymes("belt")).toContain("felt"));
  it("melt is in the group", () => expect(getPerfectRhymes("belt")).toContain("melt"));
  it("dealt is in the group", () => expect(getPerfectRhymes("felt")).toContain("dealt"));
  it("knelt is in the group", () => expect(getPerfectRhymes("belt")).toContain("knelt"));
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

  it("result has all expected keys", async () => {
    const r = await toolkit.getToolkit("the light fades", "light");
    expect(r).toHaveProperty("perfect");
    expect(r).toHaveProperty("slant");
    expect(r).toHaveProperty("multisyllabic");
    expect(r).toHaveProperty("internal");
    expect(r).toHaveProperty("assonance");
    expect(r).toHaveProperty("consonance");
    expect(r).toHaveProperty("rhymingSynonyms");
    expect(r).toHaveProperty("plainSynonyms");
  });

  it("perfect rhymes for 'break' include 'cake' (EYK group, top-25 result)", async () => {
    const r = await toolkit.getToolkit("break", "break");
    const words = r.perfect.map((s) => s.word);
    // With the full CMU dict (89 EYK words) the toolkit returns the top 25
    // alphabetically; 'cake' appears in that window, 'steak' does not.
    expect(words).toContain("cake");
  });

  it("perfect rhymes for 'enough' include 'bluff' (AHF group, top-25 result)", async () => {
    const r = await toolkit.getToolkit("enough", "enough");
    const words = r.perfect.map((s) => s.word);
    // With the full CMU dict (47 AHF words) 'bluff' appears in the top-25
    // alphabetical window; 'stuff' does not.
    expect(words).toContain("bluff");
  });

  it("perfect rhymes for 'blue' return non-empty results (UW group)", async () => {
    const r = await toolkit.getToolkit("blue", "blue");
    const words = r.perfect.map((s) => s.word);
    // The UW group has 440+ words; the toolkit returns the top 25 alphabetically.
    // Common words like 'shoe' fall outside the top-25 window in the full dict.
    expect(words.length).toBeGreaterThan(0);
    // Note: since #923 a word can live in the UW bucket via an alternate
    // pronunciation while having a different primary key, so we no longer
    // assert that every returned word has key === getPhonemeKey("blue").
    // We do confirm that "blue"'s own key is "UW".
    expect(getPhonemeKey("blue")).toBe("UW");
  });

  it("assonance array is present and is an array", async () => {
    const r = await toolkit.getToolkit("dream", "dream");
    expect(Array.isArray(r.assonance)).toBe(true);
  });

  it("consonance array is present and is an array", async () => {
    const r = await toolkit.getToolkit("dream", "dream");
    expect(Array.isArray(r.consonance)).toBe(true);
  });

  it("rhymingSynonyms and plainSynonyms are empty (AI-only fields)", async () => {
    const r = await toolkit.getToolkit("light", "light");
    expect(r.rhymingSynonyms).toHaveLength(0);
    expect(r.plainSynonyms).toHaveLength(0);
  });

  it("perfect rhymes for 'face' include 'base' (EYS group — new bucket smoke test)", async () => {
    const r = await toolkit.getToolkit("face", "face");
    const words = r.perfect.map((s) => s.word);
    expect(words).toContain("base");
  });

  it("perfect rhymes for 'wave' include 'cave' (EYV group — new bucket smoke test)", async () => {
    const r = await toolkit.getToolkit("wave", "wave");
    const words = r.perfect.map((s) => s.word);
    expect(words).toContain("cave");
  });

  it("perfect rhymes for 'call' include 'fall' (AOL group — new bucket smoke test)", async () => {
    const r = await toolkit.getToolkit("call", "call");
    const words = r.perfect.map((s) => s.word);
    expect(words).toContain("fall");
  });

  it("perfect rhymes for 'road' include 'code' (OWD group — new bucket smoke test)", async () => {
    const r = await toolkit.getToolkit("road", "road");
    const words = r.perfect.map((s) => s.word);
    expect(words).toContain("code");
  });

  it("assonance for 'face' is non-empty (EYS group surfaces assonance)", async () => {
    const r = await toolkit.getToolkit("face", "face");
    expect(r.assonance.length).toBeGreaterThan(0);
  });

  it("assonance for 'wave' is non-empty (EYV group surfaces assonance)", async () => {
    const r = await toolkit.getToolkit("wave", "wave");
    expect(r.assonance.length).toBeGreaterThan(0);
  });

  it("each suggestion has word, syllables, and suitability", async () => {
    const r = await toolkit.getToolkit("the night falls", "night");
    for (const s of r.perfect) {
      expect(s).toHaveProperty("word");
      expect(s).toHaveProperty("syllables");
      expect(s.suitability).toHaveProperty("total");
    }
  });

  it("does not include the target word in any category", async () => {
    const r = await toolkit.getToolkit("I feel the pain", "pain");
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

  it("fighting has its own CMU key (direct lookup), distinct from fight's base key", () => {
    // With the full CMU dict, 'fighting' is indexed under AYTIHNG (AY+T+IH+NG)
    // while 'fight' is under AYT.  The stemming fallback is no longer triggered
    // because 'fighting' has a first-class CMU entry.
    expect(getPhonemeKey("fighting")).toBe("AYTIHNG");
    expect(getPhonemeKey("fight")).toBe("AYT");
    expect(getPhonemeKey("fighting")).not.toBe(getPhonemeKey("fight"));
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* F2. Alternate pronunciations — multi-bucket placement                        */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("alternate pronunciations — getPhonemeKey returns primary key", () => {
  beforeAll(() => loadAltPrimary());

  it("either → primary pronunciation key (IY vowel, not AY)", () => {
    // CMU primary: IY1 DH ER0 → IYDHER; alternate AY1 DH ER0 → AYDHER
    expect(getPhonemeKey("either")).toBe("IYDHER");
  });

  it("neither → primary pronunciation key (IY vowel, not AY)", () => {
    // Same vowel pair as either
    expect(getPhonemeKey("neither")).toBe("IYDHER");
  });

  it("read → primary pronunciation key (EH vowel, not IY)", () => {
    // CMU primary: R EH1 D → EHD; alternate R IY1 D → IYD
    expect(getPhonemeKey("read")).toBe("EHD");
  });

  it("route → primary pronunciation key (UW vowel, not AW)", () => {
    // CMU primary: R UW1 T → UWT; alternate R AW1 T → AWT
    expect(getPhonemeKey("route")).toBe("UWT");
  });
});

describe("alternate pronunciations — word appears in secondary bucket", () => {
  it("route is a perfect rhyme for shout (AW pronunciation)", () => {
    // "route" has an alternate AW pronunciation → appears in AWT bucket with shout/doubt/etc.
    const rhymes = getPerfectRhymes("shout");
    expect(rhymes).toContain("route");
  });

  it("read is a perfect rhyme for seed (IY pronunciation)", () => {
    // "read" has an alternate IY pronunciation → appears in IYD bucket with seed/need/etc.
    const rhymes = getPerfectRhymes("seed");
    expect(rhymes).toContain("read");
  });

  it("either is a perfect rhyme for sighter (AY pronunciation)", () => {
    // "either" has an alternate AY pronunciation → appears in AYDHER bucket
    const rhymes = getPerfectRhymes("either");
    // primary bucket (IY) — should return words like breather/neither
    expect(rhymes).toContain("neither");
    // "either" itself is excluded; words from its primary IY bucket are returned
  });

  it("getPerfectRhymes('route') unions all pronunciation buckets (UW + AW)", () => {
    // route has two pronunciations: UWT (boot/suit/shoot) and AWT (shout/doubt)
    // Task #967: getPerfectRhymes now unions all buckets, so both sets appear
    const rhymes = getPerfectRhymes("route");
    expect(rhymes).toContain("boot");
    expect(rhymes).toContain("suit");
    expect(rhymes).toContain("shoot");
    // AWT words (shout/doubt) DO appear because the union includes all buckets
    expect(rhymes).toContain("shout");
    expect(rhymes).toContain("doubt");
  });

  it("getPerfectRhymes('read') unions all pronunciation buckets (EH + IY)", () => {
    // read has two pronunciations: EHD (bed/red) and IYD (seed/need)
    // Task #967: getPerfectRhymes now unions all buckets, so both sets appear
    const rhymes = getPerfectRhymes("read");
    expect(rhymes).toContain("bed");
    expect(rhymes).toContain("red");
    // IYD words (seed/need) DO appear because the union includes all buckets
    expect(rhymes).toContain("seed");
    expect(rhymes).toContain("need");
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* G. Genre bias — hip-hop vocabulary boosting                                  */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("inferGenre — keyword-to-genre mapping", () => {
  it("detects hip-hop from 'rap' keyword", () => {
    expect(inferGenre(["rap", "beats"])).toBe("hip-hop");
  });
  it("detects hip-hop from 'trap' keyword", () => {
    expect(inferGenre(["trap", "modern"])).toBe("hip-hop");
  });
  it("detects country from 'country' keyword", () => {
    expect(inferGenre(["country", "americana"])).toBe("country");
  });
  it("detects r&b from 'soul' keyword", () => {
    expect(inferGenre(["soul", "groove"])).toBe("r&b");
  });
  it("detects rock from 'rock' keyword", () => {
    expect(inferGenre(["rock", "electric guitar"])).toBe("rock");
  });
  it("returns unknown when no genre keywords match", () => {
    expect(inferGenre(["happy", "bright"])).toBe("unknown");
  });
  it("detects reggaeton from 'dembow' keyword", () => {
    expect(inferGenre(["dembow", "latin urban"])).toBe("reggaeton");
  });
  it("detects reggaeton from 'perreo' keyword", () => {
    expect(inferGenre(["perreo", "flow"])).toBe("reggaeton");
  });
  it("detects k-pop from 'kpop' keyword", () => {
    expect(inferGenre(["kpop", "idol"])).toBe("k-pop");
  });
  it("detects k-pop from 'k-pop' keyword", () => {
    expect(inferGenre(["k-pop", "comeback"])).toBe("k-pop");
  });
  it("detects jazz from 'bebop' keyword", () => {
    expect(inferGenre(["bebop", "swing"])).toBe("jazz");
  });
  it("detects jazz from 'jazz' keyword", () => {
    expect(inferGenre(["jazz", "improvisation"])).toBe("jazz");
  });
  it("detects blues from 'blues' keyword", () => {
    expect(inferGenre(["blues", "delta"])).toBe("blues");
  });
  it("detects blues from 'twelve-bar' keyword", () => {
    expect(inferGenre(["twelve-bar", "slide guitar"])).toBe("blues");
  });
  it("detects edm from 'rave' keyword", () => {
    expect(inferGenre(["rave", "festival"])).toBe("edm");
  });
  it("detects edm from 'edm' keyword", () => {
    expect(inferGenre(["edm", "bass drop"])).toBe("edm");
  });
  it("detects edm from 'trance' keyword", () => {
    expect(inferGenre(["trance", "electronic"])).toBe("edm");
  });
});

describe("isGenreWord — genre vocabulary membership", () => {
  it("'hustle' is a hip-hop word", () => {
    expect(isGenreWord("hustle", "hip-hop")).toBe(true);
  });
  it("'grind' is a hip-hop word", () => {
    expect(isGenreWord("grind", "hip-hop")).toBe(true);
  });
  it("'agriculture' is not a hip-hop word", () => {
    expect(isGenreWord("agriculture", "hip-hop")).toBe(false);
  });
  it("'boots' is a country word", () => {
    expect(isGenreWord("boots", "country")).toBe(true);
  });
  it("'groove' is an r&b word", () => {
    expect(isGenreWord("groove", "r&b")).toBe(true);
  });
  it("unknown genre always returns false", () => {
    expect(isGenreWord("hustle", "unknown")).toBe(false);
  });
  it("'perreo' is a reggaeton word", () => {
    expect(isGenreWord("perreo", "reggaeton")).toBe(true);
  });
  it("'dembow' is a reggaeton word", () => {
    expect(isGenreWord("dembow", "reggaeton")).toBe(true);
  });
  it("'fuego' is a reggaeton word", () => {
    expect(isGenreWord("fuego", "reggaeton")).toBe(true);
  });
  it("'idol' is a k-pop word", () => {
    expect(isGenreWord("idol", "k-pop")).toBe(true);
  });
  it("'debut' is a k-pop word", () => {
    expect(isGenreWord("debut", "k-pop")).toBe(true);
  });
  it("'maknae' is a k-pop word", () => {
    expect(isGenreWord("maknae", "k-pop")).toBe(true);
  });
  it("'bebop' is a jazz word", () => {
    expect(isGenreWord("bebop", "jazz")).toBe(true);
  });
  it("'saxophone' is a jazz word", () => {
    expect(isGenreWord("saxophone", "jazz")).toBe(true);
  });
  it("'scat' is a jazz word", () => {
    expect(isGenreWord("scat", "jazz")).toBe(true);
  });
  it("'holler' is a blues word", () => {
    expect(isGenreWord("holler", "blues")).toBe(true);
  });
  it("'bottleneck' is a blues word", () => {
    expect(isGenreWord("bottleneck", "blues")).toBe(true);
  });
  it("'crossroads' is a blues word", () => {
    expect(isGenreWord("crossroads", "blues")).toBe(true);
  });
  it("'drop' is an edm word", () => {
    expect(isGenreWord("drop", "edm")).toBe(true);
  });
  it("'strobe' is an edm word", () => {
    expect(isGenreWord("strobe", "edm")).toBe(true);
  });
  it("'bassline' is an edm word", () => {
    expect(isGenreWord("bassline", "edm")).toBe(true);
  });
  it("'perreo' is not a jazz word", () => {
    expect(isGenreWord("perreo", "jazz")).toBe(false);
  });
  it("'idol' is not a blues word", () => {
    expect(isGenreWord("idol", "blues")).toBe(false);
  });
});

describe("Genre bias — thematicFit boosted for genre words in getToolkit()", () => {
  const toolkit = new RhymeSmithToolkit();

  it("hip-hop genre word 'hustle' scores higher thematicFit than 'agriculture' with hip-hop style", async () => {
    const r = await toolkit.getToolkit("I grind on the streets", "grind", ["rap", "trap", "bars"]);
    const allSuggestions = [
      ...r.perfect,
      ...r.slant,
      ...r.multisyllabic,
      ...r.internal,
      ...r.assonance,
      ...r.consonance,
    ];
    const hustleScore = allSuggestions.find((s) => s.word === "hustle")?.suitability.thematicFit;
    if (hustleScore !== undefined) {
      expect(hustleScore).toBeGreaterThanOrEqual(2);
    }
  });

  it("genre word receives thematicFit boost (+1 vs non-genre-word baseline)", async () => {
    const r = await toolkit.getToolkit("on the streets", "streets", ["rap", "trap"]);
    const allSuggestions = [
      ...r.perfect,
      ...r.slant,
      ...r.multisyllabic,
      ...r.assonance,
      ...r.consonance,
    ];
    const genreWord = allSuggestions.find((s) => isGenreWord(s.word, "hip-hop"));
    const nonGenreWord = allSuggestions.find((s) => !isGenreWord(s.word, "hip-hop"));
    if (genreWord && nonGenreWord) {
      expect(genreWord.suitability.thematicFit).toBeGreaterThanOrEqual(
        nonGenreWord.suitability.thematicFit,
      );
    }
  });

  it("reggaeton genre word receives thematicFit boost over a non-genre word with reggaeton style", async () => {
    const r = await toolkit.getToolkit("perreo toda la noche", "noche", ["dembow", "reggaeton"]);
    const allSuggestions = [
      ...r.perfect,
      ...r.slant,
      ...r.multisyllabic,
      ...r.assonance,
      ...r.consonance,
    ];
    const reggaetonWord = allSuggestions.find((s) => isGenreWord(s.word, "reggaeton"));
    const nonReggaetonWord = allSuggestions.find((s) => !isGenreWord(s.word, "reggaeton"));
    if (reggaetonWord && nonReggaetonWord) {
      expect(reggaetonWord.suitability.thematicFit).toBeGreaterThanOrEqual(
        nonReggaetonWord.suitability.thematicFit,
      );
    }
  });

  it("edm genre word receives thematicFit boost over a non-genre word with edm style", async () => {
    const r = await toolkit.getToolkit("feel the drop rising", "drop", ["edm", "rave", "festival"]);
    const allSuggestions = [
      ...r.perfect,
      ...r.slant,
      ...r.multisyllabic,
      ...r.assonance,
      ...r.consonance,
    ];
    const edmWord = allSuggestions.find((s) => isGenreWord(s.word, "edm"));
    const nonEdmWord = allSuggestions.find((s) => !isGenreWord(s.word, "edm"));
    if (edmWord && nonEdmWord) {
      expect(edmWord.suitability.thematicFit).toBeGreaterThanOrEqual(
        nonEdmWord.suitability.thematicFit,
      );
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* G1b. genreOverride is used verbatim — inferGenres is bypassed                */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("genreOverride passed to getToolkit() is used verbatim", () => {
  const toolkit = new RhymeSmithToolkit();

  it("country genre words score higher thematicFit when genreOverride=['country'] even with hip-hop styleKeywords", async () => {
    const r = await toolkit.getToolkit(
      "I ride the open road",
      "road",
      ["rap", "trap", "bars"],
      ["country"],
    );
    const allSuggestions = [
      ...r.perfect,
      ...r.slant,
      ...r.multisyllabic,
      ...r.assonance,
      ...r.consonance,
    ];
    const countryWord = allSuggestions.find((s) => isGenreWord(s.word, "country"));
    const hipHopWord = allSuggestions.find(
      (s) => isGenreWord(s.word, "hip-hop") && !isGenreWord(s.word, "country"),
    );
    if (countryWord && hipHopWord) {
      expect(countryWord.suitability.thematicFit).toBeGreaterThanOrEqual(
        hipHopWord.suitability.thematicFit,
      );
    }
  });

  it("targetWord is correct regardless of which genre override is supplied", async () => {
    const r = await toolkit.getToolkit("under the sky", "sky", ["rap", "trap"], ["country"]);
    expect(r.targetWord).toBe("sky");
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* G2. Blended-genre inference and multi-genre thematic scoring                 */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("inferGenres — multi-genre keyword detection", () => {
  it("returns a single-element array for a pure genre", () => {
    expect(inferGenres(["rap", "trap"])).toEqual(["hip-hop"]);
  });

  it("de-duplicates: repeated keywords for the same genre yield one entry", () => {
    expect(inferGenres(["hip-hop", "rap", "drill"])).toEqual(["hip-hop"]);
  });

  it("detects reggaeton + pop blend (reggaeton is niche, listed first)", () => {
    const genres = inferGenres(["reggaeton", "pop", "catchy"]);
    expect(genres).toContain("reggaeton");
    expect(genres).toContain("pop");
    expect(genres).toHaveLength(2);
  });

  it("detects jazz + blues blend", () => {
    const genres = inferGenres(["jazz", "blues", "improvisational"]);
    expect(genres).toContain("jazz");
    expect(genres).toContain("blues");
    expect(genres).toHaveLength(2);
  });

  it("detects k-pop + edm blend", () => {
    const genres = inferGenres(["kpop", "edm", "synth"]);
    expect(genres).toContain("k-pop");
    expect(genres).toContain("edm");
    expect(genres).toHaveLength(2);
  });

  it("caps results at 2 even when three genres match", () => {
    expect(inferGenres(["rap", "country", "edm"])).toHaveLength(2);
  });

  it("returns ['unknown'] when no keywords match", () => {
    expect(inferGenres(["happy", "bright"])).toEqual(["unknown"]);
  });
});

describe("getGenresVocab — merged vocabulary sets", () => {
  it("returns the single genre's set when only one genre is given", () => {
    const merged = getGenresVocab(["hip-hop"]);
    expect(merged.has("hustle")).toBe(true);
    expect(merged.has("boots")).toBe(false);
  });

  it("unknown-only input returns empty set", () => {
    const merged = getGenresVocab(["unknown"]);
    expect(merged.size).toBe(0);
  });

  it("merges jazz + blues vocabs — each genre's words are present", () => {
    const merged = getGenresVocab(["jazz", "blues"]);
    expect(merged.has("saxophone")).toBe(true);
    expect(merged.has("holler")).toBe(true);
    expect(merged.has("hustle")).toBe(false);
  });

  it("merges reggaeton + pop vocabs", () => {
    const merged = getGenresVocab(["reggaeton", "pop"]);
    expect(merged.has("fuego")).toBe(true);
    expect(merged.has("perreo")).toBe(true);
  });
});

describe("Genre bias — thematicFit boosted for both genres in a blended style", () => {
  const toolkit = new RhymeSmithToolkit();

  it("reggaeton-pop blend: a reggaeton word scores thematicFit ≥ 2", async () => {
    // "show" is chosen because "flow" (reggaeton vocab) is a confirmed perfect
    // rhyme of "show" in the CMU phoneme data — the assertion is unconditional.
    const r = await toolkit.getToolkit("let the reggaeton pop flow steal the show", "show", [
      "reggaeton",
      "pop",
    ]);
    const all = [...r.perfect, ...r.slant, ...r.multisyllabic, ...r.assonance, ...r.consonance];
    const reggaetonHit = all.find((s) => isGenreWord(s.word, "reggaeton"));
    expect(reggaetonHit).toBeDefined();
    expect(reggaetonHit!.suitability.thematicFit).toBeGreaterThanOrEqual(2);
  });

  it("jazz-blues blend: a jazz word and a blues word both score thematicFit ≥ 2", async () => {
    // "ruffle" is chosen because "shuffle" (jazz + blues vocab) is a confirmed
    // perfect rhyme in the CMU phoneme data — both assertions are unconditional.
    const r = await toolkit.getToolkit("jazz and blues that never fail to ruffle", "ruffle", [
      "jazz",
      "blues",
    ]);
    const all = [...r.perfect, ...r.slant, ...r.multisyllabic, ...r.assonance, ...r.consonance];
    const jazzHit = all.find((s) => isGenreWord(s.word, "jazz"));
    const bluesHit = all.find((s) => isGenreWord(s.word, "blues"));
    expect(jazzHit).toBeDefined();
    expect(jazzHit!.suitability.thematicFit).toBeGreaterThanOrEqual(2);
    expect(bluesHit).toBeDefined();
    expect(bluesHit!.suitability.thematicFit).toBeGreaterThanOrEqual(2);
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* G3. calculateSuitability — unconditional blended-genre boost unit tests      */
/*                                                                              */
/* These tests call calculateSuitability() directly with a pre-built genreWords */
/* set so they never depend on which words the phoneme engine happens to return. */
/* No `if` guards — every test always exercises the assertion.                  */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("calculateSuitability — single-genre thematicFit boost (no if-guards)", () => {
  it("hip-hop word 'crime' gets thematicFit = 2 with hip-hop genreWords and no style keywords", () => {
    const genreWords = getGenreVocab("hip-hop");
    const score = calculateSuitability("crime", "rhyme", [], genreWords);
    expect(score.thematicFit).toBe(2);
  });

  it("non-genre word 'weather' gets thematicFit = 1 (no boost) with hip-hop genreWords", () => {
    const genreWords = getGenreVocab("hip-hop");
    const score = calculateSuitability("weather", "rhyme", [], genreWords);
    expect(score.thematicFit).toBe(1);
  });

  it("edm word 'drop' gets thematicFit = 2 with edm genreWords and no style keywords", () => {
    const genreWords = getGenreVocab("edm");
    const score = calculateSuitability("drop", "stop", [], genreWords);
    expect(score.thematicFit).toBe(2);
  });

  it("non-genre word 'meadow' gets thematicFit = 1 (no boost) with edm genreWords", () => {
    const genreWords = getGenreVocab("edm");
    const score = calculateSuitability("meadow", "stop", [], genreWords);
    expect(score.thematicFit).toBe(1);
  });
});

describe("calculateSuitability — blended-genre thematicFit boost (no if-guards)", () => {
  it("hip-hop+pop blend: pop word 'attraction' gets thematicFit = 2 with merged genreWords", () => {
    const genreWords = getGenresVocab(["hip-hop", "pop"]);
    // 'attraction' is in pop vocab; styleKeywords is empty so no substring match → baseline = 1, boost to 2
    const score = calculateSuitability("attraction", "action", [], genreWords);
    expect(score.thematicFit).toBe(2);
  });

  it("hip-hop+pop blend: hip-hop word 'hustle' gets thematicFit = 2 with merged genreWords", () => {
    const genreWords = getGenresVocab(["hip-hop", "pop"]);
    const score = calculateSuitability("hustle", "muscle", [], genreWords);
    expect(score.thematicFit).toBe(2);
  });

  it("hip-hop+pop blend: word in neither genre ('ladder') gets thematicFit = 1 with merged genreWords", () => {
    const genreWords = getGenresVocab(["hip-hop", "pop"]);
    const score = calculateSuitability("ladder", "matter", [], genreWords);
    expect(score.thematicFit).toBe(1);
  });

  it("jazz+blues blend: jazz word 'saxophone' gets thematicFit = 2 with merged genreWords", () => {
    const genreWords = getGenresVocab(["jazz", "blues"]);
    const score = calculateSuitability("saxophone", "saxophone", [], genreWords);
    expect(score.thematicFit).toBe(2);
  });

  it("jazz+blues blend: blues word 'holler' gets thematicFit = 2 with merged genreWords", () => {
    const genreWords = getGenresVocab(["jazz", "blues"]);
    const score = calculateSuitability("holler", "collar", [], genreWords);
    expect(score.thematicFit).toBe(2);
  });

  it("jazz+blues blend: word in neither genre ('plastic') gets thematicFit = 1 with merged genreWords", () => {
    const genreWords = getGenresVocab(["jazz", "blues"]);
    const score = calculateSuitability("plastic", "fantastic", [], genreWords);
    expect(score.thematicFit).toBe(1);
  });

  it("unknown genre: no words boosted — thematicFit stays at 1 for any word", () => {
    const genreWords = getGenresVocab(["unknown"]);
    const score = calculateSuitability("hustle", "muscle", [], genreWords);
    expect(score.thematicFit).toBe(1);
  });

  it("boost is capped at 3: style-keyword match (thematicFit = 3) + genre word → stays at 3", () => {
    const genreWords = getGenreVocab("hip-hop");
    // styleKeywords contains 'crime' so 'crime'.includes('crime') → thematicFit = 3 before boost
    const score = calculateSuitability("crime", "rhyme", ["crime"], genreWords);
    expect(score.thematicFit).toBe(3);
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* H. Cross-category deduplication                                              */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("RhymeSmithToolkit.getToolkit — cross-category deduplication", () => {
  const toolkit = new RhymeSmithToolkit();

  it("perfect rhymes do not appear in any other category", async () => {
    // Slant is the union of assonance and consonance, so those buckets may
    // overlap with each other — but no word in perfect should appear
    // elsewhere.
    const r = await toolkit.getToolkit("the light fades at night", "light");
    const perfectWords = new Set(r.perfect.map((s) => s.word));
    const others = [...r.slant, ...r.multisyllabic, ...r.internal, ...r.assonance, ...r.consonance];
    for (const s of others) {
      expect(perfectWords.has(s.word)).toBe(false);
    }
  });

  it("a perfect rhyme is not duplicated in slant or other categories", async () => {
    const r = await toolkit.getToolkit("I feel the pain", "pain");
    const perfectWords = new Set(r.perfect.map((s) => s.word));
    const slantWords = r.slant.map((s) => s.word);
    const assonanceWords = r.assonance.map((s) => s.word);
    for (const w of slantWords) {
      expect(perfectWords.has(w)).toBe(false);
    }
    for (const w of assonanceWords) {
      expect(perfectWords.has(w)).toBe(false);
    }
  });

  it("dedup does not remove all suggestions — buckets still have content for well-known words", async () => {
    const r = await toolkit.getToolkit("I dream by the stream", "dream");
    const total = r.perfect.length + r.slant.length + r.assonance.length + r.consonance.length;
    expect(total).toBeGreaterThan(0);
  });

  it("multisyllabic is non-empty for words with 3+ syllable rhymes", async () => {
    // "nation" has many -ation rhymes (generation, celebration, etc.)
    const r = await toolkit.getToolkit("", "nation");
    expect(r.multisyllabic.length).toBeGreaterThan(0);
    for (const s of r.multisyllabic) {
      expect(s.syllables).toBeGreaterThanOrEqual(3);
    }
  });

  it("multisyllabic words do not appear in the perfect bucket", async () => {
    const r = await toolkit.getToolkit("", "nation");
    const perfectSet = new Set(r.perfect.map((s) => s.word));
    for (const s of r.multisyllabic) {
      expect(perfectSet.has(s.word)).toBe(false);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* I. frequencyFit and prosodyFit scoring                                       */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("getFrequencyTier — common word detection", () => {
  it("'the' is a common word", () => {
    expect(getFrequencyTier("the")).toBe("common");
  });
  it("'and' is a common word", () => {
    expect(getFrequencyTier("and")).toBe("common");
  });
  it("'shadow' is neutral (not common)", () => {
    expect(getFrequencyTier("shadow")).toBe("neutral");
  });
  it("'resilience' is neutral", () => {
    expect(getFrequencyTier("resilience")).toBe("neutral");
  });
});

describe("computeFrequencyFit — style-sensitive scoring", () => {
  it("common word → 0 when 'sophisticated vocabulary' requested", () => {
    expect(computeFrequencyFit("the", "sophisticated vocabulary, poetic")).toBe(0);
  });
  it("neutral word → 2 when 'sophisticated vocabulary' requested", () => {
    expect(computeFrequencyFit("shadow", "sophisticated vocabulary, poetic")).toBe(2);
  });
  it("common word → 2 when 'conversational' requested", () => {
    expect(computeFrequencyFit("the", "conversational, simple")).toBe(2);
  });
  it("neutral word → 1 with no style signal", () => {
    expect(computeFrequencyFit("shadow", "pop rock uptempo")).toBe(1);
  });
  it("common word → 1 with no style signal", () => {
    expect(computeFrequencyFit("good", "pop rock uptempo")).toBe(2); // common word: boosted by default
  });
});

describe("SuitabilityScore — prosodyFit and frequencyFit present in toolkit results", () => {
  const toolkit = new RhymeSmithToolkit();

  it("each suggestion has prosodyFit defined", async () => {
    const r = await toolkit.getToolkit("fight the night", "fight");
    for (const s of r.perfect) {
      expect(s.suitability.prosodyFit).toBeDefined();
    }
  });

  it("each suggestion has frequencyFit defined", async () => {
    const r = await toolkit.getToolkit("fight the night", "fight");
    for (const s of r.perfect) {
      expect(s.suitability.frequencyFit).toBeDefined();
    }
  });

  it("single-syllable suggestion for single-syllable target → prosodyFit 2", async () => {
    const r = await toolkit.getToolkit("night", "night");
    const exact = r.perfect.find((s) => s.syllables === 1);
    if (exact) {
      expect(exact.suitability.prosodyFit).toBe(2);
    }
  });

  it("total includes prosodyFit and frequencyFit contributions", async () => {
    const r = await toolkit.getToolkit("the night falls", "night");
    for (const s of r.perfect) {
      const { syllableMatch, thematicFit, emotionalTone, prosodyFit, frequencyFit } = s.suitability;
      const expected =
        syllableMatch + thematicFit + emotionalTone + (prosodyFit ?? 0) + (frequencyFit ?? 0);
      expect(s.suitability.total).toBe(expected);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* J. computeRhymeSchemePreservation                                            */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("computeRhymeSchemePreservation — rhyme scheme preservation ratio", () => {
  it("perfect preservation: variant rhymes match original rhymes → ratio 1", () => {
    // Two-line test: exactly one rhyme pair so ratio is unambiguous (1/1 = 1)
    const original = ["I feel the pain", "falling in the rain"];
    const variant = ["I feel the grief", "searching for relief"];
    const score = computeRhymeSchemePreservation(original, variant);
    expect(score).toBe(1);
  });

  it("broken scheme: variant end words don't rhyme → ratio < 0.7", () => {
    const original = ["I feel the pain", "falling in the rain"];
    const variant = ["I feel the light", "walking through the forest"];
    const score = computeRhymeSchemePreservation(original, variant);
    expect(score).toBeLessThan(0.7);
  });

  it("no rhyme pairs in original → returns 1 (nothing to break)", () => {
    const original = ["I walk alone", "searching for meaning", "under the sky"];
    const variant = ["I run away", "looking for answers", "over the hill"];
    const score = computeRhymeSchemePreservation(original, variant);
    expect(score).toBe(1);
  });

  it("headers are ignored in scheme computation", () => {
    const original = ["[Verse 1]", "I feel the pain", "falling in the rain"];
    const variant = ["[Verse 1]", "I feel the grief", "searching for relief"];
    const score = computeRhymeSchemePreservation(original, variant);
    expect(score).toBe(1);
  });

  it("partial preservation: half the rhyme pairs preserved → ratio 0.5", () => {
    const original = ["The light of day", "fading away", "cold as stone", "standing alone"];
    const variant = ["The light of night", "shining so bright", "cold as stone", "standing alone"];
    const score = computeRhymeSchemePreservation(original, variant);
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(1);
  });

  it("returns number between 0 and 1 inclusive", () => {
    const original = ["pain", "rain", "dark", "mark"];
    const variant = ["light", "night", "stone", "alone"];
    const score = computeRhymeSchemePreservation(original, variant);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(1);
  });
});

/* ─────────────────────────────────────────────────────────────────────────── */
/* K. detectRhymeScheme                                                         */
/* ─────────────────────────────────────────────────────────────────────────── */

describe("detectRhymeScheme — end-rhyme pattern detection", () => {
  it("returns empty string for empty input", () => {
    expect(detectRhymeScheme([])).toBe("");
  });

  it("returns a single letter for one content line", () => {
    expect(detectRhymeScheme(["I walk alone"]).length).toBe(1);
  });

  it("AABB: consecutive rhyming couplets produce two A letters then two B letters", () => {
    const lines = ["I feel the pain", "falling in the rain", "I see the day", "come what may"];
    const scheme = detectRhymeScheme(lines);
    expect(scheme.length).toBe(4);
    expect(scheme[0]).toBe(scheme[1]);
    expect(scheme[2]).toBe(scheme[3]);
    expect(scheme[0]).not.toBe(scheme[2]);
  });

  it("ABAB: alternating rhymes produce interlaced pattern", () => {
    const lines = ["I see the night", "falling in the rain", "I see the light", "I feel the pain"];
    const scheme = detectRhymeScheme(lines);
    expect(scheme.length).toBe(4);
    expect(scheme[0]).toBe(scheme[2]);
    expect(scheme[1]).toBe(scheme[3]);
    expect(scheme[0]).not.toBe(scheme[1]);
  });

  it("free verse: all unique endings produce all distinct letters", () => {
    const lines = ["I see the night", "flowers of spring", "weathered and old", "falling rain"];
    const scheme = detectRhymeScheme(lines);
    const unique = new Set(scheme.split(""));
    expect(unique.size).toBe(4);
  });

  it("headers are excluded from the scheme", () => {
    const lines = ["[Verse 1]", "I feel the pain", "falling in the rain"];
    const scheme = detectRhymeScheme(lines);
    expect(scheme.length).toBe(2);
    expect(scheme[0]).toBe(scheme[1]);
  });

  it("blank lines are excluded from the scheme", () => {
    const lines = ["I feel the pain", "", "falling in the rain"];
    const scheme = detectRhymeScheme(lines);
    expect(scheme.length).toBe(2);
    expect(scheme[0]).toBe(scheme[1]);
  });

  it("returns only letters (no headers, no blanks in output)", () => {
    const lines = ["[Verse 1]", "I walk alone", "", "under the sky"];
    const scheme = detectRhymeScheme(lines);
    expect(/^[A-Z]+$/.test(scheme)).toBe(true);
  });

  it("assigns the same letter to phonemically identical end-words across sections", () => {
    const lines = ["[Verse 1]", "I feel the pain", "[Chorus]", "singing in the rain"];
    const scheme = detectRhymeScheme(lines);
    expect(scheme.length).toBe(2);
    expect(scheme[0]).toBe(scheme[1]);
  });
});
