import { db } from "@workspace/db";
import { subscriptions, usageCounters, addOnCredits, byokKeys } from "@workspace/db";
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

async function totalAddOnRemaining(userId: string, type: CounterType): Promise<number> {
  const credits = await getActiveAddOnCredits(userId);
  return credits.filter((c) => c.creditType === type).reduce((s, c) => s + c.remaining, 0);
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

export interface CheckResult {
  allowed: boolean;
  error?: QuotaErrorBody;
  config: TierConfig;
  plan: ResolvedPlan;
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
        for (const c of credits) {
          if (needed <= 0) break;
          const take = Math.min(c.remaining, needed);
          if (take <= 0) continue;
          await tx
            .update(addOnCredits)
            .set({ remaining: sql`${addOnCredits.remaining} - ${take}` })
            .where(eq(addOnCredits.id, c.id));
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
    });
  } catch (err) {
    if (err instanceof QuotaBlockedError) {
      return { allowed: false, config: cfg, plan, error: err.errorBody };
    }
    throw err;
  }

  return { allowed: true, config: cfg, plan };
}

export async function getBillingSnapshot(userId: string): Promise<{
  plan: ResolvedPlan;
  usage: Record<string, number>;
  addOns: Array<{ creditType: string; remaining: number; granted: number }>;
  byok: { provider: string; keyHint: string; validatedAt: Date | null }[];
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
