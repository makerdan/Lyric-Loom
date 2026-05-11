/**
 * Admin access control.
 *
 * Admin user IDs are stored in the `ADMIN_USER_IDS` environment variable as a
 * comma-separated list of Clerk user IDs (e.g. "user_abc123,user_def456").
 * This keeps admin access out of the database so it cannot be escalated via a
 * compromised account or a SQL injection.
 *
 * `isAdminUser` is exported separately so other middleware (e.g. planGate) can
 * bypass quota checks for admin accounts without duplicating the logic.
 *
 * `requireAdmin` is the full middleware: it authenticates via Clerk, checks the
 * admin list, and populates `req.userId` — identical contract to `requireAuth`
 * but responds 403 instead of 404 when the user is authenticated but not admin.
 */
import { getAuth } from "@clerk/express";
import type { Request, Response, NextFunction } from "express";

/**
 * Returns true if `userId` appears in the `ADMIN_USER_IDS` env var.
 * Returns false (non-admin) when the env var is absent or empty — safe
 * default that requires an explicit opt-in to grant admin access.
 */
export function isAdminUser(userId: string): boolean {
  const raw = process.env.ADMIN_USER_IDS ?? "";
  if (!raw.trim()) return false;
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(userId);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const auth = getAuth(req);
  const userId = auth?.userId;
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  if (!isAdminUser(userId)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  req.userId = userId;
  next();
}
