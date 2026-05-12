/**
 * Unit tests for the Lyric Explainer routes (Task #356):
 *   - POST /api/overview/explainer            (full: whole-song + every section + every line)
 *   - POST /api/overview/explainer/section    (single section + every line in it)
 *
 * Strategy: mock @workspace/db, drizzle-orm, planGate (via SKIP_PLAN_GATE),
 * requireAuth, and the Moonshot AI client.  Verifies:
 *   1. auth: missing userId → 401 (handled by middleware)
 *   2. happy path full: 200 + persists songSummary + every section + every line
 *   3. happy path section: 200 + only updates the requested section + its lines
 *   4. coverage check (full): AI omits a section → 422 (no DB write)
 *   5. coverage check (section): AI omits a line in target section → 422
 *   6. malformed AI JSON → 422
 *   7. song not owned by user → 404 (no AI call, no DB write)
 *   8. section mode with sectionId not present in sections → 400
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

process.env.SKIP_PLAN_GATE = "1";
process.env.MOONSHOT_API_KEY = "test-moonshot-key";
process.env.POE_API_KEY = process.env.POE_API_KEY || "test-poe-key";

/* ------------------------------------------------------------------ */
/* Auth mock                                                           */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-123";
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
/* billing-service mock so quota-chain assertions can be layered on   */
/* top of reason-code assertions                                       */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/planGate", () => ({
  planGate: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
  refundQuotaIfConsumed: vi.fn(async () => {
    await mockRefundConsumed({
      userId: "test-user-123",
      counter: "overview_explainer",
      periodKey: "2026-01",
      usageInc: 1,
      addOnDebits: [],
    });
  }),
}));

/* ------------------------------------------------------------------ */
/* Moonshot AI mock                                                    */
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
/* drizzle-orm helpers mock                                            */
/* ------------------------------------------------------------------ */

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
  count: vi.fn(() => ({ _type: "count" })),
  inArray: vi.fn(() => ({ _type: "inArray" })),
  desc: vi.fn(() => ({ _type: "desc" })),
}));

/* ------------------------------------------------------------------ */
/* @workspace/db mock — chainable thenable builder                     */
/* ------------------------------------------------------------------ */

function makeQueryChain(value: unknown = []) {
  const chain: Record<string, unknown> = {};
  chain.then = (
    onFulfilled: ((v: unknown) => unknown) | null,
    onRejected?: ((e: unknown) => unknown) | null,
  ) => Promise.resolve(value).then(onFulfilled, onRejected ?? undefined);
  for (const m of [
    "from",
    "where",
    "limit",
    "set",
    "groupBy",
    "returning",
    "values",
    "update",
    "delete",
    "select",
    "orderBy",
  ]) {
    chain[m] = () => chain;
  }
  return chain;
}

const mockDbSelect = vi.fn();
const mockUpdateSet = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    select: () => mockDbSelect(),
    update: () => ({
      set: (arg: Record<string, unknown>) => {
        mockUpdateSet(arg);
        return makeQueryChain([{ id: 1 }]);
      },
    }),
  },
  savedSongs: {
    id: {},
    userId: {},
    explainer: {},
    explainerGeneratedAt: {},
  },
  byokKeys: {
    id: {},
    userId: {},
    provider: {},
    encryptedKey: {},
    validatedAt: {},
  },
}));

/* ------------------------------------------------------------------ */
/* Lazy import after all mocks are in place                            */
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

const TEST_USER = "test-user-123";

const SAMPLE_BODY = {
  songId: 42,
  songTitle: "Night Drive",
  sections: [
    {
      id: "v1",
      label: "Verse 1",
      lines: [
        { id: "v1-l1", text: "Walking through the night" },
        { id: "v1-l2", text: "Headlights cut the dark" },
      ],
    },
    {
      id: "c1",
      label: "Chorus",
      lines: [
        { id: "c1-l1", text: "Take me home, take me home" },
        { id: "c1-l2", text: "Where the lights are warm" },
      ],
    },
  ],
};

const FULL_AI_RESPONSE = {
  song: "A late-night drive turns into a longing for somewhere warm and familiar.",
  sections: [
    { id: "v1", text: "The narrator describes driving through the dark." },
    { id: "c1", text: "The chorus is a plea to return to a comforting place." },
  ],
  lines: [
    { id: "v1-l1", paraphrase: "I keep moving even though it is late." },
    { id: "v1-l2", paraphrase: "My headlights push through the darkness." },
    { id: "c1-l1", paraphrase: "Please bring me back home." },
    { id: "c1-l2", paraphrase: "Where everything still feels safe." },
  ],
};

const SECTION_AI_RESPONSE = {
  sections: [{ id: "c1", text: "An updated chorus paragraph in plain English." }],
  lines: [
    { id: "c1-l1", paraphrase: "Please take me back to where I belong." },
    { id: "c1-l2", paraphrase: "Back to the warm light of home." },
  ],
};

function ownedSongRow(extras: Record<string, unknown> = {}) {
  return {
    id: 42,
    userId: TEST_USER,
    songTitle: "Night Drive",
    lyrics: "...",
    explainer: null,
    explainerGeneratedAt: null,
    ...extras,
  };
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("POST /api/overview/explainer (full)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = TEST_USER;
        next();
      },
    );
    mockDbSelect.mockReturnValue(makeQueryChain([ownedSongRow()]));
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(FULL_AI_RESPONSE) } }],
    });
  });

  it("returns 401 when unauthenticated", async () => {
    vi.mocked(requireAuth).mockImplementationOnce(
      (_req: express.Request, res: express.Response) => {
        res.status(401).json({ error: "Unauthorized" });
      },
    );
    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);
    expect(res.status).toBe(401);
  });

  it("returns 404 when the song is not owned by the user", async () => {
    mockDbSelect.mockReturnValue(makeQueryChain([])); // empty → not found
    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);
    expect(res.status).toBe(404);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });

  it("returns 200 + persists song summary, every section paragraph, and every line paraphrase", async () => {
    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);

    expect(res.status).toBe(200);
    expect(res.body.explainer.songSummary).toContain("late-night drive");
    expect(res.body.explainer.sections).toHaveProperty("v1");
    expect(res.body.explainer.sections).toHaveProperty("c1");
    expect(res.body.explainer.lines).toHaveProperty("v1-l1");
    expect(res.body.explainer.lines).toHaveProperty("v1-l2");
    expect(res.body.explainer.lines).toHaveProperty("c1-l1");
    expect(res.body.explainer.lines).toHaveProperty("c1-l2");
    expect(res.body.explainer.lines["v1-l1"].quote).toBe("Walking through the night");

    // The persisted explainer payload was written via db.update().set()
    expect(mockUpdateSet).toHaveBeenCalledTimes(1);
    const persisted = mockUpdateSet.mock.calls[0]![0]! as {
      explainer: {
        songSummary: string;
        sections: Record<string, unknown>;
        lines: Record<string, unknown>;
      };
      explainerGeneratedAt: Date;
    };
    expect(persisted.explainer.songSummary.length).toBeGreaterThan(0);
    expect(Object.keys(persisted.explainer.sections)).toEqual(expect.arrayContaining(["v1", "c1"]));
    expect(Object.keys(persisted.explainer.lines)).toHaveLength(4);
    expect(persisted.explainerGeneratedAt).toBeInstanceOf(Date);
  });

  it("returns 422 (no DB write) when AI omits a section paragraph", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              ...FULL_AI_RESPONSE,
              sections: [{ id: "v1", text: "only one section" }], // missing c1
            }),
          },
        },
      ],
    });
    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);
    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/incomplete/i);
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });

  it("returns 422 (no DB write) when AI omits a line paraphrase", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              ...FULL_AI_RESPONSE,
              lines: FULL_AI_RESPONSE.lines.slice(0, 3), // drop c1-l2
            }),
          },
        },
      ],
    });
    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);
    expect(res.status).toBe(422);
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });

  it("returns 502 with a plain-English error when the AI response is not valid JSON", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "this is not json at all" } }],
    });
    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({
      error: "The AI returned an unreadable response. Please try again.",
    });
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });

  /* ------------------------------------------------------------------ */
  /* Task #415 — outage / fallback coverage for the full route          */
  /* ------------------------------------------------------------------ */

  it("returns 200 with X-AI-Fallback header when the primary throws and the fallback succeeds", async () => {
    mockCreate.mockRejectedValueOnce(new Error("Primary upstream timeout")).mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(FULL_AI_RESPONSE) } }],
    });

    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);

    expect(res.status).toBe(200);
    expect(res.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
    expect(res.body.fallbackModel).toBe("Gemini-3.1-Pro");
    expect(res.body.explainer.songSummary).toContain("late-night drive");
  });

  it("returns 502 ai_unavailable when both primary and fallback fail", async () => {
    mockCreate.mockRejectedValue(new Error("sk-secret-key connection refused"));

    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);

    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({
      error: "ai_unavailable",
      fallbackModel: "Gemini-3.1-Pro",
    });
    expect(JSON.stringify(res.body)).not.toContain("sk-secret-key");
    expect(JSON.stringify(res.body)).not.toContain("connection refused");
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });
});

describe("POST /api/overview/explainer/section (single section)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = TEST_USER;
        next();
      },
    );
    mockDbSelect.mockReturnValue(
      makeQueryChain([
        ownedSongRow({
          explainer: {
            songSummary: "Existing whole-song summary stays put.",
            songFingerprint: "previous-fp",
            sections: {
              v1: { text: "Old verse paragraph", fingerprint: "old-v1" },
              c1: { text: "Old chorus paragraph", fingerprint: "old-c1" },
            },
            lines: {
              "v1-l1": { paraphrase: "old v1-l1", quote: "Walking through the night" },
              "v1-l2": { paraphrase: "old v1-l2", quote: "Headlights cut the dark" },
              "c1-l1": { paraphrase: "old c1-l1", quote: "Take me home, take me home" },
              "c1-l2": { paraphrase: "old c1-l2", quote: "Where the lights are warm" },
            },
          },
        }),
      ]),
    );
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(SECTION_AI_RESPONSE) } }],
    });
  });

  it("returns 200, refreshes ONLY the target section + its lines, and preserves the song summary", async () => {
    const res = await supertest(app)
      .post("/api/overview/explainer/section")
      .send({ ...SAMPLE_BODY, sectionId: "c1" });

    expect(res.status).toBe(200);
    expect(res.body.explainer.songSummary).toBe("Existing whole-song summary stays put.");
    // Other-section paragraph untouched
    expect(res.body.explainer.sections.v1.text).toBe("Old verse paragraph");
    // Target section paragraph refreshed
    expect(res.body.explainer.sections.c1.text).toContain("updated chorus");
    // Other-section lines untouched
    expect(res.body.explainer.lines["v1-l1"].paraphrase).toBe("old v1-l1");
    // Target section lines refreshed
    expect(res.body.explainer.lines["c1-l1"].paraphrase).toContain("Please take me back");
    expect(res.body.explainer.lines["c1-l2"].paraphrase).toContain("warm light");
  });

  it("returns 400 when sectionId is missing", async () => {
    const res = await supertest(app).post("/api/overview/explainer/section").send(SAMPLE_BODY); // no sectionId
    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns 400 when sectionId is not in the sections array", async () => {
    const res = await supertest(app)
      .post("/api/overview/explainer/section")
      .send({ ...SAMPLE_BODY, sectionId: "nonexistent" });
    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns 422 (no DB write) when AI omits a line paraphrase from the target section", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              sections: SECTION_AI_RESPONSE.sections,
              lines: [SECTION_AI_RESPONSE.lines[0]], // drop c1-l2
            }),
          },
        },
      ],
    });
    const res = await supertest(app)
      .post("/api/overview/explainer/section")
      .send({ ...SAMPLE_BODY, sectionId: "c1" });
    expect(res.status).toBe(422);
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });

  it("ignores AI output for sections OTHER than the target (server-side isolation)", async () => {
    // AI hallucinates extra section + line entries for v1 (off-target).
    // Server must drop them and leave existing v1 data unchanged.
    mockCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              sections: [
                ...SECTION_AI_RESPONSE.sections,
                { id: "v1", text: "AI-injected verse paragraph (should be dropped)" },
              ],
              lines: [
                ...SECTION_AI_RESPONSE.lines,
                { id: "v1-l1", paraphrase: "AI-injected v1 line (should be dropped)" },
                { id: "v1-l2", paraphrase: "Another off-target line (should be dropped)" },
              ],
            }),
          },
        },
      ],
    });

    const res = await supertest(app)
      .post("/api/overview/explainer/section")
      .send({ ...SAMPLE_BODY, sectionId: "c1" });

    expect(res.status).toBe(200);
    // Off-target section paragraph preserved
    expect(res.body.explainer.sections.v1.text).toBe("Old verse paragraph");
    expect(res.body.explainer.sections.v1.text).not.toContain("AI-injected");
    // Off-target line paraphrases preserved
    expect(res.body.explainer.lines["v1-l1"].paraphrase).toBe("old v1-l1");
    expect(res.body.explainer.lines["v1-l1"].paraphrase).not.toContain("AI-injected");
    expect(res.body.explainer.lines["v1-l2"].paraphrase).toBe("old v1-l2");
    // Target refreshed
    expect(res.body.explainer.sections.c1.text).toContain("updated chorus");
    expect(res.body.explainer.lines["c1-l1"].paraphrase).toContain("Please take me back");

    // Persisted payload reflects the same isolation
    expect(mockUpdateSet).toHaveBeenCalledTimes(1);
    const persisted = mockUpdateSet.mock.calls[0]![0]! as {
      explainer: {
        sections: Record<string, { text: string }>;
        lines: Record<string, { paraphrase: string }>;
      };
    };
    expect(persisted.explainer.sections.v1.text).toBe("Old verse paragraph");
    expect(persisted.explainer.lines["v1-l1"].paraphrase).toBe("old v1-l1");
  });

  /* ------------------------------------------------------------------ */
  /* Task #415 — outage / fallback coverage for the section route       */
  /* ------------------------------------------------------------------ */

  it("returns 200 with X-AI-Fallback header when the primary throws and the fallback succeeds", async () => {
    mockCreate.mockRejectedValueOnce(new Error("Primary upstream timeout")).mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(SECTION_AI_RESPONSE) } }],
    });

    const res = await supertest(app)
      .post("/api/overview/explainer/section")
      .send({ ...SAMPLE_BODY, sectionId: "c1" });

    expect(res.status).toBe(200);
    expect(res.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
    expect(res.body.explainer.sections.c1.text).toContain("updated chorus");
  });

  it("returns 502 ai_unavailable when both primary and fallback fail", async () => {
    mockCreate.mockRejectedValue(new Error("sk-secret-key connection refused"));

    const res = await supertest(app)
      .post("/api/overview/explainer/section")
      .send({ ...SAMPLE_BODY, sectionId: "c1" });

    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({
      error: "ai_unavailable",
      fallbackModel: "Gemini-3.1-Pro",
    });
    expect(JSON.stringify(res.body)).not.toContain("sk-secret-key");
    expect(JSON.stringify(res.body)).not.toContain("connection refused");
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });

  it("returns 422 when AI omits the target section paragraph entirely", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              sections: [], // no c1
              lines: SECTION_AI_RESPONSE.lines,
            }),
          },
        },
      ],
    });
    const res = await supertest(app)
      .post("/api/overview/explainer/section")
      .send({ ...SAMPLE_BODY, sectionId: "c1" });
    expect(res.status).toBe(422);
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/* Task #401 — refund regression                                        */
/* Verifies refundQuotaIfConsumed is invoked on every failure path for  */
/* the explainer routes so that a future edit can't silently skip it.  */
/* ------------------------------------------------------------------ */

describe("Task #401 — refund regression — POST /api/overview/explainer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = TEST_USER;
        next();
      },
    );
    mockDbSelect.mockReturnValue(makeQueryChain([ownedSongRow()]));
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(FULL_AI_RESPONSE) } }],
    });
  });

  it("calls refundQuotaIfConsumed with ai_unavailable when both AI providers fail", async () => {
    mockCreate.mockRejectedValue(new Error("All providers down"));

    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);

    expect(res.status).toBe(502);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "overview/explainer", reason: "ai_unavailable" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("calls refundQuotaIfConsumed with ai_parse_failed when the AI returns malformed JSON", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "this is not json at all" } }],
    });

    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);

    expect(res.status).toBe(502);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "overview/explainer", reason: "ai_parse_failed" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("calls refundQuotaIfConsumed with incomplete_coverage when AI omits a required section", async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              ...FULL_AI_RESPONSE,
              sections: [{ id: "v1", text: "only one section" }], // missing c1
            }),
          },
        },
      ],
    });

    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);

    expect(res.status).toBe(422);
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledOnce();
    expect(vi.mocked(refundQuotaIfConsumed)).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ route: "overview/explainer", reason: "incomplete_coverage" }),
    );
    expect(mockRefundConsumed).toHaveBeenCalledOnce();
  });

  it("does NOT call refundQuotaIfConsumed on the happy path", async () => {
    const res = await supertest(app).post("/api/overview/explainer").send(SAMPLE_BODY);

    expect(res.status).toBe(200);
    expect(vi.mocked(refundQuotaIfConsumed)).not.toHaveBeenCalled();
    expect(mockRefundConsumed).not.toHaveBeenCalled();
  });
});
