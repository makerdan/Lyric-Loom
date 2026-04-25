import { Router } from "express";
import multer from "multer";
import { db } from "@workspace/db";
import { knowledgeDocs } from "@workspace/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { validateFile, validateParams } from "../middleware/validate";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB for text docs

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

const DeleteParamsSchema = z.object({
  id: z.string().regex(/^\d+$/, "id must be a positive integer").transform(Number),
});

const router = Router();

router.post(
  "/knowledge/import",
  upload.single("file"),
  validateFile({
    allowedExtensions: [".txt", ".md", ".text"],
    allowedMimeTypes: ["text/plain", "text/markdown", "text/x-markdown"],
    maxBytes: MAX_UPLOAD_BYTES,
  }),
  async (req, res) => {
    const content = req.file!.buffer.toString("utf-8");
    const title =
      typeof req.body?.title === "string" && req.body.title.trim()
        ? req.body.title.trim()
        : req.file!.originalname;

    const [doc] = await db
      .insert(knowledgeDocs)
      .values({
        title,
        filename: req.file!.originalname,
        content,
      })
      .returning();

    res.status(201).json({
      id: doc!.id,
      title: doc!.title,
      filename: doc!.filename,
      createdAt: doc!.createdAt.toISOString(),
    });
  },
);

router.get("/knowledge", async (_req, res) => {
  const docs = await db
    .select({
      id: knowledgeDocs.id,
      title: knowledgeDocs.title,
      filename: knowledgeDocs.filename,
      createdAt: knowledgeDocs.createdAt,
    })
    .from(knowledgeDocs)
    .orderBy(knowledgeDocs.createdAt);

  res.json(
    docs.map((d) => ({
      id: d.id,
      title: d.title,
      filename: d.filename,
      createdAt: d.createdAt.toISOString(),
    })),
  );
});

router.delete("/knowledge/:id", validateParams(DeleteParamsSchema), async (req, res) => {
  const id = (req.params as unknown as { id: number }).id;

  const deleted = await db
    .delete(knowledgeDocs)
    .where(eq(knowledgeDocs.id, id))
    .returning({ id: knowledgeDocs.id });

  if (deleted.length === 0) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  res.status(204).end();
});

export default router;
