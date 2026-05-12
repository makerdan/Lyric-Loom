/**
 * Tests for the Stripe webhook secret misconfiguration guard.
 *
 * Strategy: mount the raw-body webhook handler from app.ts against a
 * supertest server with stripe-client mocked, then assert:
 *   1. Missing secret → 500 + specific log message (not a silent 400/throw)
 *   2. Secret present → handler proceeds (processStripeWebhook called)
 *
 * We import app directly and test it as a black box so the guard in app.ts
 * is covered end-to-end without needing a real Stripe signature.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";

/* ------------------------------------------------------------------ */
/* Mocks — must come before the dynamic import of app                  */
/* ------------------------------------------------------------------ */

const mockGetWebhookSecret = vi.fn();
const mockProcessStripeWebhook = vi.fn();
const mockLoggerError = vi.fn();

vi.mock("../lib/stripe-client", () => ({
  getWebhookSecret: mockGetWebhookSecret,
  getUncachableStripeClient: vi.fn().mockResolvedValue(null),
  getStripePublishableKey: vi.fn().mockResolvedValue(null),
  isStripeConfigured: vi.fn().mockResolvedValue(false),
}));

vi.mock("./billing", () => ({
  processStripeWebhook: mockProcessStripeWebhook,
  checkStripePriceConfig: vi.fn(),
}));

vi.mock("../lib/logger", () => ({
  logger: {
    error: mockLoggerError,
    info: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    child: vi.fn().mockReturnThis(),
  },
}));

vi.mock("../middleware/sanitizeBody", () => ({
  sanitizeBody: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../middlewares/clerkProxyMiddleware", () => ({
  CLERK_PROXY_PATH: "/__clerk",
  clerkProxyMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("@clerk/express", () => ({
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../routes", async () => {
  const { Router } = await import("express");
  return { default: Router() };
});

vi.mock("pino-http", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

/* ------------------------------------------------------------------ */
/* Import app after mocks are in place                                 */
/* ------------------------------------------------------------------ */

const { default: app } = await import("../app.js");

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

const DUMMY_PAYLOAD = Buffer.from(JSON.stringify({ type: "checkout.session.completed" }));
const DUMMY_SIG = "t=1234,v1=abc";

describe("POST /api/billing/webhook — webhook secret guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 500 and logs a clear error when STRIPE_WEBHOOK_SECRET is not configured", async () => {
    mockGetWebhookSecret.mockResolvedValue(null);

    const res = await supertest(app)
      .post("/api/billing/webhook")
      .set("stripe-signature", DUMMY_SIG)
      .set("Content-Type", "application/json")
      .send(DUMMY_PAYLOAD);

    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/not configured/i);

    const errorCalls = mockLoggerError.mock.calls.map((c) => c[0]);
    const hasExpectedLog = errorCalls.some(
      (msg) => typeof msg === "string" && msg.includes("STRIPE_WEBHOOK_SECRET not configured"),
    );
    expect(
      hasExpectedLog,
      "Expected logger.error to be called with the missing-secret message",
    ).toBe(true);

    expect(mockProcessStripeWebhook).not.toHaveBeenCalled();
  });

  it("returns 500 and logs a clear error when webhook secret is an empty string", async () => {
    mockGetWebhookSecret.mockResolvedValue("");

    const res = await supertest(app)
      .post("/api/billing/webhook")
      .set("stripe-signature", DUMMY_SIG)
      .set("Content-Type", "application/json")
      .send(DUMMY_PAYLOAD);

    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/not configured/i);
    expect(mockProcessStripeWebhook).not.toHaveBeenCalled();
  });

  it("calls processStripeWebhook when the secret is present", async () => {
    mockGetWebhookSecret.mockResolvedValue("whsec_test_secret");
    mockProcessStripeWebhook.mockResolvedValue(undefined);

    const res = await supertest(app)
      .post("/api/billing/webhook")
      .set("stripe-signature", DUMMY_SIG)
      .set("Content-Type", "application/json")
      .send(DUMMY_PAYLOAD);

    expect(mockProcessStripeWebhook).toHaveBeenCalledOnce();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true });
  });

  it("returns 400 when processStripeWebhook throws (e.g. bad signature)", async () => {
    mockGetWebhookSecret.mockResolvedValue("whsec_test_secret");
    mockProcessStripeWebhook.mockRejectedValue(new Error("No signatures found"));

    const res = await supertest(app)
      .post("/api/billing/webhook")
      .set("stripe-signature", DUMMY_SIG)
      .set("Content-Type", "application/json")
      .send(DUMMY_PAYLOAD);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/webhook error/i);
  });
});
