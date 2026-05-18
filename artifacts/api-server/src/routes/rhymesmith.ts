import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { validateBody } from "../middleware/validate";
import { logger } from "../lib/logger";
import { resolveAiClient, BYOKRequiredError, byokErrorResponse } from "../lib/byok-resolver";
import { extractJsonFromAiResponse, AiJsonParseError } from "../lib/extract-json";
import {
  runAiCompletion,
  AiUnavailableError,
  aiUnavailableResponse,
  applyFallbackHeader,
} from "../lib/ai-call";

// Catalog ID → drives the resolver to pick the moonshot client. The actual
// model string sent to the Moonshot API (`kimi-k2-5`) is what their endpoint
// expects and is intentionally different from the catalog ID.
const RHYMESMITH_CATALOG_MODEL = "kimi-k2.5";
const RHYMESMITH_API_MODEL = "kimi-k2-5";

const router = Router();

router.use(requireAuth);

/**
 * Zod schema for a single suggestion item returned by the AI.
 * `matchedAs` is optional — it is only present when the AI matched the word
 * via an alternate pronunciation (e.g. "read" matched as "/lɛd/").
 */
const AiSuggestionItemSchema = z.object({
  word: z.string(),
  syllableMatch: z.number().int().min(0).max(3),
  thematicFit: z.number().int().min(0).max(3),
  emotionalTone: z.number().int().min(0).max(3),
  matchedAs: z.string().optional(),
});

const AiSuggestionListSchema = z.array(AiSuggestionItemSchema);

/**
 * Zod schema for the full AI enrichment response.
 * Validates structure and passes `matchedAs` through on rhymingSynonyms and
 * plainSynonyms so the client badge can fire for AI-generated suggestions.
 */
const AiEnrichmentResponseSchema = z
  .object({
    enrichedSuggestions: z
      .object({
        perfect: AiSuggestionListSchema.optional().default([]),
        slant: AiSuggestionListSchema.optional().default([]),
        multisyllabic: AiSuggestionListSchema.optional().default([]),
        internal: AiSuggestionListSchema.optional().default([]),
        assonance: AiSuggestionListSchema.optional().default([]),
        consonance: AiSuggestionListSchema.optional().default([]),
        rhymingSynonyms: AiSuggestionListSchema.optional().default([]),
        plainSynonyms: AiSuggestionListSchema.optional().default([]),
      })
      .optional()
      .default({}),
    sampleLines: z.record(z.string(), z.string()).optional().default({}),
  })
  .passthrough();

const RhymesmithBodySchema = z.object({
  word: z
    .string({ required_error: "word is required", invalid_type_error: "word is required" })
    .min(1, "word is required")
    .refine((s) => s.trim().length > 0, { message: "word is required" }),
  lineText: z
    .string({ required_error: "lineText is required", invalid_type_error: "lineText is required" })
    .min(1, "lineText is required"),
  songContext: z
    .object({
      title: z.string().optional(),
      styleKeywords: z.array(z.string()).optional(),
    })
    .optional(),
  localSuggestions: z
    .object({
      perfect: z.array(z.string()).optional(),
      slant: z.array(z.string()).optional(),
      multisyllabic: z.array(z.string()).optional(),
      internal: z.array(z.string()).optional(),
      assonance: z.array(z.string()).optional(),
      consonance: z.array(z.string()).optional(),
    })
    .optional(),
});

router.post(
  "/rhymesmith",
  aiRateLimit,
  validateBody(RhymesmithBodySchema),
  planGate({ feature: "rhymesmith" }),
  async (req, res) => {
    // Text fields already sanitized by the global `sanitizeBody` middleware.
    const { word, lineText, songContext, localSuggestions } = req.body as z.infer<
      typeof RhymesmithBodySchema
    >;

    let aiClient;
    try {
      const resolved = await resolveAiClient({
        userId: req.userId,
        model: RHYMESMITH_CATALOG_MODEL,
      });
      aiClient = resolved.client;
    } catch (err) {
      if (err instanceof BYOKRequiredError) {
        await refundQuotaIfConsumed(req, { route: "rhymesmith", reason: "byok_required" });
        const { status, body } = byokErrorResponse(err);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, { route: "rhymesmith", reason: "client_resolve_failed" });
      throw err;
    }

    const styleText = (songContext?.styleKeywords ?? []).join(", ");
    const perfList = (localSuggestions?.perfect ?? []).slice(0, 10).join(", ");
    const slantList = (localSuggestions?.slant ?? []).slice(0, 10).join(", ");
    const multiList = (localSuggestions?.multisyllabic ?? []).slice(0, 8).join(", ");
    const internalList = (localSuggestions?.internal ?? []).slice(0, 8).join(", ");
    const assonanceList = (localSuggestions?.assonance ?? []).slice(0, 8).join(", ");
    const consonanceList = (localSuggestions?.consonance ?? []).slice(0, 8).join(", ");

    const systemPrompt = `You are an expert lyricist and lexicographer specializing in songwriting rhyme schemes. Your task is to enrich rhyme suggestions for a target word within a specific line and song context.

Return a valid JSON object with EXACTLY this structure:
{
  "enrichedSuggestions": {
    "perfect": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "slant": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "multisyllabic": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "internal": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "assonance": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "consonance": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "rhymingSynonyms": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3, "matchedAs": "rep-word (omit if primary pronunciation)"}],
    "plainSynonyms": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3, "matchedAs": "rep-word (omit if primary pronunciation)"}]
  },
  "sampleLines": {
    "word1": "A sample lyric line using word1 that fits the song's style",
    "word2": "A sample lyric line using word2 that fits the song's style"
  }
}

Scoring guide (0-3):
- syllableMatch: 3=exact syllable count match, 2=±1 syllable, 1=±2 syllables, 0=very different
- thematicFit: 3=strongly fits the song's style/theme, 2=neutral, 1=poor fit
- emotionalTone: 3=matches the emotional mood of the line, 2=neutral, 1=clashes

For assonance: re-score the provided assonance candidates (shared vowel sound, different consonants) by thematic and emotional fit.
For consonance: re-score the provided consonance candidates (shared final consonant, different vowels) by thematic and emotional fit.
For rhymingSynonyms: provide 6-8 words that BOTH rhyme with the target word AND carry similar meaning.
For plainSynonyms: provide 6-8 alternative words with similar meaning (no rhyme required).
For sampleLines: generate one creative sample lyric line for each of the top 4 perfect rhymes and top 3 slant rhymes (total ~7 lines). Each line should:
- Naturally use the suggested word
- Match the style/genre keywords
- Be musically phrased (7-12 syllables ideal)
- Feel like it could replace or extend the provided line

Re-score the provided local suggestions with your thematic knowledge of the song context.`;

    const userMessage = `Target word: "${word}"
Current line: "${lineText}"
Song style: ${styleText || "not specified"}${songContext?.title ? `\nSong title: "${songContext.title}"` : ""}

Local perfect rhymes to re-score: ${perfList || "none"}
Local slant rhymes to re-score: ${slantList || "none"}
Local multisyllabic rhymes to re-score: ${multiList || "none"}
Local internal rhymes to re-score: ${internalList || "none"}
Local assonance candidates to re-score: ${assonanceList || "none"}
Local consonance candidates to re-score: ${consonanceList || "none"}

Please enrich these suggestions and provide rhymingSynonyms, plainSynonyms, and sampleLines.`;

    let raw: string;
    let modelUsed: string;
    let usedFallback: boolean;
    try {
      const out = await runAiCompletion<string>({
        userId: req.userId,
        primaryModel: RHYMESMITH_CATALOG_MODEL,
        primaryClient: aiClient,
        primaryUseCompatMode: true,
        label: "rhymesmith",
        makeRequest: async ({ client, model, useCompatMode: _compat }) => {
          // RHYMESMITH uses the moonshot API model id which differs from the
          // catalog id. When falling back to Poe, use the fallback model id
          // (the wrapper passes it via `model`).
          const apiModel = model === RHYMESMITH_CATALOG_MODEL ? RHYMESMITH_API_MODEL : model;
          const response = await client.chat.completions.create({
            model: apiModel,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userMessage },
            ],
            response_format: { type: "json_object" },
            max_tokens: 2048,
            temperature: 0.7,
          });
          return response.choices[0]?.message?.content ?? "{}";
        },
      });
      raw = out.result;
      modelUsed = out.modelUsed;
      usedFallback = out.usedFallback;
    } catch (err) {
      if (err instanceof AiUnavailableError) {
        await refundQuotaIfConsumed(req, { route: "rhymesmith", reason: "ai_unavailable" });
        const { status, body } = aiUnavailableResponse(err, req);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, { route: "rhymesmith", reason: "ai_call_failed" });
      logger.error({ err }, "rhymesmith AI call failed");
      res.status(500).json({ error: "AI enrichment failed. Please try again." });
      return;
    }

    let rawParsed: Record<string, unknown>;
    try {
      rawParsed = extractJsonFromAiResponse<Record<string, unknown>>(raw);
    } catch (err) {
      const detail = err instanceof AiJsonParseError ? err.detail : "unknown parse error";
      logger.warn(
        { detail, raw: raw.slice(0, 200) },
        "RhymeSmith: failed to parse AI JSON response",
      );
      await refundQuotaIfConsumed(req, { route: "rhymesmith", reason: "ai_parse_failed" });
      res.status(502).json({ error: "The AI returned an unreadable response. Please try again." });
      return;
    }

    const schemaResult = AiEnrichmentResponseSchema.safeParse(rawParsed);
    if (!schemaResult.success) {
      logger.warn(
        { issues: schemaResult.error.issues, raw: raw.slice(0, 200) },
        "RhymeSmith: AI response failed schema validation",
      );
      await refundQuotaIfConsumed(req, { route: "rhymesmith", reason: "ai_parse_failed" });
      res.status(502).json({ error: "The AI returned an unreadable response. Please try again." });
      return;
    }
    const parsed = schemaResult.data;

    applyFallbackHeader(res, modelUsed, usedFallback);
    res.json(usedFallback ? { ...parsed, fallbackModel: modelUsed } : parsed);
  },
);

export default router;
