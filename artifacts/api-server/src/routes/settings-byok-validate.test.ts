// Dry-run BYOK validation endpoint — never touches the DB.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import supertest from "supertest";
import express from "express";

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-validate";
    next();
  }),
}));

const dbInsert = vi.fn();
const dbDelete = vi.fn();
vi.mock("@workspace/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: () => Promise.resolve([]) }),
      }),
    }),
    insert: dbInsert,
    delete: dbDelete,
  },
  userSettings: {},
  byokKeys: { userId: "userId", provider: "provider", validatedAt: "validatedAt" },
  subscriptions: { userId: "userId", tier: "tier" },
}));

const { default: settingsRouter } = await import("./settings.js");

const app = express();
app.use(express.json());
app.use("/api", settingsRouter);

describe("POST /api/settings/byok/validate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns 200 + {ok:true, models[]} when the provider accepts the key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: [{ id: "gpt-4o" }, { id: "gpt-4o-mini" }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );

    const resp = await supertest(app)
      .post("/api/settings/byok/validate")
      .send({ provider: "openai", apiKey: "sk-test-1234567890" });

    expect(resp.status).toBe(200);
    expect(resp.body).toMatchObject({
      ok: true,
      provider: "openai",
      models: expect.arrayContaining(["gpt-4o", "gpt-4o-mini"]),
    });
    // The validate endpoint must never write to the DB.
    expect(dbInsert).not.toHaveBeenCalled();
  });

  it("returns 400 + {ok:false, reason} when the provider rejects the key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => new Response(JSON.stringify({ error: "invalid api key" }), { status: 401 }),
      ),
    );

    const resp = await supertest(app)
      .post("/api/settings/byok/validate")
      .send({ provider: "anthropic", apiKey: "sk-ant-bad-1234567890" });

    expect(resp.status).toBe(400);
    expect(resp.body).toMatchObject({
      ok: false,
      provider: "anthropic",
    });
    expect(typeof resp.body.reason).toBe("string");
    expect(resp.body.reason).toMatch(/anthropic/i);
  });

  it("returns 400 zod error for an unsupported provider", async () => {
    const resp = await supertest(app)
      .post("/api/settings/byok/validate")
      .send({ provider: "not-a-real-provider", apiKey: "sk-test-1234567890" });

    expect(resp.status).toBe(400);
  });

  it("returns 400 zod error when the apiKey is too short", async () => {
    const resp = await supertest(app)
      .post("/api/settings/byok/validate")
      .send({ provider: "openai", apiKey: "short" });

    expect(resp.status).toBe(400);
  });

  it("returns 400 with a network-error reason when fetch itself throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNREFUSED: connection refused");
      }),
    );

    const resp = await supertest(app)
      .post("/api/settings/byok/validate")
      .send({ provider: "openai", apiKey: "sk-test-1234567890" });

    expect(resp.status).toBe(400);
    expect(resp.body.ok).toBe(false);
    expect(typeof resp.body.reason).toBe("string");
    expect(resp.body.reason).toMatch(/ECONNREFUSED/i);
  });

  it("extracts models from Anthropic's {models:[{name}]} response shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ models: [{ name: "claude-opus-4" }, { name: "claude-sonnet-4-5" }] }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );

    const resp = await supertest(app)
      .post("/api/settings/byok/validate")
      .send({ provider: "anthropic", apiKey: "sk-ant-test-1234567890" });

    expect(resp.status).toBe(200);
    expect(resp.body.ok).toBe(true);
    expect(resp.body.models).toEqual(
      expect.arrayContaining(["claude-opus-4", "claude-sonnet-4-5"]),
    );
  });

  it("works for each of the 10 supported providers (smoke test)", async () => {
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
        .post("/api/settings/byok/validate")
        .send({ provider, apiKey: "sk-test-1234567890" });
      expect(resp.status, `provider=${provider} returned ${resp.status}`).toBe(200);
      expect(resp.body.provider).toBe(provider);
    }
  });
});
