/**
 * Route-level regression tests for POST /billing/byok/:provider/revalidate.
 *
 * These tests sit one layer above the unit tests in byok-revalidator.test.ts.
 * Their job is to confirm the route correctly snapshots `validationError` from
 * the stored row and passes it as `prevValidationError` to `revalidateStoredKey`,
 * so the anti-spam guard in that helper works end-to-end.
 *
 * A refactor that accidentally drops the `validationError` column from the
 * route's SELECT would cause `prevValidationError` to arrive as null on every
 * call, re-enabling email spam on repeat failures — the test for the
 * broken→broken case catches exactly that regression.
 */

import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";
import supertest from "supertest";
import express from "express";

beforeAll(() => {
  process.env.BYOK_ENCRYPTION_KEY ??= "test-byok-encryption-key-32-or-more-chars-long-xxx";
});

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "user-revalidate";
    next();
  }),
}));

// Controllable stored row — each test sets this before the request.
let storedByokRow: {
  id: number;
  userId: string;
  provider: string;
  encryptedKey: string;
  validationError: string | null;
  validatedAt: Date | null;
  keyHint: string;
} | null = null;

const updateSpy = vi.fn();

vi.mock("@workspace/db", () => {
  // Both the route's initial SELECT and its post-failure SELECT go through this
  // chain. Both resolve to storedByokRow so each caller gets a consistent view.
  const selectChain = (_cols?: unknown) => ({
    from: (_table: unknown) => ({
      where: (_w: unknown) => {
        const rows = storedByokRow ? [storedByokRow] : ([] as (typeof storedByokRow)[]);
        const result = Promise.resolve(rows);
        return Object.assign(result, {
          limit: (_n: number) => Promise.resolve(rows),
        });
      },
    }),
  });

  return {
    db: {
      select: selectChain,
      update: (_table: unknown) => ({
        set: (vals: unknown) => ({
          where: (_w: unknown) => {
            updateSpy(vals);
            return Promise.resolve();
          },
        }),
      }),
      insert: () => ({
        values: () => ({
          onConflictDoUpdate: () => Promise.resolve(),
        }),
      }),
      delete: () => ({ where: () => Promise.resolve() }),
    },
    byokKeys: {
      id: "id",
      userId: "userId",
      provider: "provider",
      encryptedKey: "encryptedKey",
      validationError: "validationError",
      validatedAt: "validatedAt",
      modelsAvailable: "modelsAvailable",
      updatedAt: "updatedAt",
      keyHint: "keyHint",
    },
    subscriptions: { __tag: "subscriptions", userId: "userId" },
    addOnCredits: { __tag: "addOnCredits" },
    billingEvents: { __tag: "billingEvents" },
    savedSongs: { __tag: "savedSongs" },
    studioAutosave: { __tag: "studioAutosave" },
  };
});

vi.mock("drizzle-orm", () => ({
  sql: Object.assign((..._args: unknown[]) => ({ _type: "sql" }), {
    raw: (..._args: unknown[]) => ({ _type: "sql.raw" }),
  }),
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
  lt: vi.fn(() => ({ _type: "lt" })),
  or: vi.fn(() => ({ _type: "or" })),
  isNull: vi.fn(() => ({ _type: "isNull" })),
  notInArray: vi.fn(() => ({ _type: "notInArray" })),
}));

const decryptByokKeyMock = vi.fn();
const validateByokKeyMock = vi.fn();

vi.mock("../lib/byok-crypto", () => ({
  decryptByokKey: (...a: unknown[]) => decryptByokKeyMock(...a),
  validateByokKey: (...a: unknown[]) => validateByokKeyMock(...a),
  isByokEncryptionConfigured: () => true,
  encryptByokKey: (s: string) => `enc:${s}`,
  hintFromKey: (s: string) => String(s).slice(0, 6) + "...",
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

const sendByokKeyInvalidEmailMock = vi.fn();
const sendByokKeyRecoveredEmailMock = vi.fn();

vi.mock("../lib/email", () => ({
  sendByokKeyInvalidEmail: (...a: unknown[]) => sendByokKeyInvalidEmailMock(...a),
  sendByokKeyRecoveredEmail: (...a: unknown[]) => sendByokKeyRecoveredEmailMock(...a),
}));

const getUserMock = vi.fn();

vi.mock("@clerk/express", () => ({
  clerkClient: {
    users: { getUser: (...a: unknown[]) => getUserMock(...a) },
  },
}));

vi.mock("../lib/stripe-client", () => ({
  getUncachableStripeClient: async () => null,
  isStripeConfigured: async () => false,
  getWebhookSecret: async () => null,
}));

vi.mock("../lib/billing-service", () => ({
  getBillingSnapshot: vi.fn(),
  getAddOnPack: vi.fn(),
}));

vi.mock("../lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { default: billingRouter, _resetRevalidateRateLimit } = await import("./billing.js");

const app = express();
app.use(express.json());
app.use("/api", billingRouter);

function userWithEmail(email: string) {
  return {
    primaryEmailAddressId: "eml-1",
    emailAddresses: [{ id: "eml-1", emailAddress: email }],
  };
}

describe("POST /api/billing/byok/:provider/revalidate — anti-spam email guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRevalidateRateLimit();
    storedByokRow = null;
    sendByokKeyInvalidEmailMock.mockResolvedValue({ ok: true });
    sendByokKeyRecoveredEmailMock.mockResolvedValue({ ok: true });
    getUserMock.mockResolvedValue(userWithEmail("user@example.com"));
    decryptByokKeyMock.mockReturnValue("sk-plaintext");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns 404 when no key is stored for the provider", async () => {
    storedByokRow = null;

    const resp = await supertest(app).post("/api/billing/byok/openai/revalidate");

    expect(resp.status).toBe(404);
    expect(resp.body.error).toMatch(/no stored key/i);
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
  });

  it("returns 400 for an unsupported provider and never touches the DB", async () => {
    const resp = await supertest(app).post("/api/billing/byok/not-a-real-provider/revalidate");

    expect(resp.status).toBe(400);
    expect(resp.body.error).toMatch(/unknown provider/i);
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
  });

  it("emails the user on the first failure (healthy → broken transition)", async () => {
    storedByokRow = {
      id: 1,
      userId: "user-revalidate",
      provider: "openai",
      encryptedKey: "encrypted-blob",
      validationError: null, // key was healthy before this run
      validatedAt: new Date(),
      keyHint: "sk-te...",
    };
    validateByokKeyMock.mockResolvedValue({
      ok: false,
      reason: "openai rejected the key (HTTP 401).",
    });

    const resp = await supertest(app).post("/api/billing/byok/openai/revalidate");

    expect(resp.status).toBe(200);
    expect(resp.body.ok).toBe(false);
    expect(resp.body.valid).toBe(false);
    expect(sendByokKeyInvalidEmailMock).toHaveBeenCalledOnce();
    expect(sendByokKeyInvalidEmailMock).toHaveBeenCalledWith({
      to: "user@example.com",
      provider: "openai",
      reason: "openai rejected the key (HTTP 401).",
    });
    expect(sendByokKeyRecoveredEmailMock).not.toHaveBeenCalled();
  });

  it("does NOT email the user on a repeat failure (broken → broken, anti-spam guard)", async () => {
    // This is the critical regression test: if the route's SELECT dropped the
    // validationError column, prevValidationError would be null and the user
    // would receive a fresh email on every revalidation pass even for a key
    // that has been known-broken for days.
    storedByokRow = {
      id: 2,
      userId: "user-revalidate",
      provider: "openai",
      encryptedKey: "encrypted-blob",
      validationError: "openai rejected the key (HTTP 401).", // already broken
      validatedAt: null,
      keyHint: "sk-te...",
    };
    validateByokKeyMock.mockResolvedValue({ ok: false, reason: "still failing." });

    const resp = await supertest(app).post("/api/billing/byok/openai/revalidate");

    expect(resp.status).toBe(200);
    expect(resp.body.ok).toBe(false);
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
    expect(sendByokKeyRecoveredEmailMock).not.toHaveBeenCalled();
  });

  it("returns {ok:true, valid:true} and stays silent on a clean passing check (healthy → healthy)", async () => {
    storedByokRow = {
      id: 3,
      userId: "user-revalidate",
      provider: "anthropic",
      encryptedKey: "encrypted-blob",
      validationError: null,
      validatedAt: new Date(),
      keyHint: "sk-an...",
    };
    validateByokKeyMock.mockResolvedValue({ ok: true, models: ["claude-opus-4-5"] });

    const resp = await supertest(app).post("/api/billing/byok/anthropic/revalidate");

    expect(resp.status).toBe(200);
    expect(resp.body).toMatchObject({ ok: true, valid: true });
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
    expect(sendByokKeyRecoveredEmailMock).not.toHaveBeenCalled();
  });

  it("sends a recovery email when a broken key starts passing again (broken → healthy)", async () => {
    storedByokRow = {
      id: 4,
      userId: "user-revalidate",
      provider: "anthropic",
      encryptedKey: "encrypted-blob",
      validationError: "anthropic rejected the key (HTTP 401).", // was broken
      validatedAt: null,
      keyHint: "sk-an...",
    };
    validateByokKeyMock.mockResolvedValue({ ok: true, models: [] });

    const resp = await supertest(app).post("/api/billing/byok/anthropic/revalidate");

    expect(resp.status).toBe(200);
    expect(resp.body).toMatchObject({ ok: true, valid: true });
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
    expect(sendByokKeyRecoveredEmailMock).toHaveBeenCalledOnce();
    expect(sendByokKeyRecoveredEmailMock).toHaveBeenCalledWith({
      to: "user@example.com",
      provider: "anthropic",
    });
  });
});

describe("POST /api/billing/byok/:provider/revalidate — rate limiting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRevalidateRateLimit();
    vi.useFakeTimers();
    storedByokRow = {
      id: 10,
      userId: "user-revalidate",
      provider: "openai",
      encryptedKey: "encrypted-blob",
      validationError: null,
      validatedAt: new Date(),
      keyHint: "sk-te...",
    };
    validateByokKeyMock.mockResolvedValue({ ok: true, models: [] });
    getUserMock.mockResolvedValue({
      primaryEmailAddressId: "eml-1",
      emailAddresses: [{ id: "eml-1", emailAddress: "user@example.com" }],
    });
    decryptByokKeyMock.mockReturnValue("sk-plaintext");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("allows the first request through and returns 200", async () => {
    const resp = await supertest(app).post("/api/billing/byok/openai/revalidate");
    expect(resp.status).toBe(200);
  });

  it("returns 429 with Retry-After when the same user+provider is called again within 30 s", async () => {
    // First call — should succeed.
    const first = await supertest(app).post("/api/billing/byok/openai/revalidate");
    expect(first.status).toBe(200);

    // Second call immediately after — must be rate-limited.
    const second = await supertest(app).post("/api/billing/byok/openai/revalidate");
    expect(second.status).toBe(429);
    expect(second.body.error).toMatch(/too many/i);

    // Retry-After must be a positive integer (seconds until window expires).
    const retryAfter = Number(second.headers["retry-after"]);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(30);
  });

  it("allows the request after 30 s have elapsed", async () => {
    // First call succeeds.
    const first = await supertest(app).post("/api/billing/byok/openai/revalidate");
    expect(first.status).toBe(200);

    // Advance the fake clock past the rate-limit window.
    vi.advanceTimersByTime(30_000);

    // Third attempt after the window has expired should succeed again.
    const second = await supertest(app).post("/api/billing/byok/openai/revalidate");
    expect(second.status).toBe(200);
  });

  it("rate-limits each user+provider pair independently (different provider is unaffected)", async () => {
    // Exhaust the rate limit for openai.
    await supertest(app).post("/api/billing/byok/openai/revalidate");
    const blocked = await supertest(app).post("/api/billing/byok/openai/revalidate");
    expect(blocked.status).toBe(429);

    // A request for a different provider must still go through.
    storedByokRow = { ...storedByokRow!, provider: "anthropic" };
    const anthropicResp = await supertest(app).post("/api/billing/byok/anthropic/revalidate");
    expect(anthropicResp.status).toBe(200);
  });
});
