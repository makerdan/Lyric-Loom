/**
 * Integration tests for POST /api/chat.
 *
 * Strategy: mock all external dependencies (auth, AI layer, DB) so the
 * tests run without a real database or OpenAI key. Tests verify:
 *   1. Zod body validation rejects requests missing required fields (400)
 *   2. A valid payload flows through the pipeline and returns a 200 with
 *      the expected song response shape
 *   3. An AiParseError from parseAiResponse surfaces as a 500
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

/* ------------------------------------------------------------------ */
/* Auth mock                                                           */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-chat";
    next();
  }),
}));

/* ------------------------------------------------------------------ */
/* planGate — bypass (vitest.setup.ts sets SKIP_PLAN_GATE=1, but we   */
/* still mock refundQuotaIfConsumed so error-path tests don't crash)  */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/planGate", () => ({
  planGate: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
  refundQuotaIfConsumed: vi.fn(async () => {}),
}));

/* ------------------------------------------------------------------ */
/* AI call mock                                                        */
/* ------------------------------------------------------------------ */

const mockRunAiCompletion = vi.fn();

vi.mock("../lib/ai-call", () => ({
  runAiCompletion: (...args: unknown[]) => mockRunAiCompletion(...args),
  AiUnavailableError: class AiUnavailableError extends Error {
    readonly primaryModel: string;
    readonly fallbackModel: string | null;
    readonly primaryError: unknown;
    readonly fallbackError: unknown;
    constructor(opts: {
      primaryModel?: string;
      fallbackModel?: string | null;
      primaryError?: unknown;
      fallbackError?: unknown;
      message?: string;
      detail?: string;
    }) {
      super(opts.message ?? opts.detail ?? "AI unavailable");
      this.name = "AiUnavailableError";
      this.primaryModel = opts.primaryModel ?? "gpt-4o-mini";
      this.fallbackModel = opts.fallbackModel ?? "Gemini-3.1-Pro";
      this.primaryError = opts.primaryError ?? null;
      this.fallbackError = opts.fallbackError ?? null;
    }
  },
  aiUnavailableResponse: vi.fn(() => ({
    status: 502,
    body: { error: "ai_unavailable", fallbackModel: "Gemini-3.1-Pro", requestId: null },
  })),
  applyFallbackHeader: vi.fn(
    (res: import("express").Response, model: string, usedFallback: boolean) => {
      if (usedFallback) res.setHeader("X-AI-Fallback", model);
    },
  ),
}));

/* ------------------------------------------------------------------ */
/* byok-resolver mock — needed when usedFallback=true causes the route */
/* to re-resolve the fallback client via a dynamic import              */
/* ------------------------------------------------------------------ */

vi.mock("../lib/byok-resolver", () => ({
  resolveAiClient: vi.fn(async () => ({
    client: { chat: { completions: { create: vi.fn() } } },
    model: "Gemini-3.1-Pro",
  })),
  BYOKRequiredError: class BYOKRequiredError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "BYOKRequiredError";
    }
  },
  byokErrorResponse: vi.fn(() => ({ status: 402, body: { error: "byok_required" } })),
}));

/* ------------------------------------------------------------------ */
/* parseAiResponse mock                                                */
/* ------------------------------------------------------------------ */

const mockParseAiResponse = vi.fn();

vi.mock("../lib/parse-ai-response", () => ({
  parseAiResponse: (...args: unknown[]) => mockParseAiResponse(...args),
  AiParseError: class AiParseError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "AiParseError";
    }
  },
}));

/* ------------------------------------------------------------------ */
/* prepareChatRequest mock                                             */
/* ------------------------------------------------------------------ */

const mockPrepareChatRequest = vi.fn();

vi.mock("../lib/prepare-chat-request", () => ({
  prepareChatRequest: (...args: unknown[]) => mockPrepareChatRequest(...args),
}));

/* ------------------------------------------------------------------ */
/* refineLyrics mock (no-op — returns lyrics unchanged)               */
/* ------------------------------------------------------------------ */

vi.mock("../lib/refine-lyrics", () => ({
  refineLyrics: vi.fn(async (lyrics: string) => lyrics),
}));

import { refineLyrics } from "../lib/refine-lyrics.js";

/* ------------------------------------------------------------------ */
/* @workspace/db mock                                                  */
/* ------------------------------------------------------------------ */

const mockInsertReturning = vi.fn();

function makeInsertChain(returnValue: unknown) {
  const chain: Record<string, unknown> = {};
  chain.then = (
    onFulfilled: ((v: unknown) => unknown) | null,
    onRejected?: ((e: unknown) => unknown) | null,
  ) => Promise.resolve(returnValue).then(onFulfilled, onRejected ?? undefined);
  chain.catch = (onRejected: (e: unknown) => unknown) =>
    Promise.resolve(returnValue).catch(onRejected);
  chain.values = () => chain;
  chain.returning = (...args: unknown[]) => {
    mockInsertReturning(...args);
    return chain;
  };
  return chain;
}

vi.mock("@workspace/db", () => ({
  db: {
    insert: vi.fn(() => makeInsertChain([{ id: 42 }])),
  },
  generationRecords: { id: {}, userId: {} },
}));

/* ------------------------------------------------------------------ */
/* App setup (lazy import — after all mocks)                          */
/* ------------------------------------------------------------------ */

const { default: chatRouter } = await import("./chat.js");

const app = express();
app.use(express.json());
app.use("/api", chatRouter);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const VALID_BODY = {
  message: "Write a blues song about rain",
  history: [],
};

const MOCK_PREPARED = {
  ok: true as const,
  prepared: {
    systemPrompt: "You are a songwriter.",
    messages: [{ role: "user", content: "Write a blues song about rain" }],
    selectedModel: "gpt-4o-mini",
    useCompatMode: false,
    aiClient: {},
    message: "Write a blues song about rain",
    relevantTerms: [],
    filterCliches: false,
    genreDisplay: "Blues",
    toneDisplay: "Melancholic",
    language: "English",
    length: "medium",
    emojiInLyrics: false,
    useGenreWeighting: true,
    defaultInstrumental: false,
    body: { message: "Write a blues song about rain", history: [] },
  },
};

const MOCK_AI_RESULT = {
  result: JSON.stringify({
    songTitle: "Rain on the Delta",
    lyrics: "A".repeat(350),
    keywordStyles: "blues, delta, acoustic",
    styleDescription: "Classic delta blues with 12-bar structure.",
    excludeStyles: "",
    alternativeTitles: ["Delta Rain", "Mississippi Rain"],
  }),
  modelUsed: "gpt-4o-mini",
  usedFallback: false,
};

const MOCK_PARSED_OUTPUT = {
  songTitle: "Rain on the Delta",
  lyrics: "A".repeat(350),
  keywordStyles: "blues, delta, acoustic",
  styleDescription: "Classic delta blues with 12-bar structure.",
  excludeStyles: "",
  alternativeTitles: ["Delta Rain", "Mississippi Rain"],
};

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("POST /api/chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /* ---------------------------------------------------------------- */
  /* Body validation                                                   */
  /* ---------------------------------------------------------------- */

  describe("request body validation", () => {
    it("returns 400 when `message` field is missing", async () => {
      const res = await supertest(app).post("/api/chat").send({ history: [] });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("returns 400 when `history` field is missing", async () => {
      const res = await supertest(app).post("/api/chat").send({ message: "Write a song" });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("returns 400 when the body is completely empty", async () => {
      const res = await supertest(app).post("/api/chat").send({});

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("returns 400 when `history` contains an item with an invalid role", async () => {
      const res = await supertest(app)
        .post("/api/chat")
        .send({
          message: "Write a song",
          history: [{ role: "system", content: "bad" }],
        });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });
  });

  /* ---------------------------------------------------------------- */
  /* Happy path                                                        */
  /* ---------------------------------------------------------------- */

  describe("happy path — valid payload", () => {
    beforeEach(() => {
      mockPrepareChatRequest.mockResolvedValue(MOCK_PREPARED);
      mockRunAiCompletion.mockResolvedValue(MOCK_AI_RESULT);
      mockParseAiResponse.mockReturnValue(MOCK_PARSED_OUTPUT);
    });

    it("returns 200 with the song output", async () => {
      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        songTitle: "Rain on the Delta",
        generationRecordId: 42,
      });
    });

    it("includes debugTerms in the response", async () => {
      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.body).toHaveProperty("debugTerms");
      expect(Array.isArray(res.body.debugTerms)).toBe(true);
    });

    it("calls prepareChatRequest with the authenticated userId", async () => {
      await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(mockPrepareChatRequest).toHaveBeenCalledWith("test-user-chat", expect.any(Object));
    });
  });

  /* ---------------------------------------------------------------- */
  /* prepareChatRequest failure                                        */
  /* ---------------------------------------------------------------- */

  describe("when prepareChatRequest returns an error", () => {
    it("returns the error status and body without calling runAiCompletion", async () => {
      mockPrepareChatRequest.mockResolvedValue({ status: 400, body: { error: "No API key" } });

      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: "No API key" });
      expect(mockRunAiCompletion).not.toHaveBeenCalled();
    });
  });

  /* ---------------------------------------------------------------- */
  /* AI parse error                                                    */
  /* ---------------------------------------------------------------- */

  describe("when parseAiResponse throws AiParseError", () => {
    it("returns 500 with the parse error message", async () => {
      mockPrepareChatRequest.mockResolvedValue(MOCK_PREPARED);
      mockRunAiCompletion.mockResolvedValue(MOCK_AI_RESULT);

      const { AiParseError } = await import("../lib/parse-ai-response.js");
      mockParseAiResponse.mockImplementation(() => {
        throw new AiParseError("AI returned non-JSON: garbage");
      });

      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.status).toBe(500);
      expect(res.body).toHaveProperty("error");
    });
  });

  /* ---------------------------------------------------------------- */
  /* AI provider error handling                                        */
  /* ---------------------------------------------------------------- */

  describe("AI provider error handling", () => {
    beforeEach(() => {
      mockPrepareChatRequest.mockResolvedValue(MOCK_PREPARED);
      mockParseAiResponse.mockReturnValue(MOCK_PARSED_OUTPUT);
    });

    it("returns 200 with X-AI-Fallback header and fallbackModel when runAiCompletion signals fallback", async () => {
      mockRunAiCompletion.mockResolvedValueOnce({
        ...MOCK_AI_RESULT,
        usedFallback: true,
        modelUsed: "Gemini-3.1-Pro",
      });

      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
      expect(res.body.fallbackModel).toBe("Gemini-3.1-Pro");
      expect(res.body.songTitle).toBe("Rain on the Delta");
    });

    it("returns 502 ai_unavailable when runAiCompletion throws AiUnavailableError", async () => {
      const { AiUnavailableError } = await import("../lib/ai-call.js");
      mockRunAiCompletion.mockRejectedValueOnce(
        new AiUnavailableError({
          primaryModel: "gpt-4o-mini",
          fallbackModel: "Gemini-3.1-Pro",
          primaryError: new Error("primary down"),
          fallbackError: new Error("fallback down"),
          detail: "All providers down",
        }),
      );

      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.status).toBe(502);
      expect(res.body).toMatchObject({
        error: "ai_unavailable",
        fallbackModel: "Gemini-3.1-Pro",
      });
    });
  });

  /* ---------------------------------------------------------------- */
  /* filterCliches gate                                                */
  /* ---------------------------------------------------------------- */

  describe("filterCliches gate", () => {
    beforeEach(() => {
      mockRunAiCompletion.mockResolvedValue(MOCK_AI_RESULT);
      mockParseAiResponse.mockReturnValue({ ...MOCK_PARSED_OUTPUT });
    });

    it("does NOT call refineLyrics when filterCliches is false", async () => {
      mockPrepareChatRequest.mockResolvedValue({
        ...MOCK_PREPARED,
        prepared: { ...MOCK_PREPARED.prepared, filterCliches: false },
      });

      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(refineLyrics).not.toHaveBeenCalled();
    });

    it("calls refineLyrics when filterCliches is true", async () => {
      mockPrepareChatRequest.mockResolvedValue({
        ...MOCK_PREPARED,
        prepared: { ...MOCK_PREPARED.prepared, filterCliches: true },
      });

      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(refineLyrics).toHaveBeenCalledOnce();
      expect(refineLyrics).toHaveBeenCalledWith(
        MOCK_PARSED_OUTPUT.lyrics,
        expect.stringContaining("Blues"),
        expect.anything(),
        expect.any(String),
      );
    });
  });
});
