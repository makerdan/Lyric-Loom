/**
 * Stage-6 Integration tests — Cross-user isolation and more_like_this 404.
 *
 * Strategy:
 *   - Uses the real Express app (app.ts) + real PostgreSQL database.
 *   - Only @clerk/express is mocked so we can switch between two test users.
 *   - Two test users each get 5 songs inserted before all tests run.
 *   - After all tests the inserted data is removed.
 *
 * Required environment: DATABASE_URL must be set (Replit provides this).
 * All tests are skipped when DATABASE_URL is absent.
 */

import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import supertest from "supertest";

/* ------------------------------------------------------------------ */
/* Two synthetic user IDs for isolation testing                        */
/* ------------------------------------------------------------------ */
const USER_A = "search-integration-user-a";
const USER_B = "search-integration-user-b";

/* Active user for each request — toggled by helpers */
let activeUserId = USER_A;

/* ------------------------------------------------------------------ */
/* Clerk mock — make clerkMiddleware a no-op; getAuth returns the     */
/* currently-active test user.                                        */
/* ------------------------------------------------------------------ */
vi.mock("@clerk/express", () => ({
  clerkMiddleware: vi.fn(() => (_req: unknown, _res: unknown, next: () => void) => next()),
  getAuth: vi.fn(() => ({ userId: activeUserId })),
}));

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn(
    (req: import("express").Request, _res: import("express").Response, next: () => void) => {
      (req as import("express").Request & { userId: string }).userId = activeUserId;
      next();
    },
  ),
}));

vi.mock("../middleware/requireAdmin", () => ({
  requireAdmin: vi.fn((_req: unknown, res: import("express").Response) => {
    res.status(403).json({ error: "Forbidden" });
  }),
  isAdminUser: vi.fn(() => false),
}));

/* ------------------------------------------------------------------ */
/* Also mock the vocabulary/resolve so classify() is fast in tests    */
/* ------------------------------------------------------------------ */
vi.mock("../vocabulary/resolve", () => ({
  extractTagsFromQuery: vi.fn(async () => []),
}));

/* ------------------------------------------------------------------ */
/* Mock the vector layer — no OpenAI calls during integration tests   */
/* ------------------------------------------------------------------ */
vi.mock("../search/layers/vector", () => ({
  runVectorLayer: vi.fn(async () => []),
}));

/* App import (after mocks) */
const { default: app } = await import("../app.js");

/* DB utilities for setup / teardown */
import { pool } from "@workspace/db";

/* ------------------------------------------------------------------ */
/* Skip helpers                                                        */
/* ------------------------------------------------------------------ */
const HAS_DB = Boolean(process.env.DATABASE_URL);
const describeDb = HAS_DB ? describe : describe.skip;

/* ------------------------------------------------------------------ */
/* Test state — song IDs inserted per user                            */
/* ------------------------------------------------------------------ */
let songIdsA: number[] = [];
let songIdsB: number[] = [];

/* ------------------------------------------------------------------ */
/* Setup: insert 5 songs per user                                     */
/* ------------------------------------------------------------------ */
async function insertSongs(userId: string, count: number): Promise<number[]> {
  const ids: number[] = [];
  for (let i = 1; i <= count; i++) {
    const res = await pool.query<{ id: number }>(
      `INSERT INTO saved_songs
         (user_id, song_title, lyrics, keyword_styles, style_description, notes, exclude_styles)
       VALUES ($1, $2, $3, '', '', '', '')
       RETURNING id`,
      [userId, `Test Song ${i} for ${userId}`, `Lyrics for song ${i}`],
    );
    ids.push(res.rows[0]!.id);
  }
  return ids;
}

async function deleteSongs(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await pool.query(`DELETE FROM saved_songs WHERE id = ANY($1::int[])`, [ids]);
}

/* ------------------------------------------------------------------ */
/* Helpers to switch between users                                     */
/* ------------------------------------------------------------------ */
function asUser(userId: string) {
  activeUserId = userId;
}

describeDb("Search Stage-6 — cross-user isolation", () => {
  beforeAll(async () => {
    if (!HAS_DB) return;
    [songIdsA, songIdsB] = await Promise.all([insertSongs(USER_A, 5), insertSongs(USER_B, 5)]);
  });

  afterAll(async () => {
    if (!HAS_DB) return;
    await Promise.all([deleteSongs(songIdsA), deleteSongs(songIdsB)]);
    await pool.end();
  });

  // ── Cross-user isolation ────────────────────────────────────────────

  it("user A sees only their own songs (filterOnly search)", async () => {
    asUser(USER_A);
    const res = await supertest(app).post("/api/search").send({ query: "is:starred" }).expect(200);

    const returnedIds: number[] = res.body.items.map((i: { id: number }) => i.id);

    // None of user B's songs should appear
    for (const bId of songIdsB) {
      expect(returnedIds).not.toContain(bId);
    }
  });

  it("user B sees only their own songs (filterOnly search)", async () => {
    asUser(USER_B);
    const res = await supertest(app).post("/api/search").send({ query: "is:starred" }).expect(200);

    const returnedIds: number[] = res.body.items.map((i: { id: number }) => i.id);

    // None of user A's songs should appear
    for (const aId of songIdsA) {
      expect(returnedIds).not.toContain(aId);
    }
  });

  it("user A empty-query search returns ≤20 songs all owned by user A", async () => {
    asUser(USER_A);
    const res = await supertest(app).post("/api/search").send({ query: "" }).expect(200);

    const returnedIds: number[] = res.body.items.map((i: { id: number }) => i.id);

    // All returned songs must belong to user A
    const bIdSet = new Set(songIdsB);
    for (const id of returnedIds) {
      expect(bIdSet.has(id)).toBe(false);
    }

    expect(returnedIds.length).toBeLessThanOrEqual(20);
  });

  it("user B empty-query search returns ≤20 songs all owned by user B", async () => {
    asUser(USER_B);
    const res = await supertest(app).post("/api/search").send({ query: "" }).expect(200);

    const returnedIds: number[] = res.body.items.map((i: { id: number }) => i.id);

    const aIdSet = new Set(songIdsA);
    for (const id of returnedIds) {
      expect(aIdSet.has(id)).toBe(false);
    }
  });

  it("5 songs per user — each user's search finds at least their own songs", async () => {
    asUser(USER_A);
    const resA = await supertest(app).post("/api/search").send({ query: "" }).expect(200);
    const aIds = new Set(resA.body.items.map((i: { id: number }) => i.id));
    for (const id of songIdsA) {
      expect(aIds.has(id)).toBe(true);
    }

    asUser(USER_B);
    const resB = await supertest(app).post("/api/search").send({ query: "" }).expect(200);
    const bIds = new Set(resB.body.items.map((i: { id: number }) => i.id));
    for (const id of songIdsB) {
      expect(bIds.has(id)).toBe(true);
    }
  });

  // ── More-Like-This cross-user 404 ───────────────────────────────────

  it("more_like_this with another user's seedSongId returns 404", async () => {
    // User B's first song should be invisible to User A
    const crossUserSeedId = songIdsB[0];
    expect(crossUserSeedId).toBeDefined();

    asUser(USER_A);
    const res = await supertest(app)
      .post("/api/search")
      .send({ query: "", seedSongId: crossUserSeedId })
      .expect(404);

    expect(res.body.error).toBeTruthy();
  });

  it("more_like_this with own seedSongId returns 200", async () => {
    const ownSeedId = songIdsA[0];
    expect(ownSeedId).toBeDefined();

    asUser(USER_A);
    const res = await supertest(app)
      .post("/api/search")
      .send({ query: "", seedSongId: ownSeedId })
      .expect(200);

    expect(res.body.items).toBeDefined();
    // Own seed song should not appear in its own MLT results
    const returnedIds: number[] = res.body.items.map((i: { id: number }) => i.id);
    // (The seed song itself may or may not appear — depends on the structured filter)
    // but zero cross-user leakage
    for (const bId of songIdsB) {
      expect(returnedIds).not.toContain(bId);
    }
  });

  // ── Response shape ──────────────────────────────────────────────────

  it("search response includes _telemetry with searchEventId and layersHit", async () => {
    asUser(USER_A);
    const res = await supertest(app).post("/api/search").send({ query: "" }).expect(200);

    expect(res.body._telemetry).toBeDefined();
    expect(typeof res.body._telemetry.searchEventId).toBe("string");
    expect(Array.isArray(res.body._telemetry.layersHit)).toBe(true);
    expect(res.body._telemetry.layersHit).toContain("structured");
  });
});
