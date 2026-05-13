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
 *     unknownModels: { model: string, calls: number }[], // models not in the pricing table, with total call count
 *     summary: {
 *       totalCalls, totalInputTokens, totalOutputTokens, totalTokens,
 *       platformCalls, byokCalls,
 *       estimatedCostUsd: number | null, // partial sum of known-model costs; null only when there are no calls at all
 *     },
 *     byDay: [{
 *       date, calls, inputTokens, outputTokens, totalTokens,
 *       estimatedCostUsd: number | null,
 *     }],
 *     byCallType: [{
 *       callType, calls, inputTokens, outputTokens, totalTokens,
 *       estimatedCostUsd: number | null,
 *     }],
 *     byModel: [{
 *       model, provider, calls, inputTokens, outputTokens, totalTokens,
 *       estimatedCostUsd: number | null,  // null only when model is not in the pricing table
 *       pricingKnown: boolean,
 *     }],
 *     topSongs: [{ songId, calls, inputTokens, outputTokens, totalTokens }],
 *   }
 *
 * Dollar costs are computed server-side using the MODEL_PRICING table in
 * src/lib/model-pricing.ts. When a model is not in the table its cost is
 * `null` and its id is listed in `unknownModels` so the UI can flag it.
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger";
import { parseDateRangeQuery, type ParsedDateRange } from "./search-analytics";
import { computeCostUsd } from "../lib/model-pricing";

const router = Router();

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Build an array of ISO date strings (YYYY-MM-DD) from from→to inclusive. */
function buildDateRange(from: Date, to: Date): string[] {
  const days: string[] = [];
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
  while (cursor <= end) {
    days.push(isoDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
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
    const [byDayModelResult, byCallTypeModelResult, byModelResult, topSongsResult, summaryResult] =
      await Promise.all([
        // ── By day × model (used to compute per-day dollar costs) ───────────
        pool.query<{
          day: string;
          provider: string;
          model: string;
          calls: string;
          input_tokens: string | null;
          output_tokens: string | null;
        }>(
          `
        SELECT
          DATE(created_at AT TIME ZONE 'UTC')::text AS day,
          provider,
          model,
          COUNT(*)::text           AS calls,
          SUM(input_tokens)::text  AS input_tokens,
          SUM(output_tokens)::text AS output_tokens
        FROM indexer_cost_log
        WHERE created_at >= $1::timestamptz
          AND created_at <  ($2::timestamptz + INTERVAL '1 day')
        GROUP BY day, provider, model
        ORDER BY day
        `,
          [fromTs, toTs],
        ),

        // ── By call_type × model (used to compute per-callType dollar costs) ─
        pool.query<{
          call_type: string;
          provider: string;
          model: string;
          calls: string;
          input_tokens: string | null;
          output_tokens: string | null;
        }>(
          `
        SELECT
          call_type,
          provider,
          model,
          COUNT(*)::text           AS calls,
          SUM(input_tokens)::text  AS input_tokens,
          SUM(output_tokens)::text AS output_tokens
        FROM indexer_cost_log
        WHERE created_at >= $1::timestamptz
          AND created_at <  ($2::timestamptz + INTERVAL '1 day')
        GROUP BY call_type, provider, model
        ORDER BY SUM(input_tokens + output_tokens) DESC NULLS LAST
        `,
          [fromTs, toTs],
        ),

        // ── By model (and provider) ─────────────────────────────────────────
        pool.query<{
          provider: string;
          model: string;
          calls: string;
          input_tokens: string | null;
          output_tokens: string | null;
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
          input_tokens: string | null;
          output_tokens: string | null;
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

    // ── Collect unknown models ─────────────────────────────────────────────
    // Any model that appears in the log but is not in the pricing table.
    const unknownModels = new Set<string>();
    // Track total AI call count per unknown model (summed from byDayModelResult
    // which has no LIMIT, so every model is represented regardless of rank).
    const unknownModelCalls = new Map<string, number>();

    // ── Build byModel ──────────────────────────────────────────────────────
    const byModel = byModelResult.rows.map((r) => {
      const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
      const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
      const costUsd = computeCostUsd(r.model, inT, outT);
      if (costUsd === null) unknownModels.add(r.model);
      return {
        provider: r.provider,
        model: r.model,
        calls: parseInt(r.calls, 10) || 0,
        inputTokens: inT,
        outputTokens: outT,
        totalTokens: inT + outT,
        estimatedCostUsd: costUsd,
        pricingKnown: costUsd !== null,
      };
    });

    // ── Build byDay (zero-filled) ──────────────────────────────────────────
    // Group the day×model rows by day and sum token counts + costs.
    interface DayAccum {
      calls: number;
      inputTokens: number;
      outputTokens: number;
      costUsd: number | null; // null if any model in this day is unknown
    }
    const dayMap = new Map<string, DayAccum>();

    for (const r of byDayModelResult.rows) {
      const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
      const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
      const rowCost = computeCostUsd(r.model, inT, outT);
      if (rowCost === null) {
        unknownModels.add(r.model);
        unknownModelCalls.set(
          r.model,
          (unknownModelCalls.get(r.model) ?? 0) + (parseInt(r.calls, 10) || 0),
        );
      }

      const existing = dayMap.get(r.day);
      if (existing) {
        existing.calls += parseInt(r.calls, 10) || 0;
        existing.inputTokens += inT;
        existing.outputTokens += outT;
        existing.costUsd =
          existing.costUsd === null || rowCost === null ? null : existing.costUsd + rowCost;
      } else {
        dayMap.set(r.day, {
          calls: parseInt(r.calls, 10) || 0,
          inputTokens: inT,
          outputTokens: outT,
          costUsd: rowCost,
        });
      }
    }

    const allDays = buildDateRange(range.from, range.to);
    const byDay = allDays.map((date) => {
      const acc = dayMap.get(date);
      if (!acc) {
        return {
          date,
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
        };
      }
      return {
        date,
        calls: acc.calls,
        inputTokens: acc.inputTokens,
        outputTokens: acc.outputTokens,
        totalTokens: acc.inputTokens + acc.outputTokens,
        estimatedCostUsd: acc.costUsd,
      };
    });

    // ── Build byCallType ───────────────────────────────────────────────────
    interface CallTypeAccum {
      calls: number;
      inputTokens: number;
      outputTokens: number;
      costUsd: number | null;
    }
    const callTypeMap = new Map<string, CallTypeAccum>();

    for (const r of byCallTypeModelResult.rows) {
      const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
      const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
      const rowCost = computeCostUsd(r.model, inT, outT);
      if (rowCost === null) unknownModels.add(r.model);

      const existing = callTypeMap.get(r.call_type);
      if (existing) {
        existing.calls += parseInt(r.calls, 10) || 0;
        existing.inputTokens += inT;
        existing.outputTokens += outT;
        existing.costUsd =
          existing.costUsd === null || rowCost === null ? null : existing.costUsd + rowCost;
      } else {
        callTypeMap.set(r.call_type, {
          calls: parseInt(r.calls, 10) || 0,
          inputTokens: inT,
          outputTokens: outT,
          costUsd: rowCost,
        });
      }
    }

    // Order by total tokens descending (mirrors original SQL ordering).
    const byCallType = [...callTypeMap.entries()]
      .sort(([, a], [, b]) => b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens))
      .map(([callType, acc]) => ({
        callType,
        calls: acc.calls,
        inputTokens: acc.inputTokens,
        outputTokens: acc.outputTokens,
        totalTokens: acc.inputTokens + acc.outputTokens,
        estimatedCostUsd: acc.costUsd,
      }));

    // ── Build summary ──────────────────────────────────────────────────────
    const s = summaryResult.rows[0];
    const totalIn = parseInt(s?.total_input_tokens ?? "0", 10) || 0;
    const totalOut = parseInt(s?.total_output_tokens ?? "0", 10) || 0;

    // Compute total cost by aggregating ALL (model, tokens) combinations from
    // byDayModelResult — which has no LIMIT — rather than the display-limited
    // byModel query (LIMIT 20). This ensures the summary is never undercounted
    // when more than 20 distinct models appear in the window.
    const summaryModelMap = new Map<string, { inT: number; outT: number }>();
    for (const r of byDayModelResult.rows) {
      const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
      const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
      const existing = summaryModelMap.get(r.model);
      if (existing) {
        existing.inT += inT;
        existing.outT += outT;
      } else {
        summaryModelMap.set(r.model, { inT, outT });
      }
    }

    // Sum costs for all models with known pricing. Unknown models are listed
    // in `unknownModels` so the UI can display a "(partial)" label — we no
    // longer return null for the whole total when only some models are unknown.
    let totalCostUsd: number = 0;
    for (const [model, { inT, outT }] of summaryModelMap) {
      const cost = computeCostUsd(model, inT, outT);
      if (cost !== null) totalCostUsd += cost;
    }

    res.json({
      windowDays: range.days,
      from: fromStr,
      to: toStr,
      clamped: range.clamped,
      unknownModels: [...unknownModels]
        .sort()
        .map((model) => ({ model, calls: unknownModelCalls.get(model) ?? 0 })),
      summary: {
        totalCalls: parseInt(s?.total_calls ?? "0", 10) || 0,
        totalInputTokens: totalIn,
        totalOutputTokens: totalOut,
        totalTokens: totalIn + totalOut,
        platformCalls: parseInt(s?.platform_calls ?? "0", 10) || 0,
        byokCalls: parseInt(s?.byok_calls ?? "0", 10) || 0,
        estimatedCostUsd: totalCostUsd,
      },
      byDay,
      byCallType,
      byModel,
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
