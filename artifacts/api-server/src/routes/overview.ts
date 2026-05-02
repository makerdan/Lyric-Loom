import { Router } from "express";
import { z } from "zod";
import { db } from "@workspace/db";
import { savedSongs } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { createMoonshotClient } from "@workspace/integrations-openai-ai-server";
import { requireAuth } from "../middleware/requireAuth";
import { validateBody } from "../middleware/validate";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { logger } from "../lib/logger";
import { sanitizeUserInput } from "../lib/sanitize-input";

const router = Router();

router.use(requireAuth);

const VALID_ROLES = new Set([
  "Setup",
  "Development",
  "Emotional Peak",
  "Perspective Shift",
  "Resolution",
  "Outro",
  "Contrast",
]);

/* ------------------------------------------------------------------ */
/* POST /overview/arc                                                  */
/* ------------------------------------------------------------------ */

const ArcSectionSchema = z.object({
  id: z.string(),
  label: z.string(),
  // Accept any array; coerce non-string items silently by filtering after parse
  lines: z
    .array(z.unknown())
    .transform((items) => items.filter((l): l is string => typeof l === "string").slice(0, 50)),
});

const ArcBodySchema = z.object({
  sections: z.array(ArcSectionSchema).min(1, "sections array is required").max(30),
});

router.post("/overview/arc", aiRateLimit, validateBody(ArcBodySchema), async (req, res) => {
  const { sections } = req.body as z.infer<typeof ArcBodySchema>;

  if (!process.env.MOONSHOT_API_KEY) {
    res.status(500).json({ error: "AI arc analysis is not configured." });
    return;
  }

  const aiClient = createMoonshotClient();

  const sectionBlocks = sections
    .map(
      (s) =>
        `[${s.label}]\n${s.lines.slice(0, 8).map(sanitizeUserInput).join("\n")}${s.lines.length > 8 ? "\n…" : ""}`,
    )
    .join("\n\n");

  const systemPrompt = `You are a professional songwriting analyst. Your task is to assign a narrative role to each section of a song and provide a short rationale.

Valid roles:
- Setup: Establishes the scene, character, or situation
- Development: Builds on the opening premise, advancing the story or theme  
- Emotional Peak: The most emotionally charged moment; often the chorus
- Perspective Shift: Introduces a contrasting viewpoint or turn (often the bridge)
- Resolution: Brings the arc to a satisfying close
- Outro: Winds down the song's energy
- Contrast: Provides variety or counterpoint without clear narrative function

Rules:
1. Assign exactly one role from the list above to each section
2. Write one sentence of rationale per section (max 15 words)
3. Return ONLY valid JSON — no markdown, no explanation outside the JSON
4. JSON structure: { "sections": [ { "id": "...", "role": "...", "rationale": "..." } ] }`;

  const userMessage = `Analyse this song and assign narrative roles to each section:\n\n${sectionBlocks}

Return JSON with roles for these section IDs: ${sections.map((s) => s.id).join(", ")}`;

  try {
    const completion = await aiClient.chat.completions.create({
      model: "kimi-k2-5",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      temperature: 0.3,
      max_tokens: 800,
    });

    const raw = completion.choices[0]?.message?.content ?? "";

    let parsed: { sections: Array<{ id: string; role: string; rationale: string }> };
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("No JSON object found");
      parsed = JSON.parse(jsonMatch[0]) as typeof parsed;
    } catch {
      logger.error({ raw }, "overview/arc: failed to parse AI JSON");
      res
        .status(422)
        .json({ error: "The AI returned a response that could not be parsed. Please try again." });
      return;
    }

    if (!Array.isArray(parsed?.sections)) {
      res
        .status(422)
        .json({ error: "The AI returned a response that could not be parsed. Please try again." });
      return;
    }

    const result = parsed.sections
      .filter(
        (s) =>
          typeof s.id === "string" &&
          typeof s.role === "string" &&
          VALID_ROLES.has(s.role) &&
          typeof s.rationale === "string",
      )
      .map((s) => ({
        id: s.id,
        role: s.role,
        rationale: s.rationale.slice(0, 120),
      }));

    res.json({ sections: result });
  } catch (err) {
    logger.error({ err }, "overview/arc: AI call failed");
    res.status(500).json({ error: "Arc analysis failed. Please try again." });
  }
});

/* ------------------------------------------------------------------ */
/* POST /overview/suggest-section                                      */
/* ------------------------------------------------------------------ */

const VALID_SECTION_TYPES = [
  "intro",
  "verse",
  "prechorus",
  "chorus",
  "bridge",
  "outro",
  "hook",
] as const;

const SECTION_TEMPLATE_LINES: Record<string, string[]> = {
  intro: [
    "A melody begins to rise",
    "Setting the scene before your eyes",
    "Listen close as the story starts",
    "Music speaking to your hearts",
  ],
  verse: [
    "Another chapter starts to unfold",
    "A new perspective yet to be told",
    "Words and meaning intertwined",
    "Leaving something for the mind",
  ],
  prechorus: [
    "Something is building deep inside",
    "Can't hold back this rising tide",
    "Here it comes, just wait and see",
  ],
  chorus: [
    "This is the moment we've been waiting for",
    "The feeling I just can't ignore",
    "Say it loud, say it clear",
    "The heart of everything we hold dear",
  ],
  bridge: [
    "Step back and see it from another side",
    "The truth that we've been trying to hide",
    "Everything looks different now",
    "Finding strength I didn't know somehow",
  ],
  outro: [
    "As the final notes begin to fade",
    "All the memories we have made",
    "Until we meet again someday",
    "Let the music slowly drift away",
  ],
  hook: ["Catch this melody, let it stay", "Ringing out throughout the day"],
};

const SuggestSectionBodySchema = z.object({
  // Accept any casing and normalise to lowercase before enum validation
  sectionType: z
    .string()
    .transform((s) => s.toLowerCase())
    .pipe(z.enum(VALID_SECTION_TYPES)),
  songId: z.number().int().positive().optional().nullable(),
  lyrics: z.string().max(8000).optional(),
  keywordStyles: z.string().max(1000).optional(),
  styleDescription: z.string().max(1000).optional(),
});

router.post(
  "/overview/suggest-section",
  aiRateLimit,
  validateBody(SuggestSectionBodySchema),
  async (req, res) => {
    const {
      sectionType,
      songId,
      lyrics: bodyLyrics,
      keywordStyles: bodyKeywordStyles,
      styleDescription: bodyStyleDescription,
    } = req.body as z.infer<typeof SuggestSectionBodySchema>;

    let lyrics: string;
    let keywordStyles: string;
    let styleDescription: string;

    if (songId != null) {
      const rows = await db
        .select()
        .from(savedSongs)
        .where(and(eq(savedSongs.id, songId), eq(savedSongs.userId, req.userId)))
        .limit(1);
      if (rows.length === 0) {
        res.status(404).json({ error: "Song not found" });
        return;
      }
      const song = rows[0]!;
      lyrics = song.lyrics;
      keywordStyles = song.keywordStyles;
      styleDescription = song.styleDescription;
    } else {
      lyrics = bodyLyrics ?? "";
      keywordStyles = bodyKeywordStyles ?? "";
      styleDescription = bodyStyleDescription ?? "";
    }

    const capitalLabel = sectionType.charAt(0).toUpperCase() + sectionType.slice(1);
    const templateLines = SECTION_TEMPLATE_LINES[sectionType] ?? ["New lines go here"];

    if (!process.env.MOONSHOT_API_KEY) {
      res.json({ label: capitalLabel, lines: templateLines });
      return;
    }

    const existingSnippet = sanitizeUserInput(lyrics.trim()).slice(0, 600);
    const styleContext = [
      keywordStyles ? `Style keywords: ${keywordStyles.slice(0, 300)}` : null,
      styleDescription ? `Style description: ${styleDescription.slice(0, 300)}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const systemPrompt = `You are an expert songwriter. Write exactly one song section to fill a structural gap in the provided lyrics.

Rules:
1. Write 3–6 lines that fit the requested section type (${capitalLabel})
2. Match the tone, theme, and style of the existing lyrics
3. Do NOT include the section label bracket in your output — only write the lyric lines
4. Return ONLY valid JSON: { "lines": ["line 1", "line 2", ...] }
5. Each line should be singable (7–12 syllables preferred)`;

    const userMessage = `Existing song excerpt:
${existingSnippet || "(no lyrics yet)"}

${styleContext ? `\n${styleContext}\n` : ""}
Write a ${capitalLabel} section that fits naturally into this song. Return JSON only.`;

    try {
      const aiClient = createMoonshotClient();
      const completion = await aiClient.chat.completions.create({
        model: "kimi-k2-5",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        temperature: 0.7,
        max_tokens: 400,
      });

      const raw = completion.choices[0]?.message?.content ?? "";

      let parsed: { lines: string[] };
      try {
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (!jsonMatch) throw new Error("No JSON found");
        parsed = JSON.parse(jsonMatch[0]) as typeof parsed;
        if (!Array.isArray(parsed?.lines) || parsed.lines.length === 0) {
          throw new Error("Invalid lines array");
        }
        const validLines = parsed.lines
          .filter((l): l is string => typeof l === "string" && l.trim().length > 0)
          .slice(0, 8);
        if (validLines.length === 0) throw new Error("No valid lines");
        res.json({ label: capitalLabel, lines: validLines });
      } catch {
        logger.warn({ raw }, "overview/suggest-section: failed to parse AI JSON, using template");
        res.json({ label: capitalLabel, lines: templateLines });
      }
    } catch (err) {
      logger.error({ err }, "overview/suggest-section: AI call failed, using template");
      res.json({ label: capitalLabel, lines: templateLines });
    }
  },
);

export default router;
