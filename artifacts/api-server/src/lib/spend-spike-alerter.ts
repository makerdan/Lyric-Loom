/**
 * Daily AI spend spike alerter.
 *
 * Background
 * ----------
 * Every LLM and embedding call records a row in `indexer_cost_log`.  This
 * scheduler runs once per day, compares yesterday's total token usage against
 * a rolling 14-day baseline, and fires an alert (email + log warning) when
 * the ratio exceeds a configurable multiplier.
 *
 * Cadence
 * -------
 * First run 5 minutes after the server starts (DB migrations finished, pool
 * warmed), then once every 24 hours.
 *
 * Configuration (env vars)
 * -------------------------
 * SPEND_SPIKE_MULTIPLIER        — float, default 2.0.  Alert fires when
 *                                 yesterday's tokens > baseline * multiplier.
 * SPEND_SPIKE_ALERT_RECIPIENT   — email address for the alert.  Falls back to
 *                                 a log-only warning when not set.
 *
 * Error policy
 * ------------
 * Any error is caught and logged.  It never crashes the server or prevents the
 * next scheduled run from firing.
 */

import { pool } from "@workspace/db";
import { sendEmail } from "./email";
import { logger } from "./logger";

export const SPIKE_BOOT_DELAY_MS = 5 * 60 * 1_000; // 5 min after startup
export const SPIKE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1_000; // 24 hours
export const BASELINE_DAYS = 14;
export const DEFAULT_SPIKE_MULTIPLIER = 2.0;

// ── Types ──────────────────────────────────────────────────────────────────

export interface TopSong {
  songId: number;
  totalTokens: number;
}

export interface TopModel {
  model: string;
  totalTokens: number;
}

export interface SpikeSummary {
  date: string;
  yesterdayTokens: number;
  baselineTokens: number;
  multiplier: number;
  ratio: number;
  topSongs: TopSong[];
  topModels: TopModel[];
}

export interface SpikeCheckResult {
  /** ISO date string for yesterday (UTC). */
  date: string;
  yesterdayTokens: number;
  baselineTokens: number;
  /** Configured multiplier. */
  multiplier: number;
  /** Actual ratio: yesterdayTokens / baselineTokens (or 0 when baseline is 0). */
  ratio: number;
  /** true when the ratio exceeded the multiplier. */
  spikeDetected: boolean;
  topSongs: TopSong[];
  topModels: TopModel[];
}

// ── Helpers ────────────────────────────────────────────────────────────────

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function getMultiplier(): number {
  const raw = process.env["SPEND_SPIKE_MULTIPLIER"];
  if (!raw) return DEFAULT_SPIKE_MULTIPLIER;
  const parsed = parseFloat(raw);
  return isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SPIKE_MULTIPLIER;
}

function getAlertRecipient(): string | null {
  return process.env["SPEND_SPIKE_ALERT_RECIPIENT"] ?? null;
}

// ── Core check ─────────────────────────────────────────────────────────────

/**
 * Query the DB and compute whether yesterday's spend spiked above the
 * rolling baseline.  Returns a structured result so tests can verify the
 * logic without also testing email delivery.
 *
 * The `queryFn` parameter lets tests inject a fake DB query without mocking
 * the real connection pool.
 */
export async function checkSpendSpike(
  queryFn: typeof pool.query = pool.query.bind(pool),
): Promise<SpikeCheckResult> {
  const now = new Date();
  // "Yesterday" in UTC.
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayStr = isoDate(yesterday);

  // Baseline window: the BASELINE_DAYS days before yesterday (exclusive of yesterday).
  const baselineEnd = new Date(yesterday);
  baselineEnd.setUTCDate(baselineEnd.getUTCDate() - 1);
  const baselineStart = new Date(baselineEnd);
  baselineStart.setUTCDate(baselineStart.getUTCDate() - (BASELINE_DAYS - 1));

  const [yesterdayResult, baselineResult, topSongsResult, topModelsResult] = await Promise.all([
    // Yesterday's total tokens (by model so we can compute cost too).
    queryFn<{ model: string; input_tokens: string | null; output_tokens: string | null }>(
      `
      SELECT
        model,
        SUM(input_tokens)::text  AS input_tokens,
        SUM(output_tokens)::text AS output_tokens
      FROM indexer_cost_log
      WHERE created_at >= $1::timestamptz
        AND created_at <  ($1::timestamptz + INTERVAL '1 day')
      GROUP BY model
      `,
      [`${yesterdayStr}T00:00:00Z`],
    ),

    // Baseline: daily total tokens per day in the window (we'll average them).
    queryFn<{ day: string; day_tokens: string }>(
      `
      SELECT
        DATE(created_at AT TIME ZONE 'UTC')::text AS day,
        SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0))::text AS day_tokens
      FROM indexer_cost_log
      WHERE created_at >= $1::timestamptz
        AND created_at <  ($2::timestamptz + INTERVAL '1 day')
      GROUP BY day
      `,
      [`${isoDate(baselineStart)}T00:00:00Z`, `${isoDate(baselineEnd)}T00:00:00Z`],
    ),

    // Top 5 songs by token usage yesterday.
    queryFn<{ song_id: number; total_tokens: string }>(
      `
      SELECT
        song_id,
        SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0))::text AS total_tokens
      FROM indexer_cost_log
      WHERE created_at >= $1::timestamptz
        AND created_at <  ($1::timestamptz + INTERVAL '1 day')
      GROUP BY song_id
      ORDER BY SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0)) DESC
      LIMIT 5
      `,
      [`${yesterdayStr}T00:00:00Z`],
    ),

    // Top 5 models by token usage yesterday.
    queryFn<{ model: string; total_tokens: string }>(
      `
      SELECT
        model,
        SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0))::text AS total_tokens
      FROM indexer_cost_log
      WHERE created_at >= $1::timestamptz
        AND created_at <  ($1::timestamptz + INTERVAL '1 day')
      GROUP BY model
      ORDER BY SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0)) DESC
      LIMIT 5
      `,
      [`${yesterdayStr}T00:00:00Z`],
    ),
  ]);

  // Sum yesterday's tokens.
  let yesterdayTokens = 0;
  for (const r of yesterdayResult.rows) {
    yesterdayTokens +=
      (parseInt(r.input_tokens ?? "0", 10) || 0) + (parseInt(r.output_tokens ?? "0", 10) || 0);
  }

  // Compute baseline average (total tokens / BASELINE_DAYS, zero-filling missing days).
  let baselineSum = 0;
  for (const r of baselineResult.rows) {
    baselineSum += parseInt(r.day_tokens, 10) || 0;
  }
  const baselineTokens = baselineSum / BASELINE_DAYS;

  const multiplier = getMultiplier();
  const ratio = baselineTokens > 0 ? yesterdayTokens / baselineTokens : 0;
  const spikeDetected = baselineTokens > 0 && ratio > multiplier;

  const topSongs: TopSong[] = topSongsResult.rows.map((r) => ({
    songId: typeof r.song_id === "number" ? r.song_id : parseInt(String(r.song_id), 10),
    totalTokens: parseInt(r.total_tokens, 10) || 0,
  }));

  const topModels: TopModel[] = topModelsResult.rows.map((r) => ({
    model: r.model,
    totalTokens: parseInt(r.total_tokens, 10) || 0,
  }));

  return {
    date: yesterdayStr,
    yesterdayTokens,
    baselineTokens,
    multiplier,
    ratio,
    spikeDetected,
    topSongs,
    topModels,
  };
}

// ── Alert delivery ─────────────────────────────────────────────────────────

function buildAlertText(result: SpikeCheckResult): string {
  const songsText =
    result.topSongs.length > 0
      ? result.topSongs
          .map((s) => `  song ${s.songId}: ${s.totalTokens.toLocaleString()} tokens`)
          .join("\n")
      : "  (none)";

  const modelsText =
    result.topModels.length > 0
      ? result.topModels
          .map((m) => `  ${m.model}: ${m.totalTokens.toLocaleString()} tokens`)
          .join("\n")
      : "  (none)";

  return (
    `AI Spend Spike Detected — ${result.date}\n\n` +
    `Yesterday's token usage was ${result.ratio.toFixed(1)}x the ${BASELINE_DAYS}-day rolling average, ` +
    `exceeding the configured threshold of ${result.multiplier}x.\n\n` +
    `  Yesterday : ${result.yesterdayTokens.toLocaleString()} tokens\n` +
    `  Baseline  : ${Math.round(result.baselineTokens).toLocaleString()} tokens/day (avg)\n\n` +
    `Top songs by token usage:\n${songsText}\n\n` +
    `Top models by token usage:\n${modelsText}\n\n` +
    `Review the admin cost dashboard for a full breakdown.\n\n` +
    `— Lyric Loom`
  );
}

function buildAlertHtml(result: SpikeCheckResult): string {
  const songsHtml =
    result.topSongs.length > 0
      ? result.topSongs
          .map(
            (s) => `<tr><td>Song ${s.songId}</td><td>${s.totalTokens.toLocaleString()}</td></tr>`,
          )
          .join("")
      : `<tr><td colspan="2">(none)</td></tr>`;

  const modelsHtml =
    result.topModels.length > 0
      ? result.topModels
          .map((m) => `<tr><td>${m.model}</td><td>${m.totalTokens.toLocaleString()}</td></tr>`)
          .join("")
      : `<tr><td colspan="2">(none)</td></tr>`;

  return (
    `<h2>AI Spend Spike Detected — ${result.date}</h2>` +
    `<p>Yesterday's token usage was <strong>${result.ratio.toFixed(1)}x</strong> the ${BASELINE_DAYS}-day rolling average, ` +
    `exceeding the configured threshold of ${result.multiplier}x.</p>` +
    `<table>` +
    `<tr><th>Yesterday</th><td>${result.yesterdayTokens.toLocaleString()} tokens</td></tr>` +
    `<tr><th>Baseline (avg/day)</th><td>${Math.round(result.baselineTokens).toLocaleString()} tokens</td></tr>` +
    `</table>` +
    `<h3>Top songs by token usage</h3>` +
    `<table><tr><th>Song</th><th>Tokens</th></tr>${songsHtml}</table>` +
    `<h3>Top models by token usage</h3>` +
    `<table><tr><th>Model</th><th>Tokens</th></tr>${modelsHtml}</table>` +
    `<p>Review the admin cost dashboard for a full breakdown.</p>` +
    `<p>— Lyric Loom</p>`
  );
}

// ── Single pass (exported for tests and direct invocation) ─────────────────

/**
 * Run one spend-spike check.  Logs the outcome and, when a spike is detected,
 * fires an email alert (if configured) or falls back to a log-only warning.
 *
 * The optional `queryFn` lets tests inject a fake DB query.
 */
export async function runSpendSpikeCheckOnce(
  queryFn: typeof pool.query = pool.query.bind(pool),
): Promise<SpikeCheckResult> {
  const result = await checkSpendSpike(queryFn);

  if (!result.spikeDetected) {
    logger.info(
      {
        date: result.date,
        yesterdayTokens: result.yesterdayTokens,
        baselineTokens: Math.round(result.baselineTokens),
        ratio: parseFloat(result.ratio.toFixed(2)),
        multiplier: result.multiplier,
      },
      "spend-spike-check: no spike detected",
    );
    return result;
  }

  // Spike detected — always emit a structured warning so it shows in logs/monitoring.
  logger.warn(
    {
      date: result.date,
      yesterdayTokens: result.yesterdayTokens,
      baselineTokens: Math.round(result.baselineTokens),
      ratio: parseFloat(result.ratio.toFixed(2)),
      multiplier: result.multiplier,
      topSongs: result.topSongs,
      topModels: result.topModels,
    },
    `spend-spike-check: SPIKE detected — ${result.ratio.toFixed(1)}x baseline on ${result.date}`,
  );

  const recipient = getAlertRecipient();
  if (!recipient) {
    logger.warn(
      {},
      "spend-spike-check: SPEND_SPIKE_ALERT_RECIPIENT not set — alert logged only, no email sent",
    );
    return result;
  }

  const emailResult = await sendEmail({
    to: recipient,
    subject: `[Alert] AI spend spike detected on ${result.date} (${result.ratio.toFixed(1)}x baseline)`,
    text: buildAlertText(result),
    html: buildAlertHtml(result),
  });

  if (emailResult.ok) {
    logger.info({ to: recipient, date: result.date }, "spend-spike-check: alert email sent");
  } else if (!emailResult.skipped) {
    logger.warn(
      { error: emailResult.error, to: recipient },
      "spend-spike-check: alert email failed to deliver",
    );
  }

  return result;
}

// ── Scheduler ──────────────────────────────────────────────────────────────

function scheduleCheck(delayMs: number, queryFn: typeof pool.query): void {
  setTimeout(() => {
    runSpendSpikeCheckOnce(queryFn)
      .catch((err: unknown) => {
        logger.error({ err }, "spend-spike-check: unexpected error — skipping this pass");
      })
      .finally(() => {
        scheduleCheck(SPIKE_CHECK_INTERVAL_MS, queryFn);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first check 5 minutes after boot, then repeats every 24 hours.
 *
 * The optional `queryFn` parameter lets tests inject a fake implementation
 * without touching the real database.
 */
export function startSpendSpikeAlerter(queryFn: typeof pool.query = pool.query.bind(pool)): void {
  logger.info(
    { nextRunIn: "5m", interval: "24h", baselineDays: BASELINE_DAYS },
    "spend-spike-check: scheduler registered",
  );
  scheduleCheck(SPIKE_BOOT_DELAY_MS, queryFn);
}
