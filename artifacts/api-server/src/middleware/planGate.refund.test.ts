// Refund regression test (Task #371): when an AI-gated route fails after
// planGate has already consumed quota, the route's refund helper must
// reverse the exact charge — and a second call must be a no-op so
// overlapping error paths cannot double-refund.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import supertest from "supertest";

const checkAndConsumeMock = vi.fn();
const refundConsumedMock = vi.fn();
vi.mock("../lib/billing-service", () => ({
  checkAndConsume: (...args: unknown[]) => checkAndConsumeMock(...args),
  refundConsumed: (...args: unknown[]) => refundConsumedMock(...args),
}));

import { planGate, refundQuotaIfConsumed } from "./planGate.js";

interface AuthedRequest extends express.Request {
  userId: string;
}

const SAMPLE_RECEIPT = {
  userId: "user-371",
  counter: "deconstructor" as const,
  periodKey: "2026-05",
  usageInc: 1,
  addOnDebits: [] as Array<{ id: number; amount: number }>,
};

beforeEach(() => {
  // The shared vitest setup file enables a SKIP_PLAN_GATE bypass for route
  // tests. THIS suite needs the real planGate code path so it can verify
  // the receipt is attached and refunded — disable the bypass here.
  process.env.SKIP_PLAN_GATE = "0";
  checkAndConsumeMock.mockReset();
  refundConsumedMock.mockReset();
  refundConsumedMock.mockResolvedValue({ refundedUsage: 1, refundedAddOns: 0 });
});

afterEach(() => {
  // Restore the bypass so route tests in other files (which DO want the
  // bypass) aren't broken if vitest reuses this worker.
  process.env.SKIP_PLAN_GATE = "1";
});

function buildApp(handler: (req: express.Request, res: express.Response) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as AuthedRequest).userId = SAMPLE_RECEIPT.userId;
    next();
  });
  app.post("/gated", planGate({ feature: "deconstructor" }), (req, res) => {
    void handler(req, res);
  });
  return app;
}

describe("planGate refund flow — Task #371", () => {
  it("success path: handler returns 200 and refundConsumed is NOT called", async () => {
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: true,
      config: {},
      plan: { tier: "creator" },
      consumed: SAMPLE_RECEIPT,
    });

    const res = await supertest(
      buildApp(async (_req, response) => {
        response.status(200).json({ ok: true });
      }),
    )
      .post("/gated")
      .send({});

    expect(res.status).toBe(200);
    expect(checkAndConsumeMock).toHaveBeenCalledTimes(1);
    expect(refundConsumedMock).not.toHaveBeenCalled();
  });

  it("failure path: AiUnavailable-style 502 triggers refundConsumed with the exact receipt", async () => {
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: true,
      config: {},
      plan: { tier: "creator" },
      consumed: SAMPLE_RECEIPT,
    });

    const res = await supertest(
      buildApp(async (req, response) => {
        await refundQuotaIfConsumed(req, { route: "deconstructor", reason: "ai_unavailable" });
        response.status(502).json({ error: "ai_unavailable" });
      }),
    )
      .post("/gated")
      .send({});

    expect(res.status).toBe(502);
    expect(refundConsumedMock).toHaveBeenCalledTimes(1);
    expect(refundConsumedMock).toHaveBeenCalledWith(SAMPLE_RECEIPT, { partialRefund: undefined });
  });

  it("idempotent under concurrent error paths: two refund calls only invoke refundConsumed once", async () => {
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: true,
      config: {},
      plan: { tier: "creator" },
      consumed: SAMPLE_RECEIPT,
    });
    // Hold refundConsumed open so we can verify the second call sees the
    // detached receipt and short-circuits even while the first is in-flight.
    let resolveFirst!: () => void;
    refundConsumedMock.mockImplementationOnce(
      () =>
        new Promise<{ refundedUsage: number; refundedAddOns: number }>((resolve) => {
          resolveFirst = () => resolve({ refundedUsage: 1, refundedAddOns: 0 });
        }),
    );

    const res = await supertest(
      buildApp(async (req, response) => {
        const p1 = refundQuotaIfConsumed(req, {
          route: "deconstructor",
          reason: "ai_unavailable",
        });
        const p2 = refundQuotaIfConsumed(req, {
          route: "deconstructor",
          reason: "ai_parse_failed",
        });
        // Allow first refund to complete after both calls have entered.
        resolveFirst();
        await Promise.all([p1, p2]);
        response.status(502).json({ error: "ai_unavailable" });
      }),
    )
      .post("/gated")
      .send({});

    expect(res.status).toBe(502);
    expect(refundConsumedMock).toHaveBeenCalledTimes(1);
  });

  it("refund swallows downstream errors so a refund failure never escalates the response status", async () => {
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: true,
      config: {},
      plan: { tier: "creator" },
      consumed: SAMPLE_RECEIPT,
    });
    refundConsumedMock.mockRejectedValueOnce(new Error("db connection lost"));

    const res = await supertest(
      buildApp(async (req, response) => {
        await refundQuotaIfConsumed(req, { route: "deconstructor", reason: "ai_unavailable" });
        response.status(502).json({ error: "ai_unavailable" });
      }),
    )
      .post("/gated")
      .send({});

    expect(res.status).toBe(502);
    expect(refundConsumedMock).toHaveBeenCalledTimes(1);
  });

  it("partialRefund (variant-forge per-flavor failure) is forwarded to refundConsumed", async () => {
    const receiptWithDebits = {
      ...SAMPLE_RECEIPT,
      counter: "variant_forge_run" as const,
      usageInc: 6,
    };
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: true,
      config: {},
      plan: { tier: "creator" },
      consumed: receiptWithDebits,
    });

    const res = await supertest(
      buildApp(async (req, response) => {
        // Two of six flavors failed.
        await refundQuotaIfConsumed(req, {
          route: "variant-forge",
          reason: "partial_flavors_failed",
          partialRefund: 2,
        });
        response.status(200).json({ partialFailure: true });
      }),
    )
      .post("/gated")
      .send({});

    expect(res.status).toBe(200);
    expect(refundConsumedMock).toHaveBeenCalledOnce();
    expect(refundConsumedMock).toHaveBeenCalledWith(receiptWithDebits, { partialRefund: 2 });
  });

  it("when planGate found nothing to consume (no counter), refundQuotaIfConsumed is a no-op", async () => {
    checkAndConsumeMock.mockResolvedValueOnce({
      allowed: true,
      config: {},
      plan: { tier: "pro" },
      // No `consumed` field — feature has no counter or weight=0.
    });

    const res = await supertest(
      buildApp(async (req, response) => {
        await refundQuotaIfConsumed(req, { route: "deconstructor", reason: "ai_unavailable" });
        response.status(502).json({ error: "ai_unavailable" });
      }),
    )
      .post("/gated")
      .send({});

    expect(res.status).toBe(502);
    expect(refundConsumedMock).not.toHaveBeenCalled();
  });
});
