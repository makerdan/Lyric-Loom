import { Router } from "express";
import { z } from "zod";
import { db } from "@workspace/db";
import { subscriptions, addOnCredits, billingEvents } from "@workspace/db";
import { eq, and, sql } from "drizzle-orm";
import { TIER_CONFIG, ADD_ON_PACKS, type Tier } from "@workspace/shared-config";
import { requireAuth } from "../middleware/requireAuth";
import { isAdminUser } from "../middleware/requireAdmin";
import { validateBody } from "../middleware/validate";
import { byokKeys } from "@workspace/db";
import { getBillingSnapshot, getAddOnPack } from "../lib/billing-service";
import {
  getUncachableStripeClient,
  isStripeConfigured,
  getWebhookSecret,
} from "../lib/stripe-client";
import { logger } from "../lib/logger";
import {
  encryptByokKey,
  hintFromKey,
  validateByokKey,
  isByokEncryptionConfigured,
  SUPPORTED_BYOK_PROVIDERS,
  type ByokProvider,
} from "../lib/byok-crypto";

const router = Router();

/* ------------------------------------------------------------------ */
/* In-process rate-limit for the manual BYOK revalidate endpoint       */
/* ------------------------------------------------------------------ */

const REVALIDATE_RATE_LIMIT_MS = 30_000;

/**
 * Tracks the last time each user+provider combination triggered a
 * manual revalidation. Keys are `"<userId>:<provider>"`.
 */
const revalidateLastCalledAt = new Map<string, number>();

/**
 * Clears the revalidate rate-limit map. Intended for tests / process
 * lifecycle resets only — never call this in production code.
 */
export function _resetRevalidateRateLimit(): void {
  revalidateLastCalledAt.clear();
}

/* ------------------------------------------------------------------ */
/* GET /billing/me — current plan + usage snapshot (auth required)     */
/* ------------------------------------------------------------------ */

router.get("/billing/me", requireAuth, async (req, res) => {
  try {
    if (isAdminUser(req.userId)) {
      res.json({
        tier: "admin",
        status: "active",
        cancelAtPeriodEnd: false,
        currentPeriodEnd: null,
        byokDiscount: false,
        hasStripeCustomer: false,
        tierConfig: TIER_CONFIG.admin,
        usage: {},
        addOns: [],
        byok: [],
        periodKey: "",
        stripeConfigured: false,
      });
      return;
    }
    const snapshot = await getBillingSnapshot(req.userId);
    res.json({
      tier: snapshot.plan.tier,
      status: snapshot.plan.status,
      cancelAtPeriodEnd: snapshot.plan.cancelAtPeriodEnd,
      currentPeriodEnd: snapshot.plan.currentPeriodEnd?.toISOString() ?? null,
      byokDiscount: snapshot.plan.byokDiscount,
      hasStripeCustomer: !!snapshot.plan.stripeCustomerId,
      tierConfig: snapshot.plan.config,
      usage: snapshot.usage,
      addOns: snapshot.addOns,
      byok: snapshot.byok.map((k) => ({
        provider: k.provider,
        keyHint: k.keyHint,
        validated: !!k.validatedAt,
        validationError: k.validationError ?? null,
      })),
      periodKey: snapshot.periodKey,
      stripeConfigured: await isStripeConfigured(),
    });
  } catch (err) {
    logger.error({ err }, "GET /billing/me failed");
    res.status(500).json({ error: "Failed to load billing snapshot." });
  }
});

/* ------------------------------------------------------------------ */
/* GET /billing/plans — public tier matrix (no auth)                   */
/* ------------------------------------------------------------------ */

router.get("/billing/plans", async (_req, res) => {
  const publicTiers = Object.fromEntries(
    Object.entries(TIER_CONFIG).filter(([, cfg]) => !cfg.hidden),
  );
  res.json({
    tiers: publicTiers,
    addOns: ADD_ON_PACKS,
  });
});

/* ------------------------------------------------------------------ */
/* POST /billing/checkout — create a Stripe Checkout Session           */
/* ------------------------------------------------------------------ */

const CheckoutBodySchema = z.object({
  tier: z.enum(["creator", "pro"]),
  interval: z.enum(["month", "year"]),
  promotionCodeId: z.string().optional(),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

function getOriginFromReq(req: import("express").Request): string {
  return `${req.protocol}://${req.get("host")}`;
}

router.post(
  "/billing/checkout",
  requireAuth,
  validateBody(CheckoutBodySchema),
  async (req, res) => {
    const { tier, interval, successUrl, cancelUrl } = req.body as z.infer<
      typeof CheckoutBodySchema
    >;
    const stripe = await getUncachableStripeClient();
    if (!stripe) {
      res.status(503).json({
        error: "Billing isn't fully configured yet. Please connect Stripe in the workspace.",
      });
      return;
    }

    const priceEnvKey = `STRIPE_PRICE_${tier.toUpperCase()}_${interval.toUpperCase()}LY`;
    const priceId = process.env[priceEnvKey];
    if (!priceId) {
      res.status(503).json({
        error: `Stripe price for ${tier}/${interval} is not configured (${priceEnvKey}).`,
      });
      return;
    }

    const origin = getOriginFromReq(req);
    try {
      const [existing] = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, req.userId));

      let customerId = existing?.stripeCustomerId ?? undefined;
      if (!customerId) {
        const customer = await stripe.customers.create({
          metadata: { userId: req.userId },
        });
        customerId = customer.id;
        await db
          .insert(subscriptions)
          .values({ userId: req.userId, tier: "free", stripeCustomerId: customerId })
          .onConflictDoUpdate({
            target: subscriptions.userId,
            set: { stripeCustomerId: customerId, updatedAt: sql`now()` },
          });
      }

      const { promotionCodeId } = req.body as z.infer<typeof CheckoutBodySchema>;
      let session;
      try {
        session = await stripe.checkout.sessions.create({
          mode: "subscription",
          customer: customerId,
          line_items: [{ price: priceId, quantity: 1 }],
          client_reference_id: req.userId,
          metadata: { userId: req.userId, tier, interval },
          success_url: successUrl ?? `${origin}/settings?tab=billing&checkout=success`,
          cancel_url: cancelUrl ?? `${origin}/pricing?checkout=cancel`,
          ...(promotionCodeId
            ? { discounts: [{ promotion_code: promotionCodeId }] }
            : { allow_promotion_codes: true }),
        });
      } catch (err) {
        // Surface promo-code-specific Stripe errors as 400s so the frontend
        // can show a user-friendly message rather than a generic failure.
        const stripeErr = err as { type?: string; param?: string; message?: string };
        if (
          stripeErr.type === "StripeInvalidRequestError" &&
          (stripeErr.param === "discounts" ||
            stripeErr.message?.toLowerCase().includes("promotion"))
        ) {
          res.status(400).json({
            error:
              stripeErr.message ?? "The promo code cannot be applied to this plan or interval.",
          });
          return;
        }
        throw err;
      }
      res.json({ url: session.url });
    } catch (err) {
      logger.error({ err }, "POST /billing/checkout failed");
      res.status(500).json({ error: "Failed to start checkout." });
    }
  },
);

/* ------------------------------------------------------------------ */
/* POST /billing/validate-promo — look up a Stripe promotion code     */
/* ------------------------------------------------------------------ */

const ValidatePromoBodySchema = z.object({
  code: z.string().min(1).max(50).trim(),
});

// Price-env matrix used for applicability resolution in validate-promo and
// the checkout guard. Stored at module level so it can be referenced by both
// routes without duplication.
const PRICE_ENV_MATRIX = [
  { env: "STRIPE_PRICE_CREATOR_MONTHLY", tier: "creator", interval: "month" },
  { env: "STRIPE_PRICE_CREATOR_YEARLY", tier: "creator", interval: "year" },
  { env: "STRIPE_PRICE_PRO_MONTHLY", tier: "pro", interval: "month" },
  { env: "STRIPE_PRICE_PRO_YEARLY", tier: "pro", interval: "year" },
] as const;

/**
 * Log a warning for every required Stripe price env var that is missing.
 * Called once at server startup so misconfiguration surfaces immediately
 * instead of surfacing as a 503 on the first checkout attempt.
 *
 * Returns the list of missing variable names (empty when fully configured).
 */
export function checkStripePriceConfig(): string[] {
  const missing: string[] = [];
  for (const { env } of PRICE_ENV_MATRIX) {
    if (!process.env[env]) {
      missing.push(env);
      logger.warn(
        `Stripe price env var ${env} is not set — checkout for this plan will return 503`,
      );
    }
  }
  if (missing.length === 0) {
    logger.info("Stripe price config: all four STRIPE_PRICE_* vars are set");
  }
  return missing;
}

router.post("/billing/validate-promo", validateBody(ValidatePromoBodySchema), async (req, res) => {
  const stripe = await getUncachableStripeClient();
  if (!stripe) {
    res.status(503).json({ error: "Billing isn't configured yet." });
    return;
  }
  const { code } = req.body as z.infer<typeof ValidatePromoBodySchema>;
  try {
    // In Stripe SDK v22 the coupon lives at promotion.coupon (nested under the
    // promotion object). Expanding 'data.promotion.coupon' ensures we get the
    // full Coupon object instead of just a string ID.
    const result = await stripe.promotionCodes.list({
      code,
      active: true,
      limit: 1,
      expand: ["data.promotion.coupon"],
    });
    const promoCode = result.data[0];
    if (!promoCode) {
      res.status(404).json({ error: "Promo code not found or has expired." });
      return;
    }
    const promotion = promoCode.promotion;
    // After expansion, promotion.coupon is a full Coupon object.
    // Guard for the (unexpected) case where it remains a bare string ID.
    const coupon =
      promotion && typeof promotion.coupon === "object" && promotion.coupon !== null
        ? promotion.coupon
        : null;
    if (!coupon || !coupon.valid) {
      res.status(404).json({ error: "This promo code is no longer valid." });
      return;
    }

    // Determine which of our configured tiers/intervals this coupon applies to.
    // coupon.applies_to.products is a list of Stripe product IDs; if empty the
    // coupon applies to everything. We resolve each configured price env var to
    // its Stripe product ID in parallel and filter against the restriction list.
    const restrictedProducts = coupon.applies_to?.products ?? [];
    let applicableTiers: "all" | Array<{ tier: "creator" | "pro"; interval: "month" | "year" }>;
    if (restrictedProducts.length === 0) {
      applicableTiers = "all";
    } else {
      const configured = PRICE_ENV_MATRIX.filter(({ env }) => !!process.env[env]);
      const checks = await Promise.allSettled(
        configured.map(async ({ env, tier, interval }) => {
          const priceId = process.env[env]!;
          const price = await stripe.prices.retrieve(priceId);
          const productId = typeof price.product === "string" ? price.product : null;
          return {
            tier,
            interval,
            matches: productId ? restrictedProducts.includes(productId) : false,
          };
        }),
      );
      const applicable = checks
        .filter(
          (
            r,
          ): r is PromiseFulfilledResult<{
            tier: "creator" | "pro";
            interval: "month" | "year";
            matches: boolean;
          }> => r.status === "fulfilled",
        )
        .map((r) => r.value)
        .filter(({ matches }) => matches)
        .map(({ tier, interval }) => ({ tier, interval }));
      // Return the exact match list. An empty array means the coupon's
      // restricted products do not include any of our configured plans —
      // the code is valid on Stripe but inapplicable to our products.
      // Never fall back to "all" here: that would show incorrect discounted
      // prices and then fail at checkout.
      applicableTiers = applicable;
    }

    const percentOff = coupon.percent_off ?? null;
    const amountOffCents = coupon.amount_off ?? null;
    const amountOffCurrency = coupon.currency ?? null;
    let description = "Discount applied";
    if (percentOff != null) {
      description = `${percentOff}% off`;
    } else if (amountOffCents != null) {
      // Use the currency symbol only for USD; fall back to the currency code
      // for other currencies to avoid incorrect symbols.
      const sym =
        amountOffCurrency?.toLowerCase() === "usd"
          ? "$"
          : `${(amountOffCurrency ?? "").toUpperCase()} `;
      description = `${sym}${(amountOffCents / 100).toFixed(2)} off`;
    }
    res.json({
      valid: true,
      promotionCodeId: promoCode.id,
      code: promoCode.code,
      discountType: percentOff != null ? "percent" : "amount",
      percentOff,
      amountOffCents,
      amountOffCurrency,
      description,
      applicableTiers,
    });
  } catch (err) {
    logger.error({ err }, "POST /billing/validate-promo failed");
    res.status(500).json({ error: "Failed to validate promo code." });
  }
});

/* ------------------------------------------------------------------ */
/* POST /billing/portal — Stripe customer portal session               */
/* ------------------------------------------------------------------ */

router.post("/billing/portal", requireAuth, async (req, res) => {
  const stripe = await getUncachableStripeClient();
  if (!stripe) {
    res.status(503).json({
      error: "Billing isn't fully configured yet. Please connect Stripe in the workspace.",
    });
    return;
  }
  try {
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, req.userId));
    if (!sub?.stripeCustomerId) {
      res
        .status(400)
        .json({ error: "No Stripe customer on file. Subscribe first to manage billing." });
      return;
    }
    const origin = getOriginFromReq(req);
    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${origin}/settings?tab=billing`,
    });
    res.json({ url: session.url });
  } catch (err) {
    logger.error({ err }, "POST /billing/portal failed");
    res.status(500).json({ error: "Failed to open billing portal." });
  }
});

/* ------------------------------------------------------------------ */
/* POST /billing/addon-checkout — buy a one-time pack                  */
/* ------------------------------------------------------------------ */

const AddonCheckoutSchema = z.object({
  packId: z.string(),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

router.post(
  "/billing/addon-checkout",
  requireAuth,
  validateBody(AddonCheckoutSchema),
  async (req, res) => {
    const { packId, successUrl, cancelUrl } = req.body as z.infer<typeof AddonCheckoutSchema>;
    const pack = getAddOnPack(packId);
    if (!pack) {
      res.status(400).json({ error: "Unknown add-on pack." });
      return;
    }
    const stripe = await getUncachableStripeClient();
    if (!stripe) {
      res.status(503).json({
        error: "Billing isn't fully configured yet. Please connect Stripe in the workspace.",
      });
      return;
    }
    const priceEnvKey = `STRIPE_PRICE_${pack.id.toUpperCase()}`;
    const priceId = process.env[priceEnvKey];
    if (!priceId) {
      res
        .status(503)
        .json({ error: `Stripe price for ${pack.id} is not configured (${priceEnvKey}).` });
      return;
    }
    const origin = getOriginFromReq(req);
    try {
      const [existing] = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, req.userId));
      let customerId = existing?.stripeCustomerId ?? undefined;
      if (!customerId) {
        const customer = await stripe.customers.create({ metadata: { userId: req.userId } });
        customerId = customer.id;
        await db
          .insert(subscriptions)
          .values({ userId: req.userId, tier: "free", stripeCustomerId: customerId })
          .onConflictDoUpdate({
            target: subscriptions.userId,
            set: { stripeCustomerId: customerId, updatedAt: sql`now()` },
          });
      }
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        client_reference_id: req.userId,
        metadata: { userId: req.userId, packId: pack.id },
        success_url: successUrl ?? `${origin}/settings?tab=billing&addon=success`,
        cancel_url: cancelUrl ?? `${origin}/settings?tab=billing&addon=cancel`,
      });
      res.json({ url: session.url });
    } catch (err) {
      logger.error({ err }, "POST /billing/addon-checkout failed");
      res.status(500).json({ error: "Failed to start add-on checkout." });
    }
  },
);

/* ------------------------------------------------------------------ */
/* POST /billing/cancel — cancel at period end (in-app, no portal trip) */
/* ------------------------------------------------------------------ */

router.post("/billing/cancel", requireAuth, async (req, res) => {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, req.userId));
  if (!sub || !sub.stripeSubscriptionId) {
    res.status(404).json({ error: "No active subscription to cancel." });
    return;
  }
  const stripe = await getUncachableStripeClient();
  if (!stripe) {
    res.status(503).json({ error: "Stripe is not configured." });
    return;
  }
  try {
    await stripe.subscriptions.update(sub.stripeSubscriptionId, {
      cancel_at_period_end: true,
    });
    await db
      .update(subscriptions)
      .set({ cancelAtPeriodEnd: true, updatedAt: sql`now()` })
      .where(eq(subscriptions.userId, req.userId));
    res.json({ ok: true, cancelAtPeriodEnd: true });
  } catch (err) {
    logger.warn({ err, userId: req.userId }, "billing/cancel: Stripe update failed");
    res.status(500).json({ error: "Could not schedule cancellation." });
  }
});

/* ------------------------------------------------------------------ */
/* BYOK endpoints — save / delete an external provider API key         */
/* ------------------------------------------------------------------ */

const ByokSaveSchema = z.object({
  provider: z.enum(SUPPORTED_BYOK_PROVIDERS),
  apiKey: z.string().min(8).max(500),
});

router.post("/billing/byok", requireAuth, validateBody(ByokSaveSchema), async (req, res) => {
  if (!isByokEncryptionConfigured()) {
    logger.error("billing/byok: BYOK_ENCRYPTION_KEY is not configured — cannot save key");
    res.status(503).json({
      error:
        "Key storage is not available right now (server misconfiguration). Please contact support.",
    });
    return;
  }

  const { provider, apiKey } = req.body as z.infer<typeof ByokSaveSchema>;
  const trimmed = apiKey.trim();

  const validation = await validateByokKey(provider as ByokProvider, trimmed);
  if (!validation.ok) {
    res.status(400).json({ error: `Could not validate the ${provider} key: ${validation.reason}` });
    return;
  }

  const encrypted = encryptByokKey(trimmed);
  const hint = hintFromKey(trimmed);
  const now = new Date();
  // Cache the model list returned during validation so the model picker can
  // show "this key unlocks X, Y, Z" without re-hitting the provider on every
  // page load. Stored as a JSON string in the text column.
  const modelsJson = validation.models ? JSON.stringify(validation.models) : null;

  await db
    .insert(byokKeys)
    .values({
      userId: req.userId,
      provider,
      encryptedKey: encrypted,
      keyHint: hint,
      validatedAt: now,
      validationError: null,
      modelsAvailable: modelsJson,
    })
    .onConflictDoUpdate({
      target: [byokKeys.userId, byokKeys.provider],
      set: {
        encryptedKey: encrypted,
        keyHint: hint,
        validatedAt: now,
        validationError: null,
        modelsAvailable: modelsJson,
        updatedAt: sql`now()`,
      },
    });

  await applyByokDiscount(req.userId);

  res.json({
    ok: true,
    provider,
    keyHint: hint,
    validated: true,
    models: validation.models ?? [],
  });
});

/* ------------------------------------------------------------------ */
/* POST /billing/byok/:provider/revalidate — re-test a stored key     */
/* ------------------------------------------------------------------ */

router.post("/billing/byok/:provider/revalidate", requireAuth, async (req, res) => {
  const provider = String(req.params.provider ?? "");
  if (!SUPPORTED_BYOK_PROVIDERS.includes(provider as ByokProvider)) {
    res.status(400).json({ error: "Unknown provider." });
    return;
  }

  const rateLimitKey = `${req.userId}:${provider}`;
  const lastCalledAt = revalidateLastCalledAt.get(rateLimitKey);
  const now = Date.now();
  if (lastCalledAt !== undefined) {
    const elapsedMs = now - lastCalledAt;
    if (elapsedMs < REVALIDATE_RATE_LIMIT_MS) {
      const retryAfterSec = Math.ceil((REVALIDATE_RATE_LIMIT_MS - elapsedMs) / 1000);
      res.set("Retry-After", String(retryAfterSec));
      res
        .status(429)
        .json({ error: "Too many revalidation requests. Please wait before retrying." });
      return;
    }
  }
  revalidateLastCalledAt.set(rateLimitKey, now);

  const [row] = await db
    .select()
    .from(byokKeys)
    .where(and(eq(byokKeys.userId, req.userId), eq(byokKeys.provider, provider)))
    .limit(1);

  if (!row) {
    res.status(404).json({ error: "No stored key for this provider." });
    return;
  }

  const { revalidateStoredKey } = await import("../lib/byok-revalidator");
  const ok = await revalidateStoredKey({
    id: row.id,
    userId: row.userId,
    provider: row.provider,
    encryptedKey: row.encryptedKey,
    // Pass the row's prior validationError so the revalidator's
    // transition-aware email logic can decide whether this run is the
    // first failure (worth notifying) or just a repeat of an already-
    // known broken state (silent).
    prevValidationError: row.validationError ?? null,
  });

  if (ok) {
    res.json({ ok: true, valid: true });
  } else {
    const [updated] = await db
      .select({ validationError: byokKeys.validationError })
      .from(byokKeys)
      .where(and(eq(byokKeys.userId, req.userId), eq(byokKeys.provider, provider)))
      .limit(1);
    // Return 200 so the client can read the structured body rather than
    // treating this as a thrown exception (jsonFetch throws on non-2xx).
    res.json({
      ok: false,
      valid: false,
      error: updated?.validationError ?? "Revalidation failed.",
    });
  }
});

router.delete("/billing/byok/:provider", requireAuth, async (req, res) => {
  const provider = String(req.params.provider ?? "");
  if (!SUPPORTED_BYOK_PROVIDERS.includes(provider as ByokProvider)) {
    res.status(400).json({ error: "Unknown provider." });
    return;
  }
  await db
    .delete(byokKeys)
    .where(and(eq(byokKeys.userId, req.userId), eq(byokKeys.provider, provider)));

  // Per Task #354: removing a BYOK key must NOT immediately strip the user's
  // discount mid-cycle (they paid the discounted amount for this period). We
  // intentionally do NOT call applyByokDiscount here — instead, the next
  // invoice.paid webhook (which fires at the period boundary) will see that
  // no validated keys remain and reconcile the Stripe coupon state at the
  // correct point in the billing cycle. The local subscriptions.byokDiscount
  // flag is left untouched until that reconciliation happens, so the UI
  // continues to show "discount active until period end".
  res.json({ ok: true, discountRemovalScheduled: true });
});

/**
 * Recomputes whether the user should have the BYOK discount and applies/removes
 * the appropriate Stripe coupon on their active subscription. Discount is on
 * iff the user has at least one validated key AND a Stripe-managed sub.
 */
async function applyByokDiscount(userId: string): Promise<void> {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  if (!sub) return;

  const keys = await db.select().from(byokKeys).where(eq(byokKeys.userId, userId));
  const shouldDiscount = keys.some((k) => k.validatedAt !== null);

  await db
    .update(subscriptions)
    .set({ byokDiscount: shouldDiscount, updatedAt: sql`now()` })
    .where(eq(subscriptions.userId, userId));

  if (!sub.stripeSubscriptionId) return;

  const stripe = await getUncachableStripeClient();
  if (!stripe) return;

  const couponEnv =
    sub.tier === "pro"
      ? process.env.STRIPE_COUPON_BYOK_PRO
      : sub.tier === "creator"
        ? process.env.STRIPE_COUPON_BYOK_CREATOR
        : null;

  try {
    if (shouldDiscount && couponEnv) {
      await stripe.subscriptions.update(sub.stripeSubscriptionId, {
        discounts: [{ coupon: couponEnv }],
      });
    } else if (!shouldDiscount) {
      // Empty discounts array clears any existing coupon on modern Stripe API.
      await stripe.subscriptions
        .update(sub.stripeSubscriptionId, { discounts: [] })
        .catch(() => undefined);
    }
  } catch (err) {
    logger.warn({ err, userId }, "applyByokDiscount: Stripe coupon update failed");
  }
}

/* ------------------------------------------------------------------ */
/* POST /billing/webhook — Stripe webhook handler                       */
/*                                                                      */
/* IMPORTANT: this route is mounted with raw-body middleware in app.ts  */
/* BEFORE express.json(). Do not move it.                              */
/* ------------------------------------------------------------------ */

export async function processStripeWebhook(payload: Buffer, signature: string): Promise<void> {
  const stripe = await getUncachableStripeClient();
  const webhookSecret = await getWebhookSecret();
  if (!stripe || !webhookSecret) {
    throw new Error("Stripe webhook is not configured");
  }
  const event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);

  // Idempotency pre-check: if the event id already exists, skip. We do NOT
  // insert the row here — a row is inserted ONLY after business logic
  // succeeds, so a transient failure (DB error, Stripe API timeout) lets
  // Stripe retry the webhook and re-attempt the work.
  const existing = await db
    .select({ id: billingEvents.id })
    .from(billingEvents)
    .where(eq(billingEvents.stripeEventId, event.id))
    .limit(1);
  if (existing.length > 0) {
    logger.info({ eventId: event.id, type: event.type }, "stripe webhook duplicate, skipping");
    return;
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as import("stripe").Stripe.Checkout.Session;
      const userId = session.metadata?.userId ?? session.client_reference_id ?? null;
      if (!userId) break;

      if (session.mode === "subscription" && typeof session.subscription === "string") {
        const sub = await stripe.subscriptions.retrieve(session.subscription);
        await upsertSubscription(userId, sub);
      } else if (session.mode === "payment") {
        const packId = session.metadata?.packId;
        if (packId) {
          const pack = getAddOnPack(packId);
          if (pack) {
            // Idempotency strategy: stripePaymentIntentId is the canonical key
            // shared with the payment_intent.succeeded handler. The unique
            // constraint on stripeCheckoutSessionId catches duplicate session
            // events, AND we additionally pre-check by payment_intent so the
            // two webhook code paths can never double-credit.
            const piId = typeof session.payment_intent === "string" ? session.payment_intent : null;
            const [existingByPi] = piId
              ? await db
                  .select({ id: addOnCredits.id })
                  .from(addOnCredits)
                  .where(eq(addOnCredits.stripePaymentIntentId, piId))
                  .limit(1)
              : [];
            if (!existingByPi) {
              await db
                .insert(addOnCredits)
                .values({
                  userId,
                  creditType: pack.creditType,
                  remaining: pack.grants,
                  granted: pack.grants,
                  stripeCheckoutSessionId: session.id,
                  stripePaymentIntentId: piId,
                })
                .onConflictDoNothing();
            }
          }
        }
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object as import("stripe").Stripe.Subscription;
      const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
      const customer = await stripe.customers.retrieve(customerId);
      const userId =
        !("deleted" in customer) && customer.metadata?.userId ? customer.metadata.userId : null;
      if (userId) await upsertSubscription(userId, sub);
      break;
    }
    case "payment_intent.succeeded": {
      // Backstop for one-time add-on credits in case checkout.session.completed
      // didn't fire (e.g. async payment methods). Idempotency: we explicitly
      // SELECT for an existing row keyed by stripePaymentIntentId before
      // inserting. The checkout-session handler also stores payment_intent.id
      // in the SAME column, so the SELECT catches both code paths.
      const pi = event.data.object as import("stripe").Stripe.PaymentIntent;
      const userId = pi.metadata?.userId ?? null;
      const packId = pi.metadata?.packId ?? null;
      if (userId && packId) {
        const pack = getAddOnPack(packId);
        if (pack) {
          const [existing] = await db
            .select({ id: addOnCredits.id })
            .from(addOnCredits)
            .where(eq(addOnCredits.stripePaymentIntentId, pi.id))
            .limit(1);
          if (!existing) {
            await db
              .insert(addOnCredits)
              .values({
                userId,
                creditType: pack.creditType,
                remaining: pack.grants,
                granted: pack.grants,
                stripePaymentIntentId: pi.id,
                stripeCheckoutSessionId: null,
              })
              .onConflictDoNothing();
          }
        }
      }
      break;
    }
    case "invoice.paid": {
      const invoice = event.data.object as import("stripe").Stripe.Invoice;
      const customerId =
        typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
      if (customerId) {
        await db
          .update(subscriptions)
          .set({ status: "active", updatedAt: sql`now()` })
          .where(eq(subscriptions.stripeCustomerId, customerId));
        // Period boundary reached — reconcile any pending BYOK discount removal
        // (key was deleted mid-cycle but discount was kept until period end).
        const [sub] = await db
          .select({ userId: subscriptions.userId })
          .from(subscriptions)
          .where(eq(subscriptions.stripeCustomerId, customerId));
        if (sub) {
          await applyByokDiscount(sub.userId);
        }
      }
      break;
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object as import("stripe").Stripe.Invoice;
      const customerId =
        typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
      if (customerId) {
        await db
          .update(subscriptions)
          .set({ status: "past_due", updatedAt: sql`now()` })
          .where(eq(subscriptions.stripeCustomerId, customerId));
      }
      break;
    }
    default:
      logger.info({ type: event.type }, "stripe webhook event ignored");
  }

  // Mark the event as processed ONLY after business logic succeeded. If
  // anything above threw, this insert never runs and Stripe's retry will
  // re-execute the (idempotent) handlers.
  await db
    .insert(billingEvents)
    .values({ stripeEventId: event.id, eventType: event.type })
    .onConflictDoNothing();
}

async function upsertSubscription(
  userId: string,
  sub: import("stripe").Stripe.Subscription,
): Promise<void> {
  const firstItem = sub.items.data[0];
  const priceId = firstItem?.price.id ?? null;
  const tier = tierFromPriceId(priceId);
  const interval = firstItem?.price.recurring?.interval ?? null;
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const status = sub.status;
  const cancelAtPeriodEnd = sub.cancel_at_period_end;
  // Stripe SDK v22 moved current_period_* onto subscription items.
  const currentPeriodStart = firstItem?.current_period_start
    ? new Date(firstItem.current_period_start * 1000)
    : null;
  const currentPeriodEnd = firstItem?.current_period_end
    ? new Date(firstItem.current_period_end * 1000)
    : null;
  const canceledAt = sub.canceled_at ? new Date(sub.canceled_at * 1000) : null;

  await db
    .insert(subscriptions)
    .values({
      userId,
      tier,
      status,
      interval,
      stripeCustomerId: customerId,
      stripeSubscriptionId: sub.id,
      stripePriceId: priceId,
      currentPeriodStart,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      canceledAt,
    })
    .onConflictDoUpdate({
      target: subscriptions.userId,
      set: {
        tier,
        status,
        interval,
        stripeCustomerId: customerId,
        stripeSubscriptionId: sub.id,
        stripePriceId: priceId,
        currentPeriodStart,
        currentPeriodEnd,
        cancelAtPeriodEnd,
        canceledAt,
        updatedAt: sql`now()`,
      },
    });
}

function tierFromPriceId(priceId: string | null): Tier {
  if (!priceId) return "free";
  const map: Record<string, Tier> = {
    [process.env.STRIPE_PRICE_CREATOR_MONTHLY ?? ""]: "creator",
    [process.env.STRIPE_PRICE_CREATOR_YEARLY ?? ""]: "creator",
    [process.env.STRIPE_PRICE_PRO_MONTHLY ?? ""]: "pro",
    [process.env.STRIPE_PRICE_PRO_YEARLY ?? ""]: "pro",
  };
  return map[priceId] ?? "free";
}

export default router;
