// Admin bypass tests — verifies that admin users skip quota checks entirely
// in planGate middleware and receive all models as available from the
// available-models endpoint regardless of their subscription tier.
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import express from "express";
import supertest from "supertest";

// Disable the global SKIP_PLAN_GATE bypass so the real admin-check branch is
// exercised. Restored after all tests so sibling test files are unaffected.
const ORIGINAL_SKIP = process.env.SKIP_PLAN_GATE;
process.env.SKIP_PLAN_GATE = "0";
afterAll(() => {
  if (ORIGINAL_SKIP === undefined) delete process.env.SKIP_PLAN_GATE;
  else process.env.SKIP_PLAN_GATE = ORIGINAL_SKIP;
});

const ADMIN_ID = "admin-user-123";
const REGULAR_ID = "regular-user-456";

// Point ADMIN_USER_IDS at the test admin id.
const ORIGINAL_ADMIN_IDS = process.env.ADMIN_USER_IDS;
process.env.ADMIN_USER_IDS = ADMIN_ID;
afterAll(() => {
  if (ORIGINAL_ADMIN_IDS === undefined) delete process.env.ADMIN_USER_IDS;
  else process.env.ADMIN_USER_IDS = ORIGINAL_ADMIN_IDS;
});

const checkAndConsumeMock = vi.fn();
vi.mock("../lib/billing-service", () => ({
  checkAndConsume: (...args: unknown[]) => checkAndConsumeMock(...args),
  refundConsumed: vi.fn(),
}));

import { planGate } from "./planGate.js";

function buildGatedApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as express.Request & { userId: string }).userId = userId;
    next();
  });
  app.post("/gated", planGate({ feature: "chat" }), (_req, res) => {
    res.status(200).json({ ok: true });
  });
  return app;
}

beforeEach(() => {
  checkAndConsumeMock.mockReset();
});

describe("planGate — admin bypass", () => {
  it("calls next() immediately for an admin user without touching checkAndConsume", async () => {
    const res = await supertest(buildGatedApp(ADMIN_ID)).post("/gated").send({});

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(checkAndConsumeMock).not.toHaveBeenCalled();
  });

  it("still calls checkAndConsume for a regular (non-admin) user", async () => {
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: true,
      plan: { tier: "creator" },
    });

    const res = await supertest(buildGatedApp(REGULAR_ID)).post("/gated").send({});

    expect(res.status).toBe(200);
    expect(checkAndConsumeMock).toHaveBeenCalledTimes(1);
    expect(checkAndConsumeMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: REGULAR_ID }),
    );
  });

  it("returns 402 for a regular over-quota user (admin bypass does not affect non-admins)", async () => {
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: false,
      error: {
        code: "quota_exceeded",
        message: "Over quota.",
        feature: "chat",
        upgradeUrl: "/pricing",
      },
      plan: { tier: "free" },
    });

    const res = await supertest(buildGatedApp(REGULAR_ID)).post("/gated").send({});

    expect(res.status).toBe(402);
    expect(checkAndConsumeMock).toHaveBeenCalledTimes(1);
  });
});
