/**
 * Integration tests for POST /api/style/refactor.
 *
 * Coverage focus (Task #415 — comprehensive AI route outage/fallback tests):
 *   1. Body validation rejects missing/empty `keywordStyles` with 400.
 *   2. Happy path returns 200 with the refactored keyword string.
 *   3. AI provider fallback — primary throws → fallback (Gemini-3.1-Pro)
 *      succeeds → 200 with `X-AI-Fallback` header.
 *   4. AI provider total outage — both primary and fallback fail → 502
 *      `ai_unavailable` with the standard error envelope and request id.
 *   5. Malformed AI response — primary returns non-JSON → 422 ai_parse_failed.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

process.env.POE_API_KEY = process.env.POE_API_KEY || "test-poe-key";

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-styleref";
    next();
  }),
}));

vi.mock("../middleware/aiRateLimit", () => ({
  aiRateLimit: (_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(),
}));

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

const VALID_AI_RESPONSE = {
  keywordStyles: "indie folk, acoustic, lo-fi, melancholic",
};

const { default: styleRefactorRouter } = await import("./style-refactor.js");
const { requireAuth } = await import("../middleware/requireAuth.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", styleRefactorRouter);

const VALID_BODY = { keywordStyles: "indie, indie folk, acoustic, lo-fi, sad, sad" };

describe("POST /api/style/refactor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-styleref";
        next();
      },
    );
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(VALID_AI_RESPONSE) } }],
    });
  });

  describe("input validation", () => {
    it("returns 400 when keywordStyles is missing", async () => {
      const res = await supertest(app).post("/api/style/refactor").send({});
      expect(res.status).toBe(400);
    });

    it("returns 400 when keywordStyles is an empty string", async () => {
      const res = await supertest(app).post("/api/style/refactor").send({ keywordStyles: "" });
      expect(res.status).toBe(400);
    });
  });

  describe("happy path", () => {
    it("returns 200 with the refactored keyword string", async () => {
      const res = await supertest(app).post("/api/style/refactor").send(VALID_BODY);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ keywordStyles: VALID_AI_RESPONSE.keywordStyles });
    });
  });

  describe("AI provider error handling", () => {
    it("falls back to Gemini-3.1-Pro and returns 200 with X-AI-Fallback header when primary throws", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Primary upstream timeout"));

      const res = await supertest(app).post("/api/style/refactor").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
      expect(res.body.keywordStyles).toBe(VALID_AI_RESPONSE.keywordStyles);
    });

    it("returns 502 ai_unavailable when both primary and fallback fail", async () => {
      mockCreate.mockRejectedValue(new Error("sk-secret-key connection refused"));

      const res = await supertest(app).post("/api/style/refactor").send(VALID_BODY);

      expect(res.status).toBe(502);
      expect(res.body).toMatchObject({
        error: "ai_unavailable",
        fallbackModel: "Gemini-3.1-Pro",
      });
      expect(res.body).toHaveProperty("requestId");
      expect(JSON.stringify(res.body)).not.toContain("sk-secret-key");
      expect(JSON.stringify(res.body)).not.toContain("connection refused");
    });

    it("returns 422 when the AI response is malformed JSON", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "totally not json" } }],
      });

      const res = await supertest(app).post("/api/style/refactor").send(VALID_BODY);

      expect(res.status).toBe(422);
      expect(res.body).toHaveProperty("error");
    });
  });
});
