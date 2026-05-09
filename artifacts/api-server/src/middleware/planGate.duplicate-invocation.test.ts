// Task #453: Apply the refund safety net to API routes that retry on failure.
//
// Audit context: every production caller of `refundConsumed` goes through the
// `refundQuotaIfConsumed` helper, which forwards `req.aiQuotaConsumed` (a
// receipt stamped with a `receiptId` by `checkAndConsume`). No route in the
// codebase hand-constructs a refund receipt without the receiptId.
//
// This integration test closes the "what if a worker/job retries the same
// logical request twice" gap end-to-end: it mounts a real Express route with
// the real `planGate` middleware and the real `refundQuotaIfConsumed` helper,
// and replaces only the billing-service module with an in-memory backend
// that mimics the persistent receipt ledger. Two HTTP requests fail in
// sequence with the SAME `receiptId` (simulating a queue/LB retry that
// replays the same logical operation) and the test asserts the underlying
// counter is decremented exactly once.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import supertest from "supertest";
import type { ConsumedReceipt } from "../lib/billing-service";

interface FakeStore {
  usageCount: number;
  addOnRemaining: number;
  addOnGranted: number;
  ledger: Set<string>;
  refundCallLog: Array<{ receiptId: string | undefined; usageInc: number }>;
}

const store: FakeStore = {
  usageCount: 0,
  addOnRemaining: 0,
  addOnGranted: 0,
  ledger: new Set<string>(),
  refundCallLog: [],
};

const checkAndConsumeMock = vi.fn();

vi.mock("../lib/billing-service", () => ({
  checkAndConsume: (...args: unknown[]) => checkAndConsumeMock(...args),
  // Real-ish refundConsumed: enforces the persistent receipt ledger guard
  // exactly as `processed_refund_receipts` does in production.
  refundConsumed: async (
    consumed: ConsumedReceipt,
  ): Promise<{ refundedUsage: number; refundedAddOns: number }> => {
    store.refundCallLog.push({
      receiptId: consumed.receiptId,
      usageInc: consumed.usageInc,
    });
    if (consumed.receiptId) {
      if (store.ledger.has(consumed.receiptId)) {
        // Persistent ledger says: already processed — no-op.
        return { refundedUsage: 0, refundedAddOns: 0 };
      }
      store.ledger.add(consumed.receiptId);
    }
    let refundedUsage = 0;
    let refundedAddOns = 0;
    if (consumed.usageInc > 0) {
      const newCount = Math.max(0, store.usageCount - consumed.usageInc);
      refundedUsage = store.usageCount - newCount;
      store.usageCount = newCount;
    }
    for (const debit of consumed.addOnDebits) {
      const newRemaining = Math.min(
        store.addOnGranted,
        store.addOnRemaining + debit.amount,
      );
      refundedAddOns += newRemaining - store.addOnRemaining;
      store.addOnRemaining = newRemaining;
    }
    return { refundedUsage, refundedAddOns };
  },
}));

import { planGate, refundQuotaIfConsumed } from "./planGate.js";

const USER_ID = "user-453";
const RECEIPT_ID = "receipt-job-replay-453";

interface AuthedRequest extends express.Request {
  userId: string;
}

beforeEach(() => {
  process.env.SKIP_PLAN_GATE = "0";
  checkAndConsumeMock.mockReset();
  store.usageCount = 5;
  store.addOnRemaining = 0;
  store.addOnGranted = 0;
  store.ledger = new Set<string>();
  store.refundCallLog = [];
});

afterEach(() => {
  process.env.SKIP_PLAN_GATE = "1";
});

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as AuthedRequest).userId = USER_ID;
    next();
  });
  app.post("/gated", planGate({ feature: "deconstructor" }), async (req, res) => {
    // Simulate an AI route that always fails after planGate has charged
    // quota: refund through the helper, then return 502.
    await refundQuotaIfConsumed(req, {
      route: "test/duplicate-invocation",
      reason: "ai_unavailable",
    });
    res.status(502).json({ error: "ai_unavailable" });
  });
  return app;
}

describe("Task #453: refund safety net under retried route invocations", () => {
  it("two route invocations carrying the same receiptId only decrement the counter once", async () => {
    // Both invocations of checkAndConsume hand back the SAME receiptId — this
    // is what would happen if a worker/queue replayed the same logical job
    // and the consume side was idempotent (or, more realistically, if a
    // failed request's receipt ended up replayed from a durable outbox).
    const sameReceipt: ConsumedReceipt = {
      receiptId: RECEIPT_ID,
      userId: USER_ID,
      counter: "deconstructor",
      periodKey: "2026-05",
      usageInc: 1,
      addOnDebits: [],
    };
    checkAndConsumeMock.mockResolvedValue({
      allowed: true,
      config: { features: {}, quotas: {} },
      plan: { tier: "free" },
      consumed: sameReceipt,
    });

    const app = buildApp();
    const startCount = store.usageCount;

    const first = await supertest(app).post("/gated").send({});
    const second = await supertest(app).post("/gated").send({});

    expect(first.status).toBe(502);
    expect(second.status).toBe(502);

    // refundConsumed was called twice (once per request), but the ledger
    // guard inside refundConsumed must have short-circuited the second call.
    expect(store.refundCallLog).toHaveLength(2);
    expect(store.refundCallLog[0]?.receiptId).toBe(RECEIPT_ID);
    expect(store.refundCallLog[1]?.receiptId).toBe(RECEIPT_ID);

    // CRITICAL ASSERTION: the underlying counter dropped by exactly 1, not 2.
    expect(store.usageCount).toBe(startCount - 1);
    expect(store.ledger.has(RECEIPT_ID)).toBe(true);
  });

  it("two requests with DIFFERENT receiptIds each decrement the counter independently", async () => {
    // Sanity check: the ledger only blocks duplicates of the SAME receiptId.
    // Two genuinely independent failed requests must each refund their own
    // charge.
    const receipts: ConsumedReceipt[] = [
      {
        receiptId: "receipt-A-453",
        userId: USER_ID,
        counter: "deconstructor",
        periodKey: "2026-05",
        usageInc: 1,
        addOnDebits: [],
      },
      {
        receiptId: "receipt-B-453",
        userId: USER_ID,
        counter: "deconstructor",
        periodKey: "2026-05",
        usageInc: 1,
        addOnDebits: [],
      },
    ];
    let callIdx = 0;
    checkAndConsumeMock.mockImplementation(async () => ({
      allowed: true,
      config: { features: {}, quotas: {} },
      plan: { tier: "free" },
      consumed: receipts[callIdx++],
    }));

    const app = buildApp();
    const startCount = store.usageCount;

    await supertest(app).post("/gated").send({});
    await supertest(app).post("/gated").send({});

    expect(store.usageCount).toBe(startCount - 2);
    expect(store.ledger.has("receipt-A-453")).toBe(true);
    expect(store.ledger.has("receipt-B-453")).toBe(true);
  });

  it("a receipt missing receiptId still refunds — and a replay of it would NOT be blocked (documents the contract)", async () => {
    // Backwards-compat documentation: hand-constructed receipts without a
    // receiptId skip the ledger guard. Production routes never construct
    // such receipts (audited under Task #453); planGate always stamps a
    // receiptId via checkAndConsume. This test exists so any future code
    // path that bypasses the helper trips a clear, intentional regression.
    const noIdReceipt: ConsumedReceipt = {
      userId: USER_ID,
      counter: "deconstructor",
      periodKey: "2026-05",
      usageInc: 1,
      addOnDebits: [],
    };
    checkAndConsumeMock.mockResolvedValue({
      allowed: true,
      config: { features: {}, quotas: {} },
      plan: { tier: "free" },
      consumed: noIdReceipt,
    });

    const app = buildApp();
    const startCount = store.usageCount;

    await supertest(app).post("/gated").send({});
    await supertest(app).post("/gated").send({});

    // Without a receiptId the ledger cannot dedupe — counter dropped twice.
    // This is the exact failure mode Task #453's audit was meant to prevent
    // in real routes. Keep this test as the canary.
    expect(store.usageCount).toBe(startCount - 2);
    expect(store.ledger.size).toBe(0);
  });
});
