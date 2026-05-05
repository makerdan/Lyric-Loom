/**
 * Task #401 — refund regression for POST /api/deconstructor.
 *
 * Verifies that refundQuotaIfConsumed is called (exactly once) on every
 * failure path that can occur AFTER planGate has already consumed quota:
 *   1. BYOK key missing / model requires a user-supplied key
 *   2. Both primary and fallback AI providers unavailable
 *   3. AI response is not parseable JSON (AiJsonParseError)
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
    (req as express.Request & { userId: string }).userId = "test-user-decon-refund";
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
      userId: "test-user-decon-refund",
      counter: "deconstructor",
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

const { default: deconstructorRouter } = await import("./deconstructor.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", deconstructorRouter);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const VALID_BODY = { line: "Walk through the night" };

const VALID_AI_RESPONSE = {
  literalMeaning: "The speaker describes walking at night.",
  metaphorEngine: { deviceType: "Metaphor", explanation: "Night as an obstacle." },
  literaryDevices: ["Imagery"],
  emotionalContribution: { mood: "Melancholic", intensity: 6, role: "Anchor" },
  cohesion: { score: 72, summary: "Sets the mood." },
};

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("POST /api/deconstructor — Task #401 refund regression", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    mockResolveAiClient.mockResolvedValue({
      client: { chat: { completions: { create: mockCreate } } },
      model: "kimi-k2.5",
    });
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(VALID_AI_RESPONSE) } }],
    });
  });

  it("calls refundQuotaIfConsumed with byok_required when BYOK key is missing", async () => {
    const { BYOKRequiredError } = await import("../lib/byok-resolver.js");
    mockResolveAiClient.mockRejectedValueOnce(new BYOKRequiredError("moonshot", "kimi-k2.5"));

    const res = await supertest(app).post("/api/deconstructor").send(VALID_BODY);

    expect(res.status).toBe(402);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "deconstructor", reason: "byok_required" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("calls refundQuotaIfConsumed with ai_unavailable when both AI providers fail", async () => {
    mockCreate.mockRejectedValue(new Error("All providers down"));

    const res = await supertest(app).post("/api/deconstructor").send(VALID_BODY);

    expect(res.status).toBe(502);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "deconstructor", reason: "ai_unavailable" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("calls refundQuotaIfConsumed with ai_parse_failed when the AI returns malformed JSON", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "not valid json }{{{" } }],
    });

    const res = await supertest(app).post("/api/deconstructor").send(VALID_BODY);

    expect(res.status).toBe(502);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "deconstructor", reason: "ai_parse_failed" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("does NOT call refundQuotaIfConsumed on the happy path", async () => {
    const res = await supertest(app).post("/api/deconstructor").send(VALID_BODY);

    expect(res.status).toBe(200);
    expect(vi.mocked(refundQuotaIfConsumed)).not.toHaveBeenCalled();
    expect(mockRefundConsumed).not.toHaveBeenCalled();
  });
});
