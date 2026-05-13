/**
 * Tests for GET /api/admin/costs.
 *
 * Date-range parsing is shared with /api/admin/search-analytics and is
 * exhaustively covered there. These tests focus on the bits that are unique
 * to the cost dashboard:
 *   - Bad date input → 400 (no DB call).
 *   - Successful query path stitches the five SQL results into the documented
 *     response shape (numbers cast from strings, totals computed, dollar
 *     costs derived from the pricing table).
 *   - Unknown models → null cost + listed in `unknownModels`.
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
  vi.resetModules();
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
  /**
   * The route fires the queries in this exact order:
   *   1. byDayModel
   *   2. byCallTypeModel
   *   3. byModel
   *   4. topSongs
   *   5. summary
   */
  function setupMocks() {
    poolQuery
      // 1. byDayModel — two rows for 2026-05-08, nothing on 2026-05-09
      .mockResolvedValueOnce({
        rows: [
          {
            day: "2026-05-08",
            provider: "openai",
            model: "gpt-4o-mini",
            calls: "1",
            input_tokens: "80",
            output_tokens: "40",
          },
          {
            day: "2026-05-08",
            provider: "openai",
            model: "text-embedding-3-small",
            calls: "1",
            input_tokens: "20",
            output_tokens: "0",
          },
        ],
      })
      // 2. byCallTypeModel
      .mockResolvedValueOnce({
        rows: [
          {
            call_type: "tag_extraction",
            provider: "openai",
            model: "gpt-4o-mini",
            calls: "1",
            input_tokens: "80",
            output_tokens: "40",
          },
          {
            call_type: "lyric_embedding",
            provider: "openai",
            model: "text-embedding-3-small",
            calls: "1",
            input_tokens: "20",
            output_tokens: "0",
          },
        ],
      })
      // 3. byModel
      .mockResolvedValueOnce({
        rows: [
          {
            provider: "openai",
            model: "gpt-4o-mini",
            calls: "1",
            input_tokens: "80",
            output_tokens: "40",
          },
          {
            provider: "openai",
            model: "text-embedding-3-small",
            calls: "1",
            input_tokens: "20",
            output_tokens: "0",
          },
        ],
      })
      // 4. topSongs
      .mockResolvedValueOnce({
        rows: [{ song_id: 42, calls: "2", input_tokens: "100", output_tokens: "40" }],
      })
      // 5. summary
      .mockResolvedValueOnce({
        rows: [
          {
            total_calls: "2",
            total_input_tokens: "100",
            total_output_tokens: "40",
            platform_calls: "2",
            byok_calls: "0",
          },
        ],
      });
  }

  it("returns the documented shape with token counts and dollar costs", async () => {
    setupMocks();

    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-09");
    expect(res.status).toBe(200);
    expect(res.body.from).toBe("2026-05-08");
    expect(res.body.to).toBe("2026-05-09");
    expect(res.body.windowDays).toBe(2);
    expect(res.body.unknownModels).toEqual([]);
  });

  it("computes gpt-4o-mini costs correctly (0.15/1M input, 0.60/1M output)", async () => {
    setupMocks();
    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-09");
    expect(res.status).toBe(200);

    // gpt-4o-mini: 80 input * $0.15/1M + 40 output * $0.60/1M
    //   = 0.000012 + 0.000024 = 0.000036
    const gpt4oMini = res.body.byModel.find((m: { model: string }) => m.model === "gpt-4o-mini");
    expect(gpt4oMini).toBeDefined();
    expect(gpt4oMini.pricingKnown).toBe(true);
    expect(gpt4oMini.estimatedCostUsd).toBeCloseTo(0.000036, 10);
  });

  it("computes text-embedding-3-small costs correctly (0.02/1M input, 0 output)", async () => {
    setupMocks();
    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-09");
    expect(res.status).toBe(200);

    // text-embedding-3-small: 20 input * $0.02/1M = 0.0000004
    const emb = res.body.byModel.find(
      (m: { model: string }) => m.model === "text-embedding-3-small",
    );
    expect(emb).toBeDefined();
    expect(emb.pricingKnown).toBe(true);
    expect(emb.estimatedCostUsd).toBeCloseTo(0.0000004, 12);
  });

  it("sums model costs into summary.estimatedCostUsd", async () => {
    setupMocks();
    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-09");
    expect(res.status).toBe(200);

    // sum of gpt-4o-mini (0.000036) + text-embedding-3-small (0.0000004) = 0.0000364
    expect(res.body.summary.estimatedCostUsd).toBeCloseTo(0.0000364, 10);
  });

  it("aggregates both models into byDay row and zero-fills missing days", async () => {
    setupMocks();
    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-09");
    expect(res.status).toBe(200);

    expect(res.body.byDay).toHaveLength(2);

    const day08 = res.body.byDay[0];
    expect(day08.date).toBe("2026-05-08");
    expect(day08.calls).toBe(2);
    expect(day08.inputTokens).toBe(100);
    expect(day08.outputTokens).toBe(40);
    expect(day08.totalTokens).toBe(140);
    expect(day08.estimatedCostUsd).toBeCloseTo(0.0000364, 10);

    // 2026-05-09 had no activity → zero-filled
    const day09 = res.body.byDay[1];
    expect(day09.date).toBe("2026-05-09");
    expect(day09.calls).toBe(0);
    expect(day09.inputTokens).toBe(0);
    expect(day09.estimatedCostUsd).toBe(0);
  });

  it("aggregates models into byCallType rows", async () => {
    setupMocks();
    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-09");
    expect(res.status).toBe(200);

    const tagRow = res.body.byCallType.find(
      (r: { callType: string }) => r.callType === "tag_extraction",
    );
    expect(tagRow).toBeDefined();
    expect(tagRow.inputTokens).toBe(80);
    expect(tagRow.outputTokens).toBe(40);
    expect(tagRow.estimatedCostUsd).toBeCloseTo(0.000036, 10);

    const embRow = res.body.byCallType.find(
      (r: { callType: string }) => r.callType === "lyric_embedding",
    );
    expect(embRow).toBeDefined();
    expect(embRow.inputTokens).toBe(20);
    expect(embRow.estimatedCostUsd).toBeCloseTo(0.0000004, 12);
  });

  it("topSongs rows do not include estimatedCostUsd", async () => {
    setupMocks();
    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-09");
    expect(res.status).toBe(200);
    expect(res.body.topSongs[0]).toEqual({
      songId: 42,
      calls: 2,
      inputTokens: 100,
      outputTokens: 40,
      totalTokens: 140,
    });
    expect(res.body.topSongs[0].estimatedCostUsd).toBeUndefined();
  });

  it("returns an empty-but-well-formed payload when there is no data in the window", async () => {
    poolQuery
      .mockResolvedValueOnce({ rows: [] }) // byDayModel
      .mockResolvedValueOnce({ rows: [] }) // byCallTypeModel
      .mockResolvedValueOnce({ rows: [] }) // byModel
      .mockResolvedValueOnce({ rows: [] }) // topSongs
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
    expect(res.body.summary.estimatedCostUsd).toBe(0);
    expect(res.body.byDay).toHaveLength(1);
    expect(res.body.byDay[0].estimatedCostUsd).toBe(0);
    expect(res.body.byCallType).toEqual([]);
    expect(res.body.byModel).toEqual([]);
    expect(res.body.topSongs).toEqual([]);
    expect(res.body.unknownModels).toEqual([]);
  });
});

describe("GET /api/admin/costs — unknown model handling", () => {
  it("sets estimatedCostUsd to null for unknown model rows; summary shows partial sum (0 when all unknown)", async () => {
    poolQuery
      // byDayModel — unknown model
      .mockResolvedValueOnce({
        rows: [
          {
            day: "2026-05-08",
            provider: "openai",
            model: "gpt-99-turbo",
            calls: "1",
            input_tokens: "100",
            output_tokens: "50",
          },
        ],
      })
      // byCallTypeModel
      .mockResolvedValueOnce({
        rows: [
          {
            call_type: "tag_extraction",
            provider: "openai",
            model: "gpt-99-turbo",
            calls: "1",
            input_tokens: "100",
            output_tokens: "50",
          },
        ],
      })
      // byModel
      .mockResolvedValueOnce({
        rows: [
          {
            provider: "openai",
            model: "gpt-99-turbo",
            calls: "1",
            input_tokens: "100",
            output_tokens: "50",
          },
        ],
      })
      // topSongs
      .mockResolvedValueOnce({ rows: [] })
      // summary
      .mockResolvedValueOnce({
        rows: [
          {
            total_calls: "1",
            total_input_tokens: "100",
            total_output_tokens: "50",
            platform_calls: "1",
            byok_calls: "0",
          },
        ],
      });

    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-08");
    expect(res.status).toBe(200);

    expect(res.body.unknownModels).toEqual([{ model: "gpt-99-turbo", calls: 1 }]);

    const modelRow = res.body.byModel[0];
    expect(modelRow.model).toBe("gpt-99-turbo");
    expect(modelRow.estimatedCostUsd).toBeNull();
    expect(modelRow.pricingKnown).toBe(false);

    // Summary now shows a partial sum of known-model costs.
    // Since the only model here is unknown, the partial sum is 0 — not null.
    expect(res.body.summary.estimatedCostUsd).toBe(0);

    const dayRow = res.body.byDay[0];
    expect(dayRow.estimatedCostUsd).toBeNull();

    const ctRow = res.body.byCallType[0];
    expect(ctRow.estimatedCostUsd).toBeNull();
  });
});

describe("GET /api/admin/costs — more than 20 models", () => {
  it("summary.estimatedCostUsd includes all models even when byModel display is limited to 20", async () => {
    // Use 22 distinct model names from the pricing table (all known).
    // Each row has exactly 1,000,000 input tokens so cost = inputPer1M USD.
    // byDayModel returns all 22 rows (no LIMIT), byModel mock returns only 20.
    // Summary must account for all 22 models.
    const { MODEL_PRICING } = await import("../lib/model-pricing");
    const allModels = Object.keys(MODEL_PRICING);
    expect(allModels.length).toBeGreaterThan(20); // ensure the test stays meaningful
    const twentyTwoModels = allModels.slice(0, 22);

    const byDayRowsFull = twentyTwoModels.map((model) => ({
      day: "2026-05-08",
      provider: "openai",
      model,
      calls: "1",
      input_tokens: "1000000",
      output_tokens: "0",
    }));

    // Expected total = sum of inputPer1M for all 22 models (1M input tokens each)
    const expectedTotal = twentyTwoModels.reduce(
      (sum, model) => sum + MODEL_PRICING[model]!.inputPer1M,
      0,
    );

    poolQuery
      .mockResolvedValueOnce({ rows: byDayRowsFull }) // byDayModel — all 22
      .mockResolvedValueOnce({ rows: [] }) // byCallTypeModel
      .mockResolvedValueOnce({
        // byModel — only first 20 (LIMIT 20)
        rows: byDayRowsFull.slice(0, 20).map((r) => ({
          provider: r.provider,
          model: r.model,
          calls: r.calls,
          input_tokens: r.input_tokens,
          output_tokens: r.output_tokens,
        })),
      })
      .mockResolvedValueOnce({ rows: [] }) // topSongs
      .mockResolvedValueOnce({
        // summary
        rows: [
          {
            total_calls: "22",
            total_input_tokens: "22000000",
            total_output_tokens: "0",
            platform_calls: "22",
            byok_calls: "0",
          },
        ],
      });

    const res = await supertest(app).get("/api/admin/costs?from=2026-05-08&to=2026-05-08");
    expect(res.status).toBe(200);

    expect(res.body.byModel).toHaveLength(20);
    expect(res.body.summary.estimatedCostUsd).toBeCloseTo(expectedTotal, 6);
    expect(res.body.unknownModels).toEqual([]);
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
