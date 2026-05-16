/**
 * Tests for GET /api/admin/offender-cleanup/stats
 *
 * Verifies that:
 *   - The endpoint is protected by the admin gate (401 for unauthenticated,
 *     403 for non-admin users)
 *   - An admin receives `{ live, history }` where `live` holds the in-memory
 *     stats and `history` holds the last N rows from `offender_cleanup_log`
 *   - lastRunAt inside `live` is serialised as an ISO string (or null)
 *   - DB failures on the history fetch are swallowed: the response still
 *     returns 200 with `history: []`
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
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
vi.mock("../lib/injection-offender-cleanup-scheduler", () => ({
  getOffenderCleanupStats: () => mockStats(),
}));

// ---------------------------------------------------------------------------
// Mock @workspace/db — supply `db` with a chainable select stub and the
// `offenderCleanupLog` table token (value doesn't matter, just needs to exist)
// ---------------------------------------------------------------------------
const mockFrom = vi.fn();
const mockOrderBy = vi.fn();
const mockLimit = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    select: () => ({ from: mockFrom }),
  },
  offenderCleanupLog: {},
}));

import { logger } from "../lib/logger";
vi.mock("../lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import adminOffenderCleanupHealthRouter from "./admin-offender-cleanup-health.js";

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
  app.use(adminOffenderCleanupHealthRouter);
  return app;
}

// Chain helpers — reset before each test
beforeEach(() => {
  vi.clearAllMocks();
  mockStats.mockReset();

  // Default: DB returns an empty history
  mockFrom.mockReturnValue({ orderBy: mockOrderBy });
  mockOrderBy.mockReturnValue({ limit: mockLimit });
  mockLimit.mockResolvedValue([]);
});

describe("GET /admin/offender-cleanup/stats", () => {
  it("returns 401 when the request is unauthenticated", async () => {
    const res = await supertest(buildApp(null)).get("/admin/offender-cleanup/stats");
    expect(res.status).toBe(401);
  });

  it("returns 403 when the caller is not an admin", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });
    const res = await supertest(buildApp(REGULAR_ID)).get("/admin/offender-cleanup/stats");
    expect(res.status).toBe(403);
  });

  it("returns 200 with live stats and empty history for an admin user — never-run state", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/offender-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      live: { lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 },
      history: [],
    });
  });

  it("serialises live.lastRunAt as an ISO 8601 string when a run has occurred", async () => {
    const runDate = new Date("2026-01-15T10:30:00.000Z");
    mockStats.mockReturnValue({ lastRunAt: runDate, lastDeletedCount: 12, deletedTotal: 45 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/offender-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.live).toEqual({
      lastRunAt: "2026-01-15T10:30:00.000Z",
      lastDeletedCount: 12,
      deletedTotal: 45,
    });
  });

  it("reflects accumulating deletedTotal across multiple scheduler runs", async () => {
    mockStats.mockReturnValue({ lastRunAt: new Date(), lastDeletedCount: 3, deletedTotal: 27 });

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/offender-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.live.deletedTotal).toBe(27);
    expect(res.body.live.lastDeletedCount).toBe(3);
  });

  it("includes history rows returned by the DB", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });

    const fakeRows = [
      { id: 2, recordedAt: new Date("2026-03-01T12:00:00.000Z"), deletedCount: 5, durationMs: 42 },
      { id: 1, recordedAt: new Date("2026-02-28T12:00:00.000Z"), deletedCount: 0, durationMs: 11 },
    ];
    mockLimit.mockResolvedValue(fakeRows);

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/offender-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.history).toEqual([
      { id: 2, recordedAt: "2026-03-01T12:00:00.000Z", deletedCount: 5, durationMs: 42 },
      { id: 1, recordedAt: "2026-02-28T12:00:00.000Z", deletedCount: 0, durationMs: 11 },
    ]);
  });

  it("returns history: [] and still 200 when the DB query throws", async () => {
    mockStats.mockReturnValue({ lastRunAt: null, lastDeletedCount: 0, deletedTotal: 0 });
    mockLimit.mockRejectedValue(new Error("DB unavailable"));

    const res = await supertest(buildApp(ADMIN_ID)).get("/admin/offender-cleanup/stats");

    expect(res.status).toBe(200);
    expect(res.body.history).toEqual([]);
    expect(logger.error as ReturnType<typeof vi.fn>).toHaveBeenCalledOnce();
  });
});

// Restore env after tests
import { afterAll } from "vitest";
afterAll(() => {
  if (ORIGINAL_ADMIN_IDS === undefined) delete process.env.ADMIN_USER_IDS;
  else process.env.ADMIN_USER_IDS = ORIGINAL_ADMIN_IDS;
});
