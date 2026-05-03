import { Router } from "express";
import { db, terms, savedSongs, userSettings } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { validateBody } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { logger } from "../lib/logger";

const router = Router();
router.use(requireAuth);

const SuggestBodySchema = z.object({
  songId: z.number().int().positive(),
  keywordStyles: z.string().max(5000),
  lyrics: z.string().max(50000),
});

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

function hasGenreMatch(termKeyword: string, genreList: string[]): boolean {
  const lower = termKeyword.toLowerCase();
  return genreList.some((g) => g !== "none" && g.length > 1 && lower.includes(g));
}

function isActiveKeyword(termKeyword: string, keywordStyles: string): boolean {
  const needle = termKeyword.toLowerCase();
  const haystack = keywordStyles.toLowerCase();
  const re = new RegExp(`(^|,)\\s*${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(,|$)`);
  return re.test(haystack);
}

router.post(
  "/style-discovery/suggest",
  aiRateLimit,
  validateBody(SuggestBodySchema),
  planGate({ feature: "style_discovery" }),
  async (req, res) => {
    const { songId, keywordStyles, lyrics } = req.body as z.infer<typeof SuggestBodySchema>;

    const [song] = await db
      .select({ id: savedSongs.id })
      .from(savedSongs)
      .where(and(eq(savedSongs.id, songId), eq(savedSongs.userId, req.userId)));

    if (!song) {
      await refundQuotaIfConsumed(req, { route: "style-discovery", reason: "song_not_found" });
      res.status(404).json({ error: "Song not found" });
      return;
    }

    let genreList: string[] = [];
    try {
      const [settings] = await db
        .select({ defaultGenre: userSettings.defaultGenre })
        .from(userSettings)
        .where(eq(userSettings.userId, req.userId));
      if (settings?.defaultGenre) {
        genreList = settings.defaultGenre.split(",").map((g) => g.trim().toLowerCase());
      }
    } catch (err) {
      logger.error({ err }, "style-discovery: failed to read user settings");
    }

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
      await refundQuotaIfConsumed(req, {
        route: "style-discovery",
        reason: "terms_load_failed",
      });
      logger.error({ err }, "style-discovery: failed to load terms");
      res.status(500).json({ error: "Failed to load terms" });
      return;
    }

    const styleTokens = tokenize(keywordStyles);
    const lyricTokens = tokenize(lyrics);

    const scored = allTerms.map((t) => {
      const termTokens = tokenize(t.keyword);
      const styleScore = overlapScore(termTokens, styleTokens);
      const lyricScore = overlapScore(termTokens, lyricTokens);
      const genreBoosted = hasGenreMatch(t.keyword, genreList);
      const base = 0.6 * styleScore + 0.4 * lyricScore;
      const score = genreBoosted ? Math.min(1, base + 0.15) : base;

      return {
        id: t.id,
        keyword: t.keyword,
        tier: t.tier,
        elementType: t.elementType,
        subElement: t.subElement,
        score,
        active: isActiveKeyword(t.keyword, keywordStyles),
        genreBoosted,
      };
    });

    scored.sort((a, b) => b.score - a.score);

    res.json({ terms: scored });
  },
);

export default router;
