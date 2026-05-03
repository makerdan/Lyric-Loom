import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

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

const VALID_SUGGESTIONS = [
  {
    type: "Structure",
    title: "Restructure the bridge for impact",
    detail: "The bridge arrives too early and diffuses tension. Move it after the second chorus.",
  },
  {
    type: "Motif",
    title: "Anchor a recurring water motif",
    detail: "Introduce water imagery in verse one and echo it in the final chorus.",
  },
  {
    type: "Rhyme",
    title: "Replace forced end-rhymes",
    detail: "Several rhymes feel strained. Try slant rhymes to ease the flow.",
  },
  {
    type: "Emotion",
    title: "Heighten the pre-chorus urgency",
    detail: "The pre-chorus lacks forward momentum. Add a sense of impending release.",
  },
  {
    type: "Imagery",
    title: "Ground abstract lines in concrete imagery",
    detail: "Replace vague emotional statements with specific sensory details.",
  },
];

const VALID_AI_RESPONSE = {
  suggestions: VALID_SUGGESTIONS,
};

const { default: evolveRouter } = await import("./evolve.js");
const { requireAuth } = await import("../middleware/requireAuth.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", evolveRouter);

describe("POST /api/evolve", () => {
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
        .post("/api/evolve")
        .send({ lyrics: "Walk through the night\nInto the dark" });

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ error: "Unauthorized" });
    });
  });

  describe("input validation", () => {
    it("returns 400 when no body is sent at all", async () => {
      const response = await supertest(app).post("/api/evolve");

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "lyrics is required" });
    });

    it("returns 400 when body has no lyrics field", async () => {
      const response = await supertest(app).post("/api/evolve").send({});

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "lyrics is required" });
    });

    it("returns 400 when lyrics is an empty string", async () => {
      const response = await supertest(app).post("/api/evolve").send({ lyrics: "" });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "lyrics is required" });
    });

    it("returns 400 when lyrics is whitespace only", async () => {
      const response = await supertest(app).post("/api/evolve").send({ lyrics: "   " });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "lyrics is required" });
    });

    it("returns 400 when lyrics is not a string", async () => {
      const response = await supertest(app).post("/api/evolve").send({ lyrics: 42 });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: "lyrics is required" });
    });
  });

  describe("successful instant pass (no deepPass)", () => {
    it("returns 200 with a suggestions array", async () => {
      const response = await supertest(app)
        .post("/api/evolve")
        .send({ lyrics: "Walk through the night\nInto the dark" });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.suggestions)).toBe(true);
    });

    it("returns suggestions with the expected shape", async () => {
      const response = await supertest(app)
        .post("/api/evolve")
        .send({ lyrics: "Walk through the night\nInto the dark" });

      expect(response.status).toBe(200);
      for (const suggestion of response.body.suggestions) {
        expect(["Structure", "Motif", "Rhyme", "Emotion", "Imagery"]).toContain(suggestion.type);
        expect(typeof suggestion.title).toBe("string");
        expect(typeof suggestion.detail).toBe("string");
      }
    });

    it("sends lyrics and metadata to the AI prompt", async () => {
      await supertest(app)
        .post("/api/evolve")
        .send({
          lyrics: "Walk through the night\nInto the dark",
          metadata: { title: "Midnight Road", genre: "Pop" },
        });

      expect(mockCreate).toHaveBeenCalledOnce();
      const call = mockCreate.mock.calls[0][0] as {
        messages: Array<{ role: string; content: string }>;
      };
      const userMsg = call.messages.find(
        (m) => typeof m.content === "string" && m.content.includes("Walk through the night"),
      );
      expect(userMsg?.content).toContain("Midnight Road");
    });
  });

  describe("deep pass suggestion validation", () => {
    it("returns 400 when a suggestion has an invalid type", async () => {
      const bad = VALID_SUGGESTIONS.map((s, i) => (i === 2 ? { ...s, type: "Vibe" } : s));
      const response = await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: bad,
      });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/type/i);
      expect(response.body.error).toContain("Structure, Motif, Rhyme, Emotion, Imagery");
    });

    it("returns 400 when a suggestion has an empty title", async () => {
      const bad = VALID_SUGGESTIONS.map((s, i) => (i === 0 ? { ...s, title: "" } : s));
      const response = await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: bad,
      });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/title/i);
    });

    it("returns 400 when a suggestion has a whitespace-only title", async () => {
      const bad = VALID_SUGGESTIONS.map((s, i) => (i === 1 ? { ...s, title: "   " } : s));
      const response = await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: bad,
      });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/title/i);
    });

    it("returns 400 when a suggestion has an empty detail", async () => {
      const bad = VALID_SUGGESTIONS.map((s, i) => (i === 3 ? { ...s, detail: "" } : s));
      const response = await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: bad,
      });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/detail/i);
    });

    it("returns 400 when a suggestion has a whitespace-only detail", async () => {
      const bad = VALID_SUGGESTIONS.map((s, i) => (i === 4 ? { ...s, detail: "\t\n" } : s));
      const response = await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: bad,
      });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/detail/i);
    });

    it("returns 400 when deepPass is true and suggestions is a plain object (not an array)", async () => {
      const response = await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: {},
      });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/suggestions must be an array/i);
    });

    it("does not validate suggestions when deepPass is false", async () => {
      const response = await supertest(app)
        .post("/api/evolve")
        .send({
          lyrics: "Walk through the night\nInto the dark",
          deepPass: false,
          suggestions: [{ type: "BadType", title: "", detail: "" }],
        });

      expect(response.status).toBe(200);
    });
  });

  describe("successful deep pass (deepPass: true)", () => {
    it("returns 200 with a suggestions array when deepPass and suggestions are provided", async () => {
      const response = await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: VALID_SUGGESTIONS,
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.suggestions)).toBe(true);
    });

    it("includes the existing suggestions in the AI prompt during a deep pass", async () => {
      await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: VALID_SUGGESTIONS,
      });

      expect(mockCreate).toHaveBeenCalledOnce();
      const call = mockCreate.mock.calls[0][0] as {
        messages: Array<{ role: string; content: string }>;
      };
      const userMsg = call.messages.find(
        (m) => typeof m.content === "string" && m.content.includes("Walk through the night"),
      );
      expect(userMsg?.content).toContain("Restructure the bridge for impact");
    });

    it("falls back to instant pass when deepPass is true but suggestions is empty", async () => {
      await supertest(app).post("/api/evolve").send({
        lyrics: "Walk through the night\nInto the dark",
        deepPass: true,
        suggestions: [],
      });

      expect(mockCreate).toHaveBeenCalledOnce();
      const call = mockCreate.mock.calls[0][0] as {
        messages: Array<{ role: string; content: string }>;
      };
      const systemMsg = call.messages.find((m) => m.role === "developer" || m.role === "system");
      expect(systemMsg?.content).toContain("5–7 strategic");
    });
  });

  describe("AI provider error handling", () => {
    it("falls back to Gemini-3.1-Pro when the primary AI client throws", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Upstream connection refused"));

      const response = await supertest(app)
        .post("/api/evolve")
        .send({ lyrics: "Walk through the night\nInto the dark" });

      expect(response.status).toBe(200);
      expect(response.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
      expect(response.body.fallbackModel).toBe("Gemini-3.1-Pro");
      expect(Array.isArray(response.body.suggestions)).toBe(true);
    });

    it("returns 502 ai_unavailable when both primary and fallback fail", async () => {
      mockCreate.mockRejectedValue(new Error("sk-secret-key-xyz connection refused"));

      const response = await supertest(app)
        .post("/api/evolve")
        .send({ lyrics: "Walk through the night\nInto the dark" });

      expect(response.status).toBe(502);
      expect(response.body).toMatchObject({
        error: "ai_unavailable",
        fallbackModel: "Gemini-3.1-Pro",
      });
      expect(response.body).not.toHaveProperty("stack");
      expect(JSON.stringify(response.body)).not.toContain("sk-secret-key-xyz");
      expect(JSON.stringify(response.body)).not.toContain("connection refused");
    });

    it("returns 502 ai_parse_failed when the AI responds with malformed JSON", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "not valid json }{{{" } }],
      });

      const response = await supertest(app)
        .post("/api/evolve")
        .send({ lyrics: "Walk through the night\nInto the dark" });

      expect(response.status).toBe(502);
      expect(response.body).toMatchObject({ error: "ai_parse_failed" });
      expect(typeof response.body.detail).toBe("string");
    });

    it("recovers when the AI wraps JSON in markdown fences and prose", async () => {
      const fenced =
        "Here you go:\n```json\n" + JSON.stringify(VALID_AI_RESPONSE) + "\n```\nThanks!";
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: fenced } }],
      });

      const response = await supertest(app)
        .post("/api/evolve")
        .send({ lyrics: "Walk through the night\nInto the dark" });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.suggestions)).toBe(true);
    });

    it("returns 502 ai_parse_failed when AI response content is empty", async () => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "" } }],
      });

      const response = await supertest(app)
        .post("/api/evolve")
        .send({ lyrics: "Walk through the night\nInto the dark" });

      expect(response.status).toBe(502);
      expect(response.body).toMatchObject({ error: "ai_parse_failed" });
    });
  });
});
