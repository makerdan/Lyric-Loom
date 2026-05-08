import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

const mockExistsSync = vi.fn<() => boolean>();
const mockReadFileSync = vi.fn<(path: string, encoding: BufferEncoding) => string>();

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    existsSync: mockExistsSync,
    readFileSync: mockReadFileSync,
  };
});

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(),
  ),
}));

const { default: crashLogRouter } = await import("./crash-log.js");

const app = express();
app.use(express.json());
app.use("/api", crashLogRouter);

describe("GET /api/crash-log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns empty list when log file does not exist", async () => {
    mockExistsSync.mockReturnValue(false);

    const res = await supertest(app).get("/api/crash-log");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ entries: [], total: 0 });
  });

  it("returns empty list when log file is empty", async () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue("   \n  ");

    const res = await supertest(app).get("/api/crash-log");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ entries: [], total: 0 });
  });

  it("returns entries reversed and capped at 50 when more than 50 lines exist", async () => {
    mockExistsSync.mockReturnValue(true);

    const lines = Array.from({ length: 60 }, (_, i) =>
      JSON.stringify({
        timestamp: `2024-01-01T00:00:0${String(i % 60).padStart(2, "0")}Z`,
        command: "node server.js",
        reason: "exit code 1",
        uptimeSeconds: i,
        backoffSeconds: 3,
        crashCount: i + 1,
      }),
    );
    mockReadFileSync.mockReturnValue(lines.join("\n") + "\n");

    const res = await supertest(app).get("/api/crash-log");

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(60);
    expect(res.body.entries).toHaveLength(50);
    expect(res.body.entries[0].crashCount).toBe(60);
    expect(res.body.entries[49].crashCount).toBe(11);
  });

  it("returns all entries reversed when fewer than 50 exist", async () => {
    mockExistsSync.mockReturnValue(true);

    const lines = Array.from({ length: 3 }, (_, i) =>
      JSON.stringify({
        timestamp: `2024-01-0${i + 1}T00:00:00.000Z`,
        command: "node server.js",
        reason: "SIGTERM",
        uptimeSeconds: 10 * (i + 1),
        backoffSeconds: 3,
        crashCount: i + 1,
      }),
    );
    mockReadFileSync.mockReturnValue(lines.join("\n"));

    const res = await supertest(app).get("/api/crash-log");

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.entries).toHaveLength(3);
    expect(res.body.entries[0].crashCount).toBe(3);
    expect(res.body.entries[2].crashCount).toBe(1);
  });

  it("silently drops malformed (non-JSON) lines and counts only valid entries", async () => {
    mockExistsSync.mockReturnValue(true);

    const validEntry = JSON.stringify({
      timestamp: "2024-06-01T12:00:00.000Z",
      command: "node server.js",
      reason: "exit code 1",
      uptimeSeconds: 5,
      backoffSeconds: 3,
      crashCount: 1,
    });
    const lines = ["not-json", validEntry, "{bad json", "also bad"];
    mockReadFileSync.mockReturnValue(lines.join("\n"));

    const res = await supertest(app).get("/api/crash-log");

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.entries).toHaveLength(1);
    expect(res.body.entries[0].crashCount).toBe(1);
  });

  it("requires authentication (401 without auth)", async () => {
    const { requireAuth } = await import("../middleware/requireAuth.js");
    (requireAuth as ReturnType<typeof vi.fn>).mockImplementationOnce(
      (_req: express.Request, res: express.Response) => {
        res.status(401).json({ error: "Unauthorized" });
      },
    );

    const res = await supertest(app).get("/api/crash-log");

    expect(res.status).toBe(401);
  });
});
