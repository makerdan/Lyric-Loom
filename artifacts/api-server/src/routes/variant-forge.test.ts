import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

process.env.POE_API_KEY = process.env.POE_API_KEY || "test-poe-key";

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-123";
    next();
  }),
}));

const mockCreate = vi.fn();
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: {
    chat: { completions: { create: mockCreate } },
  },
  createMoonshotClient: vi.fn(() => ({
    chat: { completions: { create: mockCreate } },
  })),
  createPoeClient: vi.fn(() => ({
    chat: { completions: { create: mockCreate } },
  })),
}));

const SAMPLE_LINES = ["Walk through the night", "Stars align in the sky"];

function makeAiResponse(lines: string[], thematicAlignment = 75) {
  return {
    choices: [{ message: { content: JSON.stringify({ lines, thematicAlignment }) } }],
  };
}

const { default: variantForgeRouter } = await import("./variant-forge.js");
const { requireAuth } = await import("../middleware/requireAuth.js");
const { resetBreaker } = await import("../lib/ai-circuit-breaker.js");

const app = express();
app.use(express.json());
app.use("/api", variantForgeRouter);

describe("POST /api/variant-forge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBreaker();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-123";
        next();
      },
    );
    mockCreate.mockResolvedValue(
      makeAiResponse(["Dance through the darkness", "Constellations align above"]),
    );
  });

  /* ------------------------------------------------------------------ */
  /* Authentication                                                       */
  /* ------------------------------------------------------------------ */

  describe("authentication", () => {
    it("returns 401 when the request is unauthenticated", async () => {
      vi.mocked(requireAuth).mockImplementationOnce(
        (_req: express.Request, res: express.Response) => {
          res.status(401).json({ error: "Unauthorized" });
        },
      );
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES });
      expect(response.status).toBe(401);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Input validation                                                     */
  /* ------------------------------------------------------------------ */

  describe("input validation", () => {
    it("returns 400 when lines is missing entirely", async () => {
      const response = await supertest(app).post("/api/variant-forge").send({});
      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/required|lines/i);
    });

    it("returns 400 when lines is not an array", async () => {
      const response = await supertest(app).post("/api/variant-forge").send({ lines: "some text" });
      expect(response.status).toBe(400);
    });

    it("returns 400 when lines is an empty array", async () => {
      const response = await supertest(app).post("/api/variant-forge").send({ lines: [] });
      expect(response.status).toBe(400);
    });

    it("returns 400 when lines contains only non-string values", async () => {
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: [1, null, {}] });
      expect(response.status).toBe(400);
    });

    it("returns 400 when all provided flavorIds are unrecognised", async () => {
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["does-not-exist", "also-invalid"] });
      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/invalid|enum|flavor/i);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Successful generation                                               */
  /* ------------------------------------------------------------------ */

  describe("successful generation", () => {
    it("returns 200 with all 56 preset variant cards by default", async () => {
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES });
      expect(response.status).toBe(200);
      expect(response.body.variants).toHaveLength(56);
    });

    it("each variant has flavorId, flavorName, lines, and metrics fields", async () => {
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES });
      for (const variant of response.body.variants) {
        expect(variant).toMatchObject({
          flavorId: expect.any(String),
          flavorName: expect.any(String),
          lines: expect.any(Array),
          metrics: {
            syllableConsistency: expect.any(Number),
            rhymeStrength: expect.any(Number),
            thematicAlignment: expect.any(Number),
          },
        });
      }
    });

    it("variant line count always matches the input line count", async () => {
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES });
      for (const variant of response.body.variants) {
        expect(variant.lines).toHaveLength(SAMPLE_LINES.length);
      }
    });

    it("all metric values are integers within [0, 100]", async () => {
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES });
      for (const variant of response.body.variants) {
        const { syllableConsistency, rhymeStrength, thematicAlignment } = variant.metrics;
        for (const val of [syllableConsistency, rhymeStrength, thematicAlignment]) {
          expect(val).toBeGreaterThanOrEqual(0);
          expect(val).toBeLessThanOrEqual(100);
          expect(Number.isInteger(val)).toBe(true);
        }
      }
    });

    it("thematicAlignment reflects the value returned by the AI", async () => {
      mockCreate.mockResolvedValue(makeAiResponse(SAMPLE_LINES, 92));
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["metaphorical"] });
      expect(response.status).toBe(200);
      expect(response.body.variants[0].metrics.thematicAlignment).toBe(92);
    });

    it("clamps thematicAlignment to [0, 100] if the AI sends an out-of-range value", async () => {
      mockCreate.mockResolvedValue(makeAiResponse(SAMPLE_LINES, 150));
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["darker"] });
      expect(response.body.variants[0].metrics.thematicAlignment).toBe(100);
    });

    it("filters to only the requested flavorIds", async () => {
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["darker", "anthemic"] });
      expect(response.status).toBe(200);
      expect(response.body.variants).toHaveLength(2);
      const ids = response.body.variants.map((v: { flavorId: string }) => v.flavorId);
      expect(ids).toContain("darker");
      expect(ids).toContain("anthemic");
    });

    it("uses songTitle in the request without error", async () => {
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, songTitle: "Neon Dreams", flavorIds: ["concise"] });
      expect(response.status).toBe(200);
      expect(response.body.variants).toHaveLength(1);
    });
  });

  /* ------------------------------------------------------------------ */
  /* AI failure handling                                                  */
  /* ------------------------------------------------------------------ */

  describe("AI failure handling", () => {
    it("returns original lines when the AI call throws a network error", async () => {
      mockCreate.mockRejectedValue(new Error("Connection refused"));
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["catchier"] });
      expect(response.status).toBe(200);
      const variant = response.body.variants[0];
      expect(variant.lines).toEqual(SAMPLE_LINES);
      expect(variant.metrics.syllableConsistency).toBe(100);
      expect(variant.metrics.thematicAlignment).toBe(50);
    });

    it("falls back to original lines when the AI returns invalid JSON", async () => {
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: "not json at all {{" } }],
      });
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["vulnerable"] });
      expect(response.status).toBe(200);
      const variant = response.body.variants[0];
      expect(variant.lines).toHaveLength(SAMPLE_LINES.length);
      expect(variant.lines).toEqual(SAMPLE_LINES);
    });

    it("pads variant lines to the original length when the AI returns fewer lines", async () => {
      const threeLineInput = ["Line one", "Line two", "Line three"];
      mockCreate.mockResolvedValue(makeAiResponse(["Only one line"], 70));
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: threeLineInput, flavorIds: ["metaphorical"] });
      expect(response.status).toBe(200);
      expect(response.body.variants[0].lines).toHaveLength(3);
    });

    it("uses a default thematicAlignment of 70 when the AI omits that field", async () => {
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ lines: SAMPLE_LINES }) } }],
      });
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["anthemic"] });
      expect(response.status).toBe(200);
      expect(response.body.variants[0].metrics.thematicAlignment).toBe(70);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Per-flavor fallback + outage assertions                             */
  /* ------------------------------------------------------------------ */

  describe("AI provider error handling — per-flavor fallback", () => {
    it("returns 200 with X-AI-Fallback header and fallbackModel when primary throws for a flavor", async () => {
      // Primary throws once; fallback (Poe / Gemini) call succeeds.
      mockCreate.mockRejectedValueOnce(new Error("Primary upstream timeout"));

      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["metaphorical"] });

      expect(response.status).toBe(200);
      expect(response.headers["x-ai-fallback"]).toBe("Gemini-3.1-Pro");
      expect(response.body.fallbackModel).toBe("Gemini-3.1-Pro");
      // The variant should contain AI-generated lines (fallback succeeded).
      expect(response.body.variants).toHaveLength(1);
      expect(response.body.variants[0].flavorId).toBe("metaphorical");
    });

    it("degrades to original lines (200) per-flavor when both primary and fallback fail — no fallback header set", async () => {
      // Reject all calls so neither primary nor Poe fallback succeeds.
      mockCreate.mockRejectedValue(new Error("All AI providers down"));

      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["darker"] });

      // Variant-forge degrades gracefully: still 200 with original lines.
      expect(response.status).toBe(200);
      const variant = response.body.variants[0];
      expect(variant.lines).toEqual(SAMPLE_LINES);
      // No fallback header when no flavor succeeded via the fallback path.
      expect(response.headers["x-ai-fallback"]).toBeUndefined();
      expect(response.body.fallbackModel).toBeUndefined();
    });
  });

  /* ------------------------------------------------------------------ */
  /* partialFailure flag (Task #737)                                     */
  /*                                                                     */
  /* Variant-forge reports partialFailure: true in the response body     */
  /* when at least one flavor falls back to the original lines because   */
  /* its AI response could not be parsed. This lets the client surface   */
  /* a helpful notice without suppressing the variants that did succeed. */
  /* ------------------------------------------------------------------ */

  describe("partialFailure flag", () => {
    it("sets partialFailure: false when all flavors parse and return AI lines", async () => {
      const res = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["metaphorical"] });

      expect(res.status).toBe(200);
      expect(res.body.partialFailure).toBe(false);
    });

    it("sets partialFailure: true when a flavor's AI response is unparseable JSON", async () => {
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: "not json at all {{" } }],
      });

      const res = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["darker"] });

      expect(res.status).toBe(200);
      expect(res.body.partialFailure).toBe(true);
    });

    it("sets partialFailure: true when the AI returns valid JSON but missing 'lines'", async () => {
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ thematicAlignment: 60 }) } }],
      });

      const res = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["vulnerable"] });

      expect(res.status).toBe(200);
      expect(res.body.partialFailure).toBe(true);
    });

    it("sets partialFailure: true for all flavors when all AI calls fail", async () => {
      mockCreate.mockRejectedValue(new Error("All providers down"));

      const res = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["catchier", "anthemic"] });

      expect(res.status).toBe(200);
      expect(res.body.partialFailure).toBe(true);
      // All variants degrade to the original lines.
      for (const variant of res.body.variants) {
        expect(variant.lines).toEqual(SAMPLE_LINES);
      }
    });

    it("partialFailure: false is present even on a full success (not absent/undefined)", async () => {
      const res = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["concise"] });

      expect(res.status).toBe(200);
      expect(Object.prototype.hasOwnProperty.call(res.body, "partialFailure")).toBe(true);
      expect(res.body.partialFailure).toBe(false);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Metric computation (via API response)                               */
  /* ------------------------------------------------------------------ */

  describe("metric computation", () => {
    it("syllableConsistency is 100 when variant lines are identical to originals", async () => {
      mockCreate.mockResolvedValue(makeAiResponse(SAMPLE_LINES));
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: SAMPLE_LINES, flavorIds: ["metaphorical"] });
      expect(response.body.variants[0].metrics.syllableConsistency).toBe(100);
    });

    it("rhymeStrength is high when consecutive end-words share the same vowel+tail phoneme", async () => {
      const rhymingLines = ["I walked by the light", "And danced through the night"];
      mockCreate.mockResolvedValue(makeAiResponse(rhymingLines));
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: rhymingLines, flavorIds: ["catchier"] });
      expect(response.body.variants[0].metrics.rhymeStrength).toBeGreaterThan(50);
    });

    it("rhymeStrength is 50 when there is only one line (no pairs to compare)", async () => {
      const singleLine = ["Lonely line with no rhyme partner"];
      mockCreate.mockResolvedValue(makeAiResponse(singleLine));
      const response = await supertest(app)
        .post("/api/variant-forge")
        .send({ lines: singleLine, flavorIds: ["darker"] });
      expect(response.body.variants[0].metrics.rhymeStrength).toBe(50);
    });
  });
});
