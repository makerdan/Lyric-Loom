/**
 * Pricing-staleness alerter.
 *
 * Proactively warns the admin when PRICING_LAST_VERIFIED is approaching the
 * PRICING_STALENESS_DAYS limit, giving the team time to re-verify provider
 * pricing pages before CI starts failing.
 *
 * The alert fires once per PRICING_LAST_VERIFIED version (tracked in memory).
 * When someone re-verifies prices and bumps PRICING_LAST_VERIFIED, the alert
 * resets automatically so it can fire again when the new date grows old.
 *
 * Alert recipient: re-uses the spend-spike-alert recipient (admin_config key
 * "spend_spike_alert_recipient" / env var SPEND_SPIKE_ALERT_RECIPIENT).
 *
 * Schedule: first run 5 minutes after startup, then every 24 hours.
 */

import { logger } from "./logger";
import { sendEmail } from "./email";
import { PRICING_LAST_VERIFIED, PRICING_STALENESS_DAYS } from "./model-pricing";
import { getSpikeSettings } from "./spend-spike-alerter";

// ── Config ─────────────────────────────────────────────────────────────────

/**
 * How many days before the CI-fail deadline we start sending warn emails.
 * Alert fires when ageDays >= PRICING_STALENESS_DAYS - PRICING_WARN_AHEAD_DAYS.
 */
export const PRICING_WARN_AHEAD_DAYS = 15;

/** First run 5 minutes after startup, then every 24 hours. */
export const PRICING_ALERTER_BOOT_DELAY_MS = 5 * 60 * 1000;
export const PRICING_ALERTER_INTERVAL_MS = 24 * 60 * 60 * 1000;

// ── Provider links from model-pricing.ts header ────────────────────────────

const PROVIDER_LINKS = [
  "  Poe:        https://poe.com/api_pricing",
  "  Moonshot:   https://platform.moonshot.cn/docs/pricing",
  "  OpenAI:     https://platform.openai.com/docs/pricing",
  "  Anthropic:  https://anthropic.com/pricing",
  "  Google:     https://ai.google.dev/pricing",
  "  xAI:        https://x.ai/api/pricing",
  "  Mistral:    https://mistral.ai/technology/#pricing",
  "  DeepSeek:   https://platform.deepseek.com/api-docs/pricing",
  "  Groq:       https://groq.com/pricing",
  "  OpenRouter: https://openrouter.ai/models",
];

const PROVIDER_LINKS_HTML = [
  '<li><a href="https://poe.com/api_pricing">Poe</a></li>',
  '<li><a href="https://platform.moonshot.cn/docs/pricing">Moonshot</a></li>',
  '<li><a href="https://platform.openai.com/docs/pricing">OpenAI</a></li>',
  '<li><a href="https://anthropic.com/pricing">Anthropic</a></li>',
  '<li><a href="https://ai.google.dev/pricing">Google</a></li>',
  '<li><a href="https://x.ai/api/pricing">xAI</a></li>',
  '<li><a href="https://mistral.ai/technology/#pricing">Mistral</a></li>',
  '<li><a href="https://platform.deepseek.com/api-docs/pricing">DeepSeek</a></li>',
  '<li><a href="https://groq.com/pricing">Groq</a></li>',
  '<li><a href="https://openrouter.ai/models">OpenRouter</a></li>',
];

// ── In-memory dedup ────────────────────────────────────────────────────────

/**
 * Tracks the PRICING_LAST_VERIFIED value for which an alert was most recently
 * sent, so we don't spam the admin every day within the warn window.
 * Resets automatically when PRICING_LAST_VERIFIED is bumped.
 */
let _lastAlertedForVersion: string | null = null;

/** Resets the dedup state (used in tests). */
export function resetAlertState(): void {
  _lastAlertedForVersion = null;
}

// ── Core check ────────────────────────────────────────────────────────────

export interface PricingAlerterResult {
  ageDays: number;
  warnThresholdDays: number;
  daysUntilStale: number;
  warned: boolean;
  skippedReason?: "not-in-window" | "already-alerted" | "no-recipient";
}

/**
 * Checks whether the pricing table is approaching its staleness deadline.
 * When it is, sends exactly one alert email per PRICING_LAST_VERIFIED version.
 *
 * @param nowDate - Inject a fixed date for deterministic testing.
 */
export async function checkPricingStaleness(
  nowDate: Date = new Date(),
): Promise<PricingAlerterResult> {
  const verifiedMs = Date.parse(`${PRICING_LAST_VERIFIED}T00:00:00Z`);
  const ageMs = nowDate.getTime() - verifiedMs;
  const ageDays = Math.floor(ageMs / (24 * 60 * 60 * 1000));
  const warnThresholdDays = PRICING_STALENESS_DAYS - PRICING_WARN_AHEAD_DAYS;
  const daysUntilStale = PRICING_STALENESS_DAYS - ageDays;

  if (ageDays < warnThresholdDays) {
    return {
      ageDays,
      warnThresholdDays,
      daysUntilStale,
      warned: false,
      skippedReason: "not-in-window",
    };
  }

  if (_lastAlertedForVersion === PRICING_LAST_VERIFIED) {
    return {
      ageDays,
      warnThresholdDays,
      daysUntilStale,
      warned: false,
      skippedReason: "already-alerted",
    };
  }

  const settings = await getSpikeSettings();

  if (!settings.recipient) {
    logger.warn(
      { ageDays, warnThresholdDays, daysUntilStale, pricingLastVerified: PRICING_LAST_VERIFIED },
      "pricing-staleness-alerter: in warn window but no recipient configured",
    );
    return {
      ageDays,
      warnThresholdDays,
      daysUntilStale,
      warned: false,
      skippedReason: "no-recipient",
    };
  }

  const subject = `[Action needed] AI pricing table expires in ${daysUntilStale} day${daysUntilStale === 1 ? "" : "s"}`;

  const text =
    `The Lyric Loom AI pricing table was last verified on ${PRICING_LAST_VERIFIED} ` +
    `(${ageDays} days ago) and will cause CI to fail in ${daysUntilStale} day${daysUntilStale === 1 ? "" : "s"}.\n\n` +
    `Please re-verify all provider pricing pages, update any changed rates in ` +
    `model-pricing.ts, and bump PRICING_LAST_VERIFIED to today's date:\n\n` +
    PROVIDER_LINKS.join("\n") +
    `\n\n— Lyric Loom`;

  const html =
    `<p>The Lyric Loom AI pricing table was last verified on ` +
    `<strong>${PRICING_LAST_VERIFIED}</strong> (${ageDays} days ago) and will cause ` +
    `CI to fail in <strong>${daysUntilStale} day${daysUntilStale === 1 ? "" : "s"}</strong>.</p>` +
    `<p>Please re-verify all provider pricing pages, update any changed rates in ` +
    `<code>model-pricing.ts</code>, and bump <code>PRICING_LAST_VERIFIED</code> to ` +
    `today's date:</p>` +
    `<ul>${PROVIDER_LINKS_HTML.join("")}</ul>` +
    `<p>— Lyric Loom</p>`;

  const emailResult = await sendEmail({ to: settings.recipient, subject, text, html });

  logger.warn(
    {
      ageDays,
      warnThresholdDays,
      daysUntilStale,
      pricingLastVerified: PRICING_LAST_VERIFIED,
      recipient: settings.recipient,
      emailOk: emailResult.ok,
      emailSkipped: emailResult.skipped,
    },
    "pricing-staleness-alerter: warn window reached — alert sent",
  );

  _lastAlertedForVersion = PRICING_LAST_VERIFIED;
  return { ageDays, warnThresholdDays, daysUntilStale, warned: true };
}

// ── Scheduler ─────────────────────────────────────────────────────────────

function schedulePricingCheck(delayMs: number, check: () => Promise<PricingAlerterResult>): void {
  setTimeout(() => {
    check()
      .then((result) => {
        if (result.warned) {
          logger.warn(result, "pricing-staleness-alerter: scheduled check — WARN sent");
        } else {
          logger.info(
            { ageDays: result.ageDays, skippedReason: result.skippedReason },
            "pricing-staleness-alerter: scheduled check — no action needed",
          );
        }
      })
      .catch((err: unknown) => {
        logger.error({ err }, "pricing-staleness-alerter: scheduled check failed");
      })
      .finally(() => {
        schedulePricingCheck(PRICING_ALERTER_INTERVAL_MS, check);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first check 5 minutes after boot, then repeats every 24 hours.
 *
 * @param check - Injectable check function (defaults to checkPricingStaleness).
 *   Pass a custom function in tests to avoid DB/network dependencies.
 */
export function startPricingStalenessScheduler(
  check: () => Promise<PricingAlerterResult> = checkPricingStaleness,
): void {
  logger.info(
    { nextRunIn: "5m", interval: "24h" },
    "pricing-staleness-alerter: scheduler registered",
  );
  schedulePricingCheck(PRICING_ALERTER_BOOT_DELAY_MS, check);
}
