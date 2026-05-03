import { describe, it, expect, vi, beforeEach } from "vitest";

process.env.POE_API_KEY = process.env.POE_API_KEY || "test-poe-key";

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

vi.mock("@workspace/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => Promise.resolve([]),
        }),
      }),
    }),
  },
  byokKeys: {
    id: {},
    userId: {},
    provider: {},
    encryptedKey: {},
    validatedAt: {},
  },
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({})),
  and: vi.fn(() => ({})),
}));

const { runAiCompletion, AiUnavailableError, FALLBACK_MODEL } = await import("./ai-call.js");
const { resetBreaker, configureBreaker } = await import("./ai-circuit-breaker.js");
const { openai } = await import("@workspace/integrations-openai-ai-server");

describe("runAiCompletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configureBreaker({ failureThreshold: 5, cooldownMs: 60_000, now: () => Date.now() });
    resetBreaker();
  });

  it("returns the primary result without fallback when primary succeeds", async () => {
    mockCreate.mockResolvedValueOnce({ choices: [{ message: { content: "primary" } }] });
    const out = await runAiCompletion<string>({
      userId: "u1",
      primaryModel: "gpt-4o-mini",
      primaryClient: openai,
      label: "test",
      makeRequest: async ({ client, model }) => {
        const c = await client.chat.completions.create({ model, messages: [] });
        return c.choices[0]?.message?.content ?? "";
      },
    });
    expect(out.usedFallback).toBe(false);
    expect(out.modelUsed).toBe("gpt-4o-mini");
    expect(out.result).toBe("primary");
  });

  it("falls back to Gemini-3.1-Pro on primary failure", async () => {
    mockCreate
      .mockRejectedValueOnce(new Error("primary down"))
      .mockResolvedValueOnce({ choices: [{ message: { content: "fallback" } }] });

    const out = await runAiCompletion<string>({
      userId: "u1",
      primaryModel: "gpt-4o-mini",
      primaryClient: openai,
      label: "test",
      makeRequest: async ({ client, model }) => {
        const c = await client.chat.completions.create({ model, messages: [] });
        return c.choices[0]?.message?.content ?? "";
      },
    });
    expect(out.usedFallback).toBe(true);
    expect(out.modelUsed).toBe(FALLBACK_MODEL);
    expect(out.result).toBe("fallback");
  });

  it("throws AiUnavailableError when both primary and fallback fail", async () => {
    mockCreate.mockRejectedValue(new Error("everything down"));
    await expect(
      runAiCompletion<string>({
        userId: "u1",
        primaryModel: "gpt-4o-mini",
        primaryClient: openai,
        label: "test",
        makeRequest: async ({ client, model }) => {
          const c = await client.chat.completions.create({ model, messages: [] });
          return c.choices[0]?.message?.content ?? "";
        },
      }),
    ).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("does NOT attempt fallback when primary is already the fallback model", async () => {
    mockCreate.mockRejectedValueOnce(new Error("poe down"));
    await expect(
      runAiCompletion<string>({
        userId: "u1",
        primaryModel: FALLBACK_MODEL,
        primaryClient: openai,
        label: "test",
        makeRequest: async ({ client, model }) => {
          const c = await client.chat.completions.create({ model, messages: [] });
          return c.choices[0]?.message?.content ?? "";
        },
      }),
    ).rejects.toBeInstanceOf(AiUnavailableError);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("skips primary and goes straight to fallback when primary breaker is open", async () => {
    // Trip ONLY the openai breaker: each warmup primary fails, fallback succeeds,
    // so poe stays closed.
    for (let i = 0; i < 5; i++) {
      mockCreate
        .mockRejectedValueOnce(new Error("primary down"))
        .mockResolvedValueOnce({ choices: [{ message: { content: "fallback ok" } }] });
      await runAiCompletion<string>({
        userId: "u1",
        primaryModel: "gpt-4o-mini",
        primaryClient: openai,
        label: "warmup",
        makeRequest: async ({ client, model }) => {
          const c = await client.chat.completions.create({ model, messages: [] });
          return c.choices[0]?.message?.content ?? "";
        },
      });
    }
    mockCreate.mockReset();
    mockCreate.mockResolvedValueOnce({ choices: [{ message: { content: "fallback only" } }] });

    const out = await runAiCompletion<string>({
      userId: "u1",
      primaryModel: "gpt-4o-mini",
      primaryClient: openai,
      label: "test",
      makeRequest: async ({ client, model }) => {
        const c = await client.chat.completions.create({ model, messages: [] });
        return c.choices[0]?.message?.content ?? "";
      },
    });
    expect(out.usedFallback).toBe(true);
    expect(out.result).toBe("fallback only");
    // primary skipped → only one upstream call (the fallback)
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});
