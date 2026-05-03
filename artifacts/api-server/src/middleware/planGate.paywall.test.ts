// Paywall regression test: this is the ONE test in the api-server suite that
// runs with the global `SKIP_PLAN_GATE=1` bypass disabled, so it exercises
// the real `planGate` middleware path and proves a quota-exceeded response
// still reaches the client as a structured 402.
//
// Pairs with `vitest.setup.ts`, which sets the bypass for every other test.
// If a future change in `planGate` or `checkAndConsume` regresses the
// over-quota behaviour, this test fails loudly.
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import express from "express";
import supertest from "supertest";

// Disable the bypass for this file ONLY. Restore it after all tests so the
// rest of the suite (loaded in the same worker) keeps the global behaviour.
const ORIGINAL_SKIP = process.env.SKIP_PLAN_GATE;
process.env.SKIP_PLAN_GATE = "0";
afterAll(() => {
  if (ORIGINAL_SKIP === undefined) delete process.env.SKIP_PLAN_GATE;
  else process.env.SKIP_PLAN_GATE = ORIGINAL_SKIP;
});

const checkAndConsumeMock = vi.fn();
vi.mock("../lib/billing-service", () => ({
  checkAndConsume: (...args: unknown[]) => checkAndConsumeMock(...args),
}));

import { planGate } from "./planGate.js";

function buildApp(userId: string | null = "test-user-overquota") {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as express.Request & { userId: string }).userId = userId;
    next();
  });
  app.post("/gated", planGate({ feature: "deconstructor" }), (_req, res) => {
    // Should never be reached when the user is over quota.
    res.status(200).json({ ok: true });
  });
  return app;
}

beforeEach(() => {
  checkAndConsumeMock.mockReset();
});

describe("planGate — paywall blocks over-quota requests", () => {
  it("returns 402 with the structured QuotaErrorBody when checkAndConsume reports quota_exceeded", async () => {
    const errorBody = {
      code: "quota_exceeded" as const,
      message: "You've used your monthly deconstructor runs allowance.",
      feature: "deconstructor" as const,
      counter: "deconstructor" as const,
      limit: 5,
      used: 5,
      planRequired: "creator" as const,
      upgradeUrl: "/pricing",
    };
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: false,
      error: errorBody,
      config: {},
      plan: { tier: "free" },
    });

    const res = await supertest(buildApp()).post("/gated").send({});

    expect(res.status).toBe(402);
    expect(res.body).toEqual(errorBody);
    expect(checkAndConsumeMock).toHaveBeenCalledTimes(1);
    expect(checkAndConsumeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "test-user-overquota",
        feature: "deconstructor",
      }),
    );
  });

  it("returns 402 with feature_locked when the plan does not include the feature", async () => {
    const errorBody = {
      code: "feature_locked" as const,
      message: "deconstructor is not available on the Free plan.",
      feature: "deconstructor" as const,
      planRequired: "creator" as const,
      upgradeUrl: "/pricing",
    };
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: false,
      error: errorBody,
      config: {},
      plan: { tier: "free" },
    });

    const res = await supertest(buildApp()).post("/gated").send({});

    expect(res.status).toBe(402);
    expect(res.body).toEqual(errorBody);
  });

  it("allows the request through when checkAndConsume reports allowed", async () => {
    // Sanity check: confirms the bypass really IS off — without the bypass,
    // a 200 only happens because checkAndConsume returned allowed=true.
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: true,
      config: {},
      plan: { tier: "creator" },
    });

    const res = await supertest(buildApp()).post("/gated").send({});

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(checkAndConsumeMock).toHaveBeenCalledTimes(1);
  });

  it("returns 401 when the request is unauthenticated", async () => {
    const res = await supertest(buildApp(null)).post("/gated").send({});
    expect(res.status).toBe(401);
    expect(checkAndConsumeMock).not.toHaveBeenCalled();
  });
});
