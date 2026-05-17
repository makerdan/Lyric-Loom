/**
 * GET /api/admin/search-analytics
 *
 * Returns aggregated search quality metrics for a configurable date range.
 * Protected by requireAdmin — callers must be in the ADMIN_USER_IDS list.
 *
 * Query params (all optional):
 *   - from: ISO date YYYY-MM-DD (inclusive). Defaults to (today - 29 days).
 *   - to:   ISO date YYYY-MM-DD (inclusive). Defaults to today.
 * The window is clamped to MAX_WINDOW_DAYS (90) so admins can't accidentally
 * trigger an unbounded full-table scan from the URL bar.
 *
 * Response shape:
 *   { windowDays, from, to, summary, mrrByDay, zeroClickByDay,
 *     reformulationByDay, latencyByLayer }
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger";

const router = Router();

const DEFAULT_WINDOW_DAYS = 30;
export const MAX_WINDOW_DAYS = 90;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ParsedDateRange {
  /** Inclusive start date (UTC midnight). */
  from: Date;
  /** Inclusive end date (UTC midnight). */
  to: Date;
  /** Number of days in the window (inclusive of both endpoints). */
  days: number;
  /** True if the window was shrunk to MAX_WINDOW_DAYS. */
  clamped: boolean;
}

/**
 * Validate and normalise the `?from=YYYY-MM-DD&to=YYYY-MM-DD` query params.
 * Throws a `RangeError` with a user-friendly message on invalid input.
 *
 * Rules:
 *   - Both params optional. Default range is the last DEFAULT_WINDOW_DAYS
 *     days ending today (today inclusive).
 *   - Each param must match ISO_DATE_RE and parse to a valid calendar date.
 *   - `from` must be ≤ `to`.
 *   - `to` must not be in the future (a future end date silently produces
 *     no rows; rejecting it surfaces user mistakes early).
 *   - Window is **clamped** to MAX_WINDOW_DAYS — if the user asks for more,
 *     we slide `from` forward to `to - (MAX - 1) days` and add a `clamped`
 *     flag so the UI can explain what happened. This protects the database
 *     from accidental full-table scans without making the URL fail outright.
 *
 * Exported so tests can exercise it without the HTTP layer.
 */
export function parseDateRangeQuery(
  fromRaw: unknown,
  toRaw: unknown,
  now: Date = new Date(),
): ParsedDateRange {
  const today = startOfUtcDay(now);

  const to = parseOptionalIsoDate(toRaw, "to") ?? today;
  const defaultFrom = addDays(to, -(DEFAULT_WINDOW_DAYS - 1));
  let from = parseOptionalIsoDate(fromRaw, "from") ?? defaultFrom;

  if (from.getTime() > to.getTime()) {
    throw new RangeError("`from` must be on or before `to`.");
  }
  if (to.getTime() > today.getTime()) {
    throw new RangeError("`to` must not be in the future.");
  }

  let days = Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  let clamped = false;
  if (days > MAX_WINDOW_DAYS) {
    from = addDays(to, -(MAX_WINDOW_DAYS - 1));
    days = MAX_WINDOW_DAYS;
    clamped = true;
  }

  return { from, to, days, clamped };
}

function parseOptionalIsoDate(raw: unknown, paramName: string): Date | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || !ISO_DATE_RE.test(raw)) {
    throw new RangeError(`Invalid \`${paramName}\` — expected ISO date YYYY-MM-DD.`);
  }
  // Anchor to UTC midnight so the SQL date math doesn't drift across the
  // server's local timezone.
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid \`${paramName}\` — not a real calendar date.`);
  }
  // Reject things like "2024-02-30" that pass the regex but normalise to a
  // different date.
  if (date.toISOString().slice(0, 10) !== raw) {
    throw new RangeError(`Invalid \`${paramName}\` — not a real calendar date.`);
  }
  return date;
}

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setUTCDate(next.getUTCDate() + n);
  return next;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

router.get("/admin/search-analytics", requireAdmin, async (req, res) => {
  let range: ParsedDateRange;
  try {
    range = parseDateRangeQuery(req.query.from, req.query.to);
  } catch (err) {
    res.status(400).json({
      error: err instanceof RangeError ? err.message : "Invalid date range.",
    });
    return;
  }

  const fromStr = isoDate(range.from);
  const toStr = isoDate(range.to);
  // Pass explicit UTC instants to Postgres so the boundary semantics don't
  // depend on the database session timezone. `created_at` is stored as
  // `timestamptz`, so comparing against a `timestamptz` is unambiguous.
  const fromTs = `${fromStr}T00:00:00Z`;
  const toTs = `${toStr}T00:00:00Z`;

  try {
    const [dailyResult, reformResult, latencyResult, summaryResult] = await Promise.all([
      // ── Query 1: MRR + zero-click rate by day (pivoted per query_mode) ──────
      pool.query<{
        day: string;
        search_mrr: string | null;
        mlt_mrr: string | null;
        search_zero_pct: string | null;
        mlt_zero_pct: string | null;
      }>(
        `
        WITH dates AS (
          SELECT generate_series(
            ($1::timestamptz AT TIME ZONE 'UTC')::date,
            ($2::timestamptz AT TIME ZONE 'UTC')::date,
            INTERVAL '1 day'
          )::date AS day
        ),
        all_searches AS (
          SELECT
            e.id,
            e.query_mode,
            DATE(e.created_at AT TIME ZONE 'UTC') AS day,
            fc.first_pos
          FROM search_event e
          LEFT JOIN (
            SELECT search_event_id, MIN(position) AS first_pos
            FROM   search_event_click
            WHERE  action = 'open' AND position IS NOT NULL
            GROUP  BY search_event_id
          ) fc ON fc.search_event_id = e.id
          WHERE e.created_at >= $1::timestamptz
            AND e.created_at <  ($2::timestamptz + INTERVAL '1 day')
        ),
        daily AS (
          SELECT
            day,
            query_mode,
            AVG(
              CASE WHEN first_pos IS NOT NULL THEN 1.0 / (first_pos + 1) ELSE 0 END
            )::numeric(6, 4)                                              AS mrr,
            (
              COUNT(*) FILTER (WHERE first_pos IS NULL) * 100.0
              / NULLIF(COUNT(*), 0)
            )::numeric(5, 1)                                              AS zero_click_pct
          FROM all_searches
          GROUP BY day, query_mode
        )
        SELECT
          d.day::text,
          MAX(CASE WHEN dy.query_mode = 'search'         THEN dy.mrr            END)::text AS search_mrr,
          MAX(CASE WHEN dy.query_mode = 'more_like_this' THEN dy.mrr            END)::text AS mlt_mrr,
          MAX(CASE WHEN dy.query_mode = 'search'         THEN dy.zero_click_pct END)::text AS search_zero_pct,
          MAX(CASE WHEN dy.query_mode = 'more_like_this' THEN dy.zero_click_pct END)::text AS mlt_zero_pct
        FROM dates d
        LEFT JOIN daily dy ON dy.day = d.day
        GROUP BY d.day
        ORDER BY d.day
        `,
        [fromTs, toTs],
      ),

      // ── Query 2: Reformulation rate by day ──────────────────────────────────
      pool.query<{
        day: string;
        reformulation_pct: string | null;
      }>(
        `
        WITH dates AS (
          SELECT generate_series(
            ($1::timestamptz AT TIME ZONE 'UTC')::date,
            ($2::timestamptz AT TIME ZONE 'UTC')::date,
            INTERVAL '1 day'
          )::date AS day
        ),
        ordered AS (
          SELECT
            user_id,
            normalized_query,
            DATE(created_at AT TIME ZONE 'UTC') AS day,
            created_at,
            LAG(created_at)       OVER (PARTITION BY user_id ORDER BY created_at) AS prev_at,
            LAG(normalized_query) OVER (PARTITION BY user_id ORDER BY created_at) AS prev_query
          FROM search_event
          WHERE created_at >= $1::timestamptz
            AND created_at <  ($2::timestamptz + INTERVAL '1 day')
        ),
        daily AS (
          SELECT
            day,
            COUNT(*) AS total,
            COUNT(*) FILTER (
              WHERE prev_at IS NOT NULL
                AND EXTRACT(EPOCH FROM (created_at - prev_at)) < 60
                AND normalized_query IS DISTINCT FROM prev_query
            ) AS reforms
          FROM ordered
          GROUP BY day
        )
        SELECT
          d.day::text,
          (dy.reforms * 100.0 / NULLIF(dy.total, 0))::numeric(5, 1)::text AS reformulation_pct
        FROM dates d
        LEFT JOIN daily dy ON dy.day = d.day
        ORDER BY d.day
        `,
        [fromTs, toTs],
      ),

      // ── Query 3: Latency p50/p95/p99 per layer combination ──────────────────
      pool.query<{
        layers: string;
        search_count: string;
        p50_ms: string;
        p95_ms: string;
        p99_ms: string;
      }>(
        `
        SELECT
          array_to_string(layers_hit, '+')                                    AS layers,
          COUNT(*)                                                            AS search_count,
          PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p50_ms,
          PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p95_ms,
          PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p99_ms
        FROM search_event
        WHERE created_at >= $1::timestamptz
          AND created_at <  ($2::timestamptz + INTERVAL '1 day')
        GROUP BY layers_hit
        ORDER BY search_count DESC
        LIMIT 8
        `,
        [fromTs, toTs],
      ),

      // ── Query 4: Overall summary ─────────────────────────────────────────────
      pool.query<{
        total_searches: string;
        avg_mrr: string | null;
        avg_zero_click_pct: string | null;
        avg_reformulation_pct: string | null;
        data_span_days: string | null;
        precision1: string | null;
        feedback_coverage: string | null;
      }>(
        `
        WITH fc AS (
          SELECT search_event_id, MIN(position) AS first_pos
          FROM   search_event_click
          WHERE  action = 'open' AND position IS NOT NULL
          GROUP  BY search_event_id
        ),
        ordered AS (
          SELECT
            e.id,
            e.user_id,
            e.normalized_query,
            e.created_at,
            fc.first_pos,
            LAG(e.created_at)       OVER (PARTITION BY e.user_id ORDER BY e.created_at) AS prev_at,
            LAG(e.normalized_query) OVER (PARTITION BY e.user_id ORDER BY e.created_at) AS prev_query
          FROM search_event e
          LEFT JOIN fc ON fc.search_event_id = e.id
          WHERE e.created_at >= $1::timestamptz
            AND e.created_at <  ($2::timestamptz + INTERVAL '1 day')
        )
        SELECT
          COUNT(*)                                                           AS total_searches,
          ROUND(
            AVG(CASE WHEN first_pos IS NOT NULL THEN 1.0/(first_pos+1) ELSE 0 END)::numeric,
            4
          )::text                                                            AS avg_mrr,
          ROUND(
            (COUNT(*) FILTER (WHERE first_pos IS NULL) * 100.0 / NULLIF(COUNT(*), 0))::numeric,
            1
          )::text                                                            AS avg_zero_click_pct,
          ROUND(
            (COUNT(*) FILTER (
              WHERE prev_at IS NOT NULL
                AND EXTRACT(EPOCH FROM (created_at - prev_at)) < 60
                AND normalized_query IS DISTINCT FROM prev_query
            ) * 100.0 / NULLIF(COUNT(*), 0))::numeric,
            1
          )::text                                                            AS avg_reformulation_pct,
          ROUND(
            EXTRACT(EPOCH FROM (MAX(created_at) - MIN(created_at))) / 86400.0,
            1
          )::text                                                            AS data_span_days,
          ROUND(
            (COUNT(*) FILTER (WHERE first_pos = 0) * 1.0 / NULLIF(COUNT(*), 0))::numeric,
            4
          )::text                                                            AS precision1,
          ROUND(
            (COUNT(*) FILTER (WHERE first_pos IS NOT NULL) * 1.0 / NULLIF(COUNT(*), 0))::numeric,
            4
          )::text                                                            AS feedback_coverage
        FROM ordered
        `,
        [fromTs, toTs],
      ),
    ]);

    const s = summaryResult.rows[0];

    res.json({
      windowDays: range.days,
      from: fromStr,
      to: toStr,
      clamped: range.clamped,
      summary: {
        totalSearches: parseInt(s?.total_searches ?? "0", 10),
        avgMrr: parseFloat(s?.avg_mrr ?? "0") || 0,
        avgZeroClickPct: parseFloat(s?.avg_zero_click_pct ?? "0") || 0,
        avgReformulationPct: parseFloat(s?.avg_reformulation_pct ?? "0") || 0,
        dataSpanDays: parseFloat(s?.data_span_days ?? "0") || 0,
        precision1: parseFloat(s?.precision1 ?? "0") || 0,
        feedbackCoverage: parseFloat(s?.feedback_coverage ?? "0") || 0,
      },
      mrrByDay: dailyResult.rows.map((r) => ({
        date: r.day,
        search: r.search_mrr != null ? parseFloat(r.search_mrr) : null,
        morelikethis: r.mlt_mrr != null ? parseFloat(r.mlt_mrr) : null,
      })),
      zeroClickByDay: dailyResult.rows.map((r) => ({
        date: r.day,
        search: r.search_zero_pct != null ? parseFloat(r.search_zero_pct) : null,
        morelikethis: r.mlt_zero_pct != null ? parseFloat(r.mlt_zero_pct) : null,
      })),
      reformulationByDay: reformResult.rows.map((r) => ({
        date: r.day,
        rate: r.reformulation_pct != null ? parseFloat(r.reformulation_pct) : null,
      })),
      latencyByLayer: latencyResult.rows.map((r) => ({
        layers: r.layers || "(empty)",
        count: parseInt(r.search_count, 10),
        p50: parseInt(r.p50_ms, 10),
        p95: parseInt(r.p95_ms, 10),
        p99: parseInt(r.p99_ms, 10),
      })),
    });
  } catch (err) {
    logger.error({ err }, "search-analytics: query failed");
    res.status(500).json({ error: "Failed to query search analytics" });
  }
});

export default router;
