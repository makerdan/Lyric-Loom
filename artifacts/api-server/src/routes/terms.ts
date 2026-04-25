import { Router } from "express";
import multer from "multer";
import * as XLSX from "xlsx";
import { db } from "@workspace/db";
import { terms } from "@workspace/db";
import { GetTermsQueryParams } from "@workspace/api-zod";
import { sql } from "drizzle-orm";
import { validateQuery, validateFile } from "../middleware/validate";
import { mapExcelRows } from "../lib/map-excel-columns";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

const router = Router();

router.post(
  "/terms/import",
  upload.single("file"),
  validateFile({
    allowedExtensions: [".xlsx", ".xls"],
    maxBytes: MAX_UPLOAD_BYTES,
  }),
  async (req, res) => {
    let rows: Record<string, unknown>[];
    try {
      const workbook = XLSX.read(req.file!.buffer, { type: "buffer" });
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

    const { terms: mapped, skipped: mapSkipped } = mapExcelRows(rows);
    let imported = 0;
    let skipped = mapSkipped;

    for (const term of mapped) {
      try {
        const result = await db
          .insert(terms)
          .values(term)
          .onConflictDoNothing()
          .returning({ id: terms.id });
        if (result.length > 0) {
          imported++;
        } else {
          skipped++;
        }
      } catch {
        skipped++;
      }
    }

    res.json({ imported, skipped, total: rows.length });
  },
);

router.get("/terms", validateQuery(GetTermsQueryParams), async (req, res) => {
  const {
    q,
    limit = 50,
    offset = 0,
  } = req.query as {
    q?: string;
    limit?: number;
    offset?: number;
  };

  if (q && q.trim()) {
    const tsQuery = q.trim().split(/\s+/).join(" & ");

    const [termsList, countResult] = await Promise.all([
      db.execute(sql`
        SELECT id, keyword, definition, category, created_at as "createdAt"
        FROM terms
        WHERE to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))
              @@ to_tsquery('english', ${tsQuery})
        ORDER BY ts_rank(
          to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,'')),
          to_tsquery('english', ${tsQuery})
        ) DESC
        LIMIT ${limit} OFFSET ${offset}
      `),
      db.execute(sql`
        SELECT count(*)::int AS count FROM terms
        WHERE to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))
              @@ to_tsquery('english', ${tsQuery})
      `),
    ]);

    const total = (countResult.rows[0] as { count: number })?.count ?? 0;

    res.json({
      terms: termsList.rows.map((t) => {
        const row = t as {
          id: number;
          keyword: string;
          definition: string;
          category: string | null;
          createdAt: string;
        };
        return {
          id: row.id,
          keyword: row.keyword,
          definition: row.definition,
          category: row.category,
          createdAt: row.createdAt,
        };
      }),
      total,
      offset,
      limit,
    });
  } else {
    const [termsList, countResult] = await Promise.all([
      db.execute(sql`
        SELECT id, keyword, definition, category, created_at as "createdAt"
        FROM terms
        ORDER BY keyword
        LIMIT ${limit} OFFSET ${offset}
      `),
      db.execute(sql`SELECT count(*)::int AS count FROM terms`),
    ]);

    const total = (countResult.rows[0] as { count: number })?.count ?? 0;

    res.json({
      terms: termsList.rows.map((t) => {
        const row = t as {
          id: number;
          keyword: string;
          definition: string;
          category: string | null;
          createdAt: string;
        };
        return {
          id: row.id,
          keyword: row.keyword,
          definition: row.definition,
          category: row.category,
          createdAt: row.createdAt,
        };
      }),
      total,
      offset,
      limit,
    });
  }
});

export default router;
