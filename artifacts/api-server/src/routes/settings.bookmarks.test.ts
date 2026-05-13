import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-bookmarks";
    next();
  }),
}));

// Simulated per-user storage for the bookmarked_styles column.
let storedBookmarkedStyles: string | null = null;

function makeSelectChain(returnRow: Record<string, unknown> | null) {
  return {
    from: () => ({
      where: () => ({
        limit: () => Promise.resolve(returnRow ? [returnRow] : []),
      }),
    }),
  };
}

function makeInsertChain() {
  return {
    values: (vals: Record<string, unknown>) => ({
      onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => {
        const incoming = (set.bookmarkedStyles ?? vals.bookmarkedStyles ?? null) as string | null;
        if (incoming !== undefined) storedBookmarkedStyles = incoming as string | null;
        return Promise.resolve();
      },
    }),
  };
}

vi.mock("@workspace/db", () => ({
  get db() {
    return {
      select: () =>
        makeSelectChain(
          storedBookmarkedStyles !== null ? { bookmarkedStyles: storedBookmarkedStyles } : null,
        ),
      insert: (_table: unknown) => makeInsertChain(),
    };
  },
  userSettings: { userId: "userId", updatedAt: "updatedAt" },
  byokKeys: { userId: "userId", provider: "provider", validatedAt: "validatedAt" },
  subscriptions: { userId: "userId", tier: "tier" },
}));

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

describe("GET /api/settings/bookmarks", () => {
  beforeEach(() => {
    storedBookmarkedStyles = null;
  });

  it("returns an empty array when no bookmarks have been saved yet", async () => {
    const res = await supertest(app).get("/api/settings/bookmarks");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bookmarks: [] });
  });

  it("returns the stored bookmark array when data exists", async () => {
    const bookmarks = [
      { id: 1, keyword: "Pop", tier: 1 },
      { id: 2, keyword: "Jazz", tier: 2 },
    ];
    storedBookmarkedStyles = JSON.stringify(bookmarks);

    const res = await supertest(app).get("/api/settings/bookmarks");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bookmarks });
  });

  it("returns an empty array when the stored JSON is corrupted", async () => {
    storedBookmarkedStyles = "{ invalid json [[[";
    const res = await supertest(app).get("/api/settings/bookmarks");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bookmarks: [] });
  });

  it("returns an empty array when the stored value is not an array", async () => {
    storedBookmarkedStyles = JSON.stringify({ not: "an array" });
    const res = await supertest(app).get("/api/settings/bookmarks");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bookmarks: [] });
  });
});

describe("PUT /api/settings/bookmarks", () => {
  beforeEach(() => {
    storedBookmarkedStyles = null;
  });

  it("stores a bookmark array and returns it in the response", async () => {
    const bookmarks = [{ id: 3, keyword: "Blues" }];
    const res = await supertest(app).put("/api/settings/bookmarks").send({ bookmarks });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bookmarks });
  });

  it("persists the data so a subsequent GET returns the same array", async () => {
    const bookmarks = [{ id: 5, keyword: "Soul" }];
    await supertest(app).put("/api/settings/bookmarks").send({ bookmarks });

    storedBookmarkedStyles = JSON.stringify(bookmarks);

    const getRes = await supertest(app).get("/api/settings/bookmarks");
    expect(getRes.status).toBe(200);
    expect(getRes.body).toEqual({ bookmarks });
  });

  it("accepts an empty array (clearing all bookmarks)", async () => {
    const res = await supertest(app).put("/api/settings/bookmarks").send({ bookmarks: [] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bookmarks: [] });
  });

  it("rejects a request where bookmarks is not an array", async () => {
    const res = await supertest(app)
      .put("/api/settings/bookmarks")
      .send({ bookmarks: "not-an-array" });
    expect(res.status).toBe(400);
  });

  it("rejects a request with no body", async () => {
    const res = await supertest(app).put("/api/settings/bookmarks").send({});
    expect(res.status).toBe(400);
  });
});
