/**
 * Tests for GET /api/admin/costs.
 *
 * Date-range parsing is shared with /api/admin/search-analytics and is
 * exhaustively covered there. These tests focus on the bits that are unique
 * to the cost dashboard:
 *   - Bad date input → 400 (no DB call).
 *   - Successful query path stitches the five SQL results into the documented
 *     response shape (numbers cast from strings, totals computed).
 *   - DB failure → 500.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

const poolQuery = vi.fn();

vi.mock("@workspace/db", () => ({
  pool: { query: (...args: unknown[]) => poolQuery(...args) },
}));

vi.mock("../middleware/requireAdmin", () => ({
  requireAdmin: vi.fn((_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(),
  ),
}));

vi.mock("../lib/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

let app: express.Express;

beforeEach(async () => {
  vi.clearAllMocks();
  const costsRouter = (await import("./costs")).default;
  app = express();
  app.use("/api", costsRouter);
});

describe("GET /api/admin/costs — input validation", () => {
  it("returns 400 on a malformed date and never hits the database", async () => {
    const res = await supertest(app).get("/api/admin/costs?from=yesterday");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/from/);
    expect(poolQuery).not.toHaveBeenCalled();
  });
});

describe("GET /api/admin/costs — happy path", () => {
  it("aggregates the five SQL results into the documented response shape", async () => {
    // The route fires the queries in this exact order: byDay, byCallType,
    // byModel, topSongs, summary.
    poolQuery
      .mockResolvedValueOnce({
        rows: [
          { day: "2026-05-08", calls: "2", input_tokens: "100", output_tokens: "50" },
          { day: "2026-05-09", calls: "0", input_tokens: "0", output_tokens: "0" },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { call_type: "tag_extraction", calls: "1", input_tokens: "80", output_tokens: "40" },
          { call_type: "lyric_embedding", calls: "1", input_tokens: "20", output_tokens: "10" },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            provider: "openai",
            model: "gpt-4o-mini",
            calls: "1",
            input_tokens: "80",
            output_tokens: "40",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ song_id: 42, calls: "2", input_tokens: "100", output_tokens: "50" }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            total_calls: "2",
            total_input_tokens: "100",
            total_output_tokens: "50",
            platform_calls: "2",
            byok_calls: "0",
          },
        ],
      });

    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-09");
    expect(res.status).toBe(200);
    expect(res.body.from).toBe("2026-05-08");
    expect(res.body.to).toBe("2026-05-09");
    expect(res.body.windowDays).toBe(2);
    expect(res.body.summary).toEqual({
      totalCalls: 2,
      totalInputTokens: 100,
      totalOutputTokens: 50,
      totalTokens: 150,
      platformCalls: 2,
      byokCalls: 0,
    });
    expect(res.body.byDay).toEqual([
      { date: "2026-05-08", calls: 2, inputTokens: 100, outputTokens: 50, totalTokens: 150 },
      { date: "2026-05-09", calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    ]);
    expect(res.body.byCallType[0]).toEqual({
      callType: "tag_extraction",
      calls: 1,
      inputTokens: 80,
      outputTokens: 40,
      totalTokens: 120,
    });
    expect(res.body.byModel[0]).toEqual({
      provider: "openai",
      model: "gpt-4o-mini",
      calls: 1,
      inputTokens: 80,
      outputTokens: 40,
      totalTokens: 120,
    });
    expect(res.body.topSongs[0]).toEqual({
      songId: 42,
      calls: 2,
      inputTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
    });
  });

  it("returns an empty-but-well-formed payload when there is no data in the window", async () => {
    poolQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            total_calls: "0",
            total_input_tokens: null,
            total_output_tokens: null,
            platform_calls: "0",
            byok_calls: "0",
          },
        ],
      });

    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-08");
    expect(res.status).toBe(200);
    expect(res.body.summary.totalTokens).toBe(0);
    expect(res.body.byDay).toEqual([]);
    expect(res.body.byCallType).toEqual([]);
    expect(res.body.byModel).toEqual([]);
    expect(res.body.topSongs).toEqual([]);
  });
});

describe("GET /api/admin/costs — failure path", () => {
  it("returns 500 when a query rejects", async () => {
    poolQuery.mockRejectedValue(new Error("boom"));
    const res = await supertest(app).get("/api/admin/costs");
    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/cost log/i);
  });
});
