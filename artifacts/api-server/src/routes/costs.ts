/**
 * GET /api/admin/costs
 *
 * Aggregates rows from `indexer_cost_log` so you can see actual AI spend
 * over time, broken down by day, call_type, and model. Protected by
 * requireAdmin — callers must be in the ADMIN_USER_IDS list.
 *
 * Query params (all optional):
 *   - from: ISO date YYYY-MM-DD (inclusive). Defaults to (today - 29 days).
 *   - to:   ISO date YYYY-MM-DD (inclusive). Defaults to today.
 * The window is clamped to MAX_WINDOW_DAYS (90) so a hand-typed URL can't
 * accidentally trigger an unbounded full-table scan.
 *
 * Reuses the date-range parser from search-analytics so both admin
 * dashboards behave identically.
 *
 * Response shape:
 *   {
 *     windowDays, from, to, clamped,
 *     summary: {
 *       totalCalls, totalInputTokens, totalOutputTokens, totalTokens,
 *       platformCalls, byokCalls,
 *     },
 *     byDay:       [{ date, calls, inputTokens, outputTokens, totalTokens }],
 *     byCallType:  [{ callType, calls, inputTokens, outputTokens, totalTokens }],
 *     byModel:     [{ model, provider, calls, inputTokens, outputTokens, totalTokens }],
 *     topSongs:    [{ songId, calls, inputTokens, outputTokens, totalTokens }],
 *   }
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger";
import { parseDateRangeQuery, type ParsedDateRange } from "./search-analytics";

const router = Router();

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

router.get("/admin/costs", requireAdmin, async (req, res) => {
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
  const fromTs = `${fromStr}T00:00:00Z`;
  const toTs = `${toStr}T00:00:00Z`;

  try {
    const [byDayResult, byCallTypeResult, byModelResult, topSongsResult, summaryResult] =
      await Promise.all([
        // ── By day ──────────────────────────────────────────────────────────
        pool.query<{
          day: string;
          calls: string | null;
          input_tokens: string | null;
          output_tokens: string | null;
        }>(
          `
          WITH dates AS (
            SELECT generate_series(
              ($1::timestamptz AT TIME ZONE 'UTC')::date,
              ($2::timestamptz AT TIME ZONE 'UTC')::date,
              INTERVAL '1 day'
            )::date AS day
          ),
          daily AS (
            SELECT
              DATE(created_at AT TIME ZONE 'UTC') AS day,
              COUNT(*)                            AS calls,
              SUM(input_tokens)                   AS input_tokens,
              SUM(output_tokens)                  AS output_tokens
            FROM indexer_cost_log
            WHERE created_at >= $1::timestamptz
              AND created_at <  ($2::timestamptz + INTERVAL '1 day')
            GROUP BY day
          )
          SELECT
            d.day::text                       AS day,
            COALESCE(dy.calls, 0)::text       AS calls,
            COALESCE(dy.input_tokens, 0)::text  AS input_tokens,
            COALESCE(dy.output_tokens, 0)::text AS output_tokens
          FROM dates d
          LEFT JOIN daily dy ON dy.day = d.day
          ORDER BY d.day
          `,
          [fromTs, toTs],
        ),

        // ── By call_type ────────────────────────────────────────────────────
        pool.query<{
          call_type: string;
          calls: string;
          input_tokens: string;
          output_tokens: string;
        }>(
          `
          SELECT
            call_type,
            COUNT(*)::text            AS calls,
            SUM(input_tokens)::text   AS input_tokens,
            SUM(output_tokens)::text  AS output_tokens
          FROM indexer_cost_log
          WHERE created_at >= $1::timestamptz
            AND created_at <  ($2::timestamptz + INTERVAL '1 day')
          GROUP BY call_type
          ORDER BY SUM(input_tokens + output_tokens) DESC NULLS LAST
          `,
          [fromTs, toTs],
        ),

        // ── By model (and provider) ─────────────────────────────────────────
        pool.query<{
          provider: string;
          model: string;
          calls: string;
          input_tokens: string;
          output_tokens: string;
        }>(
          `
          SELECT
            provider,
            model,
            COUNT(*)::text            AS calls,
            SUM(input_tokens)::text   AS input_tokens,
            SUM(output_tokens)::text  AS output_tokens
          FROM indexer_cost_log
          WHERE created_at >= $1::timestamptz
            AND created_at <  ($2::timestamptz + INTERVAL '1 day')
          GROUP BY provider, model
          ORDER BY SUM(input_tokens + output_tokens) DESC NULLS LAST
          LIMIT 20
          `,
          [fromTs, toTs],
        ),

        // ── Top songs by spend (helps spot anomalies / runaway songs) ───────
        pool.query<{
          song_id: number;
          calls: string;
          input_tokens: string;
          output_tokens: string;
        }>(
          `
          SELECT
            song_id,
            COUNT(*)::text            AS calls,
            SUM(input_tokens)::text   AS input_tokens,
            SUM(output_tokens)::text  AS output_tokens
          FROM indexer_cost_log
          WHERE created_at >= $1::timestamptz
            AND created_at <  ($2::timestamptz + INTERVAL '1 day')
          GROUP BY song_id
          ORDER BY SUM(input_tokens + output_tokens) DESC NULLS LAST
          LIMIT 10
          `,
          [fromTs, toTs],
        ),

        // ── Overall summary ─────────────────────────────────────────────────
        pool.query<{
          total_calls: string;
          total_input_tokens: string | null;
          total_output_tokens: string | null;
          platform_calls: string;
          byok_calls: string;
        }>(
          `
          SELECT
            COUNT(*)::text                                              AS total_calls,
            SUM(input_tokens)::text                                     AS total_input_tokens,
            SUM(output_tokens)::text                                    AS total_output_tokens,
            COUNT(*) FILTER (WHERE billed_to = 'platform')::text        AS platform_calls,
            COUNT(*) FILTER (WHERE billed_to = 'byok')::text            AS byok_calls
          FROM indexer_cost_log
          WHERE created_at >= $1::timestamptz
            AND created_at <  ($2::timestamptz + INTERVAL '1 day')
          `,
          [fromTs, toTs],
        ),
      ]);

    const s = summaryResult.rows[0];
    const totalIn = parseInt(s?.total_input_tokens ?? "0", 10) || 0;
    const totalOut = parseInt(s?.total_output_tokens ?? "0", 10) || 0;

    res.json({
      windowDays: range.days,
      from: fromStr,
      to: toStr,
      clamped: range.clamped,
      summary: {
        totalCalls: parseInt(s?.total_calls ?? "0", 10) || 0,
        totalInputTokens: totalIn,
        totalOutputTokens: totalOut,
        totalTokens: totalIn + totalOut,
        platformCalls: parseInt(s?.platform_calls ?? "0", 10) || 0,
        byokCalls: parseInt(s?.byok_calls ?? "0", 10) || 0,
      },
      byDay: byDayResult.rows.map((r) => {
        const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
        const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
        return {
          date: r.day,
          calls: parseInt(r.calls ?? "0", 10) || 0,
          inputTokens: inT,
          outputTokens: outT,
          totalTokens: inT + outT,
        };
      }),
      byCallType: byCallTypeResult.rows.map((r) => {
        const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
        const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
        return {
          callType: r.call_type,
          calls: parseInt(r.calls, 10) || 0,
          inputTokens: inT,
          outputTokens: outT,
          totalTokens: inT + outT,
        };
      }),
      byModel: byModelResult.rows.map((r) => {
        const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
        const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
        return {
          provider: r.provider,
          model: r.model,
          calls: parseInt(r.calls, 10) || 0,
          inputTokens: inT,
          outputTokens: outT,
          totalTokens: inT + outT,
        };
      }),
      topSongs: topSongsResult.rows.map((r) => {
        const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
        const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
        return {
          songId: r.song_id,
          calls: parseInt(r.calls, 10) || 0,
          inputTokens: inT,
          outputTokens: outT,
          totalTokens: inT + outT,
        };
      }),
    });
  } catch (err) {
    logger.error({ err }, "admin/costs: query failed");
    res.status(500).json({ error: "Failed to query cost log" });
  }
});

export default router;
