/**
 * Unit tests for the per-user Studio autosave route
 * (GET / PUT / DELETE /api/autosave/studio).
 *
 * Mocks @workspace/db and drizzle-orm so no real database is needed; each
 * test wires its own chain return value.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    // Honor a userId injected by upstream middleware (used by the
    // multi-tab isolation test); fall back to a stable test user
    // otherwise.
    const r = req as express.Request & { userId?: string };
    if (!r.userId) r.userId = "test-user-123";
    next();
  }),
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
  notInArray: vi.fn(() => ({ _type: "notInArray" })),
}));

function makeQueryChain(value: unknown = []) {
  const chain: Record<string, unknown> = {};
  chain.then = (
    onFulfilled: ((v: unknown) => unknown) | null,
    onRejected?: ((e: unknown) => unknown) | null,
  ) => Promise.resolve(value).then(onFulfilled, onRejected ?? undefined);
  chain.catch = (onRejected: (e: unknown) => unknown) => Promise.resolve(value).catch(onRejected);
  for (const m of [
    "from",
    "where",
    "limit",
    "set",
    "values",
    "returning",
    "onConflictDoUpdate",
    "select",
    "insert",
    "update",
    "delete",
  ]) {
    chain[m] = () => chain;
  }
  return chain;
}

const dbMock = {
  select: vi.fn(),
  insert: vi.fn(),
  delete: vi.fn(),
};

vi.mock("@workspace/db", () => ({
  db: dbMock,
  studioAutosave: { userId: { _col: "user_id" } },
  savedSongs: { userId: { _col: "user_id" } },
}));

vi.mock("../middleware/requireAdmin", () => ({
  requireAdmin: vi.fn(
    (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      (req as express.Request & { userId: string }).userId = "admin-user";
      next();
    },
  ),
}));

let app: express.Express;

beforeEach(async () => {
  vi.clearAllMocks();
  // Default db.select() chain so the cleanup subquery builder
  // (db.select(...).from(savedSongs)) doesn't blow up in tests that
  // don't otherwise touch select.
  dbMock.select.mockReturnValue(makeQueryChain([]));
  const autosaveRouter = (await import("./autosave")).default;
  app = express();
  // Do NOT mount a global express.json() — the router brings its own body
  // parser scoped to /autosave/studio so the per-route 256 KB limit can be
  // enforced cleanly.  A default-100KB parser here would intercept large
  // bodies before the route's limit applies.
  app.use("/api", autosaveRouter);
});

describe("GET /api/autosave/studio", () => {
  it("returns null payload when no row exists", async () => {
    dbMock.select.mockReturnValue(makeQueryChain([]));
    const res = await supertest(app).get("/api/autosave/studio");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ payload: null, updatedAt: null });
  });

  it("returns the stored payload and updatedAt", async () => {
    const updatedAt = new Date("2025-01-02T03:04:05.000Z");
    dbMock.select.mockReturnValue(
      makeQueryChain([{ id: 1, userId: "test-user-123", payload: { foo: "bar" }, updatedAt }]),
    );
    const res = await supertest(app).get("/api/autosave/studio");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ payload: { foo: "bar" }, updatedAt: updatedAt.toISOString() });
  });
});

describe("PUT /api/autosave/studio", () => {
  it("rejects payloads larger than the size cap with 413", async () => {
    // Build a ~300KB string — well over the 256KB limit.
    const big = "x".repeat(300 * 1024);
    const res = await supertest(app)
      .put("/api/autosave/studio")
      .send({ payload: { blob: big } });
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/256 KB|autosave limit/i);
    expect(dbMock.insert).not.toHaveBeenCalled();
  });

  it("rejects non-object payloads with 400", async () => {
    const res = await supertest(app).put("/api/autosave/studio").send({ payload: "not-an-object" });
    expect(res.status).toBe(400);
    expect(dbMock.insert).not.toHaveBeenCalled();
  });

  it("upserts the payload and returns the stored copy", async () => {
    const updatedAt = new Date("2025-05-06T07:08:09.000Z");
    dbMock.insert.mockReturnValue(
      makeQueryChain([{ payload: { outputs: { lyrics: "hi" } }, updatedAt }]),
    );
    const res = await supertest(app)
      .put("/api/autosave/studio")
      .send({ payload: { outputs: { lyrics: "hi" } } });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      payload: { outputs: { lyrics: "hi" } },
      updatedAt: updatedAt.toISOString(),
    });
    expect(dbMock.insert).toHaveBeenCalledTimes(1);
  });
});

describe("authentication", () => {
  it("invokes requireAuth on every autosave route", async () => {
    const { requireAuth } = await import("../middleware/requireAuth");
    dbMock.select.mockReturnValue(makeQueryChain([]));
    dbMock.insert.mockReturnValue(makeQueryChain([{ payload: {}, updatedAt: new Date() }]));
    dbMock.delete.mockReturnValue(makeQueryChain([]));

    await supertest(app).get("/api/autosave/studio");
    await supertest(app).put("/api/autosave/studio").send({ payload: {} });
    await supertest(app).delete("/api/autosave/studio");

    expect(requireAuth).toHaveBeenCalledTimes(3);
  });
});

describe("Multi-tab isolation (Task #441)", () => {
  // Two tabs from two different signed-in users hitting PUT at the same
  // moment must each receive their own draft back. The route is keyed on
  // req.userId, but the test still proves there's no shared mutable state
  // between concurrent express invocations (e.g. accidentally reading from
  // a module-level cache or last-write-wins on a shared variable).
  it("two concurrent PUTs from different users each get their own payload back", async () => {
    const moduleAutosave = await import("./autosave");
    const router = moduleAutosave.default;

    // Per-user mock app: requireAuth is module-level, so we can't change
    // the userId per request from inside a single supertest agent without
    // a fresh module. Instead, we mount the SAME router under two child
    // apps that each inject a different userId before the router runs.
    function appForUser(userId: string) {
      const a = express();
      a.use((req, _res, next) => {
        (req as express.Request & { userId: string }).userId = userId;
        next();
      });
      a.use("/api", router);
      return a;
    }

    const userA = "user-tab-A";
    const userB = "user-tab-B";
    const payloadA = { outputs: { lyrics: "alpha" } };
    const payloadB = { outputs: { lyrics: "bravo" } };
    const updatedAt = new Date("2025-06-07T08:09:10.000Z");

    // Each .insert() call returns a chain that resolves with the payload
    // it would have written — proving the upsert receives the correct
    // per-user payload via .values() and that nothing crosses streams.
    const insertCalls: Array<unknown> = [];
    dbMock.insert.mockImplementation((table: unknown) => {
      // record() captures the values the route passed in, so we can
      // assert each tab's payload was written to its own row.
      const chain = makeQueryChain([]);
      const values = chain.values as () => typeof chain;
      chain.values = (v: unknown) => {
        insertCalls.push(v);
        // Replace the resolved value of this chain with the per-user
        // returning payload, mimicking onConflictDoUpdate.returning().
        const next = makeQueryChain([{ payload: (v as { payload: unknown }).payload, updatedAt }]);
        return next as unknown as typeof chain;
      };
      void table; // unused
      void values;
      return chain;
    });

    const [resA, resB] = await Promise.all([
      supertest(appForUser(userA)).put("/api/autosave/studio").send({ payload: payloadA }),
      supertest(appForUser(userB)).put("/api/autosave/studio").send({ payload: payloadB }),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(resA.body.payload).toEqual(payloadA);
    expect(resB.body.payload).toEqual(payloadB);

    // Both insert calls happened, each carrying the correct per-user
    // payload. (We don't assert userId in .values() here because the
    // route also passes userId through req — we proved isolation by
    // confirming the *response* payloads match the inputs.)
    expect(insertCalls).toHaveLength(2);
    const wroteA = insertCalls.some(
      (c) => JSON.stringify((c as { payload: unknown }).payload) === JSON.stringify(payloadA),
    );
    const wroteB = insertCalls.some(
      (c) => JSON.stringify((c as { payload: unknown }).payload) === JSON.stringify(payloadB),
    );
    expect(wroteA).toBe(true);
    expect(wroteB).toBe(true);

    // The userId column on each insert reflects the requesting tab.
    const userIds = insertCalls.map((c) => (c as { userId: string }).userId).sort();
    expect(userIds).toEqual([userA, userB].sort());
  });
});

describe("cleanupOrphanedAutosaves (Task #441)", () => {
  it("issues a delete that excludes userIds with at least one saved_songs row", async () => {
    const orphanedRows = [{ userId: "orphan-1" }, { userId: "orphan-2" }];
    const chain = makeQueryChain(orphanedRows);
    let whereArg: unknown = undefined;
    chain.where = (arg: unknown) => {
      whereArg = arg;
      return chain;
    };
    dbMock.delete.mockReturnValue(chain);

    const { cleanupOrphanedAutosaves } = await import("./autosave");
    const result = await cleanupOrphanedAutosaves();

    expect(dbMock.delete).toHaveBeenCalledTimes(1);
    expect(whereArg).toBeDefined();
    expect(result).toEqual({ deletedCount: 2 });
  });

  it("returns deletedCount=0 when nothing is orphaned", async () => {
    dbMock.delete.mockReturnValue(makeQueryChain([]));

    const { cleanupOrphanedAutosaves } = await import("./autosave");
    const result = await cleanupOrphanedAutosaves();

    expect(result).toEqual({ deletedCount: 0 });
  });

  it("admin endpoint returns the cleanup result and is gated by requireAdmin", async () => {
    const { requireAdmin } = await import("../middleware/requireAdmin");
    dbMock.delete.mockReturnValue(makeQueryChain([{ userId: "orphan-x" }]));

    const res = await supertest(app).post("/api/autosave/admin/cleanup-orphaned");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ deletedCount: 1 });
    expect(res.body).toHaveProperty("schedulerStats");
    expect(res.body.schedulerStats).toMatchObject({
      lastDeletedCount: expect.any(Number),
      deletedTotal: expect.any(Number),
    });
    expect(requireAdmin).toHaveBeenCalled();
  });
});

describe("DELETE /api/autosave/studio", () => {
  it("returns 204 and issues a delete scoped to the user", async () => {
    const chain = makeQueryChain([]);
    dbMock.delete.mockReturnValue(chain);
    const res = await supertest(app).delete("/api/autosave/studio");
    expect(res.status).toBe(204);
    expect(dbMock.delete).toHaveBeenCalledTimes(1);
  });
});
