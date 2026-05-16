import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { validateBody } from "../middleware/validate";
import { logger } from "../lib/logger";
import { computeSyllableConsistency, computeRhymeStrength } from "../lib/variant-metrics";
import { resolveAiClient, BYOKRequiredError, byokErrorResponse } from "../lib/byok-resolver";
import { extractJsonFromAiResponse, AiJsonParseError } from "../lib/extract-json";
import { runAiCompletion, AiUnavailableError, FALLBACK_HEADER } from "../lib/ai-call";

const VARIANT_FORGE_MODEL = "gpt-4o-mini";

const FLAVOR_IDS = [
  // Tone & Mood
  "darker",
  "vulnerable",
  "anthemic",
  "hopeful",
  "melancholic",
  "nostalgic",
  "defiant",
  "peaceful",
  "yearning",
  "desperate",
  // Style & Craft
  "metaphorical",
  "catchier",
  "concise",
  "conversational",
  "poetic",
  "punchy",
  "narrative",
  "ironic",
  "stripped",
  "playful",
  // Genre
  "genre-pop",
  "genre-rock",
  "genre-hiphop",
  "genre-country",
  "genre-rnb",
  "genre-folk",
  "genre-reggae",
  "genre-jazz",
  "genre-blues",
  "genre-electronic",
  // Imagery
  "imagery-nature",
  "imagery-urban",
  "imagery-cinematic",
  "imagery-abstract",
  "imagery-spiritual",
  "imagery-romantic",
  "imagery-surreal",
  "imagery-visceral",
  "imagery-celestial",
  "imagery-domestic",
  // Structure
  "structure-questions",
  "structure-call-response",
  "structure-bridge",
  "structure-repetition",
  "structure-minimalist",
  "structure-layered",
  "structure-buildup",
  "structure-circular",
  "structure-fragmented",
  "structure-extended",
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
  customFlavor: z.string().max(300).optional(),
});

const router = Router();
router.use(requireAuth);

const FLAVORS = [
  // Tone & Mood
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
    id: "hopeful",
    name: "Hopeful",
    instruction:
      "Rewrite the lyrics with a sense of hope and optimism. Use warm, forward-looking language and imagery of new beginnings. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "melancholic",
    name: "Melancholic",
    instruction:
      "Rewrite the lyrics with a quiet, lingering sadness. Use bittersweet imagery, longing language, and a sense of something beautiful that has passed. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "nostalgic",
    name: "Nostalgic",
    instruction:
      "Rewrite the lyrics through a lens of memory and longing for the past. Use sensory details that evoke specific moments, places, and feelings from earlier times. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "defiant",
    name: "Defiant",
    instruction:
      "Rewrite the lyrics with a bold, rebellious energy. Use assertive, confrontational language that pushes back against authority or expectation. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "peaceful",
    name: "Peaceful",
    instruction:
      "Rewrite the lyrics with a calm, serene tone. Use gentle imagery, slow-flowing language, and a sense of stillness or acceptance. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "yearning",
    name: "Yearning",
    instruction:
      "Rewrite the lyrics with a deep sense of longing and desire. Use language that aches for something just out of reach. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "desperate",
    name: "Desperate",
    instruction:
      "Rewrite the lyrics with a sense of urgency and desperation. Use tense, breathless language and imagery of last chances. Keep the meter and rhyme scheme intact.",
  },
  // Style & Craft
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
    id: "concise",
    name: "More Concise",
    instruction:
      "Rewrite the lyrics to be tighter and more concise. Remove filler words, tighten every phrase to its essential meaning. Where possible reduce syllables while preserving the rhyme scheme.",
  },
  {
    id: "conversational",
    name: "Conversational",
    instruction:
      "Rewrite the lyrics to sound like natural spoken language. Use everyday phrasing, contractions, and the rhythms of how people actually talk. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "poetic",
    name: "More Poetic",
    instruction:
      "Rewrite the lyrics with heightened poetic craft. Use elevated diction, rich sonic texture (alliteration, assonance), and carefully chosen imagery. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "punchy",
    name: "Punchy",
    instruction:
      "Rewrite the lyrics to be punchy and hard-hitting. Use short, declarative sentences and strong verbs. Every line should land with impact. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "narrative",
    name: "Narrative",
    instruction:
      "Rewrite the lyrics to tell a clearer story. Add specific characters, settings, or events that move the listener through a scene. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "ironic",
    name: "Ironic",
    instruction:
      "Rewrite the lyrics with a layer of irony or dry wit. Let the surface meaning and subtext diverge. The emotion should still feel real underneath. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "stripped",
    name: "Stripped Back",
    instruction:
      "Rewrite the lyrics to their bare essentials. Remove elaborate imagery and ornament — focus on the plainest, most direct statement of the core feeling. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "playful",
    name: "Playful",
    instruction:
      "Rewrite the lyrics with a light, playful energy. Use wordplay, surprising rhymes, and a sense of fun. Keep the meter and rhyme scheme intact.",
  },
  // Genre
  {
    id: "genre-pop",
    name: "Pop Style",
    instruction:
      "Rewrite the lyrics in a polished pop style. Prioritise instant memorability, relatable emotions, and a crystal-clear hook. Use simple, universal language. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "genre-rock",
    name: "Rock Style",
    instruction:
      "Rewrite the lyrics in a rock style. Use bold, direct language with grit and energy. Let the imagery be physical and visceral. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "genre-hiphop",
    name: "Hip-Hop Style",
    instruction:
      "Rewrite the lyrics in a hip-hop style. Use rhythmic, densely-worded lines with strong internal rhymes, wordplay, and confident voice. Keep the line count and structure intact.",
  },
  {
    id: "genre-country",
    name: "Country Style",
    instruction:
      "Rewrite the lyrics in a country style. Use specific, grounded imagery (small-town settings, everyday objects, honest emotions). Keep the meter and rhyme scheme intact.",
  },
  {
    id: "genre-rnb",
    name: "R&B Style",
    instruction:
      "Rewrite the lyrics in an R&B style. Use smooth, sensual phrasing, melismatic-friendly vowels, and emotionally layered language. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "genre-folk",
    name: "Folk Style",
    instruction:
      "Rewrite the lyrics in a folk style. Use storytelling, simple acoustic imagery, and an intimate conversational voice. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "genre-reggae",
    name: "Reggae Style",
    instruction:
      "Rewrite the lyrics in a reggae style. Use relaxed, rhythmic phrasing with themes of unity, resistance, or consciousness. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "genre-jazz",
    name: "Jazz Style",
    instruction:
      "Rewrite the lyrics in a jazz style. Use sophisticated vocabulary, subtle wit, and imagery that feels smoky and late-night. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "genre-blues",
    name: "Blues Style",
    instruction:
      "Rewrite the lyrics in a blues style. Use call-and-response phrasing, raw emotional honesty, and imagery of hardship and perseverance. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "genre-electronic",
    name: "Electronic Style",
    instruction:
      "Rewrite the lyrics for an electronic music context. Use hypnotic repetition, abstract imagery, and a futuristic or otherworldly feel. Keep the meter and rhyme scheme intact.",
  },
  // Imagery
  {
    id: "imagery-nature",
    name: "Nature Imagery",
    instruction:
      "Rewrite the lyrics to draw all imagery from the natural world — weather, seasons, landscapes, animals, and plants. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-urban",
    name: "Urban Imagery",
    instruction:
      "Rewrite the lyrics using city imagery — streets, neon lights, traffic, crowds, and the pulse of urban life. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-cinematic",
    name: "Cinematic",
    instruction:
      "Rewrite the lyrics to feel like a film scene. Use visual, slow-motion imagery with a wide-lens perspective and dramatic framing. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-abstract",
    name: "Abstract",
    instruction:
      "Rewrite the lyrics using abstract, non-literal imagery. Prioritise feeling over concrete meaning; let the images be impressionistic and open to interpretation. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-spiritual",
    name: "Spiritual",
    instruction:
      "Rewrite the lyrics using spiritual or transcendent imagery — light, prayer, the divine, the soul. Keep the tone reverent but not tied to any specific religion. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-romantic",
    name: "Romantic",
    instruction:
      "Rewrite the lyrics with rich romantic imagery — the language of love, longing, beauty, and connection. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-surreal",
    name: "Surreal",
    instruction:
      "Rewrite the lyrics with surreal, dreamlike imagery. Combine unexpected elements, defy logic, and create a slightly disorienting but emotionally true atmosphere. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-visceral",
    name: "Visceral",
    instruction:
      "Rewrite the lyrics with raw, physical imagery that engages the body and senses. Use texture, taste, smell, and physical sensation. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-celestial",
    name: "Celestial",
    instruction:
      "Rewrite the lyrics using cosmic imagery — stars, planets, the moon, gravity, and the vastness of space. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "imagery-domestic",
    name: "Domestic",
    instruction:
      "Rewrite the lyrics grounded in the intimacy of home and everyday life — kitchens, doorways, morning routines, and small domestic details. Keep the meter and rhyme scheme intact.",
  },
  // Structure
  {
    id: "structure-questions",
    name: "Question-Driven",
    instruction:
      "Rewrite the lyrics so that key lines are reframed as questions that pull the listener in. Let uncertainty and wondering drive the emotional movement. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "structure-call-response",
    name: "Call & Response",
    instruction:
      "Rewrite the lyrics to have a call-and-response structure. Alternate between a statement and an answering phrase or echo. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "structure-bridge",
    name: "Bridge Focus",
    instruction:
      "Rewrite the lyrics so the bridge section is the emotional and lyrical climax. Make it feel like the moment of revelation or release. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "structure-repetition",
    name: "Repetition-Heavy",
    instruction:
      "Rewrite the lyrics to use strategic repetition as a structural tool. Repeat key phrases at different points for accumulating emotional impact. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "structure-minimalist",
    name: "Minimalist",
    instruction:
      "Rewrite the lyrics with a minimalist structure. Use fewer distinct sections, more white space between ideas, and let silence do some of the work. Keep the rhyme scheme intact.",
  },
  {
    id: "structure-layered",
    name: "Layered",
    instruction:
      "Rewrite the lyrics so each section adds a new emotional or thematic layer on top of the last, building complexity across the song. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "structure-buildup",
    name: "Slow Build",
    instruction:
      "Rewrite the lyrics so that intensity and emotion build steadily from quiet and restrained at the start to full and cathartic at the end. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "structure-circular",
    name: "Circular",
    instruction:
      "Rewrite the lyrics so the ending brings the listener back to the beginning — either by repeating an opening line or image, or by showing how the journey has brought the narrator back to where they started. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "structure-fragmented",
    name: "Fragmented",
    instruction:
      "Rewrite the lyrics with a fragmented structure. Use incomplete thoughts, abrupt transitions, and non-linear time to mirror emotional disorientation. Keep the rhyme scheme intact.",
  },
  {
    id: "structure-extended",
    name: "Extended Metaphor",
    instruction:
      "Rewrite the lyrics around a single extended metaphor that runs from the first line to the last. Every image and phrase should connect back to that central conceit. Keep the meter and rhyme scheme intact.",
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
      const customFlavor = (req.body as { customFlavor?: unknown })?.customFlavor;
      const customCount =
        typeof customFlavor === "string" && customFlavor.trim().length > 0 ? 1 : 0;
      return (
        (Array.isArray(flavorIds) && flavorIds.length > 0 ? flavorIds.length : 6) + customCount
      );
    },
  }),
  async (req, res) => {
    const body = req.body as z.infer<typeof VariantForgeBodySchema>;

    // Strings already sanitized by the global `sanitizeBody` middleware.
    const lines = body.lines.filter((l) => l.length > 0);
    if (lines.length === 0) {
      res.status(400).json({ error: "lines must contain at least one non-empty string" });
      return;
    }

    const songTitle = body.songTitle?.trim() || "Untitled";

    const requestedFlavorIds: readonly string[] =
      body.flavorIds && body.flavorIds.length > 0 ? body.flavorIds : FLAVORS.map((f) => f.id);

    // Membership is enforced by the zod enum above, so this filter is a safety
    // net rather than a validation step.
    let flavors = FLAVORS.filter((f) => requestedFlavorIds.includes(f.id));

    // Prepend the custom flavor if provided, so it appears first in results.
    const customFlavorText = body.customFlavor?.trim();
    if (customFlavorText) {
      flavors = [
        {
          id: "custom",
          name: "Custom",
          instruction: `${customFlavorText} Preserve the number of lines, verse/chorus structure, and rhyme scheme as closely as possible.`,
        },
        ...flavors,
      ];
    }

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
