import { Router } from "express";
import { createMoonshotClient } from "@workspace/integrations-openai-ai-server";
import { requireAuth } from "../middleware/requireAuth";
import { logger } from "../lib/logger";

const router = Router();

router.use(requireAuth);

const VALID_ROLES = new Set([
  "Setup",
  "Development",
  "Emotional Peak",
  "Perspective Shift",
  "Resolution",
  "Outro",
  "Contrast",
]);

router.post("/overview/arc", async (req, res) => {
  const body = (req.body ?? {}) as {
    sections?: unknown;
  };

  const rawSections = body.sections;

  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    res.status(400).json({ error: "sections array is required" });
    return;
  }

  const sections = rawSections
    .slice(0, 30)
    .filter(
      (s): s is { id: string; label: string; lines: string[] } =>
        s !== null &&
        typeof s === "object" &&
        typeof (s as Record<string, unknown>).id === "string" &&
        typeof (s as Record<string, unknown>).label === "string" &&
        Array.isArray((s as Record<string, unknown>).lines),
    )
    .map((s) => ({
      id: s.id,
      label: s.label,
      lines: (s.lines as unknown[]).filter((l): l is string => typeof l === "string").slice(0, 50),
    }));

  if (sections.length === 0) {
    res.status(400).json({ error: "No valid sections provided" });
    return;
  }

  if (!process.env.MOONSHOT_API_KEY) {
    res.status(500).json({ error: "AI arc analysis is not configured." });
    return;
  }

  const aiClient = createMoonshotClient();

  const sectionBlocks = sections
    .map((s) => `[${s.label}]\n${s.lines.slice(0, 8).join("\n")}${s.lines.length > 8 ? "\n…" : ""}`)
    .join("\n\n");

  const systemPrompt = `You are a professional songwriting analyst. Your task is to assign a narrative role to each section of a song and provide a short rationale.

Valid roles:
- Setup: Establishes the scene, character, or situation
- Development: Builds on the opening premise, advancing the story or theme  
- Emotional Peak: The most emotionally charged moment; often the chorus
- Perspective Shift: Introduces a contrasting viewpoint or turn (often the bridge)
- Resolution: Brings the arc to a satisfying close
- Outro: Winds down the song's energy
- Contrast: Provides variety or counterpoint without clear narrative function

Rules:
1. Assign exactly one role from the list above to each section
2. Write one sentence of rationale per section (max 15 words)
3. Return ONLY valid JSON — no markdown, no explanation outside the JSON
4. JSON structure: { "sections": [ { "id": "...", "role": "...", "rationale": "..." } ] }`;

  const userMessage = `Analyse this song and assign narrative roles to each section:\n\n${sectionBlocks}

Return JSON with roles for these section IDs: ${sections.map((s) => s.id).join(", ")}`;

  try {
    const completion = await aiClient.chat.completions.create({
      model: "kimi-k2-5",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      temperature: 0.3,
      max_tokens: 800,
    });

    const raw = completion.choices[0]?.message?.content ?? "";

    let parsed: { sections: Array<{ id: string; role: string; rationale: string }> };
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("No JSON object found");
      parsed = JSON.parse(jsonMatch[0]) as typeof parsed;
    } catch {
      logger.error({ raw }, "overview/arc: failed to parse AI JSON");
      res
        .status(422)
        .json({ error: "The AI returned a response that could not be parsed. Please try again." });
      return;
    }

    if (!Array.isArray(parsed?.sections)) {
      res
        .status(422)
        .json({ error: "The AI returned a response that could not be parsed. Please try again." });
      return;
    }

    const result = parsed.sections
      .filter(
        (s) =>
          typeof s.id === "string" &&
          typeof s.role === "string" &&
          VALID_ROLES.has(s.role) &&
          typeof s.rationale === "string",
      )
      .map((s) => ({
        id: s.id,
        role: s.role,
        rationale: s.rationale.slice(0, 120),
      }));

    res.json({ sections: result });
  } catch (err) {
    logger.error({ err }, "overview/arc: AI call failed");
    res.status(500).json({ error: "Arc analysis failed. Please try again." });
  }
});

export default router;
