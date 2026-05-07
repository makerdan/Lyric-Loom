/**
 * GET /api/admin/search-analytics
 *
 * Returns aggregated search quality metrics for the last 30 days.
 * Protected by requireAdmin — callers must be in the ADMIN_USER_IDS list.
 *
 * Response shape:
 *   { windowDays, summary, mrrByDay, zeroClickByDay, reformulationByDay, latencyByLayer }
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger";

const router = Router();

const WINDOW_DAYS = 30;

router.get("/admin/search-analytics", requireAdmin, async (_req, res) => {
  try {
    const [dailyResult, reformResult, latencyResult, summaryResult] = await Promise.all([
      // ── Query 1: MRR + zero-click rate by day (pivoted per query_mode) ──────
      pool.query<{
        day: string;
        search_mrr: string | null;
        mlt_mrr: string | null;
        search_zero_pct: string | null;
        mlt_zero_pct: string | null;
      }>(`
        WITH dates AS (
          SELECT generate_series(
            (CURRENT_DATE - INTERVAL '${WINDOW_DAYS - 1} days')::date,
            CURRENT_DATE::date,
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
          WHERE e.created_at >= NOW() - INTERVAL '${WINDOW_DAYS} days'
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
      `),

      // ── Query 2: Reformulation rate by day ──────────────────────────────────
      pool.query<{
        day: string;
        reformulation_pct: string | null;
      }>(`
        WITH dates AS (
          SELECT generate_series(
            (CURRENT_DATE - INTERVAL '${WINDOW_DAYS - 1} days')::date,
            CURRENT_DATE::date,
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
          WHERE created_at >= NOW() - INTERVAL '${WINDOW_DAYS} days'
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
      `),

      // ── Query 3: Latency p50/p95/p99 per layer combination ──────────────────
      pool.query<{
        layers: string;
        search_count: string;
        p50_ms: string;
        p95_ms: string;
        p99_ms: string;
      }>(`
        SELECT
          array_to_string(layers_hit, '+')                                    AS layers,
          COUNT(*)                                                            AS search_count,
          PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p50_ms,
          PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p95_ms,
          PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p99_ms
        FROM search_event
        WHERE created_at >= NOW() - INTERVAL '${WINDOW_DAYS} days'
        GROUP BY layers_hit
        ORDER BY search_count DESC
        LIMIT 8
      `),

      // ── Query 4: Overall summary ─────────────────────────────────────────────
      pool.query<{
        total_searches: string;
        avg_mrr: string | null;
        avg_zero_click_pct: string | null;
        avg_reformulation_pct: string | null;
        data_span_days: string | null;
      }>(`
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
          WHERE e.created_at >= NOW() - INTERVAL '${WINDOW_DAYS} days'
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
          )::text                                                            AS data_span_days
        FROM ordered
      `),
    ]);

    const s = summaryResult.rows[0];

    res.json({
      windowDays: WINDOW_DAYS,
      summary: {
        totalSearches: parseInt(s?.total_searches ?? "0", 10),
        avgMrr: parseFloat(s?.avg_mrr ?? "0") || 0,
        avgZeroClickPct: parseFloat(s?.avg_zero_click_pct ?? "0") || 0,
        avgReformulationPct: parseFloat(s?.avg_reformulation_pct ?? "0") || 0,
        dataSpanDays: parseFloat(s?.data_span_days ?? "0") || 0,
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
