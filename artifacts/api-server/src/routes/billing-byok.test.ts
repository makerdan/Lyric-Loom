// BYOK lifecycle tests on /billing/byok — validate, encrypt, upsert, delete.
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";
import supertest from "supertest";
import express from "express";

beforeAll(() => {
  // Required by encryptByokKey at module load time of byok-crypto's helpers.
  process.env.BYOK_ENCRYPTION_KEY ??= "test-byok-encryption-key-32-or-more-chars-long-xxx";
});

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-byok";
    next();
  }),
}));

const upsertSpy = vi.fn();
const deleteSpy = vi.fn();
const selectSubsResult: Array<{
  userId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}> = [];

vi.mock("@workspace/db", () => {
  // Drizzle-shape stubs — they don't run real SQL but they capture the calls
  // so the test can assert intent.
  const insertChain = (table: object) => ({
    values: (vals: unknown) => ({
      onConflictDoUpdate: (cfg: { set: unknown }) => {
        upsertSpy({ table, vals, set: cfg.set });
        return Promise.resolve();
      },
    }),
  });
  const deleteChain = (table: object) => ({
    where: () => {
      deleteSpy({ table });
      return Promise.resolve();
    },
  });
  const selectChain = () => ({
    from: (table: { __tag?: string }) => {
      const rows = table?.__tag === "subscriptions" ? selectSubsResult : ([] as unknown[]);
      // The `where()` call must satisfy two callers:
      //   - billing.ts route: `await db.select().from(...).where(...).limit(1)`
      //   - applyByokDiscount: `await db.select().from(...).where(...)` (no limit)
      // We give it both: it's thenable AND has a .limit() that resolves the same way.
      const where = () => {
        const result = Promise.resolve(rows);
        return Object.assign(result, {
          limit: () => Promise.resolve(rows),
        });
      };
      return { where };
    },
  });
  const subscriptions = {
    __tag: "subscriptions",
    userId: "userId",
    stripeCustomerId: "stripeCustomerId",
    stripeSubscriptionId: "stripeSubscriptionId",
  };
  return {
    db: {
      select: selectChain,
      insert: insertChain,
      delete: deleteChain,
      update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
    },
    byokKeys: {
      __tag: "byokKeys",
      userId: "userId",
      provider: "provider",
      validatedAt: "validatedAt",
    },
    subscriptions,
    userSettings: { __tag: "userSettings" },
    counters: { __tag: "counters" },
  };
});

vi.mock("../lib/stripe-client", () => ({
  getUncachableStripeClient: async () => null,
  isStripeConfigured: async () => false,
  getWebhookSecret: async () => null,
  getStripePublishableKey: async () => null,
}));

const { default: billingRouter } = await import("./billing.js");

const app = express();
app.use(express.json());
app.use("/api", billingRouter);

describe("POST /api/billing/byok", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects an invalid key with HTTP 400 and never writes to the DB", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "nope" }), { status: 401 })),
    );

    const resp = await supertest(app)
      .post("/api/billing/byok")
      .send({ provider: "openai", apiKey: "sk-bad-1234567890" });

    expect(resp.status).toBe(400);
    expect(resp.body.error).toMatch(/openai/i);
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it("encrypts the key, upserts a row, and returns {ok, validated:true, models[]}", async () => {
    const plaintext = "sk-good-key-1234567890abcdef";
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: [{ id: "claude-sonnet-4-5" }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );

    const resp = await supertest(app)
      .post("/api/billing/byok")
      .send({ provider: "anthropic", apiKey: plaintext });

    expect(resp.status).toBe(200);
    expect(resp.body).toMatchObject({
      ok: true,
      provider: "anthropic",
      validated: true,
      models: ["claude-sonnet-4-5"],
    });

    expect(upsertSpy).toHaveBeenCalledTimes(1);
    const call = upsertSpy.mock.calls[0][0] as {
      vals: { provider: string; encryptedKey: string; modelsAvailable: string | null };
      set: { encryptedKey: string; modelsAvailable: string | null };
    };
    expect(call.vals.provider).toBe("anthropic");
    // Encrypted blob must not equal the plaintext we sent in.
    expect(call.vals.encryptedKey).not.toBe(plaintext);
    expect(call.vals.encryptedKey.length).toBeGreaterThan(20);
    // Models cache is JSON-encoded
    expect(call.vals.modelsAvailable).toBe(JSON.stringify(["claude-sonnet-4-5"]));
    expect(call.set.modelsAvailable).toBe(JSON.stringify(["claude-sonnet-4-5"]));
  });

  it("stores modelsAvailable as null when the provider returns an empty model list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );

    const resp = await supertest(app)
      .post("/api/billing/byok")
      .send({ provider: "openai", apiKey: "sk-empty-models-1234567890" });

    expect(resp.status).toBe(200);
    expect(resp.body.models).toEqual([]);

    const call = upsertSpy.mock.calls[0][0] as {
      vals: { modelsAvailable: string | null };
      set: { modelsAvailable: string | null };
    };
    expect(call.vals.modelsAvailable).toBeNull();
    expect(call.set.modelsAvailable).toBeNull();
  });

  it("includes keyHint in the response so the UI can display the masked key", async () => {
    const plaintext = "sk-ant-long-key-abcdef1234567890";
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: [{ id: "claude-sonnet-4-5" }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );

    const resp = await supertest(app)
      .post("/api/billing/byok")
      .send({ provider: "anthropic", apiKey: plaintext });

    expect(resp.status).toBe(200);
    expect(typeof resp.body.keyHint).toBe("string");
    expect(resp.body.keyHint).toContain("sk-a");
    expect(resp.body.keyHint).not.toBe(plaintext);
  });

  it("validates each of the 10 supported providers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "x" }] }), { status: 200 })),
    );

    const providers = [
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
    ];
    for (const provider of providers) {
      const resp = await supertest(app)
        .post("/api/billing/byok")
        .send({ provider, apiKey: "sk-test-1234567890" });
      expect(resp.status, `provider=${provider} got ${resp.status}`).toBe(200);
      expect(resp.body).toMatchObject({ ok: true, provider, validated: true });
    }
    // 10 successful saves → 10 upserts
    expect(upsertSpy).toHaveBeenCalledTimes(providers.length);
  });
});

describe("DELETE /api/billing/byok/:provider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 for an unknown provider and never deletes", async () => {
    const resp = await supertest(app).delete("/api/billing/byok/not-a-provider");
    expect(resp.status).toBe(400);
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it("deletes the row and returns {ok, discountRemovalScheduled:true}", async () => {
    const resp = await supertest(app).delete("/api/billing/byok/openai");
    expect(resp.status).toBe(200);
    expect(resp.body).toMatchObject({
      ok: true,
      discountRemovalScheduled: true,
    });
    expect(deleteSpy).toHaveBeenCalledTimes(1);
  });
});
