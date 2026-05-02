import { Router } from "express";
import multer from "multer";
import { db } from "@workspace/db";
import { knowledgeDocs } from "@workspace/db";
import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { validateFile, validateParams } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { checkAndConsume } from "../lib/billing-service";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

const IdParamsSchema = z.object({
  id: z.string().regex(/^\d+$/, "id must be a positive integer").transform(Number),
});

const router = Router();

router.use(requireAuth);

router.post(
  "/knowledge/import",
  // upload + validateFile run FIRST so invalid uploads do not consume quota.
  upload.single("file"),
  validateFile({
    allowedExtensions: [".txt", ".md", ".text"],
    allowedMimeTypes: ["text/plain", "text/markdown", "text/x-markdown"],
    maxBytes: MAX_UPLOAD_BYTES,
  }),
  async (req, res) => {
    // checkAndConsume runs the tier-allowed check (returns feature_locked 402
    // for free tier) AND meters MB usage in a single atomic operation. We
    // intentionally do NOT mount planGate here because that would double-charge
    // the kb_storage_mb counter (planGate would consume +1, then this would
    // consume +sizeMb on top).
    const sizeBytes = req.file!.size;
    const sizeMb = Math.max(1, Math.ceil(sizeBytes / (1024 * 1024)));
    const result = await checkAndConsume({
      userId: req.userId,
      feature: "knowledge_upload",
      weightOverride: sizeMb,
    });
    if (!result.allowed) {
      res.status(402).json(result.error);
      return;
    }

    const content = req.file!.buffer.toString("utf-8");
    const title =
      typeof req.body?.title === "string" && req.body.title.trim()
        ? req.body.title.trim()
        : req.file!.originalname;

    const [doc] = await db
      .insert(knowledgeDocs)
      .values({
        userId: req.userId,
        title,
        filename: req.file!.originalname,
        content,
        isActive: true,
        isSystem: false,
      })
      .returning();

    res.status(201).json({
      id: doc!.id,
      title: doc!.title,
      filename: doc!.filename,
      isActive: doc!.isActive,
      isSystem: doc!.isSystem,
      createdAt: doc!.createdAt.toISOString(),
    });
  },
);

router.get("/knowledge", async (req, res) => {
  const docs = await db
    .select({
      id: knowledgeDocs.id,
      title: knowledgeDocs.title,
      filename: knowledgeDocs.filename,
      isActive: knowledgeDocs.isActive,
      isSystem: knowledgeDocs.isSystem,
      createdAt: knowledgeDocs.createdAt,
    })
    .from(knowledgeDocs)
    .where(or(eq(knowledgeDocs.isSystem, true), eq(knowledgeDocs.userId, req.userId)))
    .orderBy(knowledgeDocs.createdAt);

  res.json(
    docs.map((d) => ({
      id: d.id,
      title: d.title,
      filename: d.filename,
      isActive: d.isActive,
      isSystem: d.isSystem,
      createdAt: d.createdAt.toISOString(),
    })),
  );
});

router.patch("/knowledge/:id/toggle", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;

  const [existing] = await db
    .select({
      id: knowledgeDocs.id,
      isActive: knowledgeDocs.isActive,
      userId: knowledgeDocs.userId,
      isSystem: knowledgeDocs.isSystem,
    })
    .from(knowledgeDocs)
    .where(eq(knowledgeDocs.id, id));

  if (!existing) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  if (existing.isSystem) {
    res.status(403).json({ error: "System documents cannot be modified" });
    return;
  }

  if (existing.userId !== req.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const [updated] = await db
    .update(knowledgeDocs)
    .set({ isActive: !existing.isActive })
    .where(eq(knowledgeDocs.id, id))
    .returning({
      id: knowledgeDocs.id,
      isActive: knowledgeDocs.isActive,
    });

  res.json({ id: updated!.id, isActive: updated!.isActive });
});

router.delete("/knowledge/:id", validateParams(IdParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;

  const [existing] = await db
    .select({
      id: knowledgeDocs.id,
      isSystem: knowledgeDocs.isSystem,
      userId: knowledgeDocs.userId,
    })
    .from(knowledgeDocs)
    .where(eq(knowledgeDocs.id, id));

  if (!existing) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  if (existing.isSystem) {
    res.status(403).json({ error: "System documents cannot be deleted" });
    return;
  }

  if (existing.userId !== req.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  await db.delete(knowledgeDocs).where(eq(knowledgeDocs.id, id));

  res.status(204).end();
});

export default router;
