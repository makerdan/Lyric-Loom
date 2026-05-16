import { Router } from "express";
import { db, terms, savedSongs, bracketTemplates } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";
import { validateBody } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { logger } from "../lib/logger";
import { resolveAiClient, BYOKRequiredError, byokErrorResponse } from "../lib/byok-resolver";
import { runAiCompletion, AiUnavailableError, aiUnavailableResponse } from "../lib/ai-call";
import { AI_MODEL, getTokenCap } from "../lib/config";

const router = Router();
router.use(requireAuth);

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[\s,\-/]+/)
      .map((s) => s.replace(/[^a-z0-9&']/g, ""))
      .filter((s) => s.length > 1),
  );
}

function overlapScore(termTokens: Set<string>, contextTokens: Set<string>): number {
  if (termTokens.size === 0) return 0;
  let matches = 0;
  for (const token of termTokens) {
    if (contextTokens.has(token)) matches++;
  }
  return matches / termTokens.size;
}

interface BracketInstruction {
  bracketIndex: number;
  originalText: string;
  fullMatch: string;
  position: number;
}

function extractBrackets(lyrics: string): BracketInstruction[] {
  const re = /\[([^\]]+)\]/g;
  const results: BracketInstruction[] = [];
  let idx = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(lyrics)) !== null) {
    results.push({
      bracketIndex: idx++,
      originalText: match[1],
      fullMatch: match[0],
      position: match.index,
    });
  }
  return results;
}

const AnalyzeBodySchema = z.object({
  songId: z.number().int().positive(),
});

router.post(
  "/lyric-coach/analyze",
  aiRateLimit,
  validateBody(AnalyzeBodySchema),
  planGate({ feature: "lyric_coach" }),
  async (req, res) => {
    const { songId } = req.body as z.infer<typeof AnalyzeBodySchema>;

    const [song] = await db
      .select({ id: savedSongs.id, lyrics: savedSongs.lyrics })
      .from(savedSongs)
      .where(and(eq(savedSongs.id, songId), eq(savedSongs.userId, req.userId)));

    if (!song) {
      await refundQuotaIfConsumed(req, { route: "lyric-coach", reason: "song_not_found" });
      res.status(404).json({ error: "Song not found" });
      return;
    }

    const lyrics = song.lyrics ?? "";

    let allTerms: Array<{
      id: number;
      keyword: string;
      tier: number | null;
      elementType: string | null;
      subElement: string | null;
    }> = [];

    try {
      allTerms = await db
        .select({
          id: terms.id,
          keyword: terms.keyword,
          tier: terms.tier,
          elementType: terms.elementType,
          subElement: terms.subElement,
        })
        .from(terms);
    } catch (err) {
      await refundQuotaIfConsumed(req, { route: "lyric-coach", reason: "terms_load_failed" });
      logger.error({ err }, "lyric-coach: failed to load terms");
      res.status(500).json({ error: "Failed to load terms" });
      return;
    }

    const brackets = extractBrackets(lyrics);

    const bracketAnalysis = brackets.map(({ bracketIndex, originalText, position }) => {
      const bracketTokens = tokenize(originalText);

      const suggestions = allTerms
        .map((t) => {
          const termTokens = tokenize(t.keyword);
          const score = overlapScore(termTokens, bracketTokens);
          const alreadyPresent = originalText.toLowerCase().includes(t.keyword.toLowerCase());
          return { ...t, score, alreadyPresent };
        })
        .filter((t) => !t.alreadyPresent && t.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 20);

      return { bracketIndex, originalText, position, suggestions };
    });

    res.json({ brackets: bracketAnalysis });
  },
);

const RewriteBodySchema = z.object({
  songId: z.number().int().positive(),
  bracketText: z.string().max(500),
  contextBefore: z.string().max(2000).optional(),
  contextAfter: z.string().max(2000).optional(),
  keywordStyles: z.string().max(5000).optional(),
  rhymeScheme: z.string().max(500).optional(),
});

router.post(
  "/lyric-coach/rewrite-bracket",
  aiRateLimit,
  validateBody(RewriteBodySchema),
  planGate({ feature: "lyric_coach" }),
  async (req, res) => {
    const { songId, bracketText, contextBefore, contextAfter, keywordStyles, rhymeScheme } =
      req.body as z.infer<typeof RewriteBodySchema>;

    const [song] = await db
      .select({ id: savedSongs.id })
      .from(savedSongs)
      .where(and(eq(savedSongs.id, songId), eq(savedSongs.userId, req.userId)));

    if (!song) {
      await refundQuotaIfConsumed(req, {
        route: "lyric-coach/rewrite-bracket",
        reason: "song_not_found",
      });
      res.status(404).json({ error: "Song not found" });
      return;
    }

    let aiClient;
    try {
      const resolved = await resolveAiClient({ userId: req.userId, model: AI_MODEL });
      aiClient = resolved.client;
    } catch (err) {
      if (err instanceof BYOKRequiredError) {
        await refundQuotaIfConsumed(req, {
          route: "lyric-coach/rewrite-bracket",
          reason: "byok_required",
        });
        const { status, body } = byokErrorResponse(err);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, {
        route: "lyric-coach/rewrite-bracket",
        reason: "client_resolve_failed",
      });
      throw err;
    }

    const contextParts: string[] = [];
    if (contextBefore?.trim()) contextParts.push(`Lines before:\n${contextBefore.trim()}`);
    if (contextAfter?.trim()) contextParts.push(`Lines after:\n${contextAfter.trim()}`);
    if (keywordStyles?.trim()) contextParts.push(`Song style keywords: ${keywordStyles.trim()}`);
    if (rhymeScheme?.trim())
      contextParts.push(`End-rhyme scheme of surrounding lines: ${rhymeScheme.trim()}`);
    const contextBlock = contextParts.join("\n\n");

    const systemPrompt = `You are a music production coach who writes precise bracket instructions for AI music generators like Suno.
A bracket instruction like [Verse: acoustic guitar, gentle melody] tells the generator how a section should sound.
Your task: Rewrite the given bracket instruction to be more specific and effective, using precise musical terms.

Rules:
1. Preserve any structural label at the start (e.g. "Verse", "Chorus", "Intro", "Bridge") — keep it first if present.
2. Expand with 2–4 specific musical terms (instruments, production style, mood, tempo feel, vocal technique, etc.)
3. Keep it concise: ideally under 80 characters total.
4. Return ONLY the bracket content — no square brackets, no explanations, no quotes.
5. Sound like a human music producer wrote it.`;

    const userMessage = `Bracket instruction to rewrite: "${bracketText}"${contextBlock ? `\n\n${contextBlock}` : ""}`;

    let rewritten: string;
    try {
      const out = await runAiCompletion<string>({
        userId: req.userId,
        primaryModel: AI_MODEL,
        primaryClient: aiClient,
        label: "lyric-coach-rewrite",
        makeRequest: async ({ client, model }) => {
          const completion = await client.chat.completions.create({
            model,
            max_completion_tokens: getTokenCap(model, "refine"),
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userMessage },
            ],
          });
          return completion.choices[0]?.message?.content?.trim() ?? bracketText;
        },
      });
      rewritten = out.result.trim() || bracketText;
    } catch (err) {
      if (err instanceof AiUnavailableError) {
        await refundQuotaIfConsumed(req, {
          route: "lyric-coach/rewrite-bracket",
          reason: "ai_unavailable",
        });
        const { status, body } = aiUnavailableResponse(err, req);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, {
        route: "lyric-coach/rewrite-bracket",
        reason: "ai_failed",
      });
      throw err;
    }

    res.json({ rewritten });
  },
);

const ApplyBodySchema = z.object({
  songId: z.number().int().positive(),
  edits: z
    .array(
      z.object({
        bracketIndex: z.number().int().min(0),
        newText: z.string().max(500),
      }),
    )
    .min(1)
    .max(100),
});

router.post("/lyric-coach/apply", validateBody(ApplyBodySchema), async (req, res) => {
  const { songId, edits } = req.body as z.infer<typeof ApplyBodySchema>;

  const [song] = await db
    .select()
    .from(savedSongs)
    .where(and(eq(savedSongs.id, songId), eq(savedSongs.userId, req.userId)));

  if (!song) {
    res.status(404).json({ error: "Song not found" });
    return;
  }

  const brackets = extractBrackets(song.lyrics);
  const editMap = new Map(edits.map((e) => [e.bracketIndex, e.newText]));

  let updatedLyrics = song.lyrics;
  const sortedBrackets = [...brackets].sort((a, b) => b.position - a.position);

  for (const bracket of sortedBrackets) {
    const newText = editMap.get(bracket.bracketIndex);
    if (newText === undefined) continue;
    const replacement = `[${newText}]`;
    updatedLyrics =
      updatedLyrics.slice(0, bracket.position) +
      replacement +
      updatedLyrics.slice(bracket.position + bracket.fullMatch.length);
  }

  try {
    await db
      .update(savedSongs)
      .set({ lyrics: updatedLyrics })
      .where(and(eq(savedSongs.id, songId), eq(savedSongs.userId, req.userId)));

    res.json({ lyrics: updatedLyrics });
  } catch (err) {
    logger.error({ err }, "lyric-coach: failed to apply edits");
    res.status(500).json({ error: "Failed to save lyrics" });
  }
});

/* ------------------------------------------------------------------
 * Bracket Template CRUD
 * ------------------------------------------------------------------ */

const TemplateCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  content: z.string().trim().min(1).max(500),
});

const TemplateRenameSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

/** List all templates for the authenticated user, newest first. */
router.get("/lyric-coach/templates", async (req, res) => {
  const rows = await db
    .select({
      id: bracketTemplates.id,
      name: bracketTemplates.name,
      content: bracketTemplates.content,
      createdAt: bracketTemplates.createdAt,
    })
    .from(bracketTemplates)
    .where(eq(bracketTemplates.userId, req.userId))
    .orderBy(desc(bracketTemplates.createdAt));

  res.json({ templates: rows });
});

/** Save a bracket edit as a named template. */
router.post("/lyric-coach/templates", validateBody(TemplateCreateSchema), async (req, res) => {
  const { name, content } = req.body as z.infer<typeof TemplateCreateSchema>;

  const [inserted] = await db
    .insert(bracketTemplates)
    .values({ userId: req.userId, name: name.trim(), content: content.trim() })
    .returning();

  if (!inserted) {
    res.status(500).json({ error: "Failed to save template" });
    return;
  }

  res.status(201).json({ template: inserted });
});

/** Delete one of the authenticated user's templates. */
router.delete("/lyric-coach/templates/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid template ID" });
    return;
  }

  await db
    .delete(bracketTemplates)
    .where(and(eq(bracketTemplates.id, id), eq(bracketTemplates.userId, req.userId)));

  res.json({ success: true });
});

/** Rename one of the authenticated user's templates. */
router.patch("/lyric-coach/templates/:id", validateBody(TemplateRenameSchema), async (req, res) => {
  const id = parseInt(req.params["id"] as string, 10);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid template ID" });
    return;
  }

  const { name } = req.body as z.infer<typeof TemplateRenameSchema>;

  try {
    const [updated] = await db
      .update(bracketTemplates)
      .set({ name: name.trim() })
      .where(and(eq(bracketTemplates.id, id), eq(bracketTemplates.userId, req.userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Template not found" });
      return;
    }

    res.json({ template: updated });
  } catch (err) {
    logger.error({ err }, "lyric-coach: failed to rename template");
    res.status(500).json({ error: "Failed to rename template" });
  }
});

export default router;
