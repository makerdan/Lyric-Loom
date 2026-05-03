/**
 * Happy-path tests for the cover-art routes.
 * AI generation/storage are NOT exercised here — those require live secrets
 * and side effects. We focus on the model registry, list, and ownership
 * isolation paths that don't require external services.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import request from "supertest";
import { db } from "@workspace/db";
import { coverArtAssets } from "@workspace/db";
import { eq } from "drizzle-orm";

// Mock requireAuth to honor X-Test-User header (so individual tests can opt
// into authenticated vs. unauthenticated behavior). When the header is
// missing we return 401 just like the real Clerk-backed middleware.
vi.mock("../middleware/requireAuth", () => ({
  requireAuth: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const u = req.headers["x-test-user"] as string | undefined;
    if (!u) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    req.userId = u;
    next();
  },
}));

const TEST_USER = "test-user-cover-art";
const OTHER_USER = "test-user-cover-art-other";

let app: express.Application;

beforeAll(async () => {
  process.env.SKIP_PLAN_GATE = "1";
  const { default: coverArtRouter } = await import("./cover-art");
  app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    // pino-http stub
    (req as unknown as { log: { error: () => void; warn: () => void } }).log = {
      error: () => {},
      warn: () => {},
    };
    next();
  });
  app.use(coverArtRouter);
});

afterAll(async () => {
  await db.delete(coverArtAssets).where(eq(coverArtAssets.userId, TEST_USER));
  await db.delete(coverArtAssets).where(eq(coverArtAssets.userId, OTHER_USER));
});

describe("GET /cover-art/models", () => {
  it("returns the model registry with allowed flags", async () => {
    const r = await request(app).get("/cover-art/models").set("x-test-user", TEST_USER);
    expect(r.status).toBe(200);
    expect(r.body.tier).toBeDefined();
    expect(Array.isArray(r.body.models)).toBe(true);
    expect(r.body.models.length).toBeGreaterThan(0);
    const m = r.body.models[0];
    expect(m).toHaveProperty("id");
    expect(m).toHaveProperty("displayName");
    expect(m).toHaveProperty("allowed");
    expect(m).toHaveProperty("capabilities");
  });
});

describe("Library list & ownership isolation", () => {
  it("each user only sees their own assets", async () => {
    // Seed: one asset per user
    const [mine] = await db
      .insert(coverArtAssets)
      .values({
        userId: TEST_USER,
        storageKey: "/objects/test-mine",
        thumbStorageKey: "/objects/test-mine",
        mimeType: "image/png",
        sourceType: "upload",
      })
      .returning();
    await db.insert(coverArtAssets).values({
      userId: OTHER_USER,
      storageKey: "/objects/test-other",
      thumbStorageKey: "/objects/test-other",
      mimeType: "image/png",
      sourceType: "upload",
    });

    const mineResp = await request(app).get("/cover-art/assets").set("x-test-user", TEST_USER);
    expect(mineResp.status).toBe(200);
    const ids = mineResp.body.items.map((a: { id: number }) => a.id);
    expect(ids).toContain(mine!.id);
    const storageKeys = mineResp.body.items.map((a: { storageKey: string }) => a.storageKey);
    expect(storageKeys).not.toContain("/objects/test-other");
  });

  it("rejects deleting another user's asset with 404", async () => {
    const [theirs] = await db
      .insert(coverArtAssets)
      .values({
        userId: OTHER_USER,
        storageKey: "/objects/test-other-2",
        thumbStorageKey: "/objects/test-other-2",
        mimeType: "image/png",
        sourceType: "upload",
      })
      .returning();
    const r = await request(app)
      .delete(`/cover-art/assets/${theirs!.id}`)
      .set("x-test-user", TEST_USER);
    expect(r.status).toBe(404);
  });
});

describe("Auth gating", () => {
  it.each([
    ["GET", "/cover-art/models"],
    ["GET", "/cover-art/assets"],
    ["DELETE", "/cover-art/assets/1"],
    ["POST", "/cover-art/generate"],
    ["POST", "/cover-art/lyric-prompt"],
    ["GET", "/cover-art/branches/1/cover"],
    ["PUT", "/cover-art/branches/1/cover"],
    ["DELETE", "/cover-art/branches/1/cover"],
  ])("returns 401 on %s %s without auth header", async (method, path) => {
    const r = await request(app)[method.toLowerCase() as "get"](path);
    expect(r.status).toBe(401);
  });
});

describe("POST /cover-art/lyric-prompt", () => {
  it("returns a non-empty prompt drawing from lyrics", async () => {
    const r = await request(app)
      .post("/cover-art/lyric-prompt")
      .set("x-test-user", TEST_USER)
      .send({
        songTitle: "Neon Rain",
        styleKeywords: "lo-fi, dreamy",
        lyrics:
          "[Verse 1]\nSilent rain on neon streets, midnight glow and broken beats\nMemory fades like morning steam, walking through a fever dream",
      });
    expect(r.status).toBe(200);
    expect(typeof r.body.prompt).toBe("string");
    expect(r.body.prompt.length).toBeGreaterThan(20);
    expect(r.body.prompt.toLowerCase()).toContain("neon rain");
  });
});
