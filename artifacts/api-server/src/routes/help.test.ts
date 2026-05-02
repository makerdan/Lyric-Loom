import { describe, it, expect } from "vitest";
import { LENS_GUIDE_BASE_PROMPT } from "./help.js";

/**
 * These tests guard the LensGuide system prompt against silent regressions.
 * The prompt is the sole source of truth for what the AI help assistant knows
 * about Lyric Loom's tools — removing or renaming a section breaks the UX for
 * users asking about that feature.
 *
 * Strategy: import the exported LENS_GUIDE_BASE_PROMPT constant directly and
 * assert that every key section heading and discriminating term is present.
 * No network calls, DB mocks, or HTTP layer needed.
 */

/* ------------------------------------------------------------------ */
/* Helper                                                               */
/* ------------------------------------------------------------------ */

function has(term: string): void {
  it(`contains "${term}"`, () => {
    expect(LENS_GUIDE_BASE_PROMPT).toContain(term);
  });
}

/* ------------------------------------------------------------------ */
/* General prompt shape                                                 */
/* ------------------------------------------------------------------ */

describe("LENS_GUIDE_BASE_PROMPT — general shape", () => {
  it("is a non-empty string", () => {
    expect(typeof LENS_GUIDE_BASE_PROMPT).toBe("string");
    expect(LENS_GUIDE_BASE_PROMPT.length).toBeGreaterThan(100);
  });

  it("opens with the Lyric Loom assistant identity", () => {
    expect(LENS_GUIDE_BASE_PROMPT).toMatch(/Lyric Loom/);
  });

  it("contains the App Features section header", () => {
    expect(LENS_GUIDE_BASE_PROMPT).toContain("## App Features You Can Explain");
  });
});

/* ------------------------------------------------------------------ */
/* Core app sections                                                    */
/* ------------------------------------------------------------------ */

describe("LENS_GUIDE_BASE_PROMPT — core app sections", () => {
  has("### Studio Session");
  has("### Knowledge Base");
  has("### Music Terms");
  has("### Settings");
  has("### Trash");
});

/* ------------------------------------------------------------------ */
/* Lyric Lens — Deconstructor                                          */
/* ------------------------------------------------------------------ */

describe("LENS_GUIDE_BASE_PROMPT — Lyric Lens: Deconstructor", () => {
  has("### Lyric Lens — Deconstructor");
  has("5D Analysis");
  has("Literal Meaning");
  has("Metaphor & Subtext");
  has("Literary Devices");
  has("Emotional Contribution");
  has("Cohesion Summary");
  has("Cohesion Score");
  has("Connection Density");
  has("Rhyme Participation");
  has("Motif Presence");
  has("Cross-Section Reach");
});

/* ------------------------------------------------------------------ */
/* Lyric Lens — RhymeSmith                                             */
/* ------------------------------------------------------------------ */

describe("LENS_GUIDE_BASE_PROMPT — Lyric Lens: RhymeSmith", () => {
  has("### Lyric Lens — RhymeSmith");
  has("Suitability Score");
  has("Singability Analyzer");
  has("Syllable Match");
  has("Thematic Fit");
  has("Emotional Tone");
  has("Multisyllabic");
  has("Rhyming Synonyms");
  has("Plain Synonyms");
});

/* ------------------------------------------------------------------ */
/* Lyric Lens — Variant Forge                                          */
/* ------------------------------------------------------------------ */

describe("LENS_GUIDE_BASE_PROMPT — Lyric Lens: Variant Forge", () => {
  has("### Lyric Lens — Variant Forge");
  has("Variant Forge");
  has("Generate Variants");
  has("More Metaphorical");
  has("Catchier Hook");
  has("More Vulnerable");
  has("More Conversational");
  has("More Anthemic");
  has("Darker Edge");
  has("cherry-pick");
  has("Merge panel");
});

/* ------------------------------------------------------------------ */
/* Lyric Lens — Connection Maps                                        */
/* ------------------------------------------------------------------ */

describe("LENS_GUIDE_BASE_PROMPT — Lyric Lens: Connection Maps", () => {
  has("### Lyric Lens — Connection Maps");
  has("Connection Map");
  // Five connection types explicitly named
  has("Rhyme");
  has("Echo");
  has("Motif");
  has("Theme");
  has("Structure");
  // Strength score
  has("strength score from 1");
});

/* ------------------------------------------------------------------ */
/* Poe Integration                                                     */
/* ------------------------------------------------------------------ */

describe("LENS_GUIDE_BASE_PROMPT — Poe Integration", () => {
  has("### Poe Integration");
  has("Poe");
  has("poe.com/api_key");
  has("Poe API Key");
  // Troubleshooting sub-topics
  has("Timeout errors");
  has("API key rejected");
});

/* ------------------------------------------------------------------ */
/* No dynamic placeholders leaked into the base prompt                 */
/* ------------------------------------------------------------------ */

describe("LENS_GUIDE_BASE_PROMPT — no leaked template placeholders", () => {
  it("does not contain ${knowledgeContext}", () => {
    expect(LENS_GUIDE_BASE_PROMPT).not.toContain("${knowledgeContext}");
  });

  it("does not contain ${termsContext}", () => {
    expect(LENS_GUIDE_BASE_PROMPT).not.toContain("${termsContext}");
  });
});
