import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { validateBody } from "../middleware/validate";
import { logger } from "../lib/logger";
import { sanitizeUserInput } from "../lib/sanitize-input";
import { computeSyllableConsistency, computeRhymeStrength } from "../lib/variant-metrics";
import { resolveAiClient, BYOKRequiredError, byokErrorResponse } from "../lib/byok-resolver";
import { extractJsonFromAiResponse, AiJsonParseError } from "../lib/extract-json";
import { runAiCompletion, AiUnavailableError, FALLBACK_HEADER } from "../lib/ai-call";

const VARIANT_FORGE_MODEL = "gpt-4o-mini";

const FLAVOR_IDS = [
  "metaphorical",
  "catchier",
  "darker",
  "vulnerable",
  "anthemic",
  "concise",
] as const;

const VariantForgeBodySchema = z.object({
  lines: z
    .array(z.string())
    .min(1, "lines array is required and must not be empty")
    .refine((arr) => arr.some((l) => l.trim().length > 0), {
      message: "lines must contain at least one non-empty string",
    }),
  songTitle: z.string().optional(),
  // Validate flavor membership at the schema layer so invalid IDs return 400
  // BEFORE planGate consumes any quota.
  flavorIds: z
    .array(z.enum(FLAVOR_IDS))
    .min(1, "flavorIds must contain at least one valid flavor")
    .optional(),
});

const router = Router();
router.use(requireAuth);

const FLAVORS = [
  {
    id: "metaphorical",
    name: "More Metaphorical",
    instruction:
      "Rewrite the lyrics to be richer in metaphor and symbolic imagery. Replace direct statements with layered figurative language. Keep the same verse/chorus structure and rhyme scheme.",
  },
  {
    id: "catchier",
    name: "Catchier Hook",
    instruction:
      "Rewrite the lyrics to sharpen every hook. Make chorus lines more memorable, singable, and immediately catchy. Tighten repetition patterns. Preserve syllable counts and the existing rhyme scheme.",
  },
  {
    id: "darker",
    name: "Darker",
    instruction:
      "Rewrite the lyrics with a darker, more brooding tone. Use shadow imagery, heavier vocabulary, and a sense of weight or menace. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "vulnerable",
    name: "More Vulnerable",
    instruction:
      "Rewrite the lyrics to feel more emotionally raw and vulnerable. Strip away any bravado. Use intimate, confessional language. Preserve syllable count and rhyme scheme.",
  },
  {
    id: "anthemic",
    name: "Anthemic",
    instruction:
      "Rewrite the lyrics with an uplifting, stadium-ready anthemic quality. Use bold, universal statements and a sense of collective triumph. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "concise",
    name: "More Concise",
    instruction:
      "Rewrite the lyrics to be tighter and more concise. Remove filler words, tighten every phrase to its essential meaning. Where possible reduce syllables while preserving the rhyme scheme.",
  },
];

router.post(
  "/variant-forge",
  aiRateLimit,
  // validateBody runs FIRST so invalid payloads do not consume quota.
  validateBody(VariantForgeBodySchema),
  planGate({
    feature: "variant_forge",
    weight: (req) => {
      const flavorIds = (req.body as { flavorIds?: unknown })?.flavorIds;
      return Array.isArray(flavorIds) && flavorIds.length > 0 ? flavorIds.length : 6;
    },
  }),
  async (req, res) => {
    const body = req.body as z.infer<typeof VariantForgeBodySchema>;

    const lines = body.lines.map((l) => sanitizeUserInput(l)).filter((l) => l.length > 0);
    if (lines.length === 0) {
      res.status(400).json({ error: "lines must contain at least one non-empty string" });
      return;
    }

    const songTitle = body.songTitle?.trim() || "Untitled";

    const requestedFlavorIds: readonly string[] =
      body.flavorIds && body.flavorIds.length > 0 ? body.flavorIds : FLAVORS.map((f) => f.id);

    // Membership is enforced by the zod enum above, so this filter is a safety
    // net rather than a validation step.
    const flavors = FLAVORS.filter((f) => requestedFlavorIds.includes(f.id));

    const originalText = lines.join("\n");

    let aiClient;
    try {
      const resolved = await resolveAiClient({ userId: req.userId, model: VARIANT_FORGE_MODEL });
      aiClient = resolved.client;
    } catch (err) {
      if (err instanceof BYOKRequiredError) {
        await refundQuotaIfConsumed(req, { route: "variant-forge", reason: "byok_required" });
        const { status, body } = byokErrorResponse(err);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, {
        route: "variant-forge",
        reason: "client_resolve_failed",
      });
      throw err;
    }

    const systemPrompt = `You are an expert lyricist and songwriter. You will receive lyrics and a transformation instruction. Your job is to rewrite the lyrics according to that instruction, preserving the number of lines, the structure labels (e.g. [Verse 1], [Chorus]), and the rhyme scheme as closely as possible.

Return ONLY a valid JSON object with this structure:
{
  "lines": ["line 1", "line 2", ...],
  "thematicAlignment": <integer 0-100>
}

Rules:
- "lines" must have the SAME number of entries as the input lines array
- Preserve any bracket-wrapped section headers like [Verse 1] exactly as given
- "thematicAlignment" is your self-assessment of how well the rewrite aligns thematically with the original (0=poor, 100=perfect)
- Return ONLY valid JSON, no commentary`;

    const variants: Array<{
      flavorId: string;
      flavorName: string;
      lines: string[];
      failed: boolean;
      metrics: {
        syllableConsistency: number;
        rhymeStrength: number;
        thematicAlignment: number;
      };
    }> = [];

    let anyFallback = false;
    let fallbackModelSeen = "";

    const requests = flavors.map(async (flavor) => {
      const userMessage = `TRANSFORMATION: ${flavor.instruction}

ORIGINAL LYRICS (${lines.length} lines):
${originalText}

Song title: ${songTitle}

Return the rewritten lines as a JSON array with the same number of entries (${lines.length}) plus your thematicAlignment score.`;

      let raw: string;
      try {
        const out = await runAiCompletion<string>({
          userId: req.userId,
          primaryModel: VARIANT_FORGE_MODEL,
          primaryClient: aiClient,
          label: `variant-forge:${flavor.id}`,
          makeRequest: async ({ client, model, useCompatMode }) => {
            const completion = await client.chat.completions.create({
              model,
              messages: [
                { role: useCompatMode ? "system" : "developer", content: systemPrompt },
                { role: "user", content: userMessage },
              ],
              response_format: { type: "json_object" },
              max_completion_tokens: 2048,
            });
            return completion.choices[0]?.message?.content ?? "{}";
          },
        });
        raw = out.result;
        if (out.usedFallback) {
          anyFallback = true;
          fallbackModelSeen = out.modelUsed;
        }
      } catch (err) {
        if (err instanceof AiUnavailableError) {
          logger.warn(
            { flavorId: flavor.id, primary: err.primaryModel, fallback: err.fallbackModel },
            "variant-forge: AI unavailable for flavor; degrading to original lines",
          );
        } else {
          logger.error({ err, flavorId: flavor.id }, "variant-forge: AI call failed for flavor");
        }
        return {
          flavorId: flavor.id,
          flavorName: flavor.name,
          lines: [...lines],
          failed: true,
          metrics: { syllableConsistency: 100, rhymeStrength: 50, thematicAlignment: 50 },
        };
      }

      try {
        let parsed: { lines?: unknown; thematicAlignment?: unknown };
        let parseFailed = false;
        try {
          parsed = extractJsonFromAiResponse<{ lines?: unknown; thematicAlignment?: unknown }>(raw);
        } catch (err) {
          // Variant-forge intentionally degrades per-flavor instead of
          // failing the entire request: when one flavor's AI response
          // can't be parsed we fall back to the original lines for that
          // flavor and surface `partialFailure: true` to the client, so
          // the user still gets the variants that did parse. This is why
          // a parse failure here does NOT return 502 ai_parse_failed.
          const detail = err instanceof AiJsonParseError ? err.detail : "unknown parse error";
          logger.warn(
            { flavorId: flavor.id, detail },
            "variant-forge: failed to parse AI JSON; falling back to original lines",
          );
          parsed = {};
          parseFailed = true;
        }

        const variantLines: string[] = Array.isArray(parsed.lines)
          ? (parsed.lines as unknown[])
              .map((l) => (typeof l === "string" ? l : String(l)))
              .slice(0, lines.length)
          : [...lines];

        if (!Array.isArray(parsed.lines)) {
          parseFailed = true;
        }

        while (variantLines.length < lines.length) {
          variantLines.push(lines[variantLines.length] ?? "");
        }

        const thematicAlignment =
          typeof parsed.thematicAlignment === "number"
            ? Math.round(Math.max(0, Math.min(100, parsed.thematicAlignment)))
            : 70;

        const syllableConsistency = computeSyllableConsistency(lines, variantLines);
        const rhymeStrength = computeRhymeStrength(variantLines);

        return {
          flavorId: flavor.id,
          flavorName: flavor.name,
          lines: variantLines,
          failed: parseFailed,
          metrics: { syllableConsistency, rhymeStrength, thematicAlignment },
        };
      } catch (err) {
        logger.error({ err, flavorId: flavor.id }, "variant-forge: AI call failed for flavor");
        return {
          flavorId: flavor.id,
          flavorName: flavor.name,
          lines: [...lines],
          failed: true,
          metrics: { syllableConsistency: 100, rhymeStrength: 50, thematicAlignment: 50 },
        };
      }
    });

    try {
      const results = await Promise.all(requests);
      variants.push(...results);
      const partialFailure = results.some((r) => r.failed);
      // Variant-forge charges 1 unit per requested flavor in planGate.weight.
      // When some flavors degrade to original lines (failed=true) the user
      // didn't actually receive AI-generated variants for those, so refund
      // the proportional fraction of the consumed quota. If every flavor
      // failed we refund the entire receipt.
      const failedCount = results.filter((r) => r.failed).length;
      if (failedCount > 0) {
        await refundQuotaIfConsumed(req, {
          route: "variant-forge",
          reason: failedCount === results.length ? "all_flavors_failed" : "partial_flavors_failed",
          partialRefund: failedCount,
        });
      }
      if (anyFallback) {
        res.setHeader(FALLBACK_HEADER, fallbackModelSeen);
      }
      res.json({
        variants,
        partialFailure,
        ...(anyFallback ? { fallbackModel: fallbackModelSeen } : {}),
      });
    } catch (err) {
      await refundQuotaIfConsumed(req, { route: "variant-forge", reason: "unexpected_error" });
      logger.error({ err }, "variant-forge: unexpected error");
      res.status(500).json({ error: "Variant generation failed. Please try again." });
    }
  },
);

export default router;
