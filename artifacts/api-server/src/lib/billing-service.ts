import { randomUUID } from "node:crypto";
import { db } from "@workspace/db";
import {
  subscriptions,
  usageCounters,
  addOnCredits,
  byokKeys,
  processedRefundReceipts,
} from "@workspace/db";
import {
  TIER_CONFIG,
  type Tier,
  type Feature,
  type CounterType,
  type TierConfig,
  type QuotaErrorBody,
  currentPeriodKey,
  getTierConfig,
  isModelAllowedForTier,
  ADD_ON_PACKS,
  type AddOnPackId,
} from "@workspace/shared-config";
import { eq, and, sql, gt, isNull, or, desc } from "drizzle-orm";

export interface ResolvedPlan {
  tier: Tier;
  config: TierConfig;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
  byokDiscount: boolean;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

const FREE_PLAN: ResolvedPlan = {
  tier: "free",
  config: TIER_CONFIG.free,
  status: "active",
  cancelAtPeriodEnd: false,
  currentPeriodEnd: null,
  byokDiscount: false,
  stripeCustomerId: null,
  stripeSubscriptionId: null,
};

export async function ensureSubscriptionRow(userId: string): Promise<void> {
  await db
    .insert(subscriptions)
    .values({ userId, tier: "free", status: "active" })
    .onConflictDoNothing();
}

export async function resolvePlan(userId: string): Promise<ResolvedPlan> {
  await ensureSubscriptionRow(userId);
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  if (!row) return FREE_PLAN;

  // If subscription is past_due / canceled / unpaid, downgrade to free for gating.
  const effectiveTier: Tier =
    row.status === "active" || row.status === "trialing" ? (row.tier as Tier) : "free";

  return {
    tier: effectiveTier,
    config: getTierConfig(effectiveTier),
    status: row.status,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    currentPeriodEnd: row.currentPeriodEnd,
    byokDiscount: row.byokDiscount,
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
  };
}

export async function getUsageForPeriod(
  userId: string,
  periodKey: string = currentPeriodKey(),
): Promise<Record<string, number>> {
  const rows = await db
    .select()
    .from(usageCounters)
    .where(and(eq(usageCounters.userId, userId), eq(usageCounters.periodKey, periodKey)));
  const out: Record<string, number> = {};
  for (const r of rows) out[r.counterType] = r.count;
  return out;
}

export async function getActiveAddOnCredits(
  userId: string,
): Promise<Array<{ creditType: CounterType; remaining: number; granted: number }>> {
  const now = new Date();
  const rows = await db
    .select()
    .from(addOnCredits)
    .where(
      and(
        eq(addOnCredits.userId, userId),
        gt(addOnCredits.remaining, 0),
        or(isNull(addOnCredits.expiresAt), gt(addOnCredits.expiresAt, now)),
      ),
    )
    .orderBy(desc(addOnCredits.createdAt));
  return rows.map((r) => ({
    creditType: r.creditType as CounterType,
    remaining: r.remaining,
    granted: r.granted,
  }));
}

/**
 * Atomically increments the usage counter for `userId / periodKey / type` by `weight`.
 * Returns the new count.
 */
export async function incrementUsage(
  userId: string,
  type: CounterType,
  weight: number,
  periodKey: string = currentPeriodKey(),
): Promise<number> {
  const rows = await db
    .insert(usageCounters)
    .values({ userId, periodKey, counterType: type, count: weight })
    .onConflictDoUpdate({
      target: [usageCounters.userId, usageCounters.periodKey, usageCounters.counterType],
      set: {
        count: sql`${usageCounters.count} + ${weight}`,
        updatedAt: sql`now()`,
      },
    })
    .returning({ count: usageCounters.count });
  return rows[0]?.count ?? weight;
}

/**
 * Receipt of exactly what `checkAndConsume` charged the caller. Held by the
 * route through `req.aiQuotaConsumed` so a downstream failure
 * (timeout, parse error, provider 5xx) can refund the precise amount via
 * `refundConsumed`. The receipt records the included-quota portion
 * (`usageInc`) and every add-on credit row that was debited along with the
 * exact amount taken from each one — so the refund reverses the same rows
 * rather than crediting an arbitrary "newest" pack.
 */
export interface ConsumedReceipt {
  /**
   * UUID stamped by `checkAndConsume` at consumption time. Used by
   * `refundConsumed` as the key in `processed_refund_receipts` to prevent
   * cross-request double-refunds (e.g. retried jobs, LB redelivery).
   * Optional for backwards compat with hand-crafted receipts in tests;
   * when absent the ledger check is skipped and only the in-process
   * `delete req.aiQuotaConsumed` guard applies.
   */
  receiptId?: string;
  userId: string;
  counter: CounterType;
  periodKey: string;
  /** Amount that was added to usage_counters.count (in-quota portion). */
  usageInc: number;
  /** Add-on credit rows that were decremented, in the order they were taken. */
  addOnDebits: Array<{ id: number; amount: number }>;
}

export interface CheckResult {
  allowed: boolean;
  error?: QuotaErrorBody;
  config: TierConfig;
  plan: ResolvedPlan;
  /** Present only when checkAndConsume actually charged a counter. */
  consumed?: ConsumedReceipt;
}

/**
 * Sentinel thrown inside the `checkAndConsume` transaction when the user is
 * blocked. Throwing rolls back any partial add-on decrements; the outer
 * try/catch unwraps the structured error.
 */
class QuotaBlockedError extends Error {
  constructor(public errorBody: QuotaErrorBody) {
    super("quota_blocked");
    this.name = "QuotaBlockedError";
  }
}

/**
 * Checks if the user is allowed to invoke `feature` (and optionally use `model`).
 * If allowed AND a counter is configured, atomically:
 *   - Bumps the included-quota usage counter by the in-quota portion of weight
 *   - Decrements add-on credits by exactly the overage portion (never the full weight)
 *
 * The whole counter+credit accounting runs in a single DB transaction with
 * row-level FOR UPDATE locks so concurrent requests cannot overshoot quota
 * or double-spend add-on credits. If the user lacks enough included quota AND
 * add-on credits to cover the request, the transaction is rolled back —
 * nothing is consumed — and a structured QuotaErrorBody is returned.
 *
 * Returns `{ allowed: false, error }` when blocked. Caller is responsible for
 * sending the HTTP 402 response.
 */
export async function checkAndConsume(opts: {
  userId: string;
  feature: Feature;
  model?: string;
  weightOverride?: number;
}): Promise<CheckResult> {
  const plan = await resolvePlan(opts.userId);
  const cfg = plan.config;
  const gate = cfg.features[opts.feature];

  if (!gate.allowed) {
    const planRequired: Tier = TIER_CONFIG.creator.features[opts.feature].allowed
      ? "creator"
      : "pro";
    return {
      allowed: false,
      config: cfg,
      plan,
      error: {
        code: "feature_locked",
        message: `${opts.feature.replace(/_/g, " ")} is not available on the ${cfg.name} plan.`,
        feature: opts.feature,
        planRequired,
        upgradeUrl: "/pricing",
      },
    };
  }

  if (opts.model && !isModelAllowedForTier(opts.model, plan.tier)) {
    const planRequired: Tier =
      TIER_CONFIG.creator.allowedModels === "all" ||
      TIER_CONFIG.creator.allowedModels.includes(opts.model)
        ? "creator"
        : "pro";
    return {
      allowed: false,
      config: cfg,
      plan,
      error: {
        code: "model_not_allowed",
        message: `Model "${opts.model}" requires the ${TIER_CONFIG[planRequired].name} plan.`,
        feature: opts.feature,
        planRequired,
        upgradeUrl: "/pricing",
      },
    };
  }

  const counter = gate.counter;
  const weight = opts.weightOverride ?? gate.weight ?? 1;

  if (!counter || weight <= 0) {
    return { allowed: true, config: cfg, plan };
  }

  const limit = cfg.quotas[counter];
  const periodKey = currentPeriodKey();
  const planRequired: Tier =
    plan.tier === "free" ? "creator" : plan.tier === "creator" ? "pro" : "pro";

  let receiptUsageInc = 0;
  const receiptDebits: Array<{ id: number; amount: number }> = [];

  try {
    await db.transaction(async (tx) => {
      // Ensure the usage row exists, then SELECT ... FOR UPDATE to serialize
      // concurrent increments for the same (user, period, counter).
      await tx
        .insert(usageCounters)
        .values({ userId: opts.userId, periodKey, counterType: counter, count: 0 })
        .onConflictDoNothing();
      const [usageRow] = await tx
        .select()
        .from(usageCounters)
        .where(
          and(
            eq(usageCounters.userId, opts.userId),
            eq(usageCounters.periodKey, periodKey),
            eq(usageCounters.counterType, counter),
          ),
        )
        .for("update");
      const used = usageRow?.count ?? 0;

      // Compute the overage that must be paid for by add-on credits.
      // Cap at `weight`: if `used` is already over `limit` (e.g. legacy data
      // or a manual quota adjustment), we still only charge `weight` total —
      // never more than the user is actually requesting.
      const overage =
        limit !== undefined ? Math.min(weight, Math.max(0, used + weight - limit)) : 0;
      const usageInc = weight - overage;

      if (overage > 0) {
        const now = new Date();
        const credits = await tx
          .select()
          .from(addOnCredits)
          .where(
            and(
              eq(addOnCredits.userId, opts.userId),
              eq(addOnCredits.creditType, counter),
              gt(addOnCredits.remaining, 0),
              or(isNull(addOnCredits.expiresAt), gt(addOnCredits.expiresAt, now)),
            ),
          )
          .orderBy(desc(addOnCredits.createdAt))
          .for("update");

        let needed = overage;
        const debits: Array<{ id: number; amount: number }> = [];
        for (const c of credits) {
          if (needed <= 0) break;
          const take = Math.min(c.remaining, needed);
          if (take <= 0) continue;
          await tx
            .update(addOnCredits)
            .set({ remaining: sql`${addOnCredits.remaining} - ${take}` })
            .where(eq(addOnCredits.id, c.id));
          debits.push({ id: c.id, amount: take });
          needed -= take;
        }

        if (needed > 0) {
          // Insufficient credits — abort (rolls back any partial decrements).
          throw new QuotaBlockedError({
            code: "quota_exceeded",
            message: `You've used your monthly ${counter.replace(/_/g, " ")} allowance. Upgrade to ${TIER_CONFIG[planRequired].name} or buy a top-up pack.`,
            feature: opts.feature,
            counter,
            limit: limit ?? 0,
            used,
            planRequired,
            upgradeUrl: "/pricing",
          });
        }
        // Only record debits AFTER we've confirmed the transaction will
        // commit (i.e. needed <= 0). On the QuotaBlockedError path the tx
        // rolls back, so nothing was actually debited.
        receiptDebits.push(...debits);
      }

      if (usageInc > 0 && usageRow) {
        await tx
          .update(usageCounters)
          .set({
            count: sql`${usageCounters.count} + ${usageInc}`,
            updatedAt: sql`now()`,
          })
          .where(eq(usageCounters.id, usageRow.id));
      }
      receiptUsageInc = usageInc;
    });
  } catch (err) {
    if (err instanceof QuotaBlockedError) {
      return { allowed: false, config: cfg, plan, error: err.errorBody };
    }
    throw err;
  }

  const consumed: ConsumedReceipt | undefined =
    receiptUsageInc > 0 || receiptDebits.length > 0
      ? {
          receiptId: randomUUID(),
          userId: opts.userId,
          counter,
          periodKey,
          usageInc: receiptUsageInc,
          addOnDebits: receiptDebits,
        }
      : undefined;

  return { allowed: true, config: cfg, plan, consumed };
}

/**
 * Reverses a `ConsumedReceipt` produced by `checkAndConsume`. Used by routes
 * when the AI-gated work fails (timeout, parse error, provider 5xx) AFTER
 * quota has already been charged.
 *
 * Guarantees:
 *   - Atomic: usage decrement and add-on top-ups happen in one transaction.
 *   - Safe under concurrency: usage row is locked FOR UPDATE; add-on credits
 *     are clamped at the granted total so a refund can never push remaining
 *     above the original grant (defends against duplicate refund calls).
 *   - Usage decrement is clamped at 0 so a stale receipt never produces a
 *     negative counter.
 *   - `partialRefund` may be passed to refund only a fraction of the
 *     receipt (used by routes like /variant-forge that fail per-flavor).
 *
 * Idempotency:
 *   - Request-level: caller's responsibility — the planGate
 *     `refundQuotaIfConsumed` helper clears `req.aiQuotaConsumed` after
 *     refunding so a second call in the same request is a no-op.
 *   - Cross-request: when `consumed.receiptId` is present, the id is
 *     written to `processed_refund_receipts` inside the same transaction.
 *     A duplicate call (retried job, LB redelivery) finds the row already
 *     there and returns 0/0 without touching any counter.
 */

/** Thrown inside the refund transaction to signal the receipt was already processed. */
class AlreadyRefundedError extends Error {
  constructor() {
    super("already_refunded");
    this.name = "AlreadyRefundedError";
  }
}

export async function refundConsumed(
  consumed: ConsumedReceipt,
  opts: { partialRefund?: number } = {},
): Promise<{ refundedUsage: number; refundedAddOns: number }> {
  const totalConsumed =
    consumed.usageInc + consumed.addOnDebits.reduce((sum, d) => sum + d.amount, 0);
  if (totalConsumed <= 0) return { refundedUsage: 0, refundedAddOns: 0 };

  const partial = opts.partialRefund;
  if (partial !== undefined && (partial <= 0 || !Number.isFinite(partial))) {
    return { refundedUsage: 0, refundedAddOns: 0 };
  }
  // When partialRefund is set, refund add-on debits first (most expensive
  // to the user) then usage. Clamp at totalConsumed.
  let remaining = partial !== undefined ? Math.min(partial, totalConsumed) : totalConsumed;

  const debitRefunds: Array<{ id: number; amount: number }> = [];
  // Reverse the debits in LIFO order so a partial refund undoes the most
  // recent decrements first — symmetric with how checkAndConsume took them.
  for (let i = consumed.addOnDebits.length - 1; i >= 0; i--) {
    if (remaining <= 0) break;
    const d = consumed.addOnDebits[i]!;
    const give = Math.min(d.amount, remaining);
    if (give > 0) {
      debitRefunds.push({ id: d.id, amount: give });
      remaining -= give;
    }
  }

  const usageRefund = Math.min(consumed.usageInc, remaining);

  // Track what the DB *actually* applied (after clamping at 0/granted and
  // accounting for missing rows) so the audit log reflects reality, not
  // intent.
  let appliedUsage = 0;
  let appliedAddOns = 0;

  try {
    await db.transaction(async (tx) => {
      // --- Persistent idempotency guard ---
      // Claim the receipt id inside this transaction. If the insert returns
      // no rows (conflict on PRIMARY KEY), a prior call already processed
      // this receipt — bail out immediately so no counters are touched.
      if (consumed.receiptId) {
        const claimed = await tx
          .insert(processedRefundReceipts)
          .values({ id: consumed.receiptId, userId: consumed.userId })
          .onConflictDoNothing()
          .returning({ id: processedRefundReceipts.id });
        if (claimed.length === 0) {
          throw new AlreadyRefundedError();
        }
      }
      if (usageRefund > 0) {
        // Lock the row first to serialize against concurrent refunds and
        // against a fresh checkAndConsume on the same counter. Clamp at 0
        // so a stale or duplicated receipt cannot drive count negative.
        const [usageRow] = await tx
          .select()
          .from(usageCounters)
          .where(
            and(
              eq(usageCounters.userId, consumed.userId),
              eq(usageCounters.periodKey, consumed.periodKey),
              eq(usageCounters.counterType, consumed.counter),
            ),
          )
          .for("update");
        if (usageRow) {
          const newCount = Math.max(0, usageRow.count - usageRefund);
          appliedUsage = usageRow.count - newCount;
          if (appliedUsage > 0) {
            await tx
              .update(usageCounters)
              .set({ count: newCount, updatedAt: sql`now()` })
              .where(eq(usageCounters.id, usageRow.id));
          }
        }
      }

      for (const r of debitRefunds) {
        // Lock the credit row, then clamp `remaining + r.amount` at `granted`
        // so a duplicate refund (or a refund racing another writer) cannot
        // grow the pack past its original size.
        const [row] = await tx
          .select()
          .from(addOnCredits)
          .where(eq(addOnCredits.id, r.id))
          .for("update");
        if (!row) continue;
        const newRemaining = Math.min(row.granted, row.remaining + r.amount);
        const delta = newRemaining - row.remaining;
        if (delta > 0) {
          appliedAddOns += delta;
          await tx
            .update(addOnCredits)
            .set({ remaining: newRemaining })
            .where(eq(addOnCredits.id, r.id));
        }
      }
    });
  } catch (err) {
    if (err instanceof AlreadyRefundedError) {
      return { refundedUsage: 0, refundedAddOns: 0 };
    }
    throw err;
  }

  return {
    refundedUsage: appliedUsage,
    refundedAddOns: appliedAddOns,
  };
}

export async function getBillingSnapshot(userId: string): Promise<{
  plan: ResolvedPlan;
  usage: Record<string, number>;
  addOns: Array<{ creditType: string; remaining: number; granted: number }>;
  byok: {
    provider: string;
    keyHint: string;
    validatedAt: Date | null;
    validationError: string | null;
  }[];
  periodKey: string;
}> {
  const periodKey = currentPeriodKey();
  const [plan, usage, addOns, keys] = await Promise.all([
    resolvePlan(userId),
    getUsageForPeriod(userId, periodKey),
    getActiveAddOnCredits(userId),
    db
      .select({
        provider: byokKeys.provider,
        keyHint: byokKeys.keyHint,
        validatedAt: byokKeys.validatedAt,
        validationError: byokKeys.validationError,
      })
      .from(byokKeys)
      .where(eq(byokKeys.userId, userId)),
  ]);
  return { plan, usage, addOns, byok: keys, periodKey };
}

export function getAddOnPack(id: string): (typeof ADD_ON_PACKS)[AddOnPackId] | null {
  if (id in ADD_ON_PACKS) return ADD_ON_PACKS[id as AddOnPackId];
  return null;
}
