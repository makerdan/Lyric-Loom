import { Router } from "express";
import { db } from "@workspace/db";
import { userVerifiedTerms, terms } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth } from "../middleware/requireAuth";

const router = Router();

router.use(requireAuth);

router.post("/user-terms/:termId/verify", async (req, res) => {
  const termId = parseInt(req.params.termId, 10);
  if (isNaN(termId)) {
    res.status(400).json({ error: "Invalid term ID" });
    return;
  }

  const [term] = await db.select({ id: terms.id }).from(terms).where(eq(terms.id, termId));
  if (!term) {
    res.status(404).json({ error: "Term not found" });
    return;
  }

  const inserted = await db
    .insert(userVerifiedTerms)
    .values({ userId: req.userId, termId })
    .onConflictDoNothing()
    .returning();

  if (inserted.length === 0) {
    res.status(200).json({ termId, userVerified: true, alreadyVerified: true });
    return;
  }

  res.status(201).json({ termId, userVerified: true, alreadyVerified: false });
});

router.delete("/user-terms/:termId/verify", async (req, res) => {
  const termId = parseInt(req.params.termId, 10);
  if (isNaN(termId)) {
    res.status(400).json({ error: "Invalid term ID" });
    return;
  }

  const [term] = await db.select({ id: terms.id }).from(terms).where(eq(terms.id, termId));
  if (!term) {
    res.status(404).json({ error: "Term not found" });
    return;
  }

  await db
    .delete(userVerifiedTerms)
    .where(and(eq(userVerifiedTerms.userId, req.userId), eq(userVerifiedTerms.termId, termId)));

  res.json({ termId, userVerified: false });
});

export default router;
