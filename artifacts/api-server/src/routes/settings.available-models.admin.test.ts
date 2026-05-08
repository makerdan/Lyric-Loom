// Verifies that an admin user receives all models as available (available:true,
// lockedReason:null) from GET /settings/available-models, regardless of their
// subscription tier or whether a model is BYOK-only.
import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";
import { MODEL_CATALOG } from "@workspace/shared-config";

const ADMIN_ID = "admin-model-test-999";
const REGULAR_ID = "regular-model-test-888";

// Register admin id via env var (isAdminUser reads ADMIN_USER_IDS).
process.env.ADMIN_USER_IDS = ADMIN_ID;

// requireAuth hoisted — userId set dynamically per test.
let currentUserId = ADMIN_ID;
vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = currentUserId;
    next();
  }),
}));

// DB mock that:
//   - subscriptions table  → returns [{ tier: "free" }] via .where().limit()
//   - byokKeys table       → returns []   via .where()  (no .limit() call)
// The `__tag` discriminator mirrors the pattern in billing-byok.test.ts.
vi.mock("@workspace/db", () => {
  const makeWhere = (rows: unknown[]) => () => {
    const p = Promise.resolve(rows);
    return Object.assign(p, { limit: () => Promise.resolve(rows) });
  };

  return {
    db: {
      select: () => ({
        from: (table: { __tag?: string }) => {
          const rows = table?.__tag === "subscriptions" ? [{ tier: "free" }] : [];
          return { where: makeWhere(rows) };
        },
      }),
    },
    userSettings: {},
    byokKeys: { userId: "userId", provider: "provider", validatedAt: "validatedAt" },
    subscriptions: { __tag: "subscriptions", userId: "userId", tier: "tier" },
  };
});

// Server has no provider credentials — ensures BYOK-only models would be
// locked for non-admins, making the admin unlock test meaningful.
vi.mock("../lib/byok-resolver", () => ({
  serverHasCredentialsFor: vi.fn(() => false),
}));

vi.mock("../lib/byok-crypto", () => ({
  SUPPORTED_BYOK_PROVIDERS: [],
  validateByokKey: vi.fn(),
}));

const { default: settingsRouter } = await import("./settings.js");

const app = express();
app.use(express.json());
app.use("/api", settingsRouter);

beforeEach(() => {
  currentUserId = ADMIN_ID;
  process.env.ADMIN_USER_IDS = ADMIN_ID;
});

describe("GET /api/settings/available-models — admin bypass", () => {
  it("marks every model available:true with lockedReason:null for an admin user", async () => {
    currentUserId = ADMIN_ID;
    const res = await supertest(app).get("/api/settings/available-models");

    expect(res.status).toBe(200);

    const models: Array<{
      id: string;
      available: boolean;
      lockedReason: string | null;
    }> = res.body.models;

    expect(models).toHaveLength(MODEL_CATALOG.length);
    for (const model of models) {
      expect(model.available, `${model.id} should be available for admin`).toBe(true);
      expect(model.lockedReason, `${model.id} should have no lockedReason for admin`).toBeNull();
    }
  });

  it("still locks models for a non-admin free-tier user when server has no provider credentials", async () => {
    currentUserId = REGULAR_ID;
    // REGULAR_ID must not be in the admin list.
    process.env.ADMIN_USER_IDS = ADMIN_ID;

    const res = await supertest(app).get("/api/settings/available-models");

    expect(res.status).toBe(200);

    const models: Array<{ id: string; available: boolean }> = res.body.models;
    // With serverHasCredentialsFor always false and no BYOK keys, free tier
    // means every model is locked.
    const anyAvailable = models.some((m) => m.available);
    expect(anyAvailable).toBe(false);
  });
});
