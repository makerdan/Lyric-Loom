import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import supertest from "supertest";
import express from "express";

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-checkout";
    next();
  }),
}));

vi.mock("../middleware/requireAdmin", () => ({
  requireAdmin: vi.fn((_req: express.Request, res: express.Response) => {
    res.status(403).json({ error: "Forbidden" });
  }),
  isAdminUser: vi.fn(() => false),
}));

const mockCheckoutCreate = vi.fn();
const mockCustomerCreate = vi.fn();

vi.mock("../lib/stripe-client", () => ({
  getUncachableStripeClient: vi.fn(),
  isStripeConfigured: vi.fn().mockResolvedValue(false),
  getWebhookSecret: vi.fn().mockReturnValue(null),
  getStripePublishableKey: vi.fn().mockResolvedValue(null),
}));

vi.mock("@workspace/db", () => {
  const selectChain = () => ({
    from: () => ({
      where: () => Promise.resolve([]),
    }),
  });
  const insertChain = () => ({
    values: () => ({
      onConflictDoUpdate: () => Promise.resolve(),
    }),
  });
  const subscriptions = {
    __tag: "subscriptions",
    userId: "userId",
    stripeCustomerId: "stripeCustomerId",
    stripeSubscriptionId: "stripeSubscriptionId",
    tier: "tier",
    status: "status",
    cancelAtPeriodEnd: "cancelAtPeriodEnd",
    canceledAt: "canceledAt",
    updatedAt: "updatedAt",
  };
  return {
    db: {
      select: selectChain,
      insert: insertChain,
      update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
    },
    subscriptions,
    addOnCredits: { __tag: "addOnCredits" },
    billingEvents: { __tag: "billingEvents" },
    byokKeys: { __tag: "byokKeys" },
    eq: vi.fn(),
    and: vi.fn(),
    sql: vi.fn(),
  };
});

vi.mock("../lib/billing-service", () => ({
  getBillingSnapshot: vi.fn(),
  getAddOnPack: vi.fn(),
}));

vi.mock("../lib/byok-crypto", () => ({
  encryptByokKey: vi.fn(),
  hintFromKey: vi.fn(),
  validateByokKey: vi.fn(),
  isByokEncryptionConfigured: vi.fn().mockReturnValue(false),
  SUPPORTED_BYOK_PROVIDERS: [],
}));

const { default: billingRouter } = await import("./billing.js");

const app = express();
app.use(express.json());
app.use("/api", billingRouter);

const PLAN_CASES = [
  { tier: "creator", interval: "month", envKey: "STRIPE_PRICE_CREATOR_MONTHLY" },
  { tier: "creator", interval: "year", envKey: "STRIPE_PRICE_CREATOR_YEARLY" },
  { tier: "pro", interval: "month", envKey: "STRIPE_PRICE_PRO_MONTHLY" },
  { tier: "pro", interval: "year", envKey: "STRIPE_PRICE_PRO_YEARLY" },
] as const;

const SESSION_URL = "https://checkout.stripe.com/c/pay/test_session_123";

describe("POST /api/billing/checkout — price var configured", () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    const { getUncachableStripeClient } = await import("../lib/stripe-client");
    (getUncachableStripeClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      customers: { create: mockCustomerCreate },
      checkout: { sessions: { create: mockCheckoutCreate } },
    });
    mockCustomerCreate.mockResolvedValue({ id: "cus_test_abc" });
    mockCheckoutCreate.mockResolvedValue({ url: SESSION_URL });

    for (const { envKey } of PLAN_CASES) {
      savedEnv[envKey] = process.env[envKey];
      process.env[envKey] = `price_test_${envKey.toLowerCase()}`;
    }
  });

  afterAll(() => {
    for (const { envKey } of PLAN_CASES) {
      if (savedEnv[envKey] === undefined) {
        delete process.env[envKey];
      } else {
        process.env[envKey] = savedEnv[envKey];
      }
    }
  });

  for (const { tier, interval } of PLAN_CASES) {
    it(`returns 200 with a checkout URL for ${tier}/${interval}`, async () => {
      mockCheckoutCreate.mockClear();
      mockCustomerCreate.mockClear();

      const resp = await supertest(app).post("/api/billing/checkout").send({ tier, interval });

      expect(resp.status).toBe(200);
      expect(resp.body).toHaveProperty("url", SESSION_URL);
      expect(mockCheckoutCreate).toHaveBeenCalledTimes(1);
      const callArg = mockCheckoutCreate.mock.calls[0][0] as {
        line_items: Array<{ price: string }>;
        metadata: { tier: string; interval: string };
      };
      expect(callArg.line_items[0]?.price).toMatch(/^price_test_stripe_price_/);
      expect(callArg.metadata.tier).toBe(tier);
      expect(callArg.metadata.interval).toBe(interval);
    });
  }

  it("returns 503 when the price env var is absent for the requested plan", async () => {
    const savedVal = process.env.STRIPE_PRICE_CREATOR_MONTHLY;
    delete process.env.STRIPE_PRICE_CREATOR_MONTHLY;

    const resp = await supertest(app)
      .post("/api/billing/checkout")
      .send({ tier: "creator", interval: "month" });

    expect(resp.status).toBe(503);
    expect(resp.body.error).toMatch(/STRIPE_PRICE_CREATOR_MONTHLY/);

    process.env.STRIPE_PRICE_CREATOR_MONTHLY = savedVal;
  });

  it("returns 503 when Stripe client is not configured", async () => {
    const { getUncachableStripeClient } = await import("../lib/stripe-client");
    (getUncachableStripeClient as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);

    const resp = await supertest(app)
      .post("/api/billing/checkout")
      .send({ tier: "pro", interval: "month" });

    expect(resp.status).toBe(503);
    expect(resp.body.error).toMatch(/configured/i);
  });
});
