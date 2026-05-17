import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth";
import { validateBody } from "../middleware/validate";
import { getPerfectRhymes, getAssonanceRhymes, getConsonanceRhymes } from "@workspace/rhyme-data";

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

router.post("/local-rhymes", validateBody(LocalRhymesBodySchema), (req, res) => {
  const { word, lineText } = req.body as z.infer<typeof LocalRhymesBodySchema>;
  const cleanWord = word.toLowerCase().replace(/[^a-z']/g, "");

  const perfect = getPerfectRhymes(cleanWord).filter((w) => w !== cleanWord);
  const assonance = getAssonanceRhymes(cleanWord).filter((w) => w !== cleanWord);
  const consonance = getConsonanceRhymes(cleanWord).filter((w) => w !== cleanWord);
  const perfectSet = new Set(perfect);
  const internal = getInternalRhymes(lineText, cleanWord).filter((w) => !perfectSet.has(w));

  res.json({ perfect, assonance, consonance, internal });
});

export default router;
