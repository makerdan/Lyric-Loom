import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { db } from "@workspace/db";
import { savedSongs, type SongExplainer } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth } from "../middleware/requireAuth";
import { validateBody } from "../middleware/validate";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { logger } from "../lib/logger";
import { sanitizeUserInput } from "../lib/sanitize-input";
import { resolveAiClient, BYOKRequiredError, byokErrorResponse } from "../lib/byok-resolver";
import { extractJsonFromAiResponse, AiJsonParseError } from "../lib/extract-json";
import {
  runAiCompletion,
  AiUnavailableError,
  aiUnavailableResponse,
  applyFallbackHeader,
} from "../lib/ai-call";

// See rhymesmith.ts for the kimi-k2.5 vs kimi-k2-5 split.
const OVERVIEW_CATALOG_MODEL = "kimi-k2.5";
const OVERVIEW_API_MODEL = "kimi-k2-5";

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

  let aiClient;
  try {
    const resolved = await resolveAiClient({
      userId: req.userId,
      model: OVERVIEW_CATALOG_MODEL,
    });
    aiClient = resolved.client;
  } catch (err) {
    if (err instanceof BYOKRequiredError) {
      const { status, body } = byokErrorResponse(err);
      res.status(status).json(body);
      return;
    }
    throw err;
  }

  const sectionBlocks = sections
    .map(
      (s) =>
        `[${s.label}]\n${s.lines
          .slice(0, 8)
          .map((l) => sanitizeUserInput(l))
          .join("\n")}${s.lines.length > 8 ? "\n…" : ""}`,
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

  let raw: string;
  let modelUsed: string;
  let usedFallback: boolean;
  try {
    const out = await runAiCompletion<string>({
      userId: req.userId,
      primaryModel: OVERVIEW_CATALOG_MODEL,
      primaryClient: aiClient,
      primaryUseCompatMode: true,
      label: "overview/arc",
      makeRequest: async ({ client, model }) => {
        const apiModel = model === OVERVIEW_CATALOG_MODEL ? OVERVIEW_API_MODEL : model;
        const completion = await client.chat.completions.create({
          model: apiModel,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          temperature: 0.3,
          max_tokens: 800,
        });
        return completion.choices[0]?.message?.content ?? "";
      },
    });
    raw = out.result;
    modelUsed = out.modelUsed;
    usedFallback = out.usedFallback;
  } catch (err) {
    if (err instanceof AiUnavailableError) {
      await refundQuotaIfConsumed(req, { route: "overview/arc", reason: "ai_unavailable" });
      const { status, body } = aiUnavailableResponse(err, req);
      res.status(status).json(body);
      return;
    }
    await refundQuotaIfConsumed(req, { route: "overview/arc", reason: "ai_call_failed" });
    logger.error({ err }, "overview/arc: AI call failed");
    res.status(500).json({ error: "Arc analysis failed. Please try again." });
    return;
  }

  let parsed: { sections: Array<{ id: string; role: string; rationale: string }> };
  try {
    parsed = extractJsonFromAiResponse<typeof parsed>(raw);
  } catch (err) {
    const detail = err instanceof AiJsonParseError ? err.detail : "unknown parse error";
    logger.warn({ detail, raw: raw.slice(0, 200) }, "overview/arc: failed to parse AI JSON");
    await refundQuotaIfConsumed(req, { route: "overview/arc", reason: "ai_parse_failed" });
    res.status(502).json({ error: "ai_parse_failed", detail });
    return;
  }

  if (!Array.isArray(parsed?.sections)) {
    await refundQuotaIfConsumed(req, {
      route: "overview/arc",
      reason: "ai_response_missing_sections",
    });
    res.status(502).json({
      error: "ai_parse_failed",
      detail: "AI response missing `sections` array",
    });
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

  applyFallbackHeader(res, modelUsed, usedFallback);
  res.json(usedFallback ? { sections: result, fallbackModel: modelUsed } : { sections: result });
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

    let aiClient;
    try {
      const resolved = await resolveAiClient({
        userId: req.userId,
        model: OVERVIEW_CATALOG_MODEL,
      });
      aiClient = resolved.client;
    } catch (err) {
      if (err instanceof BYOKRequiredError) {
        // Suggest-section is a soft-fail enhancement: if there's no AI key
        // available, fall back to template lines instead of erroring.
        res.json({ label: capitalLabel, lines: templateLines });
        return;
      }
      throw err;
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

    let raw: string;
    let modelUsed: string;
    let usedFallback: boolean;
    try {
      const out = await runAiCompletion<string>({
        userId: req.userId,
        primaryModel: OVERVIEW_CATALOG_MODEL,
        primaryClient: aiClient,
        primaryUseCompatMode: true,
        label: "overview/suggest-section",
        makeRequest: async ({ client, model }) => {
          const apiModel = model === OVERVIEW_CATALOG_MODEL ? OVERVIEW_API_MODEL : model;
          const completion = await client.chat.completions.create({
            model: apiModel,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userMessage },
            ],
            temperature: 0.7,
            max_tokens: 400,
          });
          return completion.choices[0]?.message?.content ?? "";
        },
      });
      raw = out.result;
      modelUsed = out.modelUsed;
      usedFallback = out.usedFallback;
    } catch (err) {
      if (err instanceof AiUnavailableError) {
        // Soft-fail: suggest-section degrades to template lines when AI is down.
        logger.warn(
          { primary: err.primaryModel, fallback: err.fallbackModel },
          "overview/suggest-section: AI unavailable, using template",
        );
        res.json({ label: capitalLabel, lines: templateLines });
        return;
      }
      logger.error({ err }, "overview/suggest-section: AI call failed, using template");
      res.json({ label: capitalLabel, lines: templateLines });
      return;
    }

    try {
      const parsed = extractJsonFromAiResponse<{ lines: string[] }>(raw);
      if (!Array.isArray(parsed?.lines) || parsed.lines.length === 0) {
        throw new Error("Invalid lines array");
      }
      const validLines = parsed.lines
        .filter((l): l is string => typeof l === "string" && l.trim().length > 0)
        .slice(0, 8);
      if (validLines.length === 0) throw new Error("No valid lines");
      applyFallbackHeader(res, modelUsed, usedFallback);
      res.json(
        usedFallback
          ? { label: capitalLabel, lines: validLines, fallbackModel: modelUsed }
          : { label: capitalLabel, lines: validLines },
      );
    } catch {
      logger.warn({ raw }, "overview/suggest-section: failed to parse AI JSON, using template");
      res.json({ label: capitalLabel, lines: templateLines });
    }
  },
);

/* ------------------------------------------------------------------ */
/* POST /overview/explainer                                            */
/* POST /overview/explainer/section                                    */
/*                                                                    */
/* Generates plain-English explainers at three zoom levels (whole     */
/* song, per-section, per-line) in a single AI pass and persists them */
/* on the saved_songs row so the Lyric Lens and Song Overview pages    */
/* can read the same data without re-running the AI on every load.    */
/* ------------------------------------------------------------------ */

const ExplainerLineSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
});

const ExplainerSectionSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  lines: z.array(ExplainerLineSchema).max(50),
});

const ExplainerBodySchema = z.object({
  songId: z.number().int().positive(),
  songTitle: z.string().max(300).optional(),
  sections: z.array(ExplainerSectionSchema).min(1).max(30),
  /** When set, the AI only regenerates this single section + its line paraphrases. */
  sectionId: z.string().min(1).optional(),
  model: z.string().optional(),
});

type ExplainerBody = z.infer<typeof ExplainerBodySchema>;

function djb2Hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i);
    h = h >>> 0;
  }
  return h.toString(36);
}

// Whole-song fingerprint — fires ONLY on structural changes
// (sections added / removed / reordered / relabeled). Stable when line
// text or line count within a section changes, so editing a line does
// not invalidate the song-summary level.
function songFingerprint(sections: ExplainerBody["sections"]): string {
  return djb2Hash(sections.map((s) => `${s.id}::${s.label}`).join("|"));
}

// Per-section fingerprint — fires ONLY on structural changes within
// the section (lines added / removed / reordered, or section relabeled).
// Stable when a line's text changes — line-level staleness is detected
// separately by comparing the stored `quote` against the current line
// text. This is the contract Task #356 specifies: line edits must not
// invalidate the section paragraph.
function sectionFingerprint(section: ExplainerBody["sections"][number]): string {
  return djb2Hash(`${section.label}|${section.lines.map((l) => l.id).join(",")}`);
}

function buildExplainerPrompt(
  songTitle: string,
  sections: ExplainerBody["sections"],
  scope: { mode: "full" } | { mode: "section"; sectionId: string },
): { system: string; user: string } {
  const system = `You are a thoughtful, working songwriter. You translate lyrics into plain English a non-musician could understand, in your own voice.

Rules — follow exactly:
1. Use present tense and active voice.
2. Whole-song summary: 2-3 sentences (≤80 words). What is this song actually about?
3. Per-section paragraph: ≤60 words, plain spoken English. Describe what is happening in this part of the song.
4. Per-line paraphrase: ≤20 words. Convey the meaning, not the surface words.
5. Never quote the lyrics verbatim. Restate everything in your own words.
6. Do NOT explain literary devices, rhymes, or technique. Just plain meaning.
7. Return ONLY valid JSON — no markdown fences, no commentary outside the JSON.

JSON shape:
{
  "song": "string (omit when scope is a single section)",
  "sections": [{ "id": "...", "text": "..." }],
  "lines":    [{ "id": "...", "paraphrase": "..." }]
}

Worked examples (study the voice and length, do not copy the words):

Example A — line paraphrase
  Lyric : "I'm a ghost in my own machine"
  GOOD  : "I feel disconnected from my own life."
  BAD   : "I'm a ghost in my own machine." (verbatim)
  BAD   : "The narrator uses a metaphor of a ghost..." (explains technique)

Example B — section paragraph (Chorus, ≤60 words)
  Lyrics: "Take me home, take me home / Where the lights are warm / Where my name still means something / Where I belong"
  GOOD  : "The chorus is a plea to go back somewhere familiar — a place where the singer feels known and welcome, instead of anonymous."
  BAD   : "The chorus repeats 'take me home' as an anaphora..." (explains device)

Example C — whole-song summary (≤80 words)
  Song  : a late-night highway drive after a breakup
  GOOD  : "The narrator is driving alone late at night, replaying a relationship that just ended. They're not ready to be home yet, so they keep moving — half running away, half hoping the road will help them figure out what comes next."
  BAD   : "This is a song about driving after a breakup that uses car imagery as a metaphor..." (explains, doesn't translate)`;

  const titleLine = songTitle?.trim()
    ? `Title: ${sanitizeUserInput(songTitle.slice(0, 200))}\n\n`
    : "";
  const blocks = sections
    .map((s) => {
      const lineList = s.lines
        .map((l) => `${l.id}\t${sanitizeUserInput(l.text).slice(0, 200)}`)
        .join("\n");
      return `[${sanitizeUserInput(s.label)}] (id=${s.id})\n${lineList || "(empty)"}`;
    })
    .join("\n\n");

  const scopeLine =
    scope.mode === "section"
      ? `Regenerate ONLY the section with id="${scope.sectionId}" and the line paraphrases for every line inside that section. Omit "song" from the output. Do not include other sections.`
      : `Generate the whole-song summary, every section paragraph, and a paraphrase for every line. Use the exact id values shown.`;

  const user = `${titleLine}Lyrics, structured by section:\n\n${blocks}\n\n${scopeLine}\n\nReturn JSON only.`;
  return { system, user };
}

interface RawExplainerResponse {
  song?: string;
  sections?: Array<{ id?: unknown; text?: unknown }>;
  lines?: Array<{ id?: unknown; paraphrase?: unknown }>;
}

function clampWords(s: string, maxWords: number): string {
  const words = s.trim().split(/\s+/);
  if (words.length <= maxWords) return s.trim();
  return words.slice(0, maxWords).join(" ") + "…";
}

async function callExplainerAI(
  userId: string,
  body: ExplainerBody,
  scope: { mode: "full" } | { mode: "section"; sectionId: string },
): Promise<{ raw: RawExplainerResponse; modelUsed: string; usedFallback: boolean }> {
  const { client: aiClient } = await resolveAiClient({
    userId,
    model: OVERVIEW_CATALOG_MODEL,
  });
  const { system, user } = buildExplainerPrompt(body.songTitle ?? "", body.sections, scope);

  const out = await runAiCompletion<string>({
    userId,
    primaryModel: OVERVIEW_CATALOG_MODEL,
    primaryClient: aiClient,
    primaryUseCompatMode: true,
    label: scope.mode === "full" ? "overview/explainer" : "overview/explainer/section",
    makeRequest: async ({ client, model }) => {
      const apiModel = model === OVERVIEW_CATALOG_MODEL ? OVERVIEW_API_MODEL : model;
      const completion = await client.chat.completions.create({
        model: apiModel,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.4,
        max_tokens: scope.mode === "full" ? 1800 : 600,
      });
      return completion.choices[0]?.message?.content ?? "";
    },
  });

  const text = out.result;
  let parsed: RawExplainerResponse;
  try {
    parsed = extractJsonFromAiResponse<RawExplainerResponse>(text);
  } catch (err) {
    const detail = err instanceof AiJsonParseError ? err.detail : "unknown parse error";
    logger.warn(
      { detail, text: text.slice(0, 200) },
      "overview/explainer: invalid JSON in AI response",
    );
    throw new AiJsonParseError(detail);
  }
  return { raw: parsed, modelUsed: out.modelUsed, usedFallback: out.usedFallback };
}

function checkExplainerCoverage(
  body: ExplainerBody,
  scope: { mode: "full" } | { mode: "section"; sectionId: string },
  raw: RawExplainerResponse,
): { ok: true } | { ok: false; missing: string } {
  const rawSectionIds = new Set<string>(
    Array.isArray(raw.sections)
      ? raw.sections
          .filter(
            (s): s is { id: string; text: string } =>
              typeof s?.id === "string" && typeof s?.text === "string" && s.text.trim() !== "",
          )
          .map((s) => s.id)
      : [],
  );
  const rawLineIds = new Set<string>(
    Array.isArray(raw.lines)
      ? raw.lines
          .filter(
            (l): l is { id: string; paraphrase: string } =>
              typeof l?.id === "string" &&
              typeof l?.paraphrase === "string" &&
              l.paraphrase.trim() !== "",
          )
          .map((l) => l.id)
      : [],
  );
  if (scope.mode === "full") {
    if (typeof raw.song !== "string" || raw.song.trim() === "") {
      return { ok: false, missing: "the whole-song summary" };
    }
    const missingSections = body.sections.filter((s) => !rawSectionIds.has(s.id));
    if (missingSections.length > 0) {
      return {
        ok: false,
        missing: `${missingSections.length} section paragraph(s)`,
      };
    }
    const allLines = body.sections.flatMap((s) => s.lines);
    const missingLines = allLines.filter((l) => !rawLineIds.has(l.id));
    if (missingLines.length > 0) {
      return {
        ok: false,
        missing: `${missingLines.length} line paraphrase(s)`,
      };
    }
  } else {
    if (!rawSectionIds.has(scope.sectionId)) {
      return { ok: false, missing: "the target section paragraph" };
    }
    const targetSection = body.sections.find((s) => s.id === scope.sectionId);
    const targetLines = targetSection?.lines ?? [];
    const missingLines = targetLines.filter((l) => !rawLineIds.has(l.id));
    if (missingLines.length > 0) {
      return {
        ok: false,
        missing: `${missingLines.length} line paraphrase(s) in this section`,
      };
    }
  }
  return { ok: true };
}

function mergeExplainer(
  existing: SongExplainer | null,
  body: ExplainerBody,
  scope: { mode: "full" } | { mode: "section"; sectionId: string },
  raw: RawExplainerResponse,
  modelUsed: string,
): SongExplainer {
  const lineTextById = new Map<string, string>();
  for (const s of body.sections) {
    for (const l of s.lines) lineTextById.set(l.id, l.text);
  }
  const sectionById = new Map(body.sections.map((s) => [s.id, s] as const));

  // Hard server-side isolation for section mode: in addition to prompt
  // instructions, refuse any AI output that targets a section other than
  // the one the user asked to regenerate, or any line that does not belong
  // to that section. This is the contract guarantee that "Regenerate this
  // section" never silently overwrites other sections / lines.
  const isSectionMode = scope.mode === "section";
  const targetSectionId = isSectionMode ? scope.sectionId : null;
  const allowedLineIds = (() => {
    if (!isSectionMode || targetSectionId === null) return null;
    const target = sectionById.get(targetSectionId);
    return new Set((target?.lines ?? []).map((l) => l.id));
  })();

  const next: SongExplainer = existing
    ? {
        songSummary: existing.songSummary,
        songFingerprint: existing.songFingerprint,
        sections: { ...existing.sections },
        lines: { ...existing.lines },
        modelUsed,
      }
    : {
        songSummary: "",
        songFingerprint: "",
        sections: {},
        lines: {},
        modelUsed,
      };

  if (scope.mode === "full") {
    next.songSummary = clampWords(typeof raw.song === "string" ? raw.song : "", 80);
    next.songFingerprint = songFingerprint(body.sections);
    // Drop any stored sections / lines that no longer exist in the current structure.
    const validSectionIds = new Set(body.sections.map((s) => s.id));
    const validLineIds = new Set(Array.from(lineTextById.keys()));
    next.sections = {};
    next.lines = {};
    for (const [k, v] of Object.entries(existing?.sections ?? {})) {
      if (validSectionIds.has(k)) next.sections[k] = v;
    }
    for (const [k, v] of Object.entries(existing?.lines ?? {})) {
      if (validLineIds.has(k)) next.lines[k] = v;
    }
  }

  if (Array.isArray(raw.sections)) {
    for (const entry of raw.sections) {
      if (typeof entry?.id !== "string" || typeof entry?.text !== "string") continue;
      // In section mode, drop any AI-returned section that isn't the target.
      if (targetSectionId !== null && entry.id !== targetSectionId) continue;
      const sec = sectionById.get(entry.id);
      if (!sec) continue;
      next.sections[entry.id] = {
        text: clampWords(entry.text, 60),
        fingerprint: sectionFingerprint(sec),
      };
    }
  }

  if (Array.isArray(raw.lines)) {
    for (const entry of raw.lines) {
      if (typeof entry?.id !== "string" || typeof entry?.paraphrase !== "string") continue;
      // In section mode, drop any line that doesn't belong to the target section.
      if (allowedLineIds !== null && !allowedLineIds.has(entry.id)) continue;
      const quote = lineTextById.get(entry.id);
      if (quote === undefined) continue;
      next.lines[entry.id] = {
        paraphrase: clampWords(entry.paraphrase, 20),
        quote,
      };
    }
  }

  // After a section regenerate, refresh that section's fingerprint even if the
  // AI omitted it from its output (e.g. reused the existing paragraph text).
  if (scope.mode === "section") {
    const sec = sectionById.get(scope.sectionId);
    if (sec && next.sections[scope.sectionId]) {
      next.sections[scope.sectionId] = {
        ...next.sections[scope.sectionId],
        fingerprint: sectionFingerprint(sec),
      };
    }
  }

  return next;
}

async function handleExplainer(
  req: Request,
  res: Response,
  scope: { mode: "full" } | { mode: "section"; sectionId: string },
): Promise<void> {
  const body = req.body as ExplainerBody;

  const songRows = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.id, body.songId), eq(savedSongs.userId, req.userId)))
    .limit(1);
  if (songRows.length === 0) {
    res.status(404).json({ error: "Song not found" });
    return;
  }
  const existing = (songRows[0]!.explainer ?? null) as SongExplainer | null;

  if (scope.mode === "section" && !body.sections.some((s) => s.id === scope.sectionId)) {
    res.status(400).json({ error: "sectionId not present in sections array" });
    return;
  }

  let raw: RawExplainerResponse;
  let modelUsed: string;
  let usedFallback: boolean;
  try {
    ({ raw, modelUsed, usedFallback } = await callExplainerAI(req.userId, body, scope));
  } catch (err) {
    const routeLabel = scope.mode === "full" ? "overview/explainer" : "overview/explainer/section";
    if (err instanceof BYOKRequiredError) {
      // BYOK errors are user-config issues, not AI failures — but the gate
      // still consumed quota for the request that's being rejected, so the
      // caller should not be charged.
      await refundQuotaIfConsumed(req, { route: routeLabel, reason: "byok_required" });
      const { status, body: errBody } = byokErrorResponse(err);
      res.status(status).json(errBody);
      return;
    }
    if (err instanceof AiUnavailableError) {
      await refundQuotaIfConsumed(req, { route: routeLabel, reason: "ai_unavailable" });
      const { status, body: errBody } = aiUnavailableResponse(err, req);
      res.status(status).json(errBody);
      return;
    }
    if (err instanceof AiJsonParseError) {
      await refundQuotaIfConsumed(req, { route: routeLabel, reason: "ai_parse_failed" });
      res.status(502).json({ error: "ai_parse_failed", detail: err.detail });
      return;
    }
    await refundQuotaIfConsumed(req, { route: routeLabel, reason: "ai_call_failed" });
    logger.error({ err, scope }, "overview/explainer: AI call failed");
    res.status(500).json({ error: "Explainer generation failed. Please try again." });
    return;
  }

  const coverage = checkExplainerCoverage(body, scope, raw);
  if (!coverage.ok) {
    const routeLabel = scope.mode === "full" ? "overview/explainer" : "overview/explainer/section";
    logger.warn(
      { scope, missing: coverage.missing },
      "overview/explainer: AI response missing required coverage",
    );
    await refundQuotaIfConsumed(req, { route: routeLabel, reason: "incomplete_coverage" });
    res.status(422).json({
      error: `The AI response was incomplete (missing ${coverage.missing}). Please try again.`,
    });
    return;
  }
  const merged = mergeExplainer(existing, body, scope, raw, modelUsed);
  if (!merged.songFingerprint) {
    merged.songFingerprint = songFingerprint(body.sections);
  }

  const generatedAt = new Date();
  await db
    .update(savedSongs)
    .set({ explainer: merged, explainerGeneratedAt: generatedAt })
    .where(and(eq(savedSongs.id, body.songId), eq(savedSongs.userId, req.userId)));

  applyFallbackHeader(res, modelUsed, usedFallback);
  res.json({
    explainer: merged,
    generatedAt: generatedAt.toISOString(),
    ...(usedFallback ? { fallbackModel: modelUsed } : {}),
  });
}

router.post(
  "/overview/explainer",
  aiRateLimit,
  validateBody(ExplainerBodySchema),
  planGate({ feature: "song_explainer", modelField: "model" }),
  async (req, res) => {
    await handleExplainer(req, res, { mode: "full" });
  },
);

router.post(
  "/overview/explainer/section",
  aiRateLimit,
  validateBody(
    ExplainerBodySchema.refine((b) => typeof b.sectionId === "string", {
      message: "sectionId is required",
      path: ["sectionId"],
    }),
  ),
  planGate({ feature: "song_explainer", modelField: "model" }),
  async (req, res) => {
    const body = req.body as ExplainerBody;
    await handleExplainer(req, res, { mode: "section", sectionId: body.sectionId! });
  },
);

export default router;
