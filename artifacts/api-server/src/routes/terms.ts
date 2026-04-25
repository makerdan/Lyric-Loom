import { Router } from "express";
import multer from "multer";
import * as XLSX from "xlsx";
import { db } from "@workspace/db";
import { terms } from "@workspace/db";
import { GetTermsQueryParams } from "@workspace/api-zod";
import { ilike, or, sql } from "drizzle-orm";

const upload = multer({ storage: multer.memoryStorage() });

const router = Router();

router.post("/terms/import", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }

  let rows: Record<string, unknown>[];
  try {
    const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      res.status(400).json({ error: "Excel file has no sheets" });
      return;
    }
    const sheet = workbook.Sheets[sheetName];
    rows = XLSX.utils.sheet_to_json(sheet as XLSX.WorkSheet);
  } catch {
    res.status(400).json({ error: "Failed to parse Excel file" });
    return;
  }

  let imported = 0;
  let skipped = 0;

  for (const row of rows) {
    const keyword = String(row["keyword"] ?? row["Keyword"] ?? row["KEYWORD"] ?? "").trim();
    const definition = String(
      row["definition"] ?? row["Definition"] ?? row["DEFINITION"] ?? "",
    ).trim();
    const category =
      String(row["category"] ?? row["Category"] ?? row["CATEGORY"] ?? "").trim() || null;

    if (!keyword || !definition) {
      skipped++;
      continue;
    }

    try {
      await db.insert(terms).values({ keyword, definition, category }).onConflictDoNothing();
      imported++;
    } catch {
      skipped++;
    }
  }

  res.json({ imported, skipped, total: rows.length });
});

router.get("/terms", async (req, res) => {
  const parsed = GetTermsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query parameters" });
    return;
  }

  const { q, limit = 50, offset = 0 } = parsed.data;

  const whereClause = q
    ? or(ilike(terms.keyword, `%${q}%`), ilike(terms.definition, `%${q}%`))
    : undefined;

  const [termsList, countResult] = await Promise.all([
    db.select().from(terms).where(whereClause).limit(limit).offset(offset).orderBy(terms.keyword),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(terms)
      .where(whereClause),
  ]);

  const total = countResult[0]?.count ?? 0;

  res.json({
    terms: termsList.map((t) => ({
      id: t.id,
      keyword: t.keyword,
      definition: t.definition,
      category: t.category,
      createdAt: t.createdAt.toISOString(),
    })),
    total,
    offset,
    limit,
  });
});

export default router;
