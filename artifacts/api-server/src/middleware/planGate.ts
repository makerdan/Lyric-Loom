import type { Request, Response, NextFunction } from "express";
import type { Feature } from "@workspace/shared-config";
import { checkAndConsume } from "../lib/billing-service";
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
    const model =
      options.modelField &&
      typeof (req.body as Record<string, unknown> | undefined)?.[options.modelField] === "string"
        ? ((req.body as Record<string, string>)[options.modelField] as string)
        : undefined;
    const weight =
      typeof options.weight === "function" ? options.weight(req) : (options.weight ?? undefined);
    const feature =
      typeof options.feature === "function" ? options.feature(req) : options.feature;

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
      next();
    } catch (err) {
      logger.error({ err, feature }, "planGate check failed");
      res.status(500).json({ error: "Failed to verify plan limits." });
    }
  };
}
