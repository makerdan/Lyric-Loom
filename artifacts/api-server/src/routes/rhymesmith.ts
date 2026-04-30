import { Router } from "express";
import { createMoonshotClient } from "@workspace/integrations-openai-ai-server";
import { requireAuth } from "../middleware/requireAuth";
import { logger } from "../lib/logger";

const router = Router();

router.use(requireAuth);

router.post("/rhymesmith", async (req, res) => {
  const body = (req.body ?? {}) as {
    word?: unknown;
    lineText?: unknown;
    songContext?: {
      title?: string;
      styleKeywords?: string[];
    };
    localSuggestions?: {
      perfect?: string[];
      slant?: string[];
      multisyllabic?: string[];
      internal?: string[];
    };
  };

  const { word, lineText, songContext, localSuggestions } = body;

  if (!word || typeof word !== "string" || word.trim() === "") {
    res.status(400).json({ error: "word is required" });
    return;
  }
  if (!lineText || typeof lineText !== "string") {
    res.status(400).json({ error: "lineText is required" });
    return;
  }

  if (!process.env.MOONSHOT_API_KEY) {
    res.status(500).json({ error: "AI enrichment is not configured." });
    return;
  }

  const aiClient = createMoonshotClient();

  const styleText = (songContext?.styleKeywords ?? []).join(", ");
  const perfList = (localSuggestions?.perfect ?? []).slice(0, 10).join(", ");
  const slantList = (localSuggestions?.slant ?? []).slice(0, 10).join(", ");
  const multiList = (localSuggestions?.multisyllabic ?? []).slice(0, 8).join(", ");
  const internalList = (localSuggestions?.internal ?? []).slice(0, 8).join(", ");

  const systemPrompt = `You are an expert lyricist and lexicographer specializing in songwriting rhyme schemes. Your task is to enrich rhyme suggestions for a target word within a specific line and song context.

Return a valid JSON object with EXACTLY this structure:
{
  "enrichedSuggestions": {
    "perfect": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "slant": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "multisyllabic": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "internal": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "rhymingSynonyms": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}],
    "plainSynonyms": [{"word": "...", "syllableMatch": 0-3, "thematicFit": 0-3, "emotionalTone": 0-3}]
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

Please enrich these suggestions and provide rhymingSynonyms, plainSynonyms, and sampleLines.`;

  try {
    const response = await aiClient.chat.completions.create({
      model: "kimi-k2-5",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      response_format: { type: "json_object" },
      max_tokens: 2048,
      temperature: 0.7,
    });

    const raw = response.choices[0]?.message?.content ?? "{}";

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      logger.error("RhymeSmith: failed to parse AI JSON response");
      res.status(500).json({ error: "AI returned malformed response." });
      return;
    }

    res.json(parsed);
  } catch (err) {
    logger.error({ err }, "rhymesmith AI call failed");
    res.status(500).json({ error: "AI enrichment failed. Please try again." });
  }
});

export default router;
