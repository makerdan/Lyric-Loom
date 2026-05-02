// Per-request resolver: BYOK key → server client → BYOKRequiredError.
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockSelect = vi.fn();
vi.mock("@workspace/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => mockSelect(),
        }),
      }),
    }),
  },
  byokKeys: {
    userId: "userId",
    provider: "provider",
  },
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { __tag: "server-openai" },
  createMoonshotClient: vi.fn(() => ({ __tag: "server-moonshot" })),
  createPoeClient: vi.fn(() => ({ __tag: "server-poe" })),
  createByokClient: vi.fn((provider: string) => ({ __tag: "byok", provider })),
}));

vi.mock("./byok-crypto", () => ({
  decryptByokKey: vi.fn((cipher: string) => `decrypted:${cipher}`),
  SUPPORTED_BYOK_PROVIDERS: [
    "openai",
    "anthropic",
    "google",
    "xai",
    "mistral",
    "deepseek",
    "groq",
    "openrouter",
    "moonshot",
    "poe",
  ],
}));

const { resolveAiClient, BYOKRequiredError, byokErrorResponse } =
  await import("./byok-resolver.js");

describe("resolveAiClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelect.mockResolvedValue([]); // default: no key
  });

  it("returns the server OpenAI client when no user key and model is server-supported", async () => {
    const resolved = await resolveAiClient({ userId: "u1", model: "gpt-4o" });
    expect(resolved.source).toBe("server");
    expect(resolved.provider).toBe("openai");
    expect((resolved.client as unknown as { __tag: string }).__tag).toBe("server-openai");
  });

  it("throws BYOKRequiredError for a requiresBYOK model when no key is configured", async () => {
    await expect(
      resolveAiClient({ userId: "u1", model: "claude-sonnet-4-5" }),
    ).rejects.toBeInstanceOf(BYOKRequiredError);
  });

  it("returns the BYOK client when the user has a validated key for the model's provider", async () => {
    mockSelect.mockResolvedValue([
      {
        encryptedKey: "ciphertext",
        validatedAt: new Date(),
      },
    ]);
    const resolved = await resolveAiClient({ userId: "u1", model: "claude-sonnet-4-5" });
    expect(resolved.source).toBe("byok");
    expect(resolved.provider).toBe("anthropic");
    expect(resolved.client as unknown as { __tag: string; provider: string }).toMatchObject({
      __tag: "byok",
      provider: "anthropic",
    });
  });

  it("ignores rows without validatedAt (treats unvalidated key as missing)", async () => {
    mockSelect.mockResolvedValue([{ encryptedKey: "x", validatedAt: null }]);
    await expect(resolveAiClient({ userId: "u1", model: "gemini-2.5-pro" })).rejects.toBeInstanceOf(
      BYOKRequiredError,
    );
  });

  it("falls back to server client when the model is moonshot and MOONSHOT_API_KEY is set", async () => {
    const prev = process.env.MOONSHOT_API_KEY;
    process.env.MOONSHOT_API_KEY = "test-key";
    try {
      const resolved = await resolveAiClient({ userId: "u1", model: "kimi-k2.5" });
      expect(resolved.source).toBe("server");
      expect(resolved.provider).toBe("moonshot");
    } finally {
      if (prev === undefined) delete process.env.MOONSHOT_API_KEY;
      else process.env.MOONSHOT_API_KEY = prev;
    }
  });
});

describe("byokErrorResponse", () => {
  it("formats a 400 response with the byok_required code and a settings URL", () => {
    const err = new BYOKRequiredError("anthropic", "claude-sonnet-4-5");
    const { status, body } = byokErrorResponse(err);
    expect(status).toBe(400);
    expect(body.code).toBe("byok_required");
    expect(body.provider).toBe("anthropic");
    expect(body.model).toBe("claude-sonnet-4-5");
    expect(body.settingsUrl).toContain("byok-anthropic");
  });
});
