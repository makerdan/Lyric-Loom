// Route-level test: POST /api/evolve returns {code:"byok_required", provider, settingsUrl}
// when the user picks a BYOK-only model but has no validated key for that provider.
//
// Strategy: mock resolveAiClient to throw BYOKRequiredError so the test exercises
// the full Express handler path without hitting a real database or AI provider.
import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

/* ------------------------------------------------------------------
 * Hoisted: BYOKRequiredError class must be the SAME object in both
 * the vi.mock factory (so the route's instanceof check works) and the
 * test body (so we can throw it from mockResolveAiClient).
 * ------------------------------------------------------------------ */
const { ByokRequiredError, mockResolveAiClient, mockRefund } = vi.hoisted(() => {
  class ByokRequiredError extends Error {
    readonly provider: string;
    readonly model: string;
    constructor(provider: string, model: string) {
      super(`A BYOK key for ${provider} is required to use ${model}.`);
      this.name = "BYOKRequiredError";
      this.provider = provider;
      this.model = model;
    }
  }
  return {
    ByokRequiredError,
    mockResolveAiClient: vi.fn(),
    mockRefund: vi.fn(async () => {}),
  };
});

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-byok-route";
    next();
  }),
}));

vi.mock("../middleware/planGate", () => ({
  planGate: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
  refundQuotaIfConsumed: (...args: unknown[]) => mockRefund(...args),
}));

vi.mock("../lib/byok-resolver", () => ({
  BYOKRequiredError: ByokRequiredError,
  resolveAiClient: (...args: unknown[]) => mockResolveAiClient(...args),
  byokErrorResponse: (err: InstanceType<typeof ByokRequiredError>) => ({
    status: 400 as const,
    body: {
      error: err.message,
      code: "byok_required",
      provider: err.provider,
      model: err.model,
      settingsUrl: `/settings?tab=billing#byok-${err.provider}`,
    },
  }),
  serverHasCredentialsFor: vi.fn(() => false),
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { chat: { completions: { create: vi.fn() } } },
  createMoonshotClient: vi.fn(() => ({ chat: { completions: { create: vi.fn() } } })),
  createPoeClient: vi.fn(() => ({ chat: { completions: { create: vi.fn() } } })),
  createByokClient: vi.fn(() => ({ chat: { completions: { create: vi.fn() } } })),
}));

const { default: evolveRouter } = await import("./evolve.js");

const app = express();
app.use(express.json());
app.use("/api", evolveRouter);

const LYRICS = "Walk through the night\nInto the dark";

describe("POST /api/evolve — byok_required", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 with {code:'byok_required', provider, settingsUrl} when the model needs a BYOK key", async () => {
    mockResolveAiClient.mockRejectedValueOnce(
      new ByokRequiredError("anthropic", "claude-sonnet-4-5"),
    );

    const resp = await supertest(app)
      .post("/api/evolve")
      .send({ lyrics: LYRICS, model: "claude-sonnet-4-5" });

    expect(resp.status).toBe(400);
    expect(resp.body).toMatchObject({
      code: "byok_required",
      provider: "anthropic",
      model: "claude-sonnet-4-5",
    });
    expect(typeof resp.body.settingsUrl).toBe("string");
    expect(resp.body.settingsUrl).toContain("byok-anthropic");
  });

  it("settingsUrl anchors to the correct provider-specific BYOK section", async () => {
    mockResolveAiClient.mockRejectedValueOnce(new ByokRequiredError("mistral", "mistral-large-latest"));

    const resp = await supertest(app)
      .post("/api/evolve")
      .send({ lyrics: LYRICS, model: "mistral-large-latest" });

    expect(resp.status).toBe(400);
    expect(resp.body.settingsUrl).toBe("/settings?tab=billing#byok-mistral");
  });

  it("includes a human-readable error message in the response body", async () => {
    mockResolveAiClient.mockRejectedValueOnce(new ByokRequiredError("google", "gemini-2.5-pro"));

    const resp = await supertest(app)
      .post("/api/evolve")
      .send({ lyrics: LYRICS, model: "gemini-2.5-pro" });

    expect(resp.status).toBe(400);
    expect(typeof resp.body.error).toBe("string");
    expect(resp.body.error.length).toBeGreaterThan(0);
    expect(resp.body.error).toMatch(/google/i);
  });

  it("calls refundQuotaIfConsumed so any already-consumed quota is returned", async () => {
    mockResolveAiClient.mockRejectedValueOnce(new ByokRequiredError("xai", "grok-4"));

    await supertest(app)
      .post("/api/evolve")
      .send({ lyrics: LYRICS, model: "grok-4" });

    expect(mockRefund).toHaveBeenCalledTimes(1);
    expect(mockRefund).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ reason: "byok_required" }),
    );
  });

  it("does NOT return byok_required when resolveAiClient succeeds (normal flow proceeds)", async () => {
    const mockClient = { chat: { completions: { create: vi.fn() } } };
    mockResolveAiClient.mockResolvedValueOnce({
      client: mockClient,
      source: "byok",
      provider: "anthropic",
    });
    (mockClient.chat.completions.create as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              suggestions: [
                {
                  type: "Structure",
                  title: "Add a bridge",
                  detail: "Insert a bridge after the second chorus.",
                },
                {
                  type: "Motif",
                  title: "Water imagery",
                  detail: "Weave water throughout.",
                },
                {
                  type: "Rhyme",
                  title: "Slant rhyme",
                  detail: "Try slant rhymes.",
                },
                {
                  type: "Emotion",
                  title: "Urgency",
                  detail: "Increase tension.",
                },
                {
                  type: "Imagery",
                  title: "Concrete imagery",
                  detail: "Use specific details.",
                },
              ],
            }),
          },
        },
      ],
    });

    const resp = await supertest(app)
      .post("/api/evolve")
      .send({ lyrics: LYRICS, model: "claude-sonnet-4-5" });

    expect(resp.status).toBe(200);
    expect(resp.body).not.toHaveProperty("code");
  });
});
