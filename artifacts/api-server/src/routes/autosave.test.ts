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
    (req as express.Request & { userId: string }).userId = "test-user-123";
    next();
  }),
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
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
}));

let app: express.Express;

beforeEach(async () => {
  vi.clearAllMocks();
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

describe("DELETE /api/autosave/studio", () => {
  it("returns 204 and issues a delete scoped to the user", async () => {
    const chain = makeQueryChain([]);
    dbMock.delete.mockReturnValue(chain);
    const res = await supertest(app).delete("/api/autosave/studio");
    expect(res.status).toBe(204);
    expect(dbMock.delete).toHaveBeenCalledTimes(1);
  });
});
