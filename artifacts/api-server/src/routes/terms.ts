import { Router } from "express";
import multer from "multer";
import { db } from "@workspace/db";
import { GetTermsQueryParams } from "@workspace/api-zod";
import { sql } from "drizzle-orm";
import { getAuth } from "@clerk/express";
import { validateQuery, validateBody, validateFile } from "../middleware/validate";
import { requireAdmin } from "../middleware/requireAdmin";
import { mapExcelRows } from "../lib/map-excel-columns";
import { z } from "zod";

const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_BYTES },
});

const router = Router();

const PatchVerifiedBody = z.object({
  verified: z.enum(["Yes", "No"]),
});

router.post(
  "/terms/import",
  requireAdmin,
  upload.single("file"),
  validateFile({
    allowedExtensions: [".xlsx"],
    allowedMimeTypes: [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ],
    maxBytes: MAX_IMPORT_BYTES,
  }),
  async (req, res) => {
    const ExcelJS = (await import("exceljs")).default;
    const { Readable } = await import("stream");
    const wb = new ExcelJS.Workbook();
    // Use stream-based read to avoid Buffer<ArrayBufferLike> vs Buffer type
    // incompatibility between multer's @types/node and ExcelJS's @types/node ^14.
    await wb.xlsx.read(Readable.from(req.file!.buffer));

    const ws = wb.worksheets[0];
    if (!ws) {
      res.status(422).json({ error: "Workbook has no sheets" });
      return;
    }

    // Convert worksheet rows into plain objects keyed by header names.
    const headers: string[] = [];
    const rawRows: Record<string, unknown>[] = [];

    ws.eachRow((row, rowNum) => {
      if (rowNum === 1) {
        row.eachCell((cell, colNum) => {
          headers[colNum] = String(cell.value ?? "").trim();
        });
        return;
      }
      const obj: Record<string, unknown> = {};
      row.eachCell((cell, colNum) => {
        const header = headers[colNum];
        if (header) obj[header] = cell.value;
      });
      if (Object.keys(obj).length > 0) rawRows.push(obj);
    });

    const { terms: mapped, skipped } = mapExcelRows(rawRows);

    if (mapped.length === 0) {
      res.status(422).json({
        error: "No valid terms found in the spreadsheet",
        skipped,
      });
      return;
    }

    // Bulk insert with ON CONFLICT DO NOTHING so duplicate keyword/tier/element
    // combinations are silently skipped rather than causing a 500.
    const inserted = await db.execute(sql`
      INSERT INTO terms (keyword, definition, category)
      SELECT *
      FROM jsonb_to_recordset(${JSON.stringify(
        mapped.map((t) => ({
          keyword: t.keyword,
          definition: t.definition,
          category: t.category,
        })),
      )}::jsonb) AS t(keyword text, definition text, category text)
      ON CONFLICT DO NOTHING
      RETURNING id
    `);

    res.status(201).json({
      imported: inserted.rows.length,
      skipped: skipped + (mapped.length - inserted.rows.length),
    });
  },
);

router.get("/terms", validateQuery(GetTermsQueryParams), async (req, res) => {
  const {
    q,
    tier,
    elementType,
    subElement,
    source,
    verified,
    genreBoost,
    limit = 50,
    offset = 0,
  } = req.query as {
    q?: string;
    tier?: number;
    elementType?: string;
    subElement?: string;
    source?: string;
    verified?: string;
    genreBoost?: string;
    limit?: number;
    offset?: number;
  };

  const auth = getAuth(req);
  const currentUserId = auth?.userId ?? null;

  const hasSearch = q && q.trim();
  const hasTier = tier !== undefined && tier !== null;
  const hasElementType = elementType && elementType.trim();
  const hasSubElement = subElement && subElement.trim();
  const hasSource = source && source.trim();
  const hasVerified = verified && verified.trim();

  const buildWhere = (searchFragment: ReturnType<typeof sql> | null) => {
    const parts: ReturnType<typeof sql>[] = [];
    if (searchFragment) parts.push(searchFragment);
    if (hasTier) parts.push(sql`t.tier = ${tier}`);
    if (hasElementType) parts.push(sql`t.element_type = ${elementType.trim()}`);
    if (hasSubElement) parts.push(sql`t.sub_element = ${subElement.trim()}`);
    if (hasSource) parts.push(sql`t.source = ${source.trim()}`);
    if (hasVerified) {
      if (verified.trim() === "Mine") {
        parts.push(sql`uvt.user_id IS NOT NULL`);
      } else if (verified.trim() === "Yes") {
        parts.push(sql`(t.verified = 'Yes' OR uvt.user_id IS NOT NULL)`);
      } else {
        parts.push(sql`t.verified = ${verified.trim()} AND uvt.user_id IS NULL`);
      }
    }
    if (parts.length === 0) return sql`1=1`;
    return parts.reduce((acc, part) => sql`${acc} AND ${part}`);
  };

  const userIdParam = currentUserId ?? "~~no-user~~";

  if (hasSearch) {
    const searchWhere = sql`t.fts_vector @@ websearch_to_tsquery('english', ${q.trim()})`;
    const where = buildWhere(searchWhere);

    const [termsList, countResult] = await Promise.all([
      db.execute(sql`
        SELECT t.id, t.keyword, t.definition, t.category, t.tier,
               t.element_type as "elementType",
               t.sub_element as "subElement", t.verified, t.source, t.created_at as "createdAt",
               CASE WHEN t.verified = 'Yes' THEN true ELSE false END as "globallyVerified",
               CASE WHEN uvt.user_id IS NOT NULL THEN true ELSE false END as "userVerified"
        FROM terms t
        LEFT JOIN user_verified_terms uvt ON uvt.term_id = t.id AND uvt.user_id = ${userIdParam}
        WHERE ${where}
        ORDER BY ts_rank(t.fts_vector, websearch_to_tsquery('english', ${q.trim()})) DESC
        LIMIT ${limit} OFFSET ${offset}
      `),
      db.execute(sql`
        SELECT count(*)::int AS count
        FROM terms t
        LEFT JOIN user_verified_terms uvt ON uvt.term_id = t.id AND uvt.user_id = ${userIdParam}
        WHERE ${where}
      `),
    ]);

    const total = (countResult.rows[0] as { count: number })?.count ?? 0;
    res.json({ terms: mapRows(termsList.rows), total, offset, limit });
  } else {
    const where = buildWhere(null);
    const hasGenreBoost = genreBoost && genreBoost.trim();

    const [termsList, countResult] = await Promise.all([
      hasGenreBoost
        ? db.execute(sql`
            SELECT t.id, t.keyword, t.definition, t.category, t.tier,
                   t.element_type as "elementType",
                   t.sub_element as "subElement", t.verified, t.source, t.created_at as "createdAt",
                   CASE WHEN t.verified = 'Yes' THEN true ELSE false END as "globallyVerified",
                   CASE WHEN uvt.user_id IS NOT NULL THEN true ELSE false END as "userVerified"
            FROM terms t
            LEFT JOIN user_verified_terms uvt ON uvt.term_id = t.id AND uvt.user_id = ${userIdParam}
            WHERE ${where}
            ORDER BY
              ts_rank(t.fts_vector, websearch_to_tsquery('english', ${genreBoost!.trim()})) DESC,
              t.keyword
            LIMIT ${limit} OFFSET ${offset}
          `)
        : db.execute(sql`
            SELECT t.id, t.keyword, t.definition, t.category, t.tier,
                   t.element_type as "elementType",
                   t.sub_element as "subElement", t.verified, t.source, t.created_at as "createdAt",
                   CASE WHEN t.verified = 'Yes' THEN true ELSE false END as "globallyVerified",
                   CASE WHEN uvt.user_id IS NOT NULL THEN true ELSE false END as "userVerified"
            FROM terms t
            LEFT JOIN user_verified_terms uvt ON uvt.term_id = t.id AND uvt.user_id = ${userIdParam}
            WHERE ${where}
            ORDER BY t.keyword
            LIMIT ${limit} OFFSET ${offset}
          `),
      db.execute(sql`
        SELECT count(*)::int AS count
        FROM terms t
        LEFT JOIN user_verified_terms uvt ON uvt.term_id = t.id AND uvt.user_id = ${userIdParam}
        WHERE ${where}
      `),
    ]);

    const total = (countResult.rows[0] as { count: number })?.count ?? 0;
    res.json({ terms: mapRows(termsList.rows), total, offset, limit });
  }
});

router.patch(
  "/terms/:id/verified",
  requireAdmin,
  validateBody(PatchVerifiedBody),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid term id" });
      return;
    }

    const { verified } = req.body as z.infer<typeof PatchVerifiedBody>;

    const result = await db.execute(sql`
      UPDATE terms SET verified = ${verified} WHERE id = ${id}
      RETURNING id, keyword, definition, category, tier,
                element_type as "elementType", sub_element as "subElement",
                verified, source, created_at as "createdAt",
                CASE WHEN ${verified} = 'Yes' THEN true ELSE false END as "globallyVerified",
                false as "userVerified"
    `);

    if (result.rows.length === 0) {
      res.status(404).json({ error: "Term not found" });
      return;
    }

    res.json(mapRows(result.rows)[0]);
  },
);

type TermRow = {
  id: number;
  keyword: string;
  definition: string;
  category: string | null;
  tier: number | null;
  elementType: string | null;
  subElement: string | null;
  verified: string | null;
  source: string | null;
  createdAt: string;
  globallyVerified: boolean;
  userVerified: boolean;
};

function mapRows(rows: unknown[]) {
  return rows.map((t) => {
    const row = t as TermRow;
    return {
      id: row.id,
      keyword: row.keyword,
      definition: row.definition,
      category: row.category,
      tier: row.tier,
      elementType: row.elementType,
      subElement: row.subElement,
      verified: row.verified,
      source: row.source,
      createdAt: row.createdAt,
      globallyVerified: row.globallyVerified ?? false,
      userVerified: row.userVerified ?? false,
    };
  });
}

export default router;
