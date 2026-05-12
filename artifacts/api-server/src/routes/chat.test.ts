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
/* billing-service spy — lets refund-regression tests assert the      */
/* refund chain reaches billing-service, not only planGate            */
/* ------------------------------------------------------------------ */

const mockRefundConsumed = vi.fn().mockResolvedValue({ refundedUsage: 1, refundedAddOns: 0 });

vi.mock("../lib/billing-service", () => ({
  refundConsumed: (...args: unknown[]) => mockRefundConsumed(...args),
  checkAndConsume: vi.fn().mockResolvedValue({ allowed: true }),
}));

/* ------------------------------------------------------------------ */
/* planGate — bypass (vitest.setup.ts sets SKIP_PLAN_GATE=1, but we   */
/* still mock refundQuotaIfConsumed so error-path tests don't crash)  */
/* The implementation forwards to mockRefundConsumed so tests can     */
/* assert the billing-service layer is reached on every failure path. */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/planGate", () => ({
  planGate: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
  refundQuotaIfConsumed: vi.fn(async () => {
    await mockRefundConsumed({
      userId: "test-user-chat",
      counter: "chat",
      periodKey: "2026-01",
      usageInc: 1,
      addOnDebits: [],
    });
  }),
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
  FALLBACK_MODEL: "Gemini-3.1-Pro",
  FALLBACK_PROVIDER: "poe",
  FALLBACK_HEADER: "X-AI-Fallback",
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
import { refundQuotaIfConsumed } from "../middleware/planGate.js";
import { requireAuth } from "../middleware/requireAuth.js";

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

      expect(mockPrepareChatRequest).toHaveBeenCalledOnce();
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
      // Lyrics flow through unmodified when the gate is off.
      expect(res.body.lyrics).toBe(MOCK_PARSED_OUTPUT.lyrics);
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

  /* ---------------------------------------------------------------- */
  /* filterCliches gate — streaming route                              */
  /* Task #418: ensure the /chat/stream path honours the same toggle  */
  /* so the gate can't silently regress on either route.              */
  /* ---------------------------------------------------------------- */

  describe("filterCliches gate — POST /api/chat/stream", () => {
    const STREAM_JSON = JSON.stringify(MOCK_PARSED_OUTPUT);

    function makeStreamingClient() {
      async function* fakeStream() {
        yield { choices: [{ delta: { content: STREAM_JSON } }] };
      }
      return {
        chat: { completions: { create: vi.fn().mockResolvedValueOnce(fakeStream()) } },
      };
    }

    beforeEach(() => {
      mockParseAiResponse.mockReturnValue({ ...MOCK_PARSED_OUTPUT });
    });

    it("does NOT call refineLyrics when filterCliches is false", async () => {
      mockPrepareChatRequest.mockResolvedValueOnce({
        ok: true as const,
        prepared: {
          ...MOCK_PREPARED.prepared,
          filterCliches: false,
          aiClient: makeStreamingClient(),
        },
      });

      const res = await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.text).toContain("event: done");
      expect(refineLyrics).not.toHaveBeenCalled();
      // Lyrics flow through the SSE `done` event unmodified.
      expect(res.text).toContain(JSON.stringify(MOCK_PARSED_OUTPUT.lyrics));
    });

    it("calls refineLyrics when filterCliches is true", async () => {
      mockPrepareChatRequest.mockResolvedValueOnce({
        ok: true as const,
        prepared: {
          ...MOCK_PREPARED.prepared,
          filterCliches: true,
          aiClient: makeStreamingClient(),
        },
      });

      const res = await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.text).toContain("event: done");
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

/* ------------------------------------------------------------------ */
/* Task #401 — refund regression                                        */
/* Verifies refundQuotaIfConsumed is invoked on every failure path so  */
/* that a future edit to the error handler can't silently skip it.     */
/* ------------------------------------------------------------------ */

describe("Task #401 — refund regression — quota refunded on every failure path", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /* POST /api/chat — sync endpoint ---------------------------------- */

  describe("POST /api/chat — sync endpoint failure paths", () => {
    it("calls refundQuotaIfConsumed with prepare_request_failed when prepareChatRequest returns an error", async () => {
      mockPrepareChatRequest.mockResolvedValue({ status: 400, body: { error: "No API key" } });

      await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat", reason: "prepare_request_failed" }),
      );
      expect(mockRefundConsumed).toHaveBeenCalledOnce();
    });

    it("calls refundQuotaIfConsumed with ai_unavailable when both AI providers are down", async () => {
      mockPrepareChatRequest.mockResolvedValue(MOCK_PREPARED);
      const { AiUnavailableError } = await import("../lib/ai-call.js");
      mockRunAiCompletion.mockRejectedValueOnce(
        new AiUnavailableError({
          primaryModel: "gpt-4o-mini",
          fallbackModel: "Gemini-3.1-Pro",
          primaryError: new Error("timeout"),
          fallbackError: new Error("also down"),
          detail: "AI provider is unavailable. Please try again shortly.",
        }),
      );

      await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat", reason: "ai_unavailable" }),
      );
      expect(mockRefundConsumed).toHaveBeenCalledOnce();
    });

    it("calls refundQuotaIfConsumed with ai_call_failed when runAiCompletion throws a generic error", async () => {
      mockPrepareChatRequest.mockResolvedValue(MOCK_PREPARED);
      mockRunAiCompletion.mockRejectedValueOnce(new Error("Unexpected network error"));

      await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat", reason: "ai_call_failed" }),
      );
      expect(mockRefundConsumed).toHaveBeenCalledOnce();
    });

    it("calls refundQuotaIfConsumed with ai_parse_failed when parseAiResponse throws", async () => {
      mockPrepareChatRequest.mockResolvedValue(MOCK_PREPARED);
      mockRunAiCompletion.mockResolvedValue(MOCK_AI_RESULT);
      const { AiParseError } = await import("../lib/parse-ai-response.js");
      mockParseAiResponse.mockImplementationOnce(() => {
        throw new AiParseError("bad JSON response");
      });

      await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat", reason: "ai_parse_failed" }),
      );
      expect(mockRefundConsumed).toHaveBeenCalledOnce();
    });

    it("does NOT call refundQuotaIfConsumed on the happy path", async () => {
      mockPrepareChatRequest.mockResolvedValue(MOCK_PREPARED);
      mockRunAiCompletion.mockResolvedValue(MOCK_AI_RESULT);
      mockParseAiResponse.mockReturnValue(MOCK_PARSED_OUTPUT);

      const res = await supertest(app).post("/api/chat").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(refundQuotaIfConsumed).not.toHaveBeenCalled();
      expect(mockRefundConsumed).not.toHaveBeenCalled();
    });
  });

  /* POST /api/chat/stream — streaming endpoint ---------------------- */

  describe("POST /api/chat/stream — streaming endpoint failure paths", () => {
    it("calls refundQuotaIfConsumed with prepare_request_failed when prepareChatRequest returns an error", async () => {
      mockPrepareChatRequest.mockResolvedValue({ status: 402, body: { error: "byok_required" } });

      await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat/stream", reason: "prepare_request_failed" }),
      );
      expect(mockRefundConsumed).toHaveBeenCalledOnce();
    });

    it("calls refundQuotaIfConsumed with ai_stream_failed when the AI stream creation throws and the fallback resolver also fails", async () => {
      const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");
      resetBreaker();

      const throwingClient = {
        chat: {
          completions: {
            create: vi.fn().mockRejectedValueOnce(new Error("Stream connection failed")),
          },
        },
      };
      mockPrepareChatRequest.mockResolvedValueOnce({
        ...MOCK_PREPARED,
        prepared: { ...MOCK_PREPARED.prepared, aiClient: throwingClient },
      });

      // Force the fallback path to fail at client-resolution so the route
      // surfaces the original ai_stream_failed reason rather than swapping to
      // ai_unavailable.
      const { resolveAiClient } = await import("../lib/byok-resolver.js");
      vi.mocked(resolveAiClient).mockRejectedValueOnce(new Error("fallback resolver unavailable"));

      await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat/stream", reason: "ai_stream_failed" }),
      );
      expect(mockRefundConsumed).toHaveBeenCalledOnce();
    });

    it("calls refundQuotaIfConsumed with ai_parse_failed when parsing fails after the stream completes", async () => {
      async function* fakeStream() {
        yield { choices: [{ delta: { content: "not-valid-json-{{" } }] };
      }
      const streamClient = {
        chat: { completions: { create: vi.fn().mockResolvedValueOnce(fakeStream()) } },
      };
      mockPrepareChatRequest.mockResolvedValue({
        ...MOCK_PREPARED,
        prepared: { ...MOCK_PREPARED.prepared, aiClient: streamClient },
      });
      const { AiParseError } = await import("../lib/parse-ai-response.js");
      mockParseAiResponse.mockImplementationOnce(() => {
        throw new AiParseError("stream JSON malformed");
      });

      await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat/stream", reason: "ai_parse_failed" }),
      );
      expect(mockRefundConsumed).toHaveBeenCalledOnce();
    });

    /* Task #540 — Kimi K2.5 retry failures: streaming-fallback regression -- */

    it("falls back to Gemini-3.1-Pro and streams a song when the primary stream throws before any token", async () => {
      const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");
      resetBreaker();

      const completeJson = JSON.stringify({
        songTitle: "Fallback Song",
        lyrics: "B".repeat(350),
        keywordStyles: "synthwave",
        styleDescription: "Glittery analog synth pads.",
        excludeStyles: "",
        alternativeTitles: ["Alt"],
      });

      async function* fallbackStream() {
        yield { choices: [{ delta: { content: completeJson } }] };
      }

      const failingPrimary = {
        chat: {
          completions: {
            create: vi.fn().mockRejectedValueOnce(new Error("Moonshot 502: upstream error")),
          },
        },
      };
      const fallbackClient = {
        chat: { completions: { create: vi.fn().mockResolvedValueOnce(fallbackStream()) } },
      };

      mockPrepareChatRequest.mockResolvedValueOnce({
        ok: true as const,
        prepared: {
          ...MOCK_PREPARED.prepared,
          selectedModel: "kimi-k2.5",
          useCompatMode: true,
          aiClient: failingPrimary,
        },
      });

      const { resolveAiClient } = await import("../lib/byok-resolver.js");
      vi.mocked(resolveAiClient).mockResolvedValueOnce({
        client: fallbackClient as unknown as Awaited<ReturnType<typeof resolveAiClient>>["client"],
        source: "server",
        provider: "poe",
      });

      mockParseAiResponse.mockReturnValue({
        songTitle: "Fallback Song",
        lyrics: "B".repeat(350),
        keywordStyles: "synthwave",
        styleDescription: "Glittery analog synth pads.",
        excludeStyles: "",
        alternativeTitles: ["Alt"],
      });

      const res = await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.text).toContain("event: done");
      expect(res.text).toContain('"fallbackModel":"Gemini-3.1-Pro"');
      expect(res.text).not.toContain("event: error");
      // Quota MUST NOT be refunded — the user got a usable song via fallback.
      expect(refundQuotaIfConsumed).not.toHaveBeenCalled();
      // Both upstreams were called once (primary failed, fallback succeeded).
      expect(failingPrimary.chat.completions.create).toHaveBeenCalledTimes(1);
      expect(fallbackClient.chat.completions.create).toHaveBeenCalledTimes(1);
    });

    it("falls back to Gemini-3.1-Pro when the primary returns an empty stream", async () => {
      const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");
      resetBreaker();

      // Primary stream completes without yielding any content — exactly the
      // failure mode that surfaced as the unhelpful "AI returned an empty
      // response" / "Failed to parse AI response" error in production.
      async function* emptyStream() {
        // no yields
      }
      const completeJson = JSON.stringify({
        songTitle: "Recovered",
        lyrics: "C".repeat(350),
        keywordStyles: "indie",
        styleDescription: "Dreamy indie pop with airy vocals.",
        excludeStyles: "",
        alternativeTitles: [],
      });
      async function* fallbackStream() {
        yield { choices: [{ delta: { content: completeJson } }] };
      }

      const emptyPrimary = {
        chat: {
          completions: { create: vi.fn().mockResolvedValueOnce(emptyStream()) },
        },
      };
      const fallbackClient = {
        chat: { completions: { create: vi.fn().mockResolvedValueOnce(fallbackStream()) } },
      };

      mockPrepareChatRequest.mockResolvedValueOnce({
        ok: true as const,
        prepared: {
          ...MOCK_PREPARED.prepared,
          selectedModel: "kimi-k2.5",
          useCompatMode: true,
          aiClient: emptyPrimary,
        },
      });

      const { resolveAiClient } = await import("../lib/byok-resolver.js");
      vi.mocked(resolveAiClient).mockResolvedValueOnce({
        client: fallbackClient as unknown as Awaited<ReturnType<typeof resolveAiClient>>["client"],
        source: "server",
        provider: "poe",
      });

      mockParseAiResponse.mockReturnValue({
        songTitle: "Recovered",
        lyrics: "C".repeat(350),
        keywordStyles: "indie",
        styleDescription: "Dreamy indie pop with airy vocals.",
        excludeStyles: "",
        alternativeTitles: [],
      });

      const res = await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.text).toContain("event: done");
      expect(res.text).toContain('"fallbackModel":"Gemini-3.1-Pro"');
      expect(res.text).not.toContain("event: error");
      expect(emptyPrimary.chat.completions.create).toHaveBeenCalledTimes(1);
      expect(fallbackClient.chat.completions.create).toHaveBeenCalledTimes(1);
      expect(refundQuotaIfConsumed).not.toHaveBeenCalled();
    });

    it("emits ai_unavailable when both primary and fallback streams fail", async () => {
      const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");
      resetBreaker();

      const failingPrimary = {
        chat: {
          completions: {
            create: vi.fn().mockRejectedValueOnce(new Error("Moonshot down")),
          },
        },
      };
      const failingFallback = {
        chat: {
          completions: {
            create: vi.fn().mockRejectedValueOnce(new Error("Poe down too")),
          },
        },
      };

      mockPrepareChatRequest.mockResolvedValueOnce({
        ok: true as const,
        prepared: {
          ...MOCK_PREPARED.prepared,
          selectedModel: "kimi-k2.5",
          useCompatMode: true,
          aiClient: failingPrimary,
        },
      });

      const { resolveAiClient } = await import("../lib/byok-resolver.js");
      vi.mocked(resolveAiClient).mockResolvedValueOnce({
        client: failingFallback as unknown as Awaited<ReturnType<typeof resolveAiClient>>["client"],
        source: "server",
        provider: "poe",
      });

      const res = await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(res.status).toBe(200);
      expect(res.text).toContain("event: error");
      expect(res.text).toContain("ai_unavailable");
      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat/stream", reason: "ai_unavailable" }),
      );
    });

    /* Task #415 — mid-stream outage: once any delta has been emitted, the
     * route MUST NOT switch songs by falling back. It surfaces the upstream
     * failure as `event: error`, refunds with reason `ai_stream_failed`,
     * and never attempts the fallback resolver. */

    it("does NOT switch to fallback mid-stream once partial tokens have been emitted to the client", async () => {
      const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");
      resetBreaker();

      // Primary yields a usable JSON fragment (parsePartialChatJson can
      // extract `songTitle` from it), then throws — simulating an upstream
      // connection drop after partial output already reached the client.
      async function* partialThenFail() {
        yield {
          choices: [{ delta: { content: '{"songTitle":"Mid-stream Song",' } }],
        };
        throw new Error("Moonshot upstream connection reset");
      }

      const partialPrimary = {
        chat: {
          completions: { create: vi.fn().mockResolvedValueOnce(partialThenFail()) },
        },
      };

      mockPrepareChatRequest.mockResolvedValueOnce({
        ok: true as const,
        prepared: {
          ...MOCK_PREPARED.prepared,
          selectedModel: "kimi-k2.5",
          useCompatMode: true,
          aiClient: partialPrimary,
        },
      });

      // The post-stream parse on a truncated JSON payload should fail so
      // the route surfaces an error (rather than emitting a malformed
      // "done" event) — mirrors what `parseAiResponse` does in production
      // for incomplete JSON.
      const { AiParseError } = await import("../lib/parse-ai-response.js");
      mockParseAiResponse.mockImplementationOnce(() => {
        throw new AiParseError("AI returned an incomplete response");
      });

      const { resolveAiClient } = await import("../lib/byok-resolver.js");
      vi.mocked(resolveAiClient).mockClear();
      vi.mocked(refundQuotaIfConsumed).mockClear();

      const res = await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(res.status).toBe(200);
      // The partial delta WAS streamed to the client …
      expect(res.text).toContain("event: delta");
      expect(res.text).toContain("Mid-stream Song");
      // … and a terminal error event closed the stream.
      expect(res.text).toContain("event: error");
      // The route must NOT silently emit a successful `done` event
      // built from the truncated payload.
      expect(res.text).not.toContain("event: done");
      // Critically: NO fallback attempt was made — the resolver is the
      // entry point to the universal-fallback path, and switching songs
      // mid-stream is forbidden once the client has rendered partial
      // output.
      expect(resolveAiClient).not.toHaveBeenCalled();
      // The user is refunded for the failed attempt (ai_parse_failed,
      // since the upstream gave us an unparseable partial payload).
      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat/stream", reason: "ai_parse_failed" }),
      );
    });

    /* ---------------------------------------------------------------- */
    /* Question-path history threading                                   */
    /* Task #706: ensure body.history is woven into the fast-answer     */
    /* messages array so follow-up questions have prior context.        */
    /* ---------------------------------------------------------------- */

    describe("POST /api/chat/stream — question-path history threading", () => {
      function makeQClient(captureArgs: { messages?: unknown[] }) {
        async function* fakeQStream() {
          yield { choices: [{ delta: { content: "Follow-up answer text" } }] };
        }
        return {
          chat: {
            completions: {
              create: vi.fn().mockImplementationOnce((args: { messages?: unknown[] }) => {
                captureArgs.messages = args.messages;
                return fakeQStream();
              }),
            },
          },
        };
      }

      beforeEach(() => {
        // Reset resolveAiClient to return the capturing mock client.
        // The makeQClient() is passed in per-test so we can inspect the args.
      });

      it("passes prior history messages between system and user when quickAnswer=true and history is non-empty", async () => {
        const captured: { messages?: unknown[] } = {};
        const { resolveAiClient } = await import("../lib/byok-resolver.js");
        vi.mocked(resolveAiClient).mockResolvedValueOnce({
          client: makeQClient(captured),
          source: "server",
          provider: "openai",
        } as never);

        const history = [
          { role: "user", content: "What is reverb?" },
          {
            role: "assistant",
            content: "Reverb is an audio effect that simulates room acoustics.",
          },
        ];

        await supertest(app)
          .post("/api/chat/stream")
          .send({ message: "Can you expand on that?", history, quickAnswer: true });

        const msgs = captured.messages as Array<{ role: string; content: string }>;
        expect(msgs).toBeDefined();
        // System prompt is first.
        expect(msgs[0].role).toBe("system");
        // History is injected in order after system.
        expect(msgs[1]).toMatchObject({ role: "user", content: "What is reverb?" });
        expect(msgs[2]).toMatchObject({
          role: "assistant",
          content: "Reverb is an audio effect that simulates room acoustics.",
        });
        // User's new message is last.
        expect(msgs[3]).toMatchObject({ role: "user", content: "Can you expand on that?" });
      });

      it("sends only system + user message when history is empty and quickAnswer=true", async () => {
        const captured: { messages?: unknown[] } = {};
        const { resolveAiClient } = await import("../lib/byok-resolver.js");
        vi.mocked(resolveAiClient).mockResolvedValueOnce({
          client: makeQClient(captured),
          source: "server",
          provider: "openai",
        } as never);

        await supertest(app)
          .post("/api/chat/stream")
          .send({ message: "What is a bridge in a song?", history: [], quickAnswer: true });

        const msgs = captured.messages as Array<{ role: string; content: string }>;
        expect(msgs).toBeDefined();
        expect(msgs).toHaveLength(2);
        expect(msgs[0].role).toBe("system");
        expect(msgs[1]).toMatchObject({ role: "user", content: "What is a bridge in a song?" });
      });
    });

    it("calls refundQuotaIfConsumed with client_cancelled when the HTTP connection closes mid-stream", async () => {
      let capturedReq: express.Request | undefined;
      vi.mocked(requireAuth).mockImplementationOnce(
        (req: express.Request, _res: express.Response, next: express.NextFunction) => {
          (req as express.Request & { userId: string }).userId = "test-user-chat";
          capturedReq = req;
          next();
        },
      );

      async function* cancellingStream() {
        capturedReq!.emit("close"); // triggers onClose → clientClosed = true
        throw new Error("AbortError: upstream aborted after client disconnect");
      }

      mockPrepareChatRequest.mockResolvedValueOnce({
        ok: true as const,
        prepared: {
          ...MOCK_PREPARED.prepared,
          aiClient: {
            chat: { completions: { create: vi.fn().mockResolvedValueOnce(cancellingStream()) } },
          },
        },
      });

      await supertest(app).post("/api/chat/stream").send(VALID_BODY);

      expect(refundQuotaIfConsumed).toHaveBeenCalledOnce();
      expect(refundQuotaIfConsumed).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ route: "chat/stream", reason: "client_cancelled" }),
      );
      expect(mockRefundConsumed).toHaveBeenCalledOnce();
    });
  });
});
