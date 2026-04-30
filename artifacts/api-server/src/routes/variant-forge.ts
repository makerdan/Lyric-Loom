import { Router } from "express";
import { openai } from "@workspace/integrations-openai-ai-server";
import { requireAuth } from "../middleware/requireAuth";
import { logger } from "../lib/logger";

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

// Matches the countSyllables implementation in artifacts/lyric-assistant/src/lib/rhyme-engine.ts
function countSyllables(word: string): number {
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return 0;
  if (word.length <= 2) return 1;
  const cleaned = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "");
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

function lineSyllables(line: string): number {
  return line
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .reduce((sum, w) => sum + countSyllables(w), 0);
}

function endWord(line: string): string {
  const words = line
    .trim()
    .replace(/[^a-zA-Z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  return words[words.length - 1]?.toLowerCase() ?? "";
}

function lastTwoPhonemes(word: string): string {
  const vowels = "aeiouy";
  let lastVowelIdx = -1;
  for (let i = word.length - 1; i >= 0; i--) {
    if (vowels.includes(word[i]!)) {
      lastVowelIdx = i;
      break;
    }
  }
  return lastVowelIdx >= 0 ? word.slice(lastVowelIdx) : word.slice(-2);
}

function computeSyllableConsistency(origLines: string[], variantLines: string[]): number {
  if (origLines.length === 0) return 100;
  const len = Math.min(origLines.length, variantLines.length);
  let totalDiff = 0;
  for (let i = 0; i < len; i++) {
    const origSyl = lineSyllables(origLines[i]!);
    const varSyl = lineSyllables(variantLines[i]!);
    if (origSyl === 0) continue;
    const diff = Math.abs(origSyl - varSyl) / origSyl;
    totalDiff += diff;
  }
  const avgDiff = totalDiff / len;
  return Math.round(Math.max(0, Math.min(100, (1 - avgDiff) * 100)));
}

function computeRhymeStrength(lines: string[]): number {
  if (lines.length < 2) return 50;
  let rhymeCount = 0;
  let pairs = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    const a = endWord(lines[i]!);
    const b = endWord(lines[i + 1]!);
    if (!a || !b || a === b) continue;
    pairs++;
    const phonA = lastTwoPhonemes(a);
    const phonB = lastTwoPhonemes(b);
    if (phonA === phonB) {
      rhymeCount++;
    } else if (phonA.slice(-1) === phonB.slice(-1)) {
      rhymeCount += 0.5;
    }
  }
  if (pairs === 0) return 50;
  return Math.round(Math.min(100, (rhymeCount / pairs) * 100));
}

router.post("/variant-forge", async (req, res) => {
  const body = (req.body ?? {}) as {
    lines?: unknown;
    songTitle?: unknown;
    flavorIds?: unknown;
  };

  const rawLines = body.lines;
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    res.status(400).json({ error: "lines array is required and must not be empty" });
    return;
  }
  const lines = rawLines.filter((l) => typeof l === "string") as string[];
  if (lines.length === 0) {
    res.status(400).json({ error: "lines must contain at least one non-empty string" });
    return;
  }

  const songTitle =
    typeof body.songTitle === "string" && body.songTitle.trim()
      ? body.songTitle.trim()
      : "Untitled";

  const requestedFlavorIds =
    Array.isArray(body.flavorIds) && body.flavorIds.every((id) => typeof id === "string")
      ? (body.flavorIds as string[])
      : FLAVORS.map((f) => f.id);

  const flavors = FLAVORS.filter((f) => requestedFlavorIds.includes(f.id));
  if (flavors.length === 0) {
    res.status(400).json({ error: "No valid flavor IDs provided" });
    return;
  }

  const originalText = lines.join("\n");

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
    metrics: {
      syllableConsistency: number;
      rhymeStrength: number;
      thematicAlignment: number;
    };
  }> = [];

  const requests = flavors.map(async (flavor) => {
    const userMessage = `TRANSFORMATION: ${flavor.instruction}

ORIGINAL LYRICS (${lines.length} lines):
${originalText}

Song title: ${songTitle}

Return the rewritten lines as a JSON array with the same number of entries (${lines.length}) plus your thematicAlignment score.`;

    try {
      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          { role: "developer", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 2048,
      });

      const raw = completion.choices[0]?.message?.content ?? "{}";
      let parsed: { lines?: unknown; thematicAlignment?: unknown };
      try {
        parsed = JSON.parse(raw) as { lines?: unknown; thematicAlignment?: unknown };
      } catch {
        logger.warn({ flavorId: flavor.id }, "variant-forge: failed to parse AI JSON");
        parsed = {};
      }

      const variantLines: string[] = Array.isArray(parsed.lines)
        ? (parsed.lines as unknown[])
            .map((l) => (typeof l === "string" ? l : String(l)))
            .slice(0, lines.length)
        : [...lines];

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
        metrics: { syllableConsistency, rhymeStrength, thematicAlignment },
      };
    } catch (err) {
      logger.error({ err, flavorId: flavor.id }, "variant-forge: AI call failed for flavor");
      return {
        flavorId: flavor.id,
        flavorName: flavor.name,
        lines: [...lines],
        metrics: { syllableConsistency: 100, rhymeStrength: 50, thematicAlignment: 50 },
      };
    }
  });

  try {
    const results = await Promise.all(requests);
    variants.push(...results);
    res.json({ variants });
  } catch (err) {
    logger.error({ err }, "variant-forge: unexpected error");
    res.status(500).json({ error: "Variant generation failed. Please try again." });
  }
});

export default router;
