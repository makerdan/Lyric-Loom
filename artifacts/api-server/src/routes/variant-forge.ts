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
  // Tone & Mood (3 existing + 10 new = 13)
  "darker",
  "vulnerable",
  "anthemic",
  "hopeful",
  "melancholic",
  "defiant",
  "nostalgic",
  "ironic",
  "dreamy",
  "urgent",
  "serene",
  "bittersweet",
  "furious",
  // Style & Craft (3 existing + 10 new = 13)
  "metaphorical",
  "catchier",
  "concise",
  "poetic",
  "conversational",
  "storytelling",
  "stream_of_consciousness",
  "minimalist",
  "maximalist",
  "repetition_driven",
  "question_driven",
  "second_person",
  "first_person_plural",
  // Genre (10 new)
  "hiphop_flow",
  "country_storytelling",
  "gospel",
  "blues",
  "indie_folk",
  "rnb_smooth",
  "punk",
  "pop_polish",
  "jazz_phrasing",
  "reggae_rhythm",
  // Imagery (10 new)
  "nature_infused",
  "urban_landscape",
  "body_centered",
  "celestial",
  "seasonal",
  "color_palette",
  "sound_focused",
  "tactile",
  "taste_metaphor",
  "architectural",
  // Structure (10 new)
  "extended_metaphor",
  "call_and_response",
  "cinematic",
  "letter_format",
  "manifesto",
  "prayer",
  "apology",
  "celebration",
  "lament",
  "riddle",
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
  lockedScheme: z.string().optional(),
  genreHint: z.string().max(50).optional(),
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
    id: "defiant",
    name: "Defiant",
    instruction:
      "Rewrite the lyrics with a bold, rebellious energy. Use assertive, confrontational language that pushes back against authority or expectation. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "nostalgic",
    name: "Nostalgic",
    instruction:
      "Rewrite the lyrics through a lens of memory and longing for the past. Use sensory details that evoke specific moments, places, and feelings from earlier times. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "ironic",
    name: "Ironic",
    instruction:
      "Rewrite the lyrics with a layer of irony or dry wit. Let the surface meaning and subtext diverge. The emotion should still feel real underneath. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "dreamy",
    name: "Dreamy",
    instruction:
      "Rewrite the lyrics with a soft, dreamlike quality. Use hazy, impressionistic imagery and a floating, unhurried rhythm. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "urgent",
    name: "Urgent",
    instruction:
      "Rewrite the lyrics with a sense of immediacy and urgency. Use short, breathless phrasing and a relentless forward momentum. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "serene",
    name: "Serene",
    instruction:
      "Rewrite the lyrics with a calm, serene tone. Use gentle imagery, slow-flowing language, and a sense of stillness or acceptance. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "bittersweet",
    name: "Bittersweet",
    instruction:
      "Rewrite the lyrics to hold joy and sadness simultaneously. Let every positive image carry a shadow, and every loss carry a glimmer of beauty. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "furious",
    name: "Furious",
    instruction:
      "Rewrite the lyrics with raw, uncontained fury. Use intense, explosive language and a sense of something that can no longer be held back. Keep the meter and rhyme scheme intact.",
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
    id: "poetic",
    name: "More Poetic",
    instruction:
      "Rewrite the lyrics with heightened poetic craft. Use elevated diction, rich sonic texture (alliteration, assonance), and carefully chosen imagery. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "conversational",
    name: "Conversational",
    instruction:
      "Rewrite the lyrics to sound like natural spoken language. Use everyday phrasing, contractions, and the rhythms of how people actually talk. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "storytelling",
    name: "Storytelling",
    instruction:
      "Rewrite the lyrics to tell a clearer, more cinematic story. Add specific characters, settings, and cause-and-effect moments that move the listener through a scene. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "stream_of_consciousness",
    name: "Stream of Consciousness",
    instruction:
      "Rewrite the lyrics as an unfiltered stream of thought. Let ideas, images, and feelings flow without rigid logic or transition — as if the narrator is thinking aloud. Keep the rhyme scheme intact.",
  },
  {
    id: "minimalist",
    name: "Minimalist",
    instruction:
      "Rewrite the lyrics with stark minimalism. Strip language to its barest essentials — short lines, simple words, maximum impact with minimum words. Keep the rhyme scheme intact.",
  },
  {
    id: "maximalist",
    name: "Maximalist",
    instruction:
      "Rewrite the lyrics with lavish detail and abundance. Layer images, extend metaphors, and fill every line with richly textured language. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "repetition_driven",
    name: "Repetition-Driven",
    instruction:
      "Rewrite the lyrics to use strategic repetition as a core structural and emotional tool. Repeat key phrases at different points for accumulating impact. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "question_driven",
    name: "Question-Driven",
    instruction:
      "Rewrite the lyrics so that key lines are reframed as questions that pull the listener in and let uncertainty drive the emotional movement. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "second_person",
    name: "Second Person",
    instruction:
      "Rewrite the lyrics entirely in the second person (addressing 'you'). The narrator speaks directly to a specific person or to the listener as if confiding to them. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "first_person_plural",
    name: "First-Person Plural (We)",
    instruction:
      "Rewrite the lyrics in the first-person plural, using 'we' and 'us'. The narrator speaks as part of a collective — a couple, a community, a generation. Keep the meter and rhyme scheme intact.",
  },
  // Genre
  {
    id: "hiphop_flow",
    name: "Hip-Hop Flow",
    instruction:
      "Rewrite the lyrics in a hip-hop style. Use rhythmic, densely-worded lines with strong internal rhymes, wordplay, and a confident, direct voice. Prioritise multisyllabic rhymes and flow. Keep the line count and structure intact.",
  },
  {
    id: "country_storytelling",
    name: "Country Storytelling",
    instruction:
      "Rewrite the lyrics in a country storytelling style. Use specific, grounded imagery — small-town settings, everyday objects, the names of things. Let the story be personal and plainspoken. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "gospel",
    name: "Gospel",
    instruction:
      "Rewrite the lyrics in a gospel style. Use call-and-response energy, soaring declarations, and the language of faith, redemption, and communal uplift. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "blues",
    name: "Blues",
    instruction:
      "Rewrite the lyrics in a blues style. Use the classic AAB or repeated-line structure where appropriate, raw emotional honesty, and imagery of hardship, travel, and perseverance. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "indie_folk",
    name: "Indie Folk",
    instruction:
      "Rewrite the lyrics in an indie folk style. Use intimate storytelling, acoustic imagery, and a conversational voice that feels personal and unhurried. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "rnb_smooth",
    name: "R&B Smooth",
    instruction:
      "Rewrite the lyrics in an R&B style. Use smooth, sensual phrasing, melismatic-friendly long vowels, and emotionally layered language about love and connection. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "punk",
    name: "Punk",
    instruction:
      "Rewrite the lyrics in a punk style. Use short, blunt lines, raw anger or alienation, and a refusal to be polished. The energy should be aggressive and unapologetic. Keep the rhyme scheme intact.",
  },
  {
    id: "pop_polish",
    name: "Pop Polish",
    instruction:
      "Rewrite the lyrics in a polished pop style. Prioritise instant memorability, relatable emotions, and a crystal-clear hook. Use simple, universal language and satisfying rhymes. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "jazz_phrasing",
    name: "Jazz Phrasing",
    instruction:
      "Rewrite the lyrics in a jazz-influenced style. Use sophisticated vocabulary, subtle wit, unexpected syllable placements, and imagery that feels late-night and smoky. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "reggae_rhythm",
    name: "Reggae Rhythm",
    instruction:
      "Rewrite the lyrics in a reggae style. Use relaxed, rhythmic phrasing with an emphasis on the offbeat, and themes of unity, resistance, and consciousness. Keep the meter and rhyme scheme intact.",
  },
  // Imagery
  {
    id: "nature_infused",
    name: "Nature-Infused",
    instruction:
      "Rewrite the lyrics to draw all imagery from the natural world — weather, seasons, landscapes, animals, and plants. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "urban_landscape",
    name: "Urban Landscape",
    instruction:
      "Rewrite the lyrics using city imagery — streets, neon signs, traffic, crowds, and the pulse of urban life. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "body_centered",
    name: "Body-Centered",
    instruction:
      "Rewrite the lyrics to anchor every emotion and idea in bodily sensation — heartbeat, breath, hands, skin, weight, temperature. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "celestial",
    name: "Celestial",
    instruction:
      "Rewrite the lyrics using cosmic imagery — stars, planets, the moon, gravity, and the vastness of space. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "seasonal",
    name: "Seasonal",
    instruction:
      "Rewrite the lyrics using the imagery of one particular season as an extended metaphor for the song's emotional state. Choose the most fitting season and sustain it throughout. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "color_palette",
    name: "Color Palette",
    instruction:
      "Rewrite the lyrics to build meaning primarily through color — specific hues, shades, and the feelings they evoke. Use color as a central imagery system throughout. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "sound_focused",
    name: "Sound-Focused",
    instruction:
      "Rewrite the lyrics to center on sound and music — instruments, ambient noise, silence, voices, rhythm. Use sonic imagery to carry the emotion. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "tactile",
    name: "Tactile",
    instruction:
      "Rewrite the lyrics to emphasise touch and texture — rough, smooth, sharp, warm, cold, heavy, soft. Let physical sensation carry the emotional meaning. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "taste_metaphor",
    name: "Taste & Food Metaphor",
    instruction:
      "Rewrite the lyrics to use taste, food, and eating as a central metaphor system. Sweet, bitter, salt, hunger, feast, and thirst should stand in for emotional experiences. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "architectural",
    name: "Architectural",
    instruction:
      "Rewrite the lyrics using architectural and spatial imagery — rooms, walls, foundations, thresholds, bridges, ruins. Let the built environment carry the emotional narrative. Keep the meter and rhyme scheme intact.",
  },
  // Structure
  {
    id: "extended_metaphor",
    name: "Extended Metaphor",
    instruction:
      "Rewrite the lyrics around a single extended metaphor that runs from the first line to the last. Every image and phrase should connect back to that central conceit. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "call_and_response",
    name: "Call & Response",
    instruction:
      "Rewrite the lyrics to have a call-and-response structure. Alternate between a statement and an answering phrase or echo — as if two voices or a voice and its own answer are speaking. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "cinematic",
    name: "Cinematic",
    instruction:
      "Rewrite the lyrics as if they are narrating a film scene — slow-motion wide-angle shots, tight close-ups, silence before an explosion of sound. Use visual, directorial language. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "letter_format",
    name: "Letter Format",
    instruction:
      "Rewrite the lyrics as an open letter addressed to a specific person or entity. Use direct address and the intimacy of private correspondence. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "manifesto",
    name: "Manifesto",
    instruction:
      "Rewrite the lyrics as a manifesto — a bold declaration of beliefs, values, or intentions. Use strong declarative statements and a tone of conviction. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "prayer",
    name: "Prayer",
    instruction:
      "Rewrite the lyrics in the form of a prayer or petition — addressed to something larger than the narrator, with a tone of reverence, longing, or supplication. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "apology",
    name: "Apology",
    instruction:
      "Rewrite the lyrics as an apology — direct, specific, and emotionally honest. The narrator should own their actions, name what they did, and speak with genuine remorse. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "celebration",
    name: "Celebration",
    instruction:
      "Rewrite the lyrics as a full-throated celebration. Use joyful, exuberant language, gratitude, and imagery of abundance and togetherness. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "lament",
    name: "Lament",
    instruction:
      "Rewrite the lyrics as a lament — a formal expression of grief, mourning, or regret. Use slow, weighted language and imagery that honours something lost. Keep the meter and rhyme scheme intact.",
  },
  {
    id: "riddle",
    name: "Riddle",
    instruction:
      "Rewrite the lyrics in the form of a riddle. Use indirect, oblique language where the subject is referred to without being named. The listener should feel they are deciphering something. Keep the meter and rhyme scheme intact.",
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
      const hasCustom = typeof customFlavor === "string" && customFlavor.trim().length > 0;
      const customCount = hasCustom ? 1 : 0;
      let presetCount: number;
      if (Array.isArray(flavorIds) && flavorIds.length > 0) {
        presetCount = flavorIds.length;
      } else if (hasCustom) {
        // custom-only: no preset flavorIds provided, preset list will be empty
        presetCount = 0;
      } else {
        // no flavorIds, no custom: defaults to all presets
        presetCount = FLAVORS.length;
      }
      return presetCount + customCount;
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

    // Prepend the custom flavor if provided, so it appears first in results.
    const customFlavorText = body.customFlavor?.trim();

    // Resolve which preset flavors to process:
    //  - flavorIds provided: use exactly those presets
    //  - flavorIds omitted + custom present: custom-only (no presets)
    //  - flavorIds omitted + no custom: default to all 56 presets
    const requestedFlavorIds: readonly string[] =
      body.flavorIds && body.flavorIds.length > 0
        ? body.flavorIds
        : customFlavorText
          ? []
          : FLAVORS.map((f) => f.id);

    // Membership is enforced by the zod enum above, so this filter is a safety
    // net rather than a validation step.
    let flavors = FLAVORS.filter((f) => requestedFlavorIds.includes(f.id));
    if (customFlavorText) {
      flavors = [
        {
          id: "custom",
          name: "Custom",
          instruction: `Rewrite the lyrics with the following transformation: ${customFlavorText}. Preserve the meter and rhyme scheme.`,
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

    const lockedScheme = body.lockedScheme?.trim() || null;
    const genreHint = body.genreHint?.trim() || null;

    const schemeInstruction = lockedScheme
      ? `\n- LOCKED RHYME SCHEME: "${lockedScheme}". Lines that share the same letter in this scheme MUST end-rhyme with each other. This is a strict requirement — it overrides stylistic flexibility.`
      : "";

    const genreInstruction = genreHint
      ? `\n- GENRE CONTEXT: This song is in the "${genreHint}" genre. Use this context to guide vocabulary, rhythm, and imagery choices where consistent with the transformation.`
      : "";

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
- Return ONLY valid JSON, no commentary${schemeInstruction}${genreInstruction}`;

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
