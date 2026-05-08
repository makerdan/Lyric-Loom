import type { Request, Response, NextFunction } from "express";
import type { Feature } from "@workspace/shared-config";
import { checkAndConsume, refundConsumed, type ConsumedReceipt } from "../lib/billing-service";
import { isAdminUser } from "./requireAdmin";
import { logger } from "../lib/logger";

interface PlanGateOptions {
  /**
   * Feature to gate against. May be a function so the route can pick a
   * different feature based on request body (e.g. `/evolve` gates the
   * separate `evolve_deep_pass` feature when `deepPass=true`).
   */
  feature: Feature | ((req: Request) => Feature);
  /** If the body contains a `model` string, gate against tier-allowed models too. */
  modelField?: string;
  /** Override the per-feature weight (e.g. variant-forge can pass `flavorIds.length`). */
  weight?: number | ((req: Request) => number);
}

/**
 * Express middleware that:
 *   1. Resolves the caller's effective plan
 *   2. Checks the feature is permitted for that plan
 *   3. Checks any monthly counter limit (consuming add-on credits if available)
 *   4. Atomically increments the counter when allowed
 * Sends HTTP 402 with a structured QuotaErrorBody when blocked.
 *
 * MUST be placed AFTER `requireAuth` so `req.userId` is populated.
 *
 * On success the receipt of what was charged is attached to the request as
 * `req.aiQuotaConsumed` so failing routes can refund it via
 * `refundQuotaIfConsumed`.
 */
export function planGate(options: PlanGateOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.userId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (process.env.NODE_ENV === "test" && process.env.SKIP_PLAN_GATE === "1") {
      next();
      return;
    }
    if (isAdminUser(req.userId)) {
      next();
      return;
    }
    const model =
      options.modelField &&
      typeof (req.body as Record<string, unknown> | undefined)?.[options.modelField] === "string"
        ? ((req.body as Record<string, string>)[options.modelField] as string)
        : undefined;
    const weight =
      typeof options.weight === "function" ? options.weight(req) : (options.weight ?? undefined);
    const feature = typeof options.feature === "function" ? options.feature(req) : options.feature;

    try {
      const result = await checkAndConsume({
        userId: req.userId,
        feature,
        model,
        weightOverride: weight,
      });
      if (!result.allowed && result.error) {
        res.status(402).json(result.error);
        return;
      }
      // Expose effective plan for downstream handlers if useful.
      (req as Request & { plan?: typeof result.plan }).plan = result.plan;
      if (result.consumed) {
        req.aiQuotaConsumed = result.consumed;
      }
      next();
    } catch (err) {
      logger.error({ err, feature }, "planGate check failed");
      res.status(500).json({ error: "Failed to verify plan limits." });
    }
  };
}

/**
 * Refund the quota that planGate consumed for this request. Idempotent:
 * once refunded the receipt is detached from the request so a second call
 * (e.g. another error path firing after the first one already refunded) is
 * a no-op. Call this from any AI-gated route catch path that returns a
 * non-success status to the client (timeout, parse error, provider 5xx,
 * upstream unavailable, incomplete coverage, etc).
 *
 * Logs userId/route/reason so refund activity is auditable. Failures while
 * refunding are caught and logged but never propagated — refunding is a
 * best-effort cleanup and must not turn a 502 into a 500.
 */
export async function refundQuotaIfConsumed(
  req: Request,
  opts: { route: string; reason: string; partialRefund?: number },
): Promise<void> {
  const consumed = req.aiQuotaConsumed;
  if (!consumed) return;
  // Detach BEFORE awaiting so a second concurrent call sees no receipt and
  // skips the refund — this is what makes the helper idempotent under
  // overlapping error paths.
  delete req.aiQuotaConsumed;
  try {
    const result = await refundConsumed(consumed, { partialRefund: opts.partialRefund });
    logger.info(
      {
        userId: consumed.userId,
        route: opts.route,
        reason: opts.reason,
        counter: consumed.counter,
        refundedUsage: result.refundedUsage,
        refundedAddOns: result.refundedAddOns,
      },
      "ai quota refunded",
    );
  } catch (err) {
    logger.error(
      {
        err,
        userId: consumed.userId,
        route: opts.route,
        reason: opts.reason,
        counter: consumed.counter,
      },
      "ai quota refund failed",
    );
  }
}

export type { ConsumedReceipt };
