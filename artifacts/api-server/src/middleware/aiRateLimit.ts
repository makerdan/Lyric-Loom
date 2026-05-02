import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import type { Request, Response, NextFunction } from "express";

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) =>
    req.userId ?? ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown"),
  handler: (_req, res) => {
    res.status(429).json({
      error: "Too many requests. Please wait before making another AI request.",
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
