/**
 * Register the production Stripe webhook endpoint.
 *
 * Run this once after the app is deployed to its production domain.
 * The script creates a webhook endpoint in Stripe pointing at the live URL
 * and prints the signing secret — copy it into the STRIPE_WEBHOOK_SECRET
 * production environment variable.
 *
 * Usage:
 *   STRIPE_SECRET_KEY=sk_live_... PROD_URL=https://your-app.replit.app \
 *     pnpm --filter @workspace/scripts run register-prod-webhook
 *
 * Required env vars:
 *   STRIPE_SECRET_KEY  — Stripe live/test secret key for production account
 *   PROD_URL           — Deployed app root URL (e.g. https://lyric-loom.replit.app)
 *
 * What it does:
 *   1. Lists existing webhook endpoints and skips creation if one already
 *      points at the same URL (idempotent).
 *   2. Creates a new endpoint subscribed to all billing-relevant events.
 *   3. Prints the webhook signing secret.
 *   4. Reminds you to set STRIPE_WEBHOOK_SECRET in the production environment.
 */

import Stripe from "stripe";

const WEBHOOK_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
  "payment_intent.succeeded",
];

function getRequiredEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    console.error(`Error: ${name} environment variable is required.`);
    process.exit(1);
  }
  return val;
}

async function main(): Promise<void> {
  const secretKey = getRequiredEnv("STRIPE_SECRET_KEY");
  const prodUrl = getRequiredEnv("PROD_URL").replace(/\/$/, "");

  const webhookUrl = `${prodUrl}/api/billing/webhook`;
  const stripe = new Stripe(secretKey);

  console.log(`Registering production Stripe webhook...`);
  console.log(`  Endpoint URL: ${webhookUrl}`);
  console.log(`  Events: ${WEBHOOK_EVENTS.join(", ")}`);
  console.log();

  const existing = await stripe.webhookEndpoints.list({ limit: 100 });
  const match = existing.data.find((ep) => ep.url === webhookUrl);

  if (match) {
    console.log(`Webhook already registered: ${match.id}`);
    console.log();
    console.log("IMPORTANT: You cannot retrieve the signing secret for an existing endpoint.");
    console.log("If STRIPE_WEBHOOK_SECRET is not yet set in production, delete the existing");
    console.log(`endpoint in the Stripe dashboard (${match.id}) and re-run this script.`);
    return;
  }

  const endpoint = await stripe.webhookEndpoints.create({
    url: webhookUrl,
    enabled_events: WEBHOOK_EVENTS,
    description: "Lyric Loom production billing webhook",
  });

  console.log(`Created webhook endpoint: ${endpoint.id}`);
  console.log();
  console.log("=".repeat(60));
  console.log("WEBHOOK SIGNING SECRET:");
  console.log(endpoint.secret);
  console.log("=".repeat(60));
  console.log();
  console.log("Next steps:");
  console.log("  1. Copy the signing secret above.");
  console.log("  2. In Replit Secrets (production environment), set:");
  console.log("       STRIPE_WEBHOOK_SECRET = <the secret above>");
  console.log("  3. Redeploy the app so the new secret takes effect.");
  console.log("  4. In the Stripe dashboard, send a test event to the endpoint");
  console.log("     and confirm the webhook returns 200.");
}

main().catch((err: unknown) => {
  console.error("Failed:", err);
  process.exit(1);
});
