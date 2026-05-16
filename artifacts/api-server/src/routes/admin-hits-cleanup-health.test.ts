/**
 * Tests for GET /api/admin/hits-cleanup/stats
 *
 * Verifies that:
 *   - The endpoint is protected by the admin gate (401 for unauthenticated,
 *     403 for non-admin users)
 *   - An admin receives `{ live }` where `live` holds the in-memory stats
 *   - lastRunAt inside `live` is serialised as an ISO string (or null)
 *   - deletedTotal accumulates correctly across multiple scheduler runs
 */
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import express from "express";
import supertest from "supertest";

const ADMIN_ID = "admin-user-123";
const REGULAR_ID = "regular-user-456";

// ---------------------------------------------------------------------------
// Mock @clerk/express so we can control req.auth without a real Clerk tenant
// ---------------------------------------------------------------------------
vi.mock("@clerk/express", () => ({
  getAuth: (req: express.Request) => ({
    userId: (req as express.Request & { _userId?: string })._userId ?? null,
  }),
  clerkMiddleware:
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) =>
      next(),
}));

// ---------------------------------------------------------------------------
// Point ADMIN_USER_IDS at the test admin ID
// ---------------------------------------------------------------------------
const ORIGINAL_ADMIN_IDS = process.env.ADMIN_USER_IDS;
process.env.ADMIN_USER_IDS = ADMIN_ID;

// ---------------------------------------------------------------------------
// Mock the scheduler stats so the test never needs a real DB or clock
// ---------------------------------------------------------------------------
const mockStats = vi.fn();
vi.mock("../lib/injection-hits-cleanup-scheduler", () => ({
  getHitsCleanupStats: () => mockStats(),
}));

import adminHitsCleanupHealthRouter from "./admin-hits-cleanup-health.js";

// ---------------------------------------------------------------------------
// Helper — build a minimal Express app that injects a userId header
// ---------------------------------------------------------------------------
function buildApp(userId: string | null) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as express.Request & { _userId?: string })._userId = userId ?? undefined;
    next();
  });
  app.use(adminHitsCleanupHealthRouter);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockStats.mockReset();
});

describe("GET /admin/hits-cleanup/stats", () => {
  it("returns 401 when the request is unauthenticated", async () => {
    const res = await supertest(buildApp(null)).get("/admin/hits-cleanup/stats");
    expect(res.status).toBe(401);
  });

  it("returns 403 when the caller is not an admin", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });
    const res = await supertest(buildApp(REGULAR_ID)).get("/admin/hits-cleanup/stats");
    expect(res.status).toBe(403);
  });

  it("returns 200 with live stats for an admin user — never-run state", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      live: { lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 },
    });
  });

  it("serialises live.lastRunAt as an ISO 8601 string when a run has occurred", async () => {
    const runDate = new Date("2026-01-15T10:30:00.000Z");
    mockStats.mockReturnValue({ lastRunAt: runDate, lastDeletedCount: 7, deletedTotal: 21 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.live).toEqual({
      lastRunAt: "2026-01-15T10:30:00.000Z",
      lastDeletedCount: 7,
      deletedTotal: 21,
    });
  });

  it("reflects accumulating deletedTotal across multiple scheduler runs", async () => {
    mockStats.mockReturnValue({ lastRunAt: new Date(), lastDeletedCount: 4, deletedTotal: 38 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.live.deletedTotal).toBe(38);
    expect(res.body.live.lastDeletedCount).toBe(4);
  });
});

// Restore env after tests
afterAll(() => {
  if (ORIGINAL_ADMIN_IDS === undefined) delete process.env.ADMIN_USER_IDS;
  else process.env.ADMIN_USER_IDS = ORIGINAL_ADMIN_IDS;
});
