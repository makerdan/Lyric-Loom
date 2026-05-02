/**
 * Stripe client wrapper.
 *
 * Phase A: returns null until Stripe credentials are configured. Endpoints
 * that need Stripe respond 503 in this state. Phase B (after the Stripe
 * Replit integration is connected) will replace `getStripeCredentials` with
 * the connector-based fetch from the official Stripe code template.
 */
import Stripe from "stripe";

let stripeSingleton: Stripe | null = null;

async function getStripeCredentials(): Promise<{
  secretKey: string;
  webhookSecret: string;
} | null> {
  // 1. Try the Replit Stripe connector first.
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? "repl " + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
      ? "depl " + process.env.WEB_REPL_RENEWAL
      : null;

  if (hostname && xReplitToken) {
    try {
      const resp = await fetch(
        `https://${hostname}/api/v2/connection?include_secrets=true&connector_names=stripe`,
        {
          headers: { Accept: "application/json", X_REPLIT_TOKEN: xReplitToken },
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          items?: Array<{ settings?: { secret_key?: string; webhook_secret?: string } }>;
        };
        const settings = data.items?.[0]?.settings;
        if (settings?.secret_key) {
          return {
            secretKey: settings.secret_key,
            webhookSecret: settings.webhook_secret ?? "",
          };
        }
      }
    } catch {
      // fall through to env-var fallback
    }
  }

  // 2. Fallback to direct env vars (useful for local dev / tests).
  if (process.env.STRIPE_SECRET_KEY) {
    return {
      secretKey: process.env.STRIPE_SECRET_KEY,
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
    };
  }

  return null;
}

export async function getStripeClient(): Promise<Stripe | null> {
  if (stripeSingleton) return stripeSingleton;
  const creds = await getStripeCredentials();
  if (!creds) return null;
  stripeSingleton = new Stripe(creds.secretKey);
  return stripeSingleton;
}

export async function getWebhookSecret(): Promise<string | null> {
  const creds = await getStripeCredentials();
  return creds?.webhookSecret || null;
}

export async function isStripeConfigured(): Promise<boolean> {
  return (await getStripeCredentials()) !== null;
}
