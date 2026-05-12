/**
 * Spend-spike alerter.
 *
 * Detects when today's estimated AI spend is unexpectedly high compared to
 * the rolling average of the previous N days. Sends an alert email when the
 * spike threshold is crossed.
 *
 * Settings (SPEND_SPIKE_MULTIPLIER, SPEND_SPIKE_ALERT_RECIPIENT) default to
 * the corresponding environment variables but can be overridden at runtime
 * via the admin dashboard, which persists values in the `admin_config` DB
 * table. DB values always take precedence over env vars.
 *
 * Call `initSpikeSatings()` once at startup to ensure the table exists and
 * warm the in-memory cache.
 */

import { pool } from "@workspace/db";
import { logger } from "./logger";
import { computeCostUsd } from "./model-pricing";
import { sendEmail } from "./email";

// ── Constants ────────────────────────────────────────────────────────────────

/** Number of trailing days used to compute the rolling average. */
const ROLLING_DAYS = 7;

/** Minimum average spend (USD) below which we skip the spike check entirely.
 *  Avoids false positives when baseline spend is near zero. */
const MIN_BASELINE_USD = 0.1;

/** Config keys stored in admin_config table. */
export const CONFIG_KEY_MULTIPLIER = "spend_spike_multiplier";
export const CONFIG_KEY_RECIPIENT = "spend_spike_alert_recipient";

/** Default multiplier when neither DB nor env var is set. */
const DEFAULT_MULTIPLIER = 3;

// ── In-memory cache ──────────────────────────────────────────────────────────

interface SpikeSettings {
  multiplier: number;
  recipient: string;
}

let _cache: SpikeSettings | null = null;

// ── DB helpers ───────────────────────────────────────────────────────────────

/** Creates the admin_config table if it does not already exist. */
export async function ensureAdminConfigTable(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_config (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

/** Reads all admin_config rows and returns them as a plain object. */
async function readAdminConfig(): Promise<Record<string, string>> {
  const res = await pool.query<{ key: string; value: string }>(
    "SELECT key, value FROM admin_config",
  );
  const out: Record<string, string> = {};
  for (const row of res.rows) {
    out[row.key] = row.value;
  }
  return out;
}

/** Upserts a single config key. */
async function writeAdminConfig(key: string, value: string): Promise<void> {
  await pool.query(
    `INSERT INTO admin_config (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value],
  );
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Initialises the alerter: ensures the admin_config table exists and warms
 * the in-memory settings cache. Safe to call multiple times.
 */
export async function initSpikeSettings(): Promise<void> {
  try {
    await ensureAdminConfigTable();
    await refreshCache();
  } catch (err) {
    logger.warn({ err }, "spend-spike-alerter: init failed (non-fatal)");
  }
}

/** Refreshes the in-memory cache from the DB + env var fallbacks.
 *  Ensures the admin_config table exists before every read so GET requests
 *  always work, even on a fresh database before any PUT has been issued. */
async function refreshCache(): Promise<SpikeSettings> {
  await ensureAdminConfigTable();
  const dbConfig = await readAdminConfig();

  const rawMultiplier =
    dbConfig[CONFIG_KEY_MULTIPLIER] ??
    process.env.SPEND_SPIKE_MULTIPLIER ??
    String(DEFAULT_MULTIPLIER);
  const parsedMultiplier = parseFloat(rawMultiplier);
  const multiplier =
    Number.isFinite(parsedMultiplier) && parsedMultiplier > 0
      ? parsedMultiplier
      : DEFAULT_MULTIPLIER;

  const recipient = dbConfig[CONFIG_KEY_RECIPIENT] ?? process.env.SPEND_SPIKE_ALERT_RECIPIENT ?? "";

  _cache = { multiplier, recipient };
  return _cache;
}

/** Returns the current spike settings (from cache or refreshed from DB). */
export async function getSpikeSettings(): Promise<SpikeSettings> {
  if (_cache) return _cache;
  return refreshCache();
}

/**
 * Persists new spike settings to the DB and updates the in-memory cache.
 * Validates inputs; throws on invalid data.
 */
export async function updateSpikeSettings(
  multiplier: number,
  recipient: string,
): Promise<SpikeSettings> {
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    throw new RangeError("multiplier must be a positive finite number");
  }
  if (typeof recipient !== "string") {
    throw new TypeError("recipient must be a string");
  }

  await ensureAdminConfigTable();
  await Promise.all([
    writeAdminConfig(CONFIG_KEY_MULTIPLIER, String(multiplier)),
    writeAdminConfig(CONFIG_KEY_RECIPIENT, recipient.trim()),
  ]);

  _cache = { multiplier, recipient: recipient.trim() };
  return _cache;
}

// ── Spike-scan scheduler ─────────────────────────────────────────────────────

/** First run 5 minutes after startup; repeats every 24 hours. */
export const SPIKE_SCAN_BOOT_DELAY_MS = 5 * 60 * 1000;
export const SPIKE_SCAN_INTERVAL_MS = 24 * 60 * 60 * 1000;

function scheduleSpikeScan(delayMs: number): void {
  setTimeout(() => {
    checkSpendSpike()
      .then((result) => {
        if (result.spikeDetected) {
          logger.warn(result, "spend-spike-alerter: scheduled check — SPIKE DETECTED");
        } else {
          logger.info(
            { checked: result.checked, skippedReason: result.skippedReason },
            "spend-spike-alerter: scheduled check — no spike",
          );
        }
      })
      .catch((err: unknown) => {
        logger.error({ err }, "spend-spike-alerter: scheduled check failed");
      })
      .finally(() => {
        scheduleSpikeScan(SPIKE_SCAN_INTERVAL_MS);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first spike check 5 minutes after boot, then repeats every 24 hours.
 * Updated DB settings are always read fresh via getSpikeSettings() on each run.
 */
export function startSpikeScanScheduler(): void {
  logger.info({ nextRunIn: "5m", interval: "24h" }, "spend-spike-alerter: scheduler registered");
  scheduleSpikeScan(SPIKE_SCAN_BOOT_DELAY_MS);
}

// ── Spike detection ──────────────────────────────────────────────────────────

interface SpikeCheckResult {
  checked: boolean;
  skippedReason?: string;
  todayCostUsd: number | null;
  baselineAvgUsd: number | null;
  spikeDetected: boolean;
  settings: SpikeSettings;
}

/**
 * Runs the spike check for the given UTC date (defaults to today).
 * Compares today's estimated spend against the rolling ROLLING_DAYS-day
 * average. If today > average × multiplier, fires an alert.
 */
export async function checkSpendSpike(todayUtc: Date = new Date()): Promise<SpikeCheckResult> {
  const settings = await getSpikeSettings();

  function isoDate(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  const todayStr = isoDate(todayUtc);
  const baselineEnd = new Date(
    Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate() - 1),
  );
  const baselineStart = new Date(
    Date.UTC(
      baselineEnd.getUTCFullYear(),
      baselineEnd.getUTCMonth(),
      baselineEnd.getUTCDate() - (ROLLING_DAYS - 1),
    ),
  );

  const todayTs = `${todayStr}T00:00:00Z`;
  const baselineStartTs = `${isoDate(baselineStart)}T00:00:00Z`;
  const baselineEndTs = `${isoDate(baselineEnd)}T00:00:00Z`;

  type CostRow = {
    provider: string;
    model: string;
    input_tokens: string | null;
    output_tokens: string | null;
  };

  const [todayRes, baselineRes] = await Promise.all([
    pool.query<CostRow>(
      `SELECT provider, model,
              SUM(input_tokens)::text  AS input_tokens,
              SUM(output_tokens)::text AS output_tokens
       FROM indexer_cost_log
       WHERE created_at >= $1::timestamptz
         AND created_at <  ($1::timestamptz + INTERVAL '1 day')
       GROUP BY provider, model`,
      [todayTs],
    ),
    pool.query<CostRow>(
      `SELECT provider, model,
              SUM(input_tokens)::text  AS input_tokens,
              SUM(output_tokens)::text AS output_tokens
       FROM indexer_cost_log
       WHERE created_at >= $1::timestamptz
         AND created_at <  ($2::timestamptz + INTERVAL '1 day')
       GROUP BY provider, model`,
      [baselineStartTs, baselineEndTs],
    ),
  ]);

  function sumCost(rows: CostRow[]): number | null {
    let total = 0;
    for (const r of rows) {
      const inT = parseInt(r.input_tokens ?? "0", 10) || 0;
      const outT = parseInt(r.output_tokens ?? "0", 10) || 0;
      const cost = computeCostUsd(r.model, inT, outT);
      if (cost === null) return null;
      total += cost;
    }
    return total;
  }

  const todayCostUsd = sumCost(todayRes.rows);
  const baselineTotalUsd = sumCost(baselineRes.rows);
  const baselineAvgUsd = baselineTotalUsd !== null ? baselineTotalUsd / ROLLING_DAYS : null;

  if (baselineAvgUsd === null || todayCostUsd === null) {
    return {
      checked: false,
      skippedReason: "unknown-pricing",
      todayCostUsd,
      baselineAvgUsd,
      spikeDetected: false,
      settings,
    };
  }

  if (baselineAvgUsd < MIN_BASELINE_USD) {
    return {
      checked: false,
      skippedReason: "baseline-too-low",
      todayCostUsd,
      baselineAvgUsd,
      spikeDetected: false,
      settings,
    };
  }

  const threshold = baselineAvgUsd * settings.multiplier;
  const spikeDetected = todayCostUsd > threshold;

  if (spikeDetected) {
    logger.warn(
      {
        todayCostUsd,
        baselineAvgUsd,
        threshold,
        multiplier: settings.multiplier,
        recipient: settings.recipient || "(none)",
      },
      "spend-spike-alerter: SPIKE DETECTED",
    );

    if (settings.recipient) {
      const todayLabel = todayStr;
      const subject = `[Alert] AI spend spike detected on ${todayLabel}`;
      const text =
        `A spend spike has been detected.\n\n` +
        `  Date:          ${todayLabel}\n` +
        `  Today's spend: $${todayCostUsd.toFixed(4)}\n` +
        `  7-day average: $${baselineAvgUsd.toFixed(4)}\n` +
        `  Threshold (×${settings.multiplier}): $${threshold.toFixed(4)}\n\n` +
        `Today's estimated AI cost exceeds ${settings.multiplier}× the rolling ` +
        `7-day average. Check the admin cost dashboard for details.\n\n` +
        `— Lyric Loom`;
      const html =
        `<p>A spend spike has been detected.</p>` +
        `<table cellpadding="4" style="border-collapse:collapse;font-family:monospace">` +
        `<tr><td><strong>Date</strong></td><td>${todayLabel}</td></tr>` +
        `<tr><td><strong>Today&apos;s spend</strong></td><td>$${todayCostUsd.toFixed(4)}</td></tr>` +
        `<tr><td><strong>7-day average</strong></td><td>$${baselineAvgUsd.toFixed(4)}</td></tr>` +
        `<tr><td><strong>Threshold (×${settings.multiplier})</strong></td><td>$${threshold.toFixed(4)}</td></tr>` +
        `</table>` +
        `<p>Today&apos;s estimated AI cost exceeds ${settings.multiplier}&times; the rolling ` +
        `7-day average. Check the <strong>admin cost dashboard</strong> for details.</p>` +
        `<p>— Lyric Loom</p>`;
      const emailResult = await sendEmail({ to: settings.recipient, subject, text, html });
      logger.info(
        { to: settings.recipient, ok: emailResult.ok, skipped: emailResult.skipped },
        "spend-spike-alerter: alert email attempted",
      );
    } else {
      logger.info("spend-spike-alerter: no recipient configured — skipping email delivery");
    }
  }

  return {
    checked: true,
    todayCostUsd,
    baselineAvgUsd,
    spikeDetected,
    settings,
  };
}
