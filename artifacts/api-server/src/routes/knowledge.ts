import { Router } from "express";
import multer from "multer";
import { db } from "@workspace/db";
import { knowledgeDocs } from "@workspace/db";
import { eq } from "drizzle-orm";

const upload = multer({ storage: multer.memoryStorage() });

const router = Router();

router.post("/knowledge/import", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }

  const content = req.file.buffer.toString("utf-8");
  const title =
    typeof req.body?.title === "string" && req.body.title.trim()
      ? req.body.title.trim()
      : req.file.originalname;

  const [doc] = await db
    .insert(knowledgeDocs)
    .values({
      title,
      filename: req.file.originalname,
      content,
    })
    .returning();

  res.status(201).json({
    id: doc!.id,
    title: doc!.title,
    filename: doc!.filename,
    createdAt: doc!.createdAt.toISOString(),
  });
});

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

router.delete("/knowledge/:id", async (req, res) => {
  const id = Number(req.params["id"]);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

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
