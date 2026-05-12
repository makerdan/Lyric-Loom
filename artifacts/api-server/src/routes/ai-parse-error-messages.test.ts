/**
 * Regression tests: AI parse failures must return a plain-English 502 body,
 * not a machine slug like "ai_parse_failed".
 *
 * Routes under test:
 *   - POST /api/overview/arc
 *   - POST /api/rhymesmith
 *   - POST /api/deconstructor
 *
 * Strategy: mock the AI client so every call returns syntactically invalid
 * JSON.  extractJsonFromAiResponse then throws AiJsonParseError, the route
 * catches it, and must respond with a human-readable message such as
 * "The AI returned an unreadable response. Please try again."
 *
 * Each test asserts:
 *   1. HTTP status is 502
 *   2. error field is the plain-English string (exact match)
 *   3. error field is NOT the old slug "ai_parse_failed"
 *   4. No internal detail or stack is leaked to the client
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
    (req as express.Request & { userId: string }).userId = "test-user-parse-err";
    next();
  }),
}));

/* ------------------------------------------------------------------ */
/* Rate-limit mock — pass-through                                      */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/aiRateLimit", () => ({
  aiRateLimit: (_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(),
}));

/* ------------------------------------------------------------------ */
/* planGate + quota mock                                               */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/planGate", () => ({
  planGate: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
  refundQuotaIfConsumed: vi.fn(async () => {}),
}));

/* ------------------------------------------------------------------ */
/* billing-service mock                                                */
/* ------------------------------------------------------------------ */

vi.mock("../lib/billing-service", () => ({
  refundConsumed: vi.fn().mockResolvedValue({ refundedUsage: 1, refundedAddOns: 0 }),
  checkAndConsume: vi.fn().mockResolvedValue({ allowed: true }),
}));

/* ------------------------------------------------------------------ */
/* drizzle-orm mock (needed by overview.ts for the db select chain)   */
/* ------------------------------------------------------------------ */

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
  count: vi.fn(() => ({ _type: "count" })),
  inArray: vi.fn(() => ({ _type: "inArray" })),
  desc: vi.fn(() => ({ _type: "desc" })),
}));

/* ------------------------------------------------------------------ */
/* @workspace/db mock (overview.ts accesses savedSongs)               */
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
/* AI client mock — one mockCreate covers primary + fallback          */
/* ------------------------------------------------------------------ */

const mockCreate = vi.fn();

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { chat: { completions: { create: mockCreate } } },
  createMoonshotClient: vi.fn(() => ({ chat: { completions: { create: mockCreate } } })),
  createPoeClient: vi.fn(() => ({ chat: { completions: { create: mockCreate } } })),
}));

/* ------------------------------------------------------------------ */
/* App setup (lazy imports after all mocks)                           */
/* ------------------------------------------------------------------ */

const { default: overviewRouter } = await import("./overview.js");
const { default: rhymesmithRouter } = await import("./rhymesmith.js");
const { default: deconstructorRouter } = await import("./deconstructor.js");
const { requireAuth } = await import("../middleware/requireAuth.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", overviewRouter);
app.use("/api", rhymesmithRouter);
app.use("/api", deconstructorRouter);

/* ------------------------------------------------------------------ */
/* Shared constants                                                    */
/* ------------------------------------------------------------------ */

const PLAIN_ENGLISH_502 = "The AI returned an unreadable response. Please try again.";

const MALFORMED_JSON = "not valid json }{{{ this is garbage";

const ARC_BODY = {
  sections: [
    { id: "v1", label: "Verse 1", lines: ["Walking through the night", "Stars above are bright"] },
    { id: "c1", label: "Chorus", lines: ["Take me home tonight"] },
  ],
};

const RHYMESMITH_BODY = {
  word: "night",
  lineText: "Walk through the night",
};

const DECONSTRUCTOR_BODY = {
  line: "Walk through the night",
};

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("AI parse failure → plain-English 502, never a machine slug", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-parse-err";
        next();
      },
    );
    // Default: AI call succeeds but the response body is unparseable JSON.
    // runAiCompletion returns the malformed string; extractJsonFromAiResponse
    // then throws AiJsonParseError, triggering the plain-English 502 path.
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: MALFORMED_JSON } }],
    });
  });

  /* ---------------------------------------------------------------- */
  /* POST /api/overview/arc                                            */
  /* ---------------------------------------------------------------- */

  describe("POST /api/overview/arc", () => {
    it("returns 502 with a plain-English error when the AI responds with malformed JSON", async () => {
      const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

      expect(res.status).toBe(502);
      expect(res.body.error).toBe(PLAIN_ENGLISH_502);
    });

    it("does NOT use the machine slug 'ai_parse_failed' as the error value", async () => {
      const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

      expect(res.status).toBe(502);
      expect(res.body.error).not.toBe("ai_parse_failed");
    });

    it("does not leak internal parse details or a stack trace to the client", async () => {
      const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

      expect(res.status).toBe(502);
      expect(res.body).not.toHaveProperty("stack");
      expect(res.body).not.toHaveProperty("detail");
    });

    it("returns 502 plain-English error even when the AI wraps garbage in JSON-like outer braces", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: '{ "sections": "this is not the right shape' } }],
      });

      const res = await supertest(app).post("/api/overview/arc").send(ARC_BODY);

      // The response is parseable JSON but missing the required .sections array:
      // the route should return a 502 with a plain-English message.
      expect(res.status).toBe(502);
      expect(typeof res.body.error).toBe("string");
      expect(res.body.error).not.toBe("ai_parse_failed");
    });
  });

  /* ---------------------------------------------------------------- */
  /* POST /api/rhymesmith                                              */
  /* ---------------------------------------------------------------- */

  describe("POST /api/rhymesmith", () => {
    it("returns 502 with a plain-English error when the AI responds with malformed JSON", async () => {
      const res = await supertest(app).post("/api/rhymesmith").send(RHYMESMITH_BODY);

      expect(res.status).toBe(502);
      expect(res.body.error).toBe(PLAIN_ENGLISH_502);
    });

    it("does NOT use the machine slug 'ai_parse_failed' as the error value", async () => {
      const res = await supertest(app).post("/api/rhymesmith").send(RHYMESMITH_BODY);

      expect(res.status).toBe(502);
      expect(res.body.error).not.toBe("ai_parse_failed");
    });

    it("does not leak internal parse details or a stack trace to the client", async () => {
      const res = await supertest(app).post("/api/rhymesmith").send(RHYMESMITH_BODY);

      expect(res.status).toBe(502);
      expect(res.body).not.toHaveProperty("stack");
      expect(res.body).not.toHaveProperty("detail");
    });
  });

  /* ---------------------------------------------------------------- */
  /* POST /api/deconstructor                                           */
  /* ---------------------------------------------------------------- */

  describe("POST /api/deconstructor", () => {
    it("returns 502 with a plain-English error when the AI responds with malformed JSON", async () => {
      const res = await supertest(app).post("/api/deconstructor").send(DECONSTRUCTOR_BODY);

      expect(res.status).toBe(502);
      expect(res.body.error).toBe(PLAIN_ENGLISH_502);
    });

    it("does NOT use the machine slug 'ai_parse_failed' as the error value", async () => {
      const res = await supertest(app).post("/api/deconstructor").send(DECONSTRUCTOR_BODY);

      expect(res.status).toBe(502);
      expect(res.body.error).not.toBe("ai_parse_failed");
    });

    it("does not leak internal parse details or a stack trace to the client", async () => {
      const res = await supertest(app).post("/api/deconstructor").send(DECONSTRUCTOR_BODY);

      expect(res.status).toBe(502);
      expect(res.body).not.toHaveProperty("stack");
      expect(res.body).not.toHaveProperty("detail");
    });

    it("returns 502 plain-English error when the AI responds with an empty string", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "" } }],
      });

      const res = await supertest(app).post("/api/deconstructor").send(DECONSTRUCTOR_BODY);

      expect(res.status).toBe(502);
      expect(res.body.error).toBe(PLAIN_ENGLISH_502);
      expect(res.body.error).not.toBe("ai_parse_failed");
    });
  });
});
