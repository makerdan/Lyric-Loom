import { Router } from "express";
import { z } from "zod";
import { KIMI_MODELS, POE_MODELS } from "@workspace/shared-config";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { validateBody } from "../middleware/validate";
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

const DeconstructorBodySchema = z.object({
  line: z
    .string({ required_error: "line is required", invalid_type_error: "line is required" })
    .min(1, "line is required")
    .refine((s) => s.trim().length > 0, { message: "line is required" }),
  lineIndex: z.number().int().optional(),
  sectionType: z.string().optional(),
  surroundingLines: z.array(z.string()).optional(),
  fullLyrics: z.string().optional(),
  songTitle: z.string().optional(),
  model: z.string().optional(),
});

router.post(
  "/deconstructor",
  aiRateLimit,
  validateBody(DeconstructorBodySchema),
  planGate({ feature: "deconstructor", modelField: "model" }),
  async (req, res) => {
    const {
      line: rawLine,
      lineIndex,
      sectionType,
      surroundingLines,
      fullLyrics,
      songTitle,
      model,
    } = req.body as z.infer<typeof DeconstructorBodySchema>;
    const line = sanitizeUserInput(rawLine);
    const sanitizedSongTitle = songTitle ? sanitizeUserInput(songTitle) : undefined;
    const sanitizedSurroundingLines = surroundingLines?.map((l) => sanitizeUserInput(l));
    const sanitizedFullLyrics = fullLyrics ? sanitizeUserInput(fullLyrics) : undefined;

    const selectedModel = (model as AllowedModel | undefined) ?? AI_MODEL;
    const isKimi = KIMI_MODELS.has(selectedModel);
    const isPoe = POE_MODELS.has(selectedModel);
    const useCompatMode = isKimi || isPoe;

    let aiClient;
    try {
      const resolved = await resolveAiClient({ userId: req.userId, model: selectedModel });
      aiClient = resolved.client;
    } catch (err) {
      if (err instanceof BYOKRequiredError) {
        await refundQuotaIfConsumed(req, { route: "deconstructor", reason: "byok_required" });
        const { status, body } = byokErrorResponse(err);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, { route: "deconstructor", reason: "client_resolve_failed" });
      throw err;
    }

    const contextBlock = [
      sanitizedSongTitle ? `Song Title: ${sanitizedSongTitle}` : null,
      sectionType ? `Section: ${sectionType}` : null,
      lineIndex != null ? `Line position: ${lineIndex + 1}` : null,
      sanitizedSurroundingLines?.length
        ? `Surrounding lines:\n${sanitizedSurroundingLines.map((l, i) => `  ${i + 1}. ${l}`).join("\n")}`
        : null,
      sanitizedFullLyrics
        ? `Full lyrics (for context):\n${sanitizedFullLyrics.slice(0, 3000)}`
        : null,
    ]
      .filter(Boolean)
      .join("\n");

    const systemPrompt = `You are an expert literary analyst specializing in song lyrics. Your task is to perform a five-dimensional analysis of a single lyric line with precision and depth.

Analyze the line with awareness of its context (section type, position, surrounding lines, full song) but focus your analysis on the specific line provided.

Return a valid JSON object with EXACTLY this structure:
{
  "literalMeaning": "A clear prose summary of what the line literally says and communicates (2-4 sentences).",
  "metaphorEngine": {
    "deviceType": "The primary figurative device used (e.g. Simile, Metaphor, Personification, Oxymoron, Synesthesia, Hyperbole, Irony, Allegory, or 'Primarily Literal')",
    "explanation": "Explanation of the figurative machinery at work — what is being compared or implied, and why it is effective (2-4 sentences)."
  },
  "literaryDevices": ["Device1", "Device2"],
  "emotionalContribution": {
    "mood": "One or two words describing the dominant emotional tone (e.g. Melancholic, Tender, Defiant, Ethereal)",
    "intensity": 7,
    "role": "Anchor"
  },
  "cohesion": {
    "score": 72,
    "summary": "A 2-3 sentence explanation of how this line connects to the broader song thematically, rhythmically, or structurally."
  }
}

Field rules:
- literalMeaning: plain prose, 2-4 sentences, no bullet points
- metaphorEngine.deviceType: name of single dominant device
- metaphorEngine.explanation: 2-4 sentences of analysis
- literaryDevices: array of strings naming detected devices (Simile, Metaphor, Alliteration, Assonance, Consonance, Imagery, Repetition, Anaphora, Antithesis, Enjambment, Metonymy, Synecdoche, Personification, Hyperbole, Irony — include only those genuinely present)
- emotionalContribution.mood: 1-3 word label
- emotionalContribution.intensity: integer 1-10
- emotionalContribution.role: exactly one of "Anchor", "Pivot", "Builder", or "Release"
- cohesion.score: integer 0-100 representing how strongly this line ties the song together
- cohesion.summary: 2-3 sentences

Return ONLY the JSON object. No markdown. No preamble.`;

    const userMessage = `Analyze this lyric line:\n"${line}"\n\nContext:\n${contextBlock}`;

    logger.info({ lineLength: line.length, sectionType }, "deconstructor analysis requested");

    let raw: string;
    let modelUsed: string;
    let usedFallback: boolean;
    try {
      const out = await runAiCompletion<string>({
        userId: req.userId,
        primaryModel: selectedModel,
        primaryClient: aiClient,
        primaryUseCompatMode: useCompatMode,
        label: "deconstructor",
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
                      name: "deconstructor_response",
                      strict: true,
                      schema: {
                        type: "object",
                        properties: {
                          literalMeaning: { type: "string" },
                          metaphorEngine: {
                            type: "object",
                            properties: {
                              deviceType: { type: "string" },
                              explanation: { type: "string" },
                            },
                            required: ["deviceType", "explanation"],
                            additionalProperties: false,
                          },
                          literaryDevices: { type: "array", items: { type: "string" } },
                          emotionalContribution: {
                            type: "object",
                            properties: {
                              mood: { type: "string" },
                              intensity: { type: "number" },
                              role: {
                                type: "string",
                                enum: ["Anchor", "Pivot", "Builder", "Release"],
                              },
                            },
                            required: ["mood", "intensity", "role"],
                            additionalProperties: false,
                          },
                          cohesion: {
                            type: "object",
                            properties: {
                              score: { type: "number" },
                              summary: { type: "string" },
                            },
                            required: ["score", "summary"],
                            additionalProperties: false,
                          },
                        },
                        required: [
                          "literalMeaning",
                          "metaphorEngine",
                          "literaryDevices",
                          "emotionalContribution",
                          "cohesion",
                        ],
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
        await refundQuotaIfConsumed(req, { route: "deconstructor", reason: "ai_unavailable" });
        const { status, body } = aiUnavailableResponse(err, req);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, { route: "deconstructor", reason: "ai_call_failed" });
      logger.error({ err }, "deconstructor AI call failed");
      res.status(500).json({ error: "Analysis request failed. Please try again." });
      return;
    }

    let parsed: unknown;
    try {
      parsed = extractJsonFromAiResponse(raw);
    } catch (err) {
      const detail = err instanceof AiJsonParseError ? err.detail : "unknown parse error";
      logger.warn(
        { detail, raw: raw.slice(0, 200) },
        "Failed to parse deconstructor AI response as JSON",
      );
      await refundQuotaIfConsumed(req, { route: "deconstructor", reason: "ai_parse_failed" });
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
