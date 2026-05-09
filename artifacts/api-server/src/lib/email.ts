/**
 * Minimal transactional email helper.
 *
 * The project doesn't ship a heavyweight email service yet — this module is
 * the single, well-known seam used by background jobs (currently the BYOK
 * revalidator) that need to alert users out-of-band.
 *
 * Implementation:
 *   - When `RESEND_API_KEY` and `EMAIL_FROM` are both set, we POST to the
 *     Resend HTTP API. We don't pull in the full Resend SDK to keep the
 *     dependency surface small and to make the call trivial to mock in
 *     tests via global `fetch`.
 *   - When either env var is missing, we log a warning and return false.
 *     This keeps local development and CI (which never have real email
 *     credentials) running without producing flaky errors.
 *
 * Failures are *never* thrown to the caller — background jobs must keep
 * running even if email delivery is misconfigured or temporarily down.
 */

import { logger } from "./logger";

export interface SendEmailParams {
  to: string;
  subject: string;
  /** Plain-text body. Always included so non-HTML clients can read it. */
  text: string;
  /** Optional HTML body. */
  html?: string;
}

export interface SendEmailResult {
  /** True when the provider accepted the request. False on any failure. */
  ok: boolean;
  /** Set when the helper short-circuited because no provider is configured. */
  skipped?: boolean;
  /** Last error message, if any. */
  error?: string;
}

export function isEmailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

export async function sendEmail(params: SendEmailParams): Promise<SendEmailResult> {
  if (!isEmailConfigured()) {
    logger.warn(
      { to: params.to, subject: params.subject },
      "email: skipped — RESEND_API_KEY or EMAIL_FROM is not configured",
    );
    return { ok: false, skipped: true };
  }

  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      logger.warn(
        { status: resp.status, to: params.to, subject: params.subject, body: body.slice(0, 200) },
        "email: provider rejected request",
      );
      return { ok: false, error: `Resend HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err) {
    logger.warn({ err, to: params.to, subject: params.subject }, "email: send failed");
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Pretty provider names for user-facing messaging. Falls back to the raw id.
 */
const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  xai: "xAI",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  groq: "Groq",
  openrouter: "OpenRouter",
  moonshot: "Moonshot",
  poe: "Poe",
};

export function providerDisplayName(provider: string): string {
  return PROVIDER_DISPLAY_NAMES[provider] ?? provider;
}

/**
 * Compose + send the "your BYOK key stopped working" alert. Returns the
 * underlying SendEmailResult so callers can log a structured outcome.
 */
export async function sendByokKeyInvalidEmail(args: {
  to: string;
  provider: string;
  reason: string;
}): Promise<SendEmailResult> {
  const niceProvider = providerDisplayName(args.provider);
  const subject = `Your ${niceProvider} API key has stopped working`;
  const text =
    `Hi,\n\n` +
    `We tried to revalidate your saved ${niceProvider} API key and it was rejected ` +
    `by ${niceProvider} with the following reason:\n\n` +
    `    ${args.reason}\n\n` +
    `Until you update or remove this key, generations that require ${niceProvider} ` +
    `will fail. You can fix this in Settings → API Keys (BYOK).\n\n` +
    `— Lyric Loom`;
  const html =
    `<p>Hi,</p>` +
    `<p>We tried to revalidate your saved <strong>${niceProvider}</strong> API key and ` +
    `it was rejected by ${niceProvider} with the following reason:</p>` +
    `<blockquote><code>${escapeHtml(args.reason)}</code></blockquote>` +
    `<p>Until you update or remove this key, generations that require ${niceProvider} ` +
    `will fail. You can fix this in <strong>Settings → API Keys (BYOK)</strong>.</p>` +
    `<p>— Lyric Loom</p>`;
  return sendEmail({ to: args.to, subject, text, html });
}

/**
 * Compose + send the "your BYOK key is working again" confirmation.
 * Mirrors the shape of `sendByokKeyInvalidEmail` so callers handle it
 * identically — both return SendEmailResult and both swallow errors
 * internally if the underlying sendEmail call fails.
 */
export async function sendByokKeyRecoveredEmail(args: {
  to: string;
  provider: string;
}): Promise<SendEmailResult> {
  const niceProvider = providerDisplayName(args.provider);
  const subject = `Your ${niceProvider} API key is working again`;
  const text =
    `Hi,\n\n` +
    `Great news — we re-checked your saved ${niceProvider} API key and it is ` +
    `now passing validation. Generations that use ${niceProvider} should work ` +
    `as expected from this point on.\n\n` +
    `No further action is needed.\n\n` +
    `— Lyric Loom`;
  const html =
    `<p>Hi,</p>` +
    `<p>Great news — we re-checked your saved <strong>${niceProvider}</strong> API key ` +
    `and it is now passing validation. Generations that use ${niceProvider} should work ` +
    `as expected from this point on.</p>` +
    `<p>No further action is needed.</p>` +
    `<p>— Lyric Loom</p>`;
  return sendEmail({ to: args.to, subject, text, html });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
