import { Router } from "express";
import {
  openai,
  createMoonshotClient,
  createPoeClient,
} from "@workspace/integrations-openai-ai-server";
import { KIMI_MODELS, POE_MODELS } from "@workspace/shared-config";
import { requireAuth } from "../middleware/requireAuth";
import { AI_MODEL, type AllowedModel, getTokenCap } from "../lib/config";
import { logger } from "../lib/logger";

const router = Router();

router.use(requireAuth);

export interface EvolveSuggestion {
  type: "Structure" | "Motif" | "Rhyme" | "Emotion" | "Imagery";
  title: string;
  detail: string;
}

router.post("/evolve", async (req, res) => {
  const body = (req.body ?? {}) as {
    lyrics?: unknown;
    metadata?: unknown;
    suggestions?: EvolveSuggestion[];
    model?: AllowedModel;
    deepPass?: boolean;
  };

  const { lyrics, metadata, suggestions, model, deepPass } = body;

  if (!lyrics || typeof lyrics !== "string" || lyrics.trim() === "") {
    res.status(400).json({ error: "lyrics is required" });
    return;
  }

  const selectedModel = model ?? AI_MODEL;
  const isKimi = KIMI_MODELS.has(selectedModel);
  const isPoe = POE_MODELS.has(selectedModel);

  if (isKimi && !process.env.MOONSHOT_API_KEY) {
    res
      .status(500)
      .json({ error: "Kimi models require a Moonshot API key that is not configured." });
    return;
  }
  if (isPoe && !process.env.POE_API_KEY) {
    res.status(400).json({ error: "Poe models require a POE_API_KEY that is not configured." });
    return;
  }

  const VALID_SUGGESTION_TYPES = new Set<string>([
    "Structure",
    "Motif",
    "Rhyme",
    "Emotion",
    "Imagery",
  ]);

  if (
    deepPass &&
    suggestions !== undefined &&
    suggestions !== null &&
    !Array.isArray(suggestions)
  ) {
    res.status(400).json({ error: "suggestions must be an array" });
    return;
  }

  if (deepPass && Array.isArray(suggestions) && suggestions.length > 0) {
    for (let i = 0; i < suggestions.length; i++) {
      const s = suggestions[i] as unknown as Record<string, unknown>;
      if (!s || typeof s !== "object") {
        res.status(400).json({ error: `suggestions[${i}] is not a valid object` });
        return;
      }
      if (typeof s.type !== "string" || !VALID_SUGGESTION_TYPES.has(s.type)) {
        res.status(400).json({
          error: `suggestions[${i}].type must be one of: Structure, Motif, Rhyme, Emotion, Imagery`,
        });
        return;
      }
      if (typeof s.title !== "string" || s.title.trim() === "") {
        res.status(400).json({ error: `suggestions[${i}].title must be a non-empty string` });
        return;
      }
      if (typeof s.detail !== "string" || s.detail.trim() === "") {
        res.status(400).json({ error: `suggestions[${i}].detail must be a non-empty string` });
        return;
      }
    }
  }

  const useCompatMode = isKimi || isPoe;
  const aiClient = isPoe ? createPoeClient() : isKimi ? createMoonshotClient() : openai;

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

  try {
    const completion = await aiClient.chat.completions.create({
      model: selectedModel,
      max_completion_tokens: getTokenCap(selectedModel, "refine"),
      ...(useCompatMode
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
        { role: useCompatMode ? "system" : "developer", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
    });

    const raw = completion.choices[0]?.message?.content ?? "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      logger.warn({ raw: raw.slice(0, 200) }, "Failed to parse evolve AI response as JSON");
      res.status(500).json({ error: "AI returned an invalid response format." });
      return;
    }

    res.json(parsed);
  } catch (err) {
    logger.error({ err }, "evolve AI call failed");
    res.status(500).json({ error: "Evolve request failed. Please try again." });
  }
});

export default router;
