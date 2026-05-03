import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import type { Request, Response, NextFunction } from "express";

const WINDOW_MS = 60 * 1000;
const MAX = 20;

const limiter = rateLimit({
  windowMs: WINDOW_MS,
  max: MAX,
  standardHeaders: true,
  legacyHeaders: false,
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

export function aiRateLimit(req: Request, res: Response, next: NextFunction): void {
  if (process.env.NODE_ENV === "test") {
    next();
    return;
  }
  limiter(req, res, next);
}
