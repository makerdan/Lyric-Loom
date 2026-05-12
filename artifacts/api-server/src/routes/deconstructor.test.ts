import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

// Ensure server-side fallback (Poe) is considered configured by byok-resolver.
// The actual Poe client is mocked below.
process.env.POE_API_KEY = process.env.POE_API_KEY || "test-poe-key";

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-123";
    next();
  }),
}));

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

const VALID_AI_RESPONSE = {
  literalMeaning: "The speaker describes walking through a dark night.",
  metaphorEngine: {
    deviceType: "Metaphor",
    explanation: "Night is treated as a physical obstacle to move through.",
  },
  literaryDevices: ["Imagery", "Personification"],
  emotionalContribution: { mood: "Melancholic", intensity: 6, role: "Anchor" },
  cohesion: {
    score: 72,
    summary: "This line establishes the central mood and ties back to the chorus.",
  },
};

const { default: deconstructorRouter } = await import("./deconstructor.js");
const { requireAuth } = await import("../middleware/requireAuth.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", deconstructorRouter);

describe("POST /api/deconstructor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-123";
        next();
      },
    );
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(VALID_AI_RESPONSE) } }],
    });
  });

  describe("authentication", () => {
    it("returns 401 when the request is unauthenticated", async () => {
      vi.mocked(requireAuth).mockImplementationOnce(
        (_req: express.Request, res: express.Response) => {
          res.status(401).json({ error: "Unauthorized" });
        },
      );

      const response = await supertest(app)
        .post("/api/deconstructor")
        .send({ line: "Walk through the night" });

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ error: "Unauthorized" });
    });
  });

  describe("input validation", () => {
    it("returns 400 when no body is sent at all", async () => {
      const response = await supertest(app).post("/api/deconstructor");

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "line is required" });
    });

    it("returns 400 when body has no line field", async () => {
      const response = await supertest(app).post("/api/deconstructor").send({});

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "line is required" });
    });

    it("returns 400 when line is an empty string", async () => {
      const response = await supertest(app).post("/api/deconstructor").send({ line: "" });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "line is required" });
    });

    it("returns 400 when line is whitespace only", async () => {
      const response = await supertest(app).post("/api/deconstructor").send({ line: "   " });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "line is required" });
    });

    it("returns 400 when line is not a string", async () => {
      const response = await supertest(app).post("/api/deconstructor").send({ line: 99 });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "line is required" });
    });
  });

  describe("successful analysis", () => {
    it("returns 200 with the five-dimensional response schema", async () => {
      const response = await supertest(app)
        .post("/api/deconstructor")
        .send({ line: "Walk through the night" });

      expect(response.status).toBe(200);

      expect(typeof response.body.literalMeaning).toBe("string");
      expect(response.body.metaphorEngine).toMatchObject({
        deviceType: expect.any(String),
        explanation: expect.any(String),
      });
      expect(Array.isArray(response.body.literaryDevices)).toBe(true);
      expect(response.body.emotionalContribution).toMatchObject({
        mood: expect.any(String),
        intensity: expect.any(Number),
        role: expect.stringMatching(/^(Anchor|Pivot|Builder|Release)$/),
      });
      expect(response.body.cohesion).toMatchObject({
        score: expect.any(Number),
        summary: expect.any(String),
      });
    });

    it("forwards optional context fields to the AI prompt", async () => {
      await supertest(app)
        .post("/api/deconstructor")
        .send({
          line: "Walk through the night",
          sectionType: "chorus",
          lineIndex: 2,
          surroundingLines: ["Into the dark", "Never look back"],
          fullLyrics: "[Chorus]\nWalk through the night",
          songTitle: "Midnight Road",
        });

      expect(mockCreate).toHaveBeenCalledOnce();
      const call = mockCreate.mock.calls[0][0] as {
        messages: Array<{ role: string; content: string }>;
      };
      const userMsg = call.messages.find(
        (m) => typeof m.content === "string" && m.content.includes("Walk through the night"),
      );
      expect(userMsg?.content).toContain("chorus");
      expect(userMsg?.content).toContain("Midnight Road");
    });
  });

  describe("AI provider error handling", () => {
    it("falls back to Gemini-3.1-Pro when the primary AI client throws", async () => {
      // Primary throws once, fallback (next call) succeeds.
      mockCreate.mockRejectedValueOnce(new Error("Upstream connection refused"));

      const response = await supertest(app)
        .post("/api/deconstructor")
        .send({ line: "Walk through the night" });

      expect(response.status).toBe(200);
      expect(response.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
      expect(response.body.fallbackModel).toBe("Gemini-3.1-Pro");
      expect(response.body.literalMeaning).toBe(VALID_AI_RESPONSE.literalMeaning);
    });

    it("returns 502 ai_unavailable when both primary and fallback fail", async () => {
      mockCreate.mockRejectedValue(new Error("sk-secret-key-xyz connection refused"));

      const response = await supertest(app)
        .post("/api/deconstructor")
        .send({ line: "Walk through the night" });

      expect(response.status).toBe(502);
      expect(response.body).toMatchObject({
        error: "ai_unavailable",
        fallbackModel: "Gemini-3.1-Pro",
      });
      // Support correlation: requestId surfaces pino-http's req.id (or null
      // in this minimal test app where pino-http isn't mounted).
      expect(response.body).toHaveProperty("requestId");
      expect(response.body).not.toHaveProperty("stack");
      expect(JSON.stringify(response.body)).not.toContain("sk-secret-key-xyz");
      expect(JSON.stringify(response.body)).not.toContain("connection refused");
    });

    it("returns 502 with a plain-English error when the AI responds with malformed JSON", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "not valid json }{{{" } }],
      });

      const response = await supertest(app)
        .post("/api/deconstructor")
        .send({ line: "Walk through the night" });

      expect(response.status).toBe(502);
      expect(response.body).toMatchObject({
        error: "The AI returned an unreadable response. Please try again.",
      });
    });

    it("recovers when the AI wraps JSON in markdown fences and prose", async () => {
      const fenced =
        "Sure! Here is the analysis:\n```json\n" +
        JSON.stringify(VALID_AI_RESPONSE) +
        "\n```\nLet me know if you need more.";
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: fenced } }],
      });

      const response = await supertest(app)
        .post("/api/deconstructor")
        .send({ line: "Walk through the night" });

      expect(response.status).toBe(200);
      expect(response.body.literalMeaning).toBe(VALID_AI_RESPONSE.literalMeaning);
    });

    it("returns 502 with a plain-English error when AI response content is empty", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "" } }],
      });

      const response = await supertest(app)
        .post("/api/deconstructor")
        .send({ line: "Walk through the night" });

      expect(response.status).toBe(502);
      expect(response.body).toMatchObject({
        error: "The AI returned an unreadable response. Please try again.",
      });
    });
  });
});
