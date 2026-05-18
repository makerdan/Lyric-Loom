import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validateBody } from "../middleware/validate";
import {
  getPerfectRhymes,
  getPerfectRhymesWithMeta,
  getAssonanceRhymesWithMeta,
  getConsonanceRhymesWithMeta,
  getHomophones,
  type RhymeMatch,
} from "@workspace/rhyme-data";

const router = Router();

router.use(requireAuth);

const LocalRhymesBodySchema = z.object({
  word: z.string().min(1),
  lineText: z.string(),
});

function getInternalRhymes(lineText: string, targetWord: string): string[] {
  const out: string[] = [];
  const words = (lineText.match(/[a-zA-Z']+/g) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => w !== targetWord.toLowerCase() && w.length > 2);
  for (const w of words) {
    for (const r of getPerfectRhymes(w).slice(0, 3)) {
      if (!out.includes(r) && r !== targetWord.toLowerCase()) out.push(r);
    }
  }
  return out;
}

function toAltMap(matches: RhymeMatch[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of matches) {
    if (m.altLabel) out[m.word] = m.altLabel;
  }
  return out;
}

router.post("/local-rhymes", validateBody(LocalRhymesBodySchema), async (req, res) => {
  const { word, lineText } = req.body as z.infer<typeof LocalRhymesBodySchema>;
  const cleanWord = word.toLowerCase().replace(/[^a-z']/g, "");

  const perfectMeta = getPerfectRhymesWithMeta(cleanWord).filter((m) => m.word !== cleanWord);
  const assonanceMeta = getAssonanceRhymesWithMeta(cleanWord).filter((m) => m.word !== cleanWord);
  const consonanceMeta = getConsonanceRhymesWithMeta(cleanWord).filter((m) => m.word !== cleanWord);

  const perfect = perfectMeta.map((m) => m.word);
  const assonance = assonanceMeta.map((m) => m.word);
  const consonance = consonanceMeta.map((m) => m.word);
  const perfectSet = new Set(perfect);
  const internal = getInternalRhymes(lineText, cleanWord).filter((w) => !perfectSet.has(w));

  const homophones = (await getHomophones(cleanWord)).filter((w) => w !== cleanWord);

  res.json({
    perfect,
    assonance,
    consonance,
    internal,
    homophones,
    perfectAlt: toAltMap(perfectMeta),
    assonanceAlt: toAltMap(assonanceMeta),
    consonanceAlt: toAltMap(consonanceMeta),
  });
});

export default router;
