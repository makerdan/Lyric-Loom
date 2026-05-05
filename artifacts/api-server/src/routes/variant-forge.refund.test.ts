/**
 * Task #401 — refund regression for POST /api/variant-forge.
 *
 * Verifies that refundQuotaIfConsumed is called with the correct
 * partialRefund count on every failure path that can occur AFTER
 * planGate has already consumed quota:
 *   1. BYOK key missing → full refund, reason: byok_required
 *   2. All requested flavors fail (AI unavailable) → full refund,
 *      reason: all_flavors_failed, partialRefund = flavorCount
 *   3. One of two flavors fails (malformed JSON parse) → partial refund,
 *      reason: partial_flavors_failed, partialRefund = 1
 *
 * On the happy path the function must NOT be called.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

/* ------------------------------------------------------------------ */
/* Auth mock                                                           */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-vf-refund";
    next();
  }),
}));

/* ------------------------------------------------------------------ */
/* billing-service spy — verifies the refund chain reaches billing    */
/* ------------------------------------------------------------------ */

const mockRefundConsumed = vi.fn().mockResolvedValue({ refundedUsage: 1, refundedAddOns: 0 });

vi.mock("../lib/billing-service", () => ({
  refundConsumed: (...args: unknown[]) => mockRefundConsumed(...args),
  checkAndConsume: vi.fn().mockResolvedValue({ allowed: true }),
}));

/* ------------------------------------------------------------------ */
/* planGate — expose refundQuotaIfConsumed as a spy; forwards to      */
/* billing-service mock so quota-chain assertions are possible        */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/planGate", () => ({
  planGate: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
  refundQuotaIfConsumed: vi.fn(async () => {
    await mockRefundConsumed({
      userId: "test-user-vf-refund",
      counter: "variant_forge_run",
      periodKey: "2026-01",
      usageInc: 1,
      addOnDebits: [],
    });
  }),
}));

/* ------------------------------------------------------------------ */
/* aiRateLimit — pass-through                                          */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/aiRateLimit", () => ({
  aiRateLimit: (_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(),
}));

/* ------------------------------------------------------------------ */
/* byok-resolver — controlled per-test                                */
/* ------------------------------------------------------------------ */

const mockResolveAiClient = vi.fn();

vi.mock("../lib/byok-resolver", () => ({
  resolveAiClient: (...args: unknown[]) => mockResolveAiClient(...args),
  BYOKRequiredError: class BYOKRequiredError extends Error {
    constructor(provider: string, model: string) {
      super(`No key configured for ${provider}/${model}`);
      this.name = "BYOKRequiredError";
    }
  },
  byokErrorResponse: vi.fn(() => ({ status: 402, body: { error: "byok_required" } })),
}));

/* ------------------------------------------------------------------ */
/* AI client mock                                                      */
/* ------------------------------------------------------------------ */

const mockCreate = vi.fn();

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { chat: { completions: { create: mockCreate } } },
  createMoonshotClient: vi.fn(() => ({ chat: { completions: { create: mockCreate } } })),
  createPoeClient: vi.fn(() => ({ chat: { completions: { create: mockCreate } } })),
}));

/* ------------------------------------------------------------------ */
/* App setup (lazy import after all mocks)                             */
/* ------------------------------------------------------------------ */

import { refundQuotaIfConsumed } from "../middleware/planGate.js";

const { default: variantForgeRouter } = await import("./variant-forge.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", variantForgeRouter);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const SAMPLE_LINES = ["Walk through the night", "Stars align in the sky"];

function goodAiResponse(lines: string[]) {
  return {
    choices: [{ message: { content: JSON.stringify({ lines, thematicAlignment: 75 }) } }],
  };
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("POST /api/variant-forge — Task #401 refund regression", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    mockResolveAiClient.mockResolvedValue({
      client: { chat: { completions: { create: mockCreate } } },
      model: "kimi-k2.5",
    });
    mockCreate.mockResolvedValue(goodAiResponse(["Dance in the dark", "Constellations align"]));
  });

  it("calls refundQuotaIfConsumed with byok_required when BYOK key is missing", async () => {
    const { BYOKRequiredError } = await import("../lib/byok-resolver.js");
    mockResolveAiClient.mockRejectedValueOnce(new BYOKRequiredError("moonshot", "kimi-k2.5"));

    const res = await supertest(app)
      .post("/api/variant-forge")
      .send({ lines: SAMPLE_LINES, flavorIds: ["darker"] });

    expect(res.status).toBe(402);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "variant-forge", reason: "byok_required" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("calls refundQuotaIfConsumed with all_flavors_failed when all 2 requested flavors fail", async () => {
    mockCreate.mockRejectedValue(new Error("All AI providers down"));

    const res = await supertest(app)
      .post("/api/variant-forge")
      .send({ lines: SAMPLE_LINES, flavorIds: ["darker", "catchier"] });

    expect(res.status).toBe(200);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        route: "variant-forge",
        reason: "all_flavors_failed",
        partialRefund: 2,
      }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("calls refundQuotaIfConsumed with partial_flavors_failed when one of two flavors returns malformed JSON", async () => {
    // First AI call (for first flavor) gets malformed JSON → parseFailed.
    // Subsequent calls (for second flavor) get valid JSON → success.
    mockCreate
      .mockResolvedValueOnce({ choices: [{ message: { content: "not valid json {{{" } }] })
      .mockResolvedValue(goodAiResponse(["Dance in the dark", "Constellations align"]));

    const res = await supertest(app)
      .post("/api/variant-forge")
      .send({ lines: SAMPLE_LINES, flavorIds: ["darker", "catchier"] });

    expect(res.status).toBe(200);
    expect(res.body.partialFailure).toBe(true);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        route: "variant-forge",
        reason: "partial_flavors_failed",
        partialRefund: 1,
      }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("does NOT call refundQuotaIfConsumed when all flavors succeed", async () => {
    const res = await supertest(app)
      .post("/api/variant-forge")
      .send({ lines: SAMPLE_LINES, flavorIds: ["darker"] });

    expect(res.status).toBe(200);
    expect(vi.mocked(refundQuotaIfConsumed)).not.toHaveBeenCalled();
    expect(mockRefundConsumed).not.toHaveBeenCalled();
  });
});
