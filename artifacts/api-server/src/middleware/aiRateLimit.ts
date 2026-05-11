/**
 * Per-user / per-IP AI request rate limiter.
 *
 * Limits callers to MAX requests per WINDOW_MS using express-rate-limit's
 * in-process store. This is a coarse-grained guard against runaway clients
 * and scripted abuse — it complements the per-feature quota enforced by
 * planGate, not replaces it.
 *
 * Key selection:
 *   - Authenticated requests are keyed by Clerk userId so a single user
 *     cannot bypass the limit by rotating IP addresses.
 *   - Unauthenticated requests (which should never reach AI routes, since
 *     requireAuth runs first) fall back to the normalised IP address.
 *
 * The custom handler returns a structured JSON body instead of plain text,
 * and includes a `Retry-After` header (seconds until the window resets) so
 * clients can back off gracefully.
 *
 * In test environments the limiter is bypassed entirely to keep unit tests
 * fast and deterministic.
 */
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import type { Request, Response, NextFunction } from "express";

const WINDOW_MS = 60 * 1000;
const MAX = 20;

const limiter = rateLimit({
  windowMs: WINDOW_MS,
  max: MAX,
  standardHeaders: true,
  legacyHeaders: false,
  // Prefer authenticated userId over raw IP so the limit tracks the human,
  // not the network path.
  keyGenerator: (req: Request) =>
    req.userId ?? ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown"),
  handler: (req, res) => {
    const reset = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
    const retryAfterSeconds = reset
      ? Math.max(1, Math.ceil((reset.getTime() - Date.now()) / 1000))
      : Math.ceil(WINDOW_MS / 1000);
    res.setHeader("Retry-After", String(retryAfterSeconds));
    res.status(429).json({
      error: "rate_limited",
      message: `Too many AI requests. Please wait ${retryAfterSeconds}s before trying again.`,
      retryAfterSeconds,
      limit: MAX,
    });
  },
});

/** Thin wrapper that bypasses the limiter in test environments. */
export function aiRateLimit(req: Request, res: Response, next: NextFunction): void {
  if (process.env.NODE_ENV === "test") {
    next();
    return;
  }
  limiter(req, res, next);
}
