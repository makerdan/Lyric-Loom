/**
 * Integration tests for the two overview routes NOT covered by
 * overview.explainer.test.ts:
 *   - POST /api/overview/arc
 *   - POST /api/overview/suggest-section
 *
 * For each route we verify:
 *   (a) fallback-success — primary AI throws, fallback (Poe) succeeds →
 *       200 with X-AI-Fallback header and fallbackModel in JSON body.
 *   (b) total outage — both primary and fallback fail →
 *       - arc:            502 ai_unavailable  (hard fail)
 *       - suggest-section: 200 with template lines (soft-fail / degraded)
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
    (req as express.Request & { userId: string }).userId = "test-user-ov";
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
      userId: "test-user-arc",
      counter: "overview_arc",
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
/* drizzle-orm helpers mock (used by suggest-section when songId set)  */
/* ------------------------------------------------------------------ */

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
  count: vi.fn(() => ({ _type: "count" })),
  inArray: vi.fn(() => ({ _type: "inArray" })),
  desc: vi.fn(() => ({ _type: "desc" })),
}));

/* ------------------------------------------------------------------ */
/* @workspace/db mock                                                  */
/* ------------------------------------------------------------------ */

vi.mock("@workspace/db", () => ({
  db: {
    select: vi.fn(() => ({
      from: () => ({ where: () => ({ limit: () => Promise.resolve([]) }) }),
    })),
    update: vi.fn(),
  },
  savedSongs: { id: {}, userId: {}, lyrics: {}, keywordStyles: {}, styleDescription: {} },
  byokKeys: { id: {}, userId: {}, provider: {}, encryptedKey: {}, validatedAt: {} },
}));

/* ------------------------------------------------------------------ */
/* AI client mock                                                      */
/* ------------------------------------------------------------------ */

const mockCreate = vi.fn();
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { chat: { completions: { create: mockCreate } } },
  createMoonshotClient: vi.fn(() => ({
    chat: { completions: { create: mockCreate } },
  })),
  createPoeClient: vi.fn(() => ({
    chat: { completions: { create: mockCreate } },
  })),
}));

/* ------------------------------------------------------------------ */
/* App setup                                                           */
/* ------------------------------------------------------------------ */

import { refundQuotaIfConsumed } from "../middleware/planGate.js";

const { default: overviewRouter } = await import("./overview.js");
const { requireAuth } = await import("../middleware/requireAuth.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", overviewRouter);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const TEST_USER = "test-user-ov";

const ARC_BODY = {
  sections: [
    { id: "v1", label: "Verse 1", lines: ["Walking through the night", "Stars above are bright"] },
    { id: "c1", label: "Chorus", lines: ["Take me home tonight", "Let the music ignite"] },
  ],
};

const ARC_AI_RESPONSE = {
  sections: [
    { id: "v1", role: "Setup", rationale: "Establishes the nocturnal journey." },
    { id: "c1", role: "Emotional Peak", rationale: "Chorus brings the emotional climax." },
  ],
};

const SUGGEST_BODY = {
  sectionType: "chorus",
  lyrics: "Walking through the night, stars above me bright",
  keywordStyles: "indie, acoustic",
};

const SUGGEST_AI_RESPONSE = {
  lines: ["This is the moment we've been waiting for", "Feel the music in your soul"],
};

/* ------------------------------------------------------------------ */
/* Tests — POST /api/overview/arc                                      */
/* ------------------------------------------------------------------ */

describe("POST /api/overview/arc — AI provider error handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = TEST_USER;
        next();
      },
    );
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(ARC_AI_RESPONSE) } }],
    });
  });

  it("returns 200 with X-AI-Fallback header and fallbackModel when primary throws", async () => {
    mockCreate.mockRejectedValueOnce(new Error("Primary provider down"));

    const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

    expect(res.status).toBe(200);
    expect(res.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
    expect(res.body.fallbackModel).toBe("Gemini-3.1-Pro");
    expect(Array.isArray(res.body.sections)).toBe(true);
    expect(res.body.sections).toHaveLength(2);
  });

  it("returns 502 ai_unavailable when both primary and fallback fail", async () => {
    mockCreate.mockRejectedValue(new Error("All providers down"));

    const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({
      error: "ai_unavailable",
      fallbackModel: "Gemini-3.1-Pro",
    });
    expect(res.body).toHaveProperty("requestId");
  });

  it("returns 200 with section roles on the happy path", async () => {
    const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.sections)).toBe(true);
    expect(res.body.sections[0]).toMatchObject({ id: "v1", role: "Setup" });
  });

  it("returns 400 when sections array is empty", async () => {
    const res = await supertest(app).post("/api/overview/arc").send({ sections: [] });
    expect(res.status).toBe(400);
  });
});

/* ------------------------------------------------------------------ */
/* Tests — POST /api/overview/suggest-section                          */
/* ------------------------------------------------------------------ */

describe("POST /api/overview/suggest-section — AI provider error handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = TEST_USER;
        next();
      },
    );
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(SUGGEST_AI_RESPONSE) } }],
    });
  });

  it("returns 200 with X-AI-Fallback header and fallbackModel when primary throws", async () => {
    mockCreate.mockRejectedValueOnce(new Error("Primary provider timeout"));

    const res = await supertest(app).post("/api/overview/suggest-section").send(SUGGEST_BODY);

    expect(res.status).toBe(200);
    expect(res.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
    expect(res.body.fallbackModel).toBe("Gemini-3.1-Pro");
    expect(Array.isArray(res.body.lines)).toBe(true);
    expect(res.body.lines.length).toBeGreaterThan(0);
  });

  it("degrades to template lines (200) when both primary and fallback fail", async () => {
    mockCreate.mockRejectedValue(new Error("All AI providers down"));

    const res = await supertest(app).post("/api/overview/suggest-section").send(SUGGEST_BODY);

    // suggest-section intentionally soft-fails to template lines instead of 502.
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.lines)).toBe(true);
    expect(res.body.lines.length).toBeGreaterThan(0);
    // No fallback header on total outage (no successful fallback call).
    expect(res.headers["x-ai-fallback"]).toBeUndefined();
    // No fallbackModel in body when AI is completely down.
    expect(res.body.fallbackModel).toBeUndefined();
  });

  it("returns 200 with AI-generated lines on the happy path", async () => {
    const res = await supertest(app).post("/api/overview/suggest-section").send(SUGGEST_BODY);

    expect(res.status).toBe(200);
    expect(res.body.label).toBe("Chorus");
    expect(Array.isArray(res.body.lines)).toBe(true);
    expect(res.body.lines[0]).toContain("waiting for");
  });

  it("returns 400 when sectionType is invalid", async () => {
    const res = await supertest(app)
      .post("/api/overview/suggest-section")
      .send({ sectionType: "not-a-valid-type" });
    expect(res.status).toBe(400);
  });
});

/* ------------------------------------------------------------------ */
/* Task #401 — refund regression                                        */
/* Verifies refundQuotaIfConsumed is invoked on every failure path for  */
/* /api/overview/arc so that a future edit can't silently skip it.     */
/* ------------------------------------------------------------------ */

describe("Task #401 — refund regression — POST /api/overview/arc", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = TEST_USER;
        next();
      },
    );
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(ARC_AI_RESPONSE) } }],
    });
  });

  it("calls refundQuotaIfConsumed with ai_unavailable when both AI providers fail", async () => {
    mockCreate.mockRejectedValue(new Error("All providers down"));

    const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

    expect(res.status).toBe(502);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "overview/arc", reason: "ai_unavailable" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("calls refundQuotaIfConsumed with ai_parse_failed when the AI returns malformed JSON", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "not valid json }{{{" } }],
    });

    const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

    expect(res.status).toBe(502);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "overview/arc", reason: "ai_parse_failed" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("does NOT call refundQuotaIfConsumed on the happy path", async () => {
    const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

    expect(res.status).toBe(200);
    expect(vi.mocked(refundQuotaIfConsumed)).not.toHaveBeenCalled();
    expect(mockRefundConsumed).not.toHaveBeenCalled();
  });
});
