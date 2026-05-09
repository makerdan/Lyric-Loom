/**
 * Tests for GET /api/indexer/status — the lightweight progress endpoint
 * powering the in-app indexing indicator.
 *
 * The route's data sources (countStaleSongs, countTotalSongs,
 * isIndexerPassRunning) are mocked so the test is fully isolated from
 * the database and the real worker — we only care that the HTTP layer
 * wires them through correctly and degrades gracefully on errors.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

const mockCountStaleSongs = vi.fn<() => Promise<number>>();
const mockCountTotalSongs = vi.fn<() => Promise<number>>();
const mockIsRunning = vi.fn<() => boolean>();

vi.mock("../indexer/index", () => ({
  countStaleSongs: () => mockCountStaleSongs(),
  countTotalSongs: () => mockCountTotalSongs(),
}));

vi.mock("../indexer/worker", () => ({
  isIndexerPassRunning: () => mockIsRunning(),
}));

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(),
  ),
}));

const { default: indexerRouter } = await import("./indexer.js");

const app = express();
app.use(express.json());
app.use("/api", indexerRouter);

describe("GET /api/indexer/status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the current stale/total counts and running flag", async () => {
    mockCountStaleSongs.mockResolvedValue(47);
    mockCountTotalSongs.mockResolvedValue(312);
    mockIsRunning.mockReturnValue(true);

    const res = await supertest(app).get("/api/indexer/status");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stale: 47, total: 312, running: true });
  });

  it("returns running:false and stale:0 when the library is fully indexed", async () => {
    mockCountStaleSongs.mockResolvedValue(0);
    mockCountTotalSongs.mockResolvedValue(312);
    mockIsRunning.mockReturnValue(false);

    const res = await supertest(app).get("/api/indexer/status");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stale: 0, total: 312, running: false });
  });

  it("invokes both count helpers exactly once per request", async () => {
    mockCountStaleSongs.mockResolvedValue(5);
    mockCountTotalSongs.mockResolvedValue(10);
    mockIsRunning.mockReturnValue(false);

    const res = await supertest(app).get("/api/indexer/status");

    expect(res.body).toEqual({ stale: 5, total: 10, running: false });
    // Guards against accidentally calling either count twice (e.g. if a
    // future change re-orders the await into a sequential chain that also
    // re-fetches one of the counters).
    expect(mockCountStaleSongs).toHaveBeenCalledTimes(1);
    expect(mockCountTotalSongs).toHaveBeenCalledTimes(1);
  });

  it("degrades gracefully (returns zeros) when the count query throws", async () => {
    mockCountStaleSongs.mockRejectedValue(new Error("db down"));
    mockCountTotalSongs.mockResolvedValue(0);
    mockIsRunning.mockReturnValue(false);

    const res = await supertest(app).get("/api/indexer/status");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stale: 0, total: 0, running: false });
  });
});
