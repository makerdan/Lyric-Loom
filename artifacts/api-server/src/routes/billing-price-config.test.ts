import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("../lib/stripe-client", () => ({
  getUncachableStripeClient: vi.fn().mockResolvedValue(null),
  isStripeConfigured: vi.fn().mockResolvedValue(false),
  getWebhookSecret: vi.fn().mockReturnValue(null),
}));

vi.mock("@workspace/db", () => ({
  db: {},
  subscriptions: {},
  addOnCredits: {},
  billingEvents: {},
  byokKeys: {},
  eq: vi.fn(),
  and: vi.fn(),
  sql: vi.fn(),
}));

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

const REQUIRED_VARS = [
  "STRIPE_PRICE_CREATOR_MONTHLY",
  "STRIPE_PRICE_CREATOR_YEARLY",
  "STRIPE_PRICE_PRO_MONTHLY",
  "STRIPE_PRICE_PRO_YEARLY",
] as const;

describe("checkStripePriceConfig", () => {
  let saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const v of REQUIRED_VARS) {
      saved[v] = process.env[v];
      delete process.env[v];
    }
  });

  afterEach(() => {
    for (const v of REQUIRED_VARS) {
      if (saved[v] === undefined) {
        delete process.env[v];
      } else {
        process.env[v] = saved[v];
      }
    }
  });

  it("returns an empty array when all four STRIPE_PRICE_* vars are set", async () => {
    for (const v of REQUIRED_VARS) {
      process.env[v] = `price_test_${v}`;
    }
    const { checkStripePriceConfig } = await import("./billing");
    const missing = checkStripePriceConfig();
    expect(missing).toEqual([]);
  });

  it("returns every missing var name when none are set", async () => {
    const { checkStripePriceConfig } = await import("./billing");
    const missing = checkStripePriceConfig();
    expect(missing).toHaveLength(4);
    for (const v of REQUIRED_VARS) {
      expect(missing).toContain(v);
    }
  });

  it("returns only the missing vars when a subset is configured", async () => {
    process.env.STRIPE_PRICE_CREATOR_MONTHLY = "price_test_creator_m";
    process.env.STRIPE_PRICE_PRO_MONTHLY = "price_test_pro_m";
    const { checkStripePriceConfig } = await import("./billing");
    const missing = checkStripePriceConfig();
    expect(missing).toHaveLength(2);
    expect(missing).toContain("STRIPE_PRICE_CREATOR_YEARLY");
    expect(missing).toContain("STRIPE_PRICE_PRO_YEARLY");
    expect(missing).not.toContain("STRIPE_PRICE_CREATOR_MONTHLY");
    expect(missing).not.toContain("STRIPE_PRICE_PRO_MONTHLY");
  });

  it("returns a single missing var when exactly one is absent", async () => {
    for (const v of REQUIRED_VARS) {
      if (v !== "STRIPE_PRICE_PRO_YEARLY") {
        process.env[v] = `price_test_${v}`;
      }
    }
    const { checkStripePriceConfig } = await import("./billing");
    const missing = checkStripePriceConfig();
    expect(missing).toEqual(["STRIPE_PRICE_PRO_YEARLY"]);
  });
});
