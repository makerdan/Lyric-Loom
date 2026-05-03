import { Router } from "express";
import { z } from "zod";
import { ALLOWED_MODELS, KIMI_MODELS, POE_MODELS } from "@workspace/shared-config";
import { requireAuth } from "../middleware/requireAuth";
import { validateBody } from "../middleware/validate";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { AI_MODEL, type AllowedModel, getTokenCap } from "../lib/config";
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

const router = Router();

router.use(requireAuth);

export interface EvolveSuggestion {
  type: "Structure" | "Motif" | "Rhyme" | "Emotion" | "Imagery";
  title: string;
  detail: string;
}

const VALID_SUGGESTION_TYPES = ["Structure", "Motif", "Rhyme", "Emotion", "Imagery"] as const;

const EvolveBodySchema = z
  .object({
    // Use custom error messages so all non-string and empty inputs surface the
    // same "lyrics is required" message that callers expect.
    lyrics: z
      .string({
        required_error: "lyrics is required",
        invalid_type_error: "lyrics is required",
      })
      .refine((s) => s.trim().length > 0, { message: "lyrics is required" }),
    metadata: z.unknown().optional(),
    // Validated conditionally in superRefine depending on deepPass value.
    suggestions: z.unknown().optional(),
    model: z.enum(ALLOWED_MODELS).optional(),
    deepPass: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    // Only validate suggestions when deepPass is explicitly true.
    if (!data.deepPass) return;

    const suggestions = data.suggestions;

    if (suggestions !== undefined && suggestions !== null && !Array.isArray(suggestions)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "suggestions must be an array",
        path: ["suggestions"],
      });
      return;
    }

    if (!Array.isArray(suggestions) || suggestions.length === 0) return;

    for (let i = 0; i < suggestions.length; i++) {
      const s = suggestions[i] as Record<string, unknown>;
      if (!s || typeof s !== "object") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `suggestions[${i}] is not a valid object`,
          path: ["suggestions", i],
        });
        continue;
      }
      if (typeof s.type !== "string" || !VALID_SUGGESTION_TYPES.includes(s.type as never)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `suggestions[${i}].type must be one of: Structure, Motif, Rhyme, Emotion, Imagery`,
          path: ["suggestions", i, "type"],
        });
      }
      if (typeof s.title !== "string" || s.title.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `suggestions[${i}].title must be a non-empty string`,
          path: ["suggestions", i, "title"],
        });
      }
      if (typeof s.detail !== "string" || s.detail.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `suggestions[${i}].detail must be a non-empty string`,
          path: ["suggestions", i, "detail"],
        });
      }
    }
  });

router.post(
  "/evolve",
  aiRateLimit,
  // validateBody runs FIRST so invalid payloads do not consume quota or
  // add-on credits before being rejected with 400.
  validateBody(EvolveBodySchema),
  planGate({
    // Deep-pass evolves are gated against the separate `evolve_deep_pass`
    // feature (which Free does not have) so that a free user trying to run
    // a deep-pass receives a `feature_locked` error instead of a stealth
    // double-deduction from the lyric_generation counter.
    feature: (req) =>
      (req.body as { deepPass?: boolean })?.deepPass ? "evolve_deep_pass" : "evolve",
    modelField: "model",
  }),
  async (req, res) => {
    const body = req.body as z.infer<typeof EvolveBodySchema>;
    const { model, deepPass } = body;
    const lyrics = sanitizeUserInput(body.lyrics);
    const metadata = body.metadata as Record<string, unknown> | undefined;
    const suggestions = body.suggestions as EvolveSuggestion[] | undefined;

    const selectedModel = (model ?? AI_MODEL) as AllowedModel;
    const isKimi = KIMI_MODELS.has(selectedModel);
    const isPoe = POE_MODELS.has(selectedModel);
    const useCompatMode = isKimi || isPoe;

    let aiClient;
    try {
      const resolved = await resolveAiClient({ userId: req.userId, model: selectedModel });
      aiClient = resolved.client;
    } catch (err) {
      if (err instanceof BYOKRequiredError) {
        await refundQuotaIfConsumed(req, { route: "evolve", reason: "byok_required" });
        const { status, body } = byokErrorResponse(err);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, { route: "evolve", reason: "client_resolve_failed" });
      throw err;
    }

    const metaStr = metadata ? JSON.stringify(metadata) : "{}";
    const lyricsSnippet = lyrics.slice(0, 4000);

    let systemPrompt: string;
    let userMessage: string;

    if (deepPass && Array.isArray(suggestions) && suggestions.length > 0) {
      systemPrompt = `You are an expert songwriting strategist. You have already provided initial improvement suggestions for a song. Now, revise and expand each suggestion with richer detail and a concrete actionable approach the songwriter can apply immediately.

Return a valid JSON object with EXACTLY this structure:
{
  "suggestions": [
    {
      "type": "Structure",
      "title": "Bold, specific improvement title",
      "detail": "3-4 sentences: what to change, why it matters, and a concrete method or example."
    }
  ]
}

Rules:
- Return exactly the same number of suggestions as provided (revise each one, do not add or remove)
- type must be one of: "Structure", "Motif", "Rhyme", "Emotion", "Imagery"
- title: bold, specific, action-oriented (max 10 words)
- detail: 3-4 sentences with concrete, actionable guidance — include specific word choices, structural moves, or lyrical techniques
- Do NOT mention AI or analysis tools. Write as a songwriting collaborator.
- Return ONLY the JSON object. No markdown. No preamble.`;

      const suggestionList = suggestions
        .map((s, i) => `${i + 1}. [${s.type}] "${s.title}": ${s.detail}`)
        .join("\n");

      userMessage = `Revise and expand these suggestions for the following song.\n\nSong Metadata: ${metaStr}\n\nLyrics:\n${lyricsSnippet}\n\nCurrent suggestions to expand:\n${suggestionList}`;
    } else {
      systemPrompt = `You are an expert songwriting strategist. Analyze the full song provided and return 5–7 strategic, high-level improvement suggestions across these dimensions: Structure, Motif, Rhyme, Emotion, and Imagery.

Return a valid JSON object with EXACTLY this structure:
{
  "suggestions": [
    {
      "type": "Structure",
      "title": "Bold, specific improvement title",
      "detail": "1-2 sentences explaining the issue and what to do."
    }
  ]
}

Rules:
- Return 5 to 7 suggestions total
- Cover a mix of types: Structure, Motif, Rhyme, Emotion, Imagery
- type must be exactly one of: "Structure", "Motif", "Rhyme", "Emotion", "Imagery"
- title: bold, specific, action-oriented (max 10 words)
- detail: 1-2 sentences, clear and direct
- Do NOT mention AI or analysis tools. Write as a strategic songwriting partner.
- Return ONLY the JSON object. No markdown. No preamble.`;

      userMessage = `Analyze this song and return strategic improvement suggestions.\n\nSong Metadata: ${metaStr}\n\nLyrics:\n${lyricsSnippet}`;
    }

    logger.info({ deepPass: !!deepPass, model: selectedModel }, "evolve song analysis requested");

    let raw: string;
    let modelUsed: string;
    let usedFallback: boolean;
    try {
      const out = await runAiCompletion<string>({
        userId: req.userId,
        primaryModel: selectedModel,
        primaryClient: aiClient,
        primaryUseCompatMode: useCompatMode,
        label: "evolve",
        makeRequest: async ({ client, model, useCompatMode: compat }) => {
          const completion = await client.chat.completions.create({
            model,
            max_completion_tokens: getTokenCap(selectedModel, "refine"),
            ...(compat
              ? { response_format: { type: "json_object" } }
              : {
                  response_format: {
                    type: "json_schema",
                    json_schema: {
                      name: "evolve_response",
                      strict: true,
                      schema: {
                        type: "object",
                        properties: {
                          suggestions: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                type: {
                                  type: "string",
                                  enum: ["Structure", "Motif", "Rhyme", "Emotion", "Imagery"],
                                },
                                title: { type: "string" },
                                detail: { type: "string" },
                              },
                              required: ["type", "title", "detail"],
                              additionalProperties: false,
                            },
                          },
                        },
                        required: ["suggestions"],
                        additionalProperties: false,
                      },
                    },
                  },
                }),
            messages: [
              { role: compat ? "system" : "developer", content: systemPrompt },
              { role: "user", content: userMessage },
            ],
          });
          return completion.choices[0]?.message?.content ?? "";
        },
      });
      raw = out.result;
      modelUsed = out.modelUsed;
      usedFallback = out.usedFallback;
    } catch (err) {
      if (err instanceof AiUnavailableError) {
        await refundQuotaIfConsumed(req, { route: "evolve", reason: "ai_unavailable" });
        const { status, body: respBody } = aiUnavailableResponse(err, req);
        res.status(status).json(respBody);
        return;
      }
      await refundQuotaIfConsumed(req, { route: "evolve", reason: "ai_call_failed" });
      logger.error({ err }, "evolve AI call failed");
      res.status(500).json({ error: "Evolve request failed. Please try again." });
      return;
    }

    let parsed: unknown;
    try {
      parsed = extractJsonFromAiResponse(raw);
    } catch (err) {
      const detail = err instanceof AiJsonParseError ? err.detail : "unknown parse error";
      logger.warn({ detail, raw: raw.slice(0, 200) }, "Failed to parse evolve AI response as JSON");
      await refundQuotaIfConsumed(req, { route: "evolve", reason: "ai_parse_failed" });
      res.status(502).json({ error: "ai_parse_failed", detail });
      return;
    }

    applyFallbackHeader(res, modelUsed, usedFallback);
    res.json(
      usedFallback ? { ...(parsed as Record<string, unknown>), fallbackModel: modelUsed } : parsed,
    );
  },
);

export default router;
