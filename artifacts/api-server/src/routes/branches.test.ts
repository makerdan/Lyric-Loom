/**
 * Unit tests for parent_snapshot_id resolution on POST /api/songs/:songId/branches.
 *
 * Strategy: mock @workspace/db and drizzle-orm so no real DB is required. We
 * intercept inserts into song_branches to assert what parentSnapshotId value
 * the route resolves under each fallback path.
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
  eq: vi.fn((a: unknown, b: unknown) => ({ _type: "eq", a, b })),
  and: vi.fn((...args: unknown[]) => ({ _type: "and", args })),
  desc: vi.fn((a: unknown) => ({ _type: "desc", a })),
  asc: vi.fn((a: unknown) => ({ _type: "asc", a })),
  count: vi.fn(() => ({ _type: "count" })),
  inArray: vi.fn(() => ({ _type: "inArray" })),
  sql: Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => ({
      _type: "sql",
      strings,
      values,
    }),
    { raw: vi.fn() },
  ),
}));

const TEST_USER = "test-user-123";
const SONG_ID = 100;
const OTHER_SONG_ID = 999;
const CURRENT_BRANCH_ID = 50;
const OTHER_BRANCH_ID = 51;
const SNAPSHOT_ID = 200;
const FOREIGN_SNAPSHOT_ID = 201;
const RECORD_ID = 300;
const RECORD_SNAPSHOT_ID = 202;
const NEW_BRANCH_ID = 77;

type SelectResolver = (firstField: unknown) => unknown[];

const selectResolverStack: SelectResolver[] = [];
const insertedBranchValues: Record<string, unknown>[] = [];

function makeChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {};
  chain.then = (
    onFulfilled: ((v: unknown) => unknown) | null,
    onRejected?: ((e: unknown) => unknown) | null,
  ) => Promise.resolve(rows).then(onFulfilled, onRejected ?? undefined);
  chain.catch = (onRejected: (e: unknown) => unknown) => Promise.resolve(rows).catch(onRejected);
  for (const m of [
    "from",
    "where",
    "limit",
    "set",
    "groupBy",
    "orderBy",
    "innerJoin",
    "leftJoin",
    "values",
    "returning",
    "update",
    "delete",
    "select",
  ]) {
    chain[m] = () => chain;
  }
  return chain;
}

vi.mock("@workspace/db", () => {
  return {
    db: {
      select: (selection?: Record<string, unknown>) => {
        const fields = selection ? Object.values(selection) : [];
        const resolver = selectResolverStack.shift();
        const rows = resolver ? resolver(fields[0]) : [];
        return makeChain(rows);
      },
      insert: () => ({
        values: (vals: Record<string, unknown>) => {
          insertedBranchValues.push(vals);
          return {
            returning: () =>
              Promise.resolve([
                {
                  id: NEW_BRANCH_ID,
                  songId: vals.songId,
                  name: vals.name,
                  isMain: vals.isMain ?? false,
                  snapshotCounter: 0,
                  parentSnapshotId: vals.parentSnapshotId ?? null,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                },
              ]),
          };
        },
      }),
      update: () => makeChain([]),
      delete: () => makeChain([]),
      transaction: async (cb: (tx: unknown) => Promise<unknown>) => {
        // The route calls tx.select().from(songBranches).where(...) for the
        // count of existing branches, then tx.insert(songBranches).values(...).returning().
        // After that, the route invokes incrementCounterAndSnapshot which opens
        // its own db.transaction — also routed through this same mock.
        const tx = {
          select: () => makeChain([{ cnt: 0 }]),
          insert: () => ({
            values: (vals: Record<string, unknown>) => {
              insertedBranchValues.push(vals);
              return {
                returning: () =>
                  Promise.resolve([
                    {
                      id: NEW_BRANCH_ID,
                      songId: vals.songId,
                      name: vals.name,
                      isMain: vals.isMain ?? false,
                      snapshotCounter: vals.sequenceNumber ?? 0,
                      parentSnapshotId: vals.parentSnapshotId ?? null,
                      branchId: vals.branchId,
                      sequenceNumber: vals.sequenceNumber ?? 1,
                      label: vals.label ?? "Snapshot #1 — Initial version",
                      lyrics: vals.lyrics ?? "",
                      createdAt: new Date(),
                      updatedAt: new Date(),
                    },
                  ]),
              };
            },
          }),
          update: () => ({
            set: () => ({
              where: () => ({
                returning: () => Promise.resolve([{ nextSeq: 1 }]),
              }),
            }),
          }),
          delete: () => ({ where: () => Promise.resolve([]) }),
        };
        return cb(tx);
      },
    },
    savedSongs: { id: "savedSongs.id", userId: "savedSongs.userId", lyrics: "savedSongs.lyrics" },
    songBranches: {
      id: "songBranches.id",
      songId: "songBranches.songId",
      isMain: "songBranches.isMain",
      snapshotCounter: "songBranches.snapshotCounter",
      parentSnapshotId: "songBranches.parentSnapshotId",
      updatedAt: "songBranches.updatedAt",
    },
    songSnapshots: {
      id: "songSnapshots.id",
      branchId: "songSnapshots.branchId",
      sequenceNumber: "songSnapshots.sequenceNumber",
    },
    generationRecords: {
      id: "generationRecords.id",
      userId: "generationRecords.userId",
      snapshotId: "generationRecords.snapshotId",
    },
  };
});

const { default: branchesRouter } = await import("./branches.js");

const app = express();
app.use(express.json());
app.use("/api", branchesRouter);

beforeEach(() => {
  selectResolverStack.length = 0;
  insertedBranchValues.length = 0;
});

/**
 * The route's selects, in order:
 *  1. assertSongOwnership: select({userId:savedSongs.userId}).from(savedSongs)...
 *     → return [{ userId: TEST_USER }] for owned songs.
 *  2. (only if parentSnapshotId provided) snapshot lookup joined with branches
 *     → returns [{ snapId, branchSongId }]
 *  3. (only if parentRecordId path) generationRecords lookup → [{ snapshotId }]
 *  4. (parentRecordId path) snapshot song lookup → [{ branchSongId }]
 *  5. (currentBranchId fallback) assertBranchOwnership: branches → [{ id, songId, ... }]
 *  6. (currentBranchId fallback) assertSongOwnership again → [{ userId: TEST_USER }]
 *  7. (currentBranchId fallback) latest snapshot lookup → [{ id }]
 */

describe("POST /api/songs/:songId/branches — parentSnapshotId resolution", () => {
  it("uses an explicitly provided parentSnapshotId when it belongs to the same song", async () => {
    selectResolverStack.push(
      () => [{ userId: TEST_USER }], // assertSongOwnership
      () => [{ snapId: SNAPSHOT_ID, branchSongId: SONG_ID }], // snapshot lookup
    );

    const res = await supertest(app)
      .post(`/api/songs/${SONG_ID}/branches`)
      .send({ name: "alt", lyrics: "la la", parentSnapshotId: SNAPSHOT_ID });

    expect(res.status).toBe(201);
    const branchInsert = insertedBranchValues.find((v) => v.name);
    expect(branchInsert?.parentSnapshotId).toBe(SNAPSHOT_ID);
  });

  it("rejects parentSnapshotId that belongs to a different song with 400", async () => {
    selectResolverStack.push(
      () => [{ userId: TEST_USER }], // assertSongOwnership
      () => [{ snapId: FOREIGN_SNAPSHOT_ID, branchSongId: OTHER_SONG_ID }],
    );

    const res = await supertest(app)
      .post(`/api/songs/${SONG_ID}/branches`)
      .send({ name: "alt", lyrics: "la la", parentSnapshotId: FOREIGN_SNAPSHOT_ID });

    expect(res.status).toBe(400);
    expect(insertedBranchValues).toHaveLength(0);
  });

  it("falls back to the snapshot linked to parentRecordId when parentSnapshotId is omitted", async () => {
    selectResolverStack.push(
      () => [{ userId: TEST_USER }], // assertSongOwnership
      () => [{ snapshotId: RECORD_SNAPSHOT_ID }], // generationRecord lookup
      () => [{ branchSongId: SONG_ID }], // snapshot song validation
    );

    const res = await supertest(app)
      .post(`/api/songs/${SONG_ID}/branches`)
      .send({ name: "alt", lyrics: "la la", parentRecordId: RECORD_ID });

    expect(res.status).toBe(201);
    const branchInsert = insertedBranchValues.find((v) => v.name);
    expect(branchInsert?.parentSnapshotId).toBe(RECORD_SNAPSHOT_ID);
  });

  it("falls back to the latest snapshot of currentBranchId when no other parent info is given", async () => {
    selectResolverStack.push(
      () => [{ userId: TEST_USER }], // assertSongOwnership for songId
      // assertBranchOwnership(currentBranchId): first selects branch row…
      () => [
        {
          id: CURRENT_BRANCH_ID,
          songId: SONG_ID,
          name: "Main",
          isMain: true,
          snapshotCounter: 5,
          parentSnapshotId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      // …then assertSongOwnership again inside assertBranchOwnership
      () => [{ userId: TEST_USER }],
      // latest snapshot lookup
      () => [{ id: SNAPSHOT_ID }],
    );

    const res = await supertest(app)
      .post(`/api/songs/${SONG_ID}/branches`)
      .send({ name: "alt", lyrics: "la la", currentBranchId: CURRENT_BRANCH_ID });

    expect(res.status).toBe(201);
    const branchInsert = insertedBranchValues.find((v) => v.name);
    expect(branchInsert?.parentSnapshotId).toBe(SNAPSHOT_ID);
  });

  it("records null parentSnapshotId when no parent info is provided and no fallback resolves", async () => {
    selectResolverStack.push(
      () => [{ userId: TEST_USER }], // assertSongOwnership
    );

    const res = await supertest(app)
      .post(`/api/songs/${SONG_ID}/branches`)
      .send({ name: "alt", lyrics: "la la" });

    expect(res.status).toBe(201);
    const branchInsert = insertedBranchValues.find((v) => v.name);
    expect(branchInsert?.parentSnapshotId).toBeNull();
  });

  it("ignores currentBranchId when it points to a branch on a different song", async () => {
    selectResolverStack.push(
      () => [{ userId: TEST_USER }], // assertSongOwnership for songId
      // assertBranchOwnership: branch row…
      () => [
        {
          id: OTHER_BRANCH_ID,
          songId: OTHER_SONG_ID,
          name: "Main",
          isMain: true,
          snapshotCounter: 1,
          parentSnapshotId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      // …then assertSongOwnership succeeds (user owns the other song too)
      () => [{ userId: TEST_USER }],
    );

    const res = await supertest(app)
      .post(`/api/songs/${SONG_ID}/branches`)
      .send({ name: "alt", lyrics: "la la", currentBranchId: OTHER_BRANCH_ID });

    expect(res.status).toBe(201);
    const branchInsert = insertedBranchValues.find((v) => v.name);
    // The branch is on a different song so it must NOT be used as the fork point.
    expect(branchInsert?.parentSnapshotId).toBeNull();
  });
});
