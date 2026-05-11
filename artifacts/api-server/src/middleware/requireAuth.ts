/**
 * `requireAuth` — Clerk authentication guard.
 *
 * Reads the Clerk session from the request (populated by `clerkMiddleware()`
 * in app.ts) and extracts the authenticated userId. On success it attaches
 * `req.userId` so downstream handlers and middleware have a reliable, type-
 * safe identity string without calling Clerk again.
 *
 * Responds 401 if there is no valid session (unauthenticated request, expired
 * token, or a request that bypassed the Clerk proxy).
 *
 * Must be placed AFTER `clerkMiddleware()` in the middleware stack.
 */
import { getAuth } from "@clerk/express";
import type { Request, Response, NextFunction } from "express";

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const auth = getAuth(req);
  const userId = auth?.userId;
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  req.userId = userId;
  next();
}
