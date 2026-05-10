/**
 * Stripe client wrapper using the Replit connector integration.
 *
 * Field names from the connector: `secret` (secret key), `publishable` (publishable key).
 * The client must never be cached — tokens expire. Call getUncachableStripeClient()
 * fresh on every request.
 *
 * Falls back to STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET env vars for local dev
 * when the connector is not available.
 */
import Stripe from "stripe";

interface StripeCredentials {
  secretKey: string;
  publishableKey: string;
  webhookSecret: string;
}

async function getCredentials(): Promise<StripeCredentials | null> {
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? "repl " + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
      ? "depl " + process.env.WEB_REPL_RENEWAL
      : null;

  if (hostname && xReplitToken) {
    try {
      const isProduction = process.env.REPLIT_DEPLOYMENT === "1";
      const targetEnvironment = isProduction ? "production" : "development";

      const url = new URL(`https://${hostname}/api/v2/connection`);
      url.searchParams.set("include_secrets", "true");
      url.searchParams.set("connector_names", "stripe");
      url.searchParams.set("environment", targetEnvironment);

      const response = await fetch(url.toString(), {
        headers: {
          Accept: "application/json",
          "X-Replit-Token": xReplitToken,
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          items?: Array<{
            settings?: { secret?: string; publishable?: string; webhook_secret?: string };
          }>;
        };
        const settings = data.items?.[0]?.settings;
        if (settings?.secret) {
          return {
            secretKey: settings.secret,
            publishableKey: settings.publishable ?? "",
            // Connector may not have a webhook secret configured — fall back to
            // the env var so it can be set independently of the connector.
            webhookSecret: settings.webhook_secret || process.env.STRIPE_WEBHOOK_SECRET || "",
          };
        }
      }
    } catch {
      // fall through to env-var fallback
    }
  }

  if (process.env.STRIPE_SECRET_KEY) {
    return {
      secretKey: process.env.STRIPE_SECRET_KEY,
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY ?? "",
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
    };
  }

  return null;
}

/**
 * Returns a fresh Stripe client on every call. Never cache the returned object.
 * Returns null when Stripe is not configured.
 */
export async function getUncachableStripeClient(): Promise<Stripe | null> {
  const creds = await getCredentials();
  if (!creds) return null;
  return new Stripe(creds.secretKey);
}

export async function getStripePublishableKey(): Promise<string | null> {
  const creds = await getCredentials();
  return creds?.publishableKey || null;
}

export async function getWebhookSecret(): Promise<string | null> {
  const creds = await getCredentials();
  return creds?.webhookSecret || null;
}

export async function isStripeConfigured(): Promise<boolean> {
  return (await getCredentials()) !== null;
}
