import { Router } from "express";
import { db } from "@workspace/db";
import { GetTermsQueryParams } from "@workspace/api-zod";
import { sql } from "drizzle-orm";
import { validateQuery } from "../middleware/validate";

const router = Router();

router.get("/terms", validateQuery(GetTermsQueryParams), async (req, res) => {
  const {
    q,
    tier,
    elementType,
    subElement,
    source,
    verified,
    limit = 50,
    offset = 0,
  } = req.query as {
    q?: string;
    tier?: number;
    elementType?: string;
    subElement?: string;
    source?: string;
    verified?: string;
    limit?: number;
    offset?: number;
  };

  const hasSearch = q && q.trim();
  const hasTier = tier !== undefined && tier !== null;
  const hasElementType = elementType && elementType.trim();
  const hasSubElement = subElement && subElement.trim();
  const hasSource = source && source.trim();
  const hasVerified = verified && verified.trim();

  const buildWhere = (searchFragment: ReturnType<typeof sql> | null) => {
    const parts: ReturnType<typeof sql>[] = [];
    if (searchFragment) parts.push(searchFragment);
    if (hasTier) parts.push(sql`tier = ${tier}`);
    if (hasElementType) parts.push(sql`element_type = ${elementType.trim()}`);
    if (hasSubElement) parts.push(sql`sub_element = ${subElement.trim()}`);
    if (hasSource) parts.push(sql`source = ${source.trim()}`);
    if (hasVerified) parts.push(sql`verified = ${verified.trim()}`);
    if (parts.length === 0) return sql`1=1`;
    return parts.reduce((acc, part) => sql`${acc} AND ${part}`);
  };

  if (hasSearch) {
    const searchWhere = sql`to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,'')) @@ websearch_to_tsquery('english', ${q.trim()})`;
    const where = buildWhere(searchWhere);

    const [termsList, countResult] = await Promise.all([
      db.execute(sql`
        SELECT id, keyword, definition, category, tier, element_type as "elementType",
               sub_element as "subElement", created_at as "createdAt"
        FROM terms
        WHERE ${where}
        ORDER BY ts_rank(
          to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,'')),
          websearch_to_tsquery('english', ${q.trim()})
        ) DESC
        LIMIT ${limit} OFFSET ${offset}
      `),
      db.execute(sql`
        SELECT count(*)::int AS count FROM terms WHERE ${where}
      `),
    ]);

    const total = (countResult.rows[0] as { count: number })?.count ?? 0;
    res.json({ terms: mapRows(termsList.rows), total, offset, limit });
  } else {
    const where = buildWhere(null);

    const [termsList, countResult] = await Promise.all([
      db.execute(sql`
        SELECT id, keyword, definition, category, tier, element_type as "elementType",
               sub_element as "subElement", created_at as "createdAt"
        FROM terms
        WHERE ${where}
        ORDER BY keyword
        LIMIT ${limit} OFFSET ${offset}
      `),
      db.execute(sql`SELECT count(*)::int AS count FROM terms WHERE ${where}`),
    ]);

    const total = (countResult.rows[0] as { count: number })?.count ?? 0;
    res.json({ terms: mapRows(termsList.rows), total, offset, limit });
  }
});

type TermRow = {
  id: number;
  keyword: string;
  definition: string;
  category: string | null;
  tier: number | null;
  elementType: string | null;
  subElement: string | null;
  createdAt: string;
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
      createdAt: row.createdAt,
    };
  });
}

export default router;
