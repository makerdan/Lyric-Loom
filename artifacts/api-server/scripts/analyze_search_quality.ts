/* eslint-disable no-console */
/**
 * Stage-9 Search Quality Analysis Script
 *
 * Computes search quality metrics from search_event and search_event_click telemetry.
 *
 * IMPORTANT: Do not run until at least 14 days of Stage-6 search traffic has
 * accumulated.  The script enforces this gate and exits with a non-zero code if
 * the condition is not satisfied.
 *
 * Usage:
 *   DATABASE_URL=<url> npx tsx artifacts/api-server/scripts/analyze_search_quality.ts
 *
 * Environment variables:
 *   DATABASE_URL   — required, Postgres connection string
 *   SKIP_DATE_GATE — set to "1" to bypass the two-week minimum gate (testing only)
 *   LOOKBACK_DAYS  — days of history to include in the analysis window (default: 90)
 *
 * Metrics produced:
 *   1. MRR (Mean Reciprocal Rank) per query_mode
 *   2. Zero-click search rate per query_mode
 *   3. Click share: starred vs. unstarred results by rank band
 *   4. Latency distribution (p50/p95/p99) per unique layers_hit combination
 *   5. Reformulation rate (same user, different query within 60 seconds)
 */

import pg from "pg";

// ── Configuration ──────────────────────────────────────────────────────────

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("ERROR: DATABASE_URL is not set");
  process.exit(1);
}

const SKIP_DATE_GATE = process.env.SKIP_DATE_GATE === "1";
const _lookbackRaw = parseInt(process.env.LOOKBACK_DAYS ?? "", 10);
const LOOKBACK_DAYS = Number.isFinite(_lookbackRaw) && _lookbackRaw > 0 ? _lookbackRaw : 90;
const MIN_DATA_DAYS = 14;

// ── Database connection ────────────────────────────────────────────────────

const client = new pg.Client({ connectionString: DATABASE_URL });

// ── Row types ──────────────────────────────────────────────────────────────

interface DataRangeRow {
  oldest_event: Date | null;
  newest_event: Date | null;
  total_events: string;
}

interface MrrRow {
  query_mode: string;
  total_searches: string;
  searches_with_click: string;
  mrr: string | null;
}

interface ZeroClickRow {
  query_mode: string;
  total_searches: string;
  zero_click_searches: string;
  zero_click_pct: string | null;
}

interface StarredRow {
  star_status: string;
  top3_clicks: string;
  mid_clicks: string;
  deep_clicks: string;
  total_clicks: string;
  top3_share_pct: string | null;
}

interface LatencyRow {
  layers: string;
  search_count: string;
  avg_ms: string;
  p50_ms: string;
  p95_ms: string;
  p99_ms: string;
}

interface ReformulationRow {
  total_searches: string;
  reformulation_count: string;
  reformulation_pct: string | null;
}

// ── Formatting helpers ─────────────────────────────────────────────────────

const COL_WIDTH = 80;

function hr(char = "─"): string {
  return char.repeat(COL_WIDTH);
}

function section(title: string): void {
  console.log("\n" + hr("═"));
  console.log(`  ${title}`);
  console.log(hr("═"));
}

function pad(s: string | number, width: number, alignRight = false): string {
  const str = String(s ?? "");
  return alignRight ? str.padStart(width) : str.padEnd(width);
}

function fmt(val: string | null | undefined, decimals = 4): string {
  if (val == null || val === "") return "  N/A";
  const n = parseFloat(val);
  return isNaN(n) ? "  N/A" : n.toFixed(decimals);
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  await client.connect();

  try {
    // ── Data range check ───────────────────────────────────────────────────
    const rangeRes = await client.query<DataRangeRow>(`
      SELECT
        MIN(created_at) AS oldest_event,
        MAX(created_at) AS newest_event,
        COUNT(*)        AS total_events
      FROM search_event
      WHERE created_at >= NOW() - INTERVAL '${LOOKBACK_DAYS} days'
    `);

    const range = rangeRes.rows[0];
    const totalEvents = parseInt(range?.total_events ?? "0", 10);

    console.log(hr("═"));
    console.log("  Stage-9 Search Quality Analysis");
    console.log(`  Lookback window : ${LOOKBACK_DAYS} days`);
    console.log(`  Run at          : ${new Date().toISOString()}`);
    console.log(hr("─"));

    if (totalEvents === 0 || !range?.oldest_event) {
      if (!SKIP_DATE_GATE) {
        console.error("\nGATE FAILED: no search_event rows found in the lookback window.");
        console.error(`Minimum required data span: ${MIN_DATA_DAYS} days.`);
        console.error("Re-run after at least two weeks of Stage-6 traffic has accumulated.");
        console.error("To bypass (testing only): SKIP_DATE_GATE=1");
        process.exit(1);
      }
      console.log("  No data found — running in gate-bypass mode (SKIP_DATE_GATE=1).");
    } else {
      const oldest = new Date(range.oldest_event);
      const newest = new Date(range.newest_event!);
      const dataSpanDays = (newest.getTime() - oldest.getTime()) / 86_400_000;

      console.log(
        `  Data range      : ${oldest.toISOString().slice(0, 10)} → ${newest.toISOString().slice(0, 10)}`,
      );
      console.log(`  Data span       : ${dataSpanDays.toFixed(1)} days`);
      console.log(`  Total events    : ${totalEvents.toLocaleString()}`);

      if (!SKIP_DATE_GATE && dataSpanDays < MIN_DATA_DAYS) {
        console.error(
          `\nGATE FAILED: only ${dataSpanDays.toFixed(1)} days of data — minimum is ${MIN_DATA_DAYS} days.`,
        );
        console.error("Re-run after two weeks of Stage-6 traffic has accumulated.");
        console.error("To bypass (testing only): SKIP_DATE_GATE=1");
        process.exit(1);
      }
    }

    // ── 1. MRR per query_mode ──────────────────────────────────────────────
    section("1. Mean Reciprocal Rank (MRR) per query_mode");
    console.log("   MRR = avg( 1 / rank_of_first_open_click ) across ALL searches.");
    console.log("   Searches with no click contribute 0 to the average.");
    console.log("   Range 0–1; higher is better. Target: MRR ≥ 0.30 per mode.\n");

    const mrrRes = await client.query<MrrRow>(`
      WITH first_click AS (
        SELECT
          e.id            AS event_id,
          e.query_mode,
          MIN(c.position) AS first_pos
        FROM search_event       e
        JOIN search_event_click c ON c.search_event_id = e.id
        WHERE c.action     = 'open'
          AND c.position   IS NOT NULL
          AND e.created_at >= NOW() - INTERVAL '${LOOKBACK_DAYS} days'
        GROUP BY e.id, e.query_mode
      ),
      base AS (
        SELECT id, query_mode
        FROM   search_event
        WHERE  created_at >= NOW() - INTERVAL '${LOOKBACK_DAYS} days'
      )
      SELECT
        b.query_mode,
        COUNT(*)                                                              AS total_searches,
        COUNT(fc.event_id)                                                    AS searches_with_click,
        AVG(
          CASE WHEN fc.first_pos IS NOT NULL THEN 1.0 / (fc.first_pos + 1)
               ELSE 0
          END
        )::numeric(8, 4)                                                      AS mrr
      FROM base b
      LEFT JOIN first_click fc ON fc.event_id = b.id
      GROUP BY b.query_mode
      ORDER BY b.query_mode
    `);

    console.log(
      pad("query_mode", 22) +
        pad("total", 10, true) +
        pad("w/click", 10, true) +
        pad("click%", 10, true) +
        pad("MRR", 10, true),
    );
    console.log(hr("-"));
    for (const r of mrrRes.rows) {
      const total = parseInt(r.total_searches, 10);
      const withClick = parseInt(r.searches_with_click, 10);
      const clickPct = total > 0 ? ((withClick / total) * 100).toFixed(1) + "%" : "—";
      console.log(
        pad(r.query_mode, 22) +
          pad(r.total_searches, 10, true) +
          pad(r.searches_with_click, 10, true) +
          pad(clickPct, 10, true) +
          pad(fmt(r.mrr, 4), 10, true),
      );
    }
    if (mrrRes.rows.length === 0) console.log("  (no data)");

    // ── 2. Zero-click rate per query_mode ─────────────────────────────────
    section("2. Zero-click Search Rate per query_mode");
    console.log("   Percentage of searches that produced zero 'open' clicks.");
    console.log("   High zero-click rate signals irrelevant results or user abandonment.\n");

    const zeroClickRes = await client.query<ZeroClickRow>(`
      SELECT
        e.query_mode,
        COUNT(*)                                                AS total_searches,
        COUNT(*) FILTER (WHERE opened.event_id IS NULL)         AS zero_click_searches,
        ROUND(
          100.0 * COUNT(*) FILTER (WHERE opened.event_id IS NULL)
          / NULLIF(COUNT(*), 0),
          1
        )                                                       AS zero_click_pct
      FROM search_event e
      LEFT JOIN (
        SELECT DISTINCT search_event_id AS event_id
        FROM   search_event_click
        WHERE  action = 'open'
      ) opened ON opened.event_id = e.id
      WHERE e.created_at >= NOW() - INTERVAL '${LOOKBACK_DAYS} days'
      GROUP BY e.query_mode
      ORDER BY e.query_mode
    `);

    console.log(
      pad("query_mode", 22) +
        pad("total", 10, true) +
        pad("zero_click", 12, true) +
        pad("zero_click%", 13, true),
    );
    console.log(hr("-"));
    for (const r of zeroClickRes.rows) {
      console.log(
        pad(r.query_mode, 22) +
          pad(r.total_searches, 10, true) +
          pad(r.zero_click_searches, 12, true) +
          pad((r.zero_click_pct ?? "N/A") + "%", 13, true),
      );
    }
    if (zeroClickRes.rows.length === 0) console.log("  (no data)");

    // ── 3. Click share: starred vs. unstarred by rank band ────────────────
    section("3. Click Share — Starred vs. Unstarred Results (by Rank Band)");
    console.log("   Rank bands: top-3 (positions 0–2)  |  mid (3–9)  |  deep (10+)");
    console.log("   If the +0.10 star bonus is working, starred songs dominate top-3 clicks.\n");

    const starredRes = await client.query<StarredRow>(`
      SELECT
        CASE WHEN ss.is_starred THEN 'starred' ELSE 'unstarred' END        AS star_status,
        COUNT(*) FILTER (WHERE c.position BETWEEN 0 AND  2)                AS top3_clicks,
        COUNT(*) FILTER (WHERE c.position BETWEEN 3 AND  9)                AS mid_clicks,
        COUNT(*) FILTER (WHERE c.position >= 10)                           AS deep_clicks,
        COUNT(*)                                                            AS total_clicks,
        ROUND(
          100.0 * COUNT(*) FILTER (WHERE c.position BETWEEN 0 AND 2)
          / NULLIF(COUNT(*), 0),
          1
        )                                                                   AS top3_share_pct
      FROM search_event_click c
      JOIN search_event   e  ON e.id  = c.search_event_id
      JOIN saved_songs    ss ON ss.id = c.song_id
      WHERE c.action     = 'open'
        AND c.position   IS NOT NULL
        AND e.created_at >= NOW() - INTERVAL '${LOOKBACK_DAYS} days'
      GROUP BY ss.is_starred
      ORDER BY ss.is_starred DESC
    `);

    console.log(
      pad("status", 14) +
        pad("top3", 10, true) +
        pad("mid", 10, true) +
        pad("deep", 10, true) +
        pad("total", 10, true) +
        pad("top3%", 10, true),
    );
    console.log(hr("-"));
    for (const r of starredRes.rows) {
      console.log(
        pad(r.star_status, 14) +
          pad(r.top3_clicks, 10, true) +
          pad(r.mid_clicks, 10, true) +
          pad(r.deep_clicks, 10, true) +
          pad(r.total_clicks, 10, true) +
          pad((r.top3_share_pct ?? "N/A") + "%", 10, true),
      );
    }
    if (starredRes.rows.length === 0) console.log("  (no data)");

    // ── 4. Latency distribution per layers_hit combination ────────────────
    section("4. Search Latency (ms) by Layer Combination");
    console.log("   p50 / p95 / p99 latency for each unique combination of layers_hit.");
    console.log("   p99 > 2000 ms warrants investigation.  Sorted by search volume.\n");

    const latencyRes = await client.query<LatencyRow>(`
      SELECT
        array_to_string(layers_hit, '+')                                    AS layers,
        COUNT(*)                                                            AS search_count,
        ROUND(AVG(latency_ms))                                             AS avg_ms,
        PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p50_ms,
        PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p95_ms,
        PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY latency_ms)::integer  AS p99_ms
      FROM search_event
      WHERE created_at >= NOW() - INTERVAL '${LOOKBACK_DAYS} days'
      GROUP BY layers_hit
      ORDER BY search_count DESC
    `);

    console.log(
      pad("layers", 34) +
        pad("count", 10, true) +
        pad("avg_ms", 10, true) +
        pad("p50_ms", 10, true) +
        pad("p95_ms", 10, true) +
        pad("p99_ms", 10, true),
    );
    console.log(hr("-"));
    for (const r of latencyRes.rows) {
      const layersLabel = (r.layers || "(empty)").slice(0, 33);
      const flag = parseInt(r.p99_ms, 10) > 2000 ? " ⚠" : "";
      console.log(
        pad(layersLabel, 34) +
          pad(r.search_count, 10, true) +
          pad(r.avg_ms, 10, true) +
          pad(r.p50_ms, 10, true) +
          pad(r.p95_ms, 10, true) +
          pad(r.p99_ms + flag, 10, true),
      );
    }
    if (latencyRes.rows.length === 0) console.log("  (no data)");

    // ── 5. Reformulation rate ──────────────────────────────────────────────
    section("5. Reformulation Rate");
    console.log("   A reformulation = the same user issues a DIFFERENT query within 60 s.");
    console.log("   Strong signal of first-query failure.  Target: reformulation rate < 15%.\n");

    const reformRes = await client.query<ReformulationRow>(`
      WITH ordered AS (
        SELECT
          user_id,
          normalized_query,
          created_at,
          LAG(created_at)       OVER (PARTITION BY user_id ORDER BY created_at) AS prev_at,
          LAG(normalized_query) OVER (PARTITION BY user_id ORDER BY created_at) AS prev_query
        FROM search_event
        WHERE created_at >= NOW() - INTERVAL '${LOOKBACK_DAYS} days'
      )
      SELECT
        COUNT(*)                                                  AS total_searches,
        COUNT(*) FILTER (
          WHERE prev_at IS NOT NULL
            AND EXTRACT(EPOCH FROM (created_at - prev_at)) < 60
            AND normalized_query IS DISTINCT FROM prev_query
        )                                                         AS reformulation_count,
        ROUND(
          100.0
          * COUNT(*) FILTER (
              WHERE prev_at IS NOT NULL
                AND EXTRACT(EPOCH FROM (created_at - prev_at)) < 60
                AND normalized_query IS DISTINCT FROM prev_query
            )
          / NULLIF(COUNT(*), 0),
          1
        )                                                         AS reformulation_pct
      FROM ordered
    `);

    const ref = reformRes.rows[0];
    if (ref) {
      console.log(`  Total searches      : ${parseInt(ref.total_searches, 10).toLocaleString()}`);
      console.log(
        `  Reformulations      : ${parseInt(ref.reformulation_count, 10).toLocaleString()}`,
      );
      console.log(`  Reformulation rate  : ${ref.reformulation_pct ?? "N/A"}%`);
    } else {
      console.log("  (no data)");
    }

    // ── Calibration guidance ───────────────────────────────────────────────
    section("Calibration Guidance");
    console.log("  Weight adjustment checklist (merge.ts):");
    console.log("");
    console.log("  MRR < 0.30 on 'search' mode:");
    console.log("    → Investigate zero-click queries; consider raising fts weight.");
    console.log("");
    console.log("  MRR < 0.25 on 'more_like_this' mode:");
    console.log("    → Vector layer likely under-weighted; consider raising vector weight.");
    console.log("");
    console.log("  Starred results do NOT dominate top-3 clicks:");
    console.log("    → Star bonus (+0.10) may be too weak; consider 0.15–0.20.");
    console.log("");
    console.log("  Any layer combination with p99 > 2000 ms:");
    console.log("    → Profile that layer; add query timeout or partial-result fallback.");
    console.log("");
    console.log("  Reformulation rate > 20%:");
    console.log("    → Strong signal of relevance failure; re-examine query normalisation");
    console.log("      and the score threshold (currently 0.05 in merge.ts).");
    console.log("");
    console.log("  For each proposed weight change:");
    console.log("    1. Set ab_bucket='treatment_v1' in logSearchEvent() for the experiment.");
    console.log("    2. Deploy to a subset of traffic for ≥ 7 days.");
    console.log("    3. Re-run this script filtered to each ab_bucket.");
    console.log("    4. Merge only if treatment MRR > control MRR.");
    console.log("    5. Document raw numbers + rationale in STAGE_9_REPORT.md.");

    console.log("\n" + hr("═"));
    console.log("  Analysis complete.");
    console.log(hr("═") + "\n");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
