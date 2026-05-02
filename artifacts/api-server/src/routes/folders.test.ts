/**
 * Unit tests for the DELETE /api/folders/:id route.
 *
 * Strategy: mock @workspace/db and drizzle-orm so no real database connection
 * is required.  The tests verify:
 *   1. 404 when the folder doesn't exist (no transaction started)
 *   2. Happy path: songs are soft-deleted + folder is physically removed in a
 *      single atomic transaction (correct fields written)
 *   3. Mid-transaction failure: when the folder delete throws (simulating a DB
 *      constraint violation), the error propagates and Express returns 500.
 *      In a real PostgreSQL transaction this would roll back the preceding
 *      song-update, guaranteeing atomicity; the 500 response confirms the
 *      route considers neither change committed.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

/* ------------------------------------------------------------------ */
/* Auth mock                                                           */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-123";
    next();
  }),
}));

/* ------------------------------------------------------------------ */
/* drizzle-orm helpers mock                                            */
/* Return opaque sentinel objects — the mocked db builder ignores     */
/* their contents entirely, avoiding the need for real Column objects. */
/* ------------------------------------------------------------------ */

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
  count: vi.fn(() => ({ _type: "count" })),
  inArray: vi.fn(() => ({ _type: "inArray" })),
}));

/* ------------------------------------------------------------------ */
/* @workspace/db mock                                                  */
/* ------------------------------------------------------------------ */

/**
 * Build a lazy, chainable, "thenable" query object.
 *
 * Every builder method (from / where / limit / set / groupBy / returning)
 * returns the SAME chain object, so any drizzle call sequence is valid.
 * The chain itself is thenable — `await chain` resolves to `value` — so
 * code that does `await db.select().from(t).where(c).limit(1)` works
 * without needing to know which method is the "last" in the chain.
 */
function makeQueryChain(value: unknown = []) {
  const chain: Record<string, unknown> = {};
  // Make the chain itself a PromiseLike so `await chain` resolves to value
  chain.then = (
    onFulfilled: ((v: unknown) => unknown) | null,
    onRejected?: ((e: unknown) => unknown) | null,
  ) => Promise.resolve(value).then(onFulfilled, onRejected ?? undefined);
  chain.catch = (onRejected: (e: unknown) => unknown) => Promise.resolve(value).catch(onRejected);

  // All builder methods return `chain` to keep the chain going
  for (const method of [
    "from",
    "where",
    "limit",
    "set",
    "groupBy",
    "returning",
    "values",
    "update",
    "delete",
    "select",
  ]) {
    chain[method] = () => chain;
  }
  return chain;
}

const mockDbSelect = vi.fn();
const mockDbTransaction = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    select: (...args: unknown[]) => mockDbSelect(...args),
    // update / delete are only invoked on the `tx` object inside the
    // transaction callback; the outer db.update / db.delete are unused.
    update: () => makeQueryChain([]),
    delete: () => makeQueryChain([]),
    transaction: (cb: unknown) => mockDbTransaction(cb),
  },
  // Table references — shapes don't matter since eq/and are also mocked
  folders: { id: {}, userId: {}, parentId: {} },
  savedSongs: { folderId: {}, userId: {}, isDeleted: {}, deletedAt: {}, originalFolderId: {} },
  songBranches: { songId: {} },
}));

/* ------------------------------------------------------------------ */
/* App setup (lazy import — after all mocks are in place)             */
/* ------------------------------------------------------------------ */

const { default: foldersRouter } = await import("./folders.js");
const { requireAuth } = await import("../middleware/requireAuth.js");

const app = express();
app.use(express.json());
app.use("/api", foldersRouter);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const TEST_USER = "test-user-123";
const FOLDER_ID = 42;

const MOCK_FOLDER = {
  id: FOLDER_ID,
  userId: TEST_USER,
  name: "Test Folder",
  color: "#6366f1",
  icon: "📁",
  sortOrder: "newest",
  isSmart: false,
  smartFilter: null,
  createdAt: new Date(),
  parentId: null,
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Minimal thenable tx that resolves every operation successfully. */
function makeSuccessTx(
  overrides: {
    onUpdate?: (arg: Record<string, unknown>) => void;
    onDelete?: () => void;
    childIds?: number[];
  } = {},
) {
  return {
    // BFS inside the delete handler calls tx.select().from().where() to find
    // child folders. Return an empty list by default (leaf folder scenario).
    select: () => makeQueryChain((overrides.childIds ?? []).map((cid) => ({ id: cid }))),
    update: (_table: unknown) => ({
      set: (arg: Record<string, unknown>) => {
        overrides.onUpdate?.(arg);
        return { where: () => Promise.resolve([]) };
      },
    }),
    delete: (_table: unknown) => ({
      where: () => {
        overrides.onDelete?.();
        return Promise.resolve([]);
      },
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("DELETE /api/folders/:id — folder deletion safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = TEST_USER;
        next();
      },
    );
  });

  /* ---------------------------------------------------------------- */
  /* 1. Folder not found                                               */
  /* ---------------------------------------------------------------- */

  describe("when the folder does not belong to the user", () => {
    it("returns 404 and does not open a transaction", async () => {
      mockDbSelect.mockReturnValue(makeQueryChain([])); // empty → not found

      const res = await supertest(app).delete(`/api/folders/${FOLDER_ID}`);

      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ error: "Folder not found" });
      expect(mockDbTransaction).not.toHaveBeenCalled();
    });
  });

  /* ---------------------------------------------------------------- */
  /* 2. Happy path — atomic soft-delete + hard-delete                 */
  /* ---------------------------------------------------------------- */

  describe("when the folder exists", () => {
    it("returns 204 and runs exactly one transaction", async () => {
      mockDbSelect.mockReturnValue(makeQueryChain([MOCK_FOLDER]));
      mockDbTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<void>) =>
        cb(makeSuccessTx()),
      );

      const res = await supertest(app).delete(`/api/folders/${FOLDER_ID}`);

      expect(res.status).toBe(204);
      expect(mockDbTransaction).toHaveBeenCalledOnce();
    });

    it("marks every song in the folder as isDeleted=true and records originalFolderId", async () => {
      mockDbSelect.mockReturnValue(makeQueryChain([MOCK_FOLDER]));

      let capturedSetArg: Record<string, unknown> = {};
      mockDbTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<void>) =>
        cb(
          makeSuccessTx({
            onUpdate: (arg) => {
              capturedSetArg = arg;
            },
          }),
        ),
      );

      await supertest(app).delete(`/api/folders/${FOLDER_ID}`);

      expect(capturedSetArg).toMatchObject({
        isDeleted: true,
        originalFolderId: FOLDER_ID,
      });
      expect(capturedSetArg.deletedAt).toBeInstanceOf(Date);
    });

    it("physically removes the folder row inside the transaction", async () => {
      mockDbSelect.mockReturnValue(makeQueryChain([MOCK_FOLDER]));

      let folderDeleteCalled = false;
      mockDbTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<void>) =>
        cb(
          makeSuccessTx({
            onDelete: () => {
              folderDeleteCalled = true;
            },
          }),
        ),
      );

      const res = await supertest(app).delete(`/api/folders/${FOLDER_ID}`);

      expect(res.status).toBe(204);
      expect(folderDeleteCalled).toBe(true);
    });

    it("preserves song content — only deletion flags are written, no content fields modified", async () => {
      mockDbSelect.mockReturnValue(makeQueryChain([MOCK_FOLDER]));

      let capturedSetArg: Record<string, unknown> = {};
      mockDbTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<void>) =>
        cb(
          makeSuccessTx({
            onUpdate: (arg) => {
              capturedSetArg = arg;
            },
          }),
        ),
      );

      await supertest(app).delete(`/api/folders/${FOLDER_ID}`);

      const keys = Object.keys(capturedSetArg);
      // Deletion flags present
      expect(keys).toContain("isDeleted");
      expect(keys).toContain("deletedAt");
      expect(keys).toContain("originalFolderId");
      // Song content fields must NOT be cleared or overwritten
      expect(keys).not.toContain("lyrics");
      expect(keys).not.toContain("songTitle");
      expect(keys).not.toContain("keywordStyles");
      expect(keys).not.toContain("styleDescription");
      expect(keys).not.toContain("notes");
    });
  });

  /* ---------------------------------------------------------------- */
  /* 3. Mid-transaction failure → rollback                            */
  /* ---------------------------------------------------------------- */

  describe("mid-transaction failure (simulated constraint violation)", () => {
    it("returns 500 and does not swallow the error", async () => {
      mockDbSelect.mockReturnValue(makeQueryChain([MOCK_FOLDER]));

      // Song soft-delete succeeds but folder delete throws, simulating a
      // DB constraint violation or lock timeout.
      mockDbTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<void>) => {
        const tx = {
          select: () => makeQueryChain([]), // BFS: no child folders
          update: () => ({ set: () => ({ where: () => Promise.resolve([]) }) }),
          delete: () => ({
            where: () => Promise.reject(new Error("simulated constraint violation")),
          }),
        };
        return cb(tx);
      });

      const res = await supertest(app).delete(`/api/folders/${FOLDER_ID}`);

      // Error must propagate — must NOT respond with 204
      expect(res.status).toBe(500);
    });

    it("confirms both operations were attempted before the failure (update then delete)", async () => {
      mockDbSelect.mockReturnValue(makeQueryChain([MOCK_FOLDER]));

      let updateAttempted = false;
      let deleteAttempted = false;

      mockDbTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<void>) => {
        const tx = {
          select: () => makeQueryChain([]), // BFS: no child folders
          update: () => ({
            set: () => ({
              where: () => {
                updateAttempted = true;
                return Promise.resolve([]);
              },
            }),
          }),
          delete: () => ({
            where: () => {
              deleteAttempted = true;
              return Promise.reject(new Error("simulated db error"));
            },
          }),
        };
        return cb(tx);
      });

      const res = await supertest(app).delete(`/api/folders/${FOLDER_ID}`);

      expect(res.status).toBe(500);
      // The update ran first, then the delete was attempted and threw
      expect(updateAttempted).toBe(true);
      expect(deleteAttempted).toBe(true);
      // In a real PostgreSQL transaction both changes would be rolled back;
      // the 500 here confirms the route does not treat them as committed.
    });
  });
});
