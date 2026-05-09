import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { validateBody } from "../middleware/validate";
import { logger } from "../lib/logger";
import { sanitizeUserInput } from "../lib/sanitize-input";
import { resolveAiClient, BYOKRequiredError, byokErrorResponse } from "../lib/byok-resolver";
import {
  runAiCompletion,
  AiUnavailableError,
  aiUnavailableResponse,
  applyFallbackHeader,
} from "../lib/ai-call";
import { AI_MODEL, type AllowedModel, getTokenCap } from "../lib/config";
import { extractJsonFromAiResponse, AiJsonParseError } from "../lib/extract-json";

const router = Router();
router.use(requireAuth);

const StyleRefactorBodySchema = z.object({
  keywordStyles: z
    .string({ required_error: "keywordStyles is required" })
    .min(1, "keywordStyles is required")
    .max(5000),
  model: z.string().optional(),
});

const SYSTEM_PROMPT = `You are a music production expert helping a songwriter craft the perfect style description for Suno AI.

Your task: take a comma-separated list of musical style keywords and rewrite it into a clean, well-ordered, concise comma-separated style string optimised for Suno's "Style of Music" field.

Rules:
- Keep all meaningful style keywords; drop obvious duplicates or redundant terms
- Order from broadest genre → sub-genre → production style → mood/feel
- Fix capitalisation (proper nouns like "R&B", "lo-fi", "Hip-Hop" should match convention)
- Remove filler words, punctuation noise, or non-music descriptors
- The final result must stay under 900 characters
- Return ONLY valid JSON with this exact structure: {"keywordStyles":"..."}`;

router.post(
  "/style/refactor",
  aiRateLimit,
  validateBody(StyleRefactorBodySchema),
  async (req, res) => {
    const { keywordStyles: rawKeywords, model: modelParam } = req.body as z.infer<
      typeof StyleRefactorBodySchema
    >;

    const keywordStyles = sanitizeUserInput(rawKeywords);
    const selectedModel = (modelParam ?? AI_MODEL) as AllowedModel;

    let aiClient;
    try {
      const resolved = await resolveAiClient({ userId: req.userId, model: selectedModel });
      aiClient = resolved.client;
    } catch (err) {
      if (err instanceof BYOKRequiredError) {
        const { status, body } = byokErrorResponse(err);
        res.status(status).json(body);
        return;
      }
      throw err;
    }

    const userMessage = `Keyword styles to refactor:\n${keywordStyles}`;

    let raw: string;
    let modelUsed: string;
    let usedFallback: boolean;
    try {
      const out = await runAiCompletion<string>({
        userId: req.userId,
        primaryModel: selectedModel,
        primaryClient: aiClient,
        label: "style-refactor",
        makeRequest: async ({ client, model }) => {
          const response = await client.chat.completions.create({
            model,
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userMessage },
            ],
            response_format: { type: "json_object" },
            max_completion_tokens: getTokenCap(selectedModel, "refine"),
            temperature: 0.3,
          });
          return response.choices[0]?.message?.content ?? "";
        },
      });
      raw = out.result;
      modelUsed = out.modelUsed;
      usedFallback = out.usedFallback;
    } catch (err) {
      if (err instanceof AiUnavailableError) {
        const { status, body } = aiUnavailableResponse(err, req);
        res.status(status).json(body);
        return;
      }
      logger.error({ err }, "style-refactor: AI call failed");
      res.status(500).json({ error: "AI call failed" });
      return;
    }

    let parsed: { keywordStyles: string };
    try {
      const result = extractJsonFromAiResponse(raw) as { keywordStyles?: unknown };
      if (typeof result?.keywordStyles !== "string") {
        throw new Error("keywordStyles missing from response");
      }
      parsed = { keywordStyles: result.keywordStyles };
    } catch (err) {
      if (err instanceof AiJsonParseError) {
        logger.warn({ raw }, "style-refactor: JSON parse error");
        res.status(422).json({ error: "Failed to parse AI response" });
        return;
      }
      logger.warn({ raw, err }, "style-refactor: unexpected parse failure");
      res.status(422).json({ error: "Failed to parse AI response" });
      return;
    }

    if (usedFallback) applyFallbackHeader(res, modelUsed, usedFallback);
    res.json({ keywordStyles: parsed.keywordStyles });
  },
);

export default router;
