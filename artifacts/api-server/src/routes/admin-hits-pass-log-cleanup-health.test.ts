/**
 * Tests for GET /api/admin/hits-pass-log-cleanup/stats
 *
 * Verifies that:
 *   - The endpoint is protected by the admin gate (401 for unauthenticated,
 *     403 for non-admin users)
 *   - An admin receives { live, retentionDays, history } where live holds the
 *     in-memory stats from the hits-pass-log-cleanup scheduler, and history
 *     holds the last N rows from hits_pass_log_cleanup_log
 *   - lastRunAt is serialised as an ISO string (or null when never run)
 *   - deletedTotal accumulates correctly across multiple scheduler runs
 *   - retentionDays reflects the scheduler's configured retention window
 *   - DB failures on the history fetch are swallowed: the response still
 *     returns 200 with history: []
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
// Mock the scheduler so the test never needs a real DB or clock
// ---------------------------------------------------------------------------
const mockStats = vi.fn();
vi.mock("../lib/hits-pass-log-cleanup-scheduler", () => ({
  getHitsPassLogCleanupStats: () => mockStats(),
  HITS_PASS_LOG_RETENTION_DAYS: 90,
}));

// ---------------------------------------------------------------------------
// Mock @workspace/db — supply `db` with a chainable select stub and the
// `hitsPassLogCleanupLog` table token
// ---------------------------------------------------------------------------
const mockFrom = vi.fn();
const mockOrderBy = vi.fn();
const mockLimit = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    select: () => ({ from: mockFrom }),
  },
  hitsPassLogCleanupLog: {},
}));

vi.mock("../lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { logger } from "../lib/logger";
import adminHitsPassLogCleanupHealthRouter from "./admin-hits-pass-log-cleanup-health.js";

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
  app.use(adminHitsPassLogCleanupHealthRouter);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockStats.mockReset();

  // Default: DB returns an empty history
  mockFrom.mockReturnValue({ orderBy: mockOrderBy });
  mockOrderBy.mockReturnValue({ limit: mockLimit });
  mockLimit.mockResolvedValue([]);
});

describe("GET /admin/hits-pass-log-cleanup/stats", () => {
  it("returns 401 when the request is unauthenticated", async () => {
    const res = await supertest(buildApp(null)).get("/admin/hits-pass-log-cleanup/stats");
    expect(res.status).toBe(401);
  });

  it("returns 403 when the caller is not an admin", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });
    const res = await supertest(buildApp(REGULAR_ID)).get("/admin/hits-pass-log-cleanup/stats");
    expect(res.status).toBe(403);
  });

  it("returns 200 with live stats, retentionDays, and empty history for an admin user — never-run state", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-pass-log-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      live: { lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 },
      retentionDays: 90,
      history: [],
    });
  });

  it("serialises live.lastRunAt as an ISO 8601 string when a run has occurred", async () => {
    const runDate = new Date("2026-02-20T08:00:00.000Z");
    mockStats.mockReturnValue({ lastRunAt: runDate, lastDeletedCount: 3, deletedTotal: 15 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-pass-log-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.live).toEqual({
      lastRunAt: "2026-02-20T08:00:00.000Z",
      lastDeletedCount: 3,
      deletedTotal: 15,
    });
  });

  it("reflects accumulating deletedTotal across multiple scheduler runs", async () => {
    mockStats.mockReturnValue({ lastRunAt: new Date(), lastDeletedCount: 2, deletedTotal: 30 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-pass-log-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.live.deletedTotal).toBe(30);
    expect(res.body.live.lastDeletedCount).toBe(2);
  });

  it("includes retentionDays in the response", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-pass-log-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.retentionDays).toBe(90);
  });

  it("includes history rows returned by the DB", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });

    const fakeRows = [
      { id: 2, recordedAt: new Date("2026-03-01T12:00:00.000Z"), deletedCount: 5, durationMs: 42 },
      { id: 1, recordedAt: new Date("2026-02-28T12:00:00.000Z"), deletedCount: 0, durationMs: 11 },
    ];
    mockLimit.mockResolvedValue(fakeRows);

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-pass-log-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.history).toEqual([
      { id: 2, recordedAt: "2026-03-01T12:00:00.000Z", deletedCount: 5, durationMs: 42 },
      { id: 1, recordedAt: "2026-02-28T12:00:00.000Z", deletedCount: 0, durationMs: 11 },
    ]);
  });

  it("returns history: [] and still 200 when the DB query throws", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });
    mockLimit.mockRejectedValue(new Error("DB unavailable"));

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/hits-pass-log-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.history).toEqual([]);
    expect(logger.error as ReturnType<typeof vi.fn>).toHaveBeenCalledOnce();
  });
});

// Restore env after tests
afterAll(() => {
  if (ORIGINAL_ADMIN_IDS === undefined) delete process.env.ADMIN_USER_IDS;
  else process.env.ADMIN_USER_IDS = ORIGINAL_ADMIN_IDS;
});
