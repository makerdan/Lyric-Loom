/**
 * Integration tests for POST /api/rhymesmith.
 *
 * Strategy: mock auth, planGate, and the OpenAI client at the transport level
 * so the real circuit breaker + runAiCompletion flow executes.  Tests verify:
 *   1. Fallback success — primary client throws, fallback (Poe) succeeds →
 *      200 with X-AI-Fallback header and fallbackModel in the JSON body.
 *   2. Total outage — both primary and fallback throw → 502 ai_unavailable.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

process.env.MOONSHOT_API_KEY = process.env.MOONSHOT_API_KEY || "test-moonshot-key";
process.env.POE_API_KEY = process.env.POE_API_KEY || "test-poe-key";

/* ------------------------------------------------------------------ */
/* Auth mock                                                           */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-rs";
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
/* planGate + quota mock — forwards refundQuotaIfConsumed to billing  */
/* mock so quota-chain assertions can be layered on top               */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/planGate", () => ({
  planGate: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
  refundQuotaIfConsumed: vi.fn(async () => {
    await mockRefundConsumed({
      userId: "test-user-rhymesmith",
      counter: "rhymesmith",
      periodKey: "2026-01",
      usageInc: 1,
      addOnDebits: [],
    });
  }),
}));

/* ------------------------------------------------------------------ */
/* aiRateLimit — pass-through in tests                                 */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/aiRateLimit", () => ({
  aiRateLimit: (_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(),
}));

/* ------------------------------------------------------------------ */
/* AI client mock — single mockCreate covers primary and fallback      */
/* ------------------------------------------------------------------ */

const mockCreate = vi.fn();
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: {
    chat: { completions: { create: mockCreate } },
  },
  createMoonshotClient: vi.fn(() => ({
    chat: { completions: { create: mockCreate } },
  })),
  createPoeClient: vi.fn(() => ({
    chat: { completions: { create: mockCreate } },
  })),
}));

/* ------------------------------------------------------------------ */
/* App setup (lazy import after mocks)                                 */
/* ------------------------------------------------------------------ */

import { refundQuotaIfConsumed } from "../middleware/planGate.js";

const { default: rhymesmithRouter } = await import("./rhymesmith.js");
const { requireAuth } = await import("../middleware/requireAuth.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", rhymesmithRouter);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const VALID_BODY = {
  word: "night",
  lineText: "Walk through the night",
};

const VALID_AI_RESPONSE = {
  enrichedSuggestions: {
    perfect: [{ word: "light", syllableMatch: 3, thematicFit: 2, emotionalTone: 2 }],
    slant: [],
    multisyllabic: [],
    internal: [],
    rhymingSynonyms: [{ word: "moonlight", syllableMatch: 2, thematicFit: 3, emotionalTone: 3 }],
    plainSynonyms: [{ word: "darkness", syllableMatch: 1, thematicFit: 3, emotionalTone: 2 }],
  },
  sampleLines: {
    light: "She fades into the fading light",
  },
};

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("POST /api/rhymesmith", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-rs";
        next();
      },
    );
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(VALID_AI_RESPONSE) } }],
    });
  });

  /* ---------------------------------------------------------------- */
  /* Happy path                                                        */
  /* ---------------------------------------------------------------- */

  describe("happy path", () => {
    it("returns 200 with enrichedSuggestions and sampleLines", async () => {
      const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("enrichedSuggestions");
      expect(res.body).toHaveProperty("sampleLines");
    });

    it("preserves matchedAs on rhymingSynonyms when the AI includes it", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                enrichedSuggestions: {
                  perfect: [],
                  slant: [],
                  multisyllabic: [],
                  internal: [],
                  assonance: [],
                  consonance: [],
                  rhymingSynonyms: [
                    {
                      word: "led",
                      syllableMatch: 3,
                      thematicFit: 2,
                      emotionalTone: 2,
                      matchedAs: "red",
                    },
                  ],
                  plainSynonyms: [],
                },
                sampleLines: {},
              }),
            },
          },
        ],
      });

      const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

      expect(res.status).toBe(200);
      const synonyms = res.body.enrichedSuggestions.rhymingSynonyms as Array<{
        word: string;
        matchedAs?: string;
      }>;
      expect(synonyms[0].matchedAs).toBe("red");
    });

    it("preserves matchedAs on plainSynonyms when the AI includes it", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                enrichedSuggestions: {
                  perfect: [],
                  slant: [],
                  multisyllabic: [],
                  internal: [],
                  assonance: [],
                  consonance: [],
                  rhymingSynonyms: [],
                  plainSynonyms: [
                    {
                      word: "peruse",
                      syllableMatch: 2,
                      thematicFit: 3,
                      emotionalTone: 2,
                      matchedAs: "reed",
                    },
                  ],
                },
                sampleLines: {},
              }),
            },
          },
        ],
      });

      const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

      expect(res.status).toBe(200);
      const synonyms = res.body.enrichedSuggestions.plainSynonyms as Array<{
        word: string;
        matchedAs?: string;
      }>;
      expect(synonyms[0].matchedAs).toBe("reed");
    });

    it("returns 200 and omits matchedAs when AI does not include it (primary pronunciation)", async () => {
      const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

      expect(res.status).toBe(200);
      const synonyms = res.body.enrichedSuggestions.rhymingSynonyms as Array<{
        word: string;
        matchedAs?: string;
      }>;
      expect(synonyms[0]).not.toHaveProperty("matchedAs");
    });

    it("returns 502 when AI response fails schema validation", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                enrichedSuggestions: {
                  perfect: [
                    {
                      word: "light",
                      syllableMatch: "wrong-type",
                      thematicFit: 2,
                      emotionalTone: 2,
                    },
                  ],
                },
                sampleLines: {},
              }),
            },
          },
        ],
      });

      const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

      expect(res.status).toBe(502);
      expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
      expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "rhymesmith", reason: "ai_parse_failed" }),
      );
    });
  });

  /* ---------------------------------------------------------------- */
  /* Input validation                                                  */
  /* ---------------------------------------------------------------- */

  describe("input validation", () => {
    it("returns 400 when word is missing", async () => {
      const res = await supertest(app)
        .post("/api/rhymesmith")
        .send({ lineText: "Walk through the night" });
      expect(res.status).toBe(400);
    });

    it("returns 400 when lineText is missing", async () => {
      const res = await supertest(app).post("/api/rhymesmith").send({ word: "night" });
      expect(res.status).toBe(400);
    });
  });

  /* ---------------------------------------------------------------- */
  /* AI provider error handling                                        */
  /* ---------------------------------------------------------------- */

  describe("AI provider error handling", () => {
    it("falls back to Gemini-3.1-Pro and returns 200 with X-AI-Fallback header when primary throws", async () => {
      // Primary throws once; fallback (Poe / Gemini) call succeeds.
      mockCreate.mockRejectedValueOnce(new Error("Primary upstream timeout"));

      const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
      expect(res.body.fallbackModel).toBe("Gemini-3.1-Pro");
      expect(res.body).toHaveProperty("enrichedSuggestions");
    });

    it("returns 502 ai_unavailable when both primary and fallback fail", async () => {
      // Reject every call so neither primary nor fallback succeeds.
      mockCreate.mockRejectedValue(new Error("sk-secret-key connection refused"));

      const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

      expect(res.status).toBe(502);
      expect(res.body).toMatchObject({
        error: "ai_unavailable",
        fallbackModel: "Gemini-3.1-Pro",
      });
      expect(res.body).toHaveProperty("requestId");
      // Sensitive error detail must not leak to the client.
      expect(JSON.stringify(res.body)).not.toContain("sk-secret-key");
      expect(JSON.stringify(res.body)).not.toContain("connection refused");
    });

    it("returns 502 with a plain-English error when the AI responds with malformed JSON", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "not valid json }{{{" } }],
      });

      const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

      expect(res.status).toBe(502);
      expect(res.body).toMatchObject({
        error: "The AI returned an unreadable response. Please try again.",
      });
    });
  });
});

/* ------------------------------------------------------------------ */
/* Task #401 — refund regression                                        */
/* Verifies refundQuotaIfConsumed is invoked on every failure path so  */
/* that a future edit to the error handler can't silently skip it.     */
/* ------------------------------------------------------------------ */

describe("Task #401 — refund regression — POST /api/rhymesmith", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-rs";
        next();
      },
    );
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(VALID_AI_RESPONSE) } }],
    });
  });

  it("calls refundQuotaIfConsumed with ai_unavailable when both providers fail", async () => {
    mockCreate.mockRejectedValue(new Error("All providers down"));

    const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

    expect(res.status).toBe(502);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "rhymesmith", reason: "ai_unavailable" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("calls refundQuotaIfConsumed with ai_parse_failed when the AI returns malformed JSON", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "not valid json }{{{" } }],
    });

    const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

    expect(res.status).toBe(502);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "rhymesmith", reason: "ai_parse_failed" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("does NOT call refundQuotaIfConsumed on the happy path", async () => {
    const res = await supertest(app).post("/api/rhymesmith").send(VALID_BODY);

    expect(res.status).toBe(200);
    expect(vi.mocked(refundQuotaIfConsumed)).not.toHaveBeenCalled();
    expect(mockRefundConsumed).not.toHaveBeenCalled();
  });
});
