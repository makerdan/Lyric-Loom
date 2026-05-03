// Verifies the friendly 429 contract: Retry-After header + structured JSON
// body { error, retryAfterSeconds, limit }. Runs with NODE_ENV unset so the
// real limiter is exercised instead of the test-mode bypass.
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import express from "express";
import supertest from "supertest";

const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
process.env.NODE_ENV = "development";
afterAll(() => {
  if (ORIGINAL_NODE_ENV === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = ORIGINAL_NODE_ENV;
});

async function loadFreshMiddleware() {
  // Re-import after NODE_ENV mutation so the limiter binds to the right env.
  // vitest's module cache is per-test-file, so a simple import is fine here.
  return await import("./aiRateLimit.js");
}

function buildApp(mw: express.RequestHandler) {
  const app = express();
  app.use(express.json());
  // Stub a stable user id so the limiter buckets all requests together.
  app.use((req, _res, next) => {
    (req as express.Request & { userId: string }).userId = "ratelimit-test-user";
    next();
  });
  app.post("/ai", mw, (_req, res) => res.status(200).json({ ok: true }));
  return app;
}

describe("aiRateLimit middleware — friendly 429 contract", () => {
  beforeEach(() => {
    // Each test file is isolated; no shared state to reset between cases.
  });

  it("returns 429 with Retry-After header and { retryAfterSeconds, limit } body when over limit", async () => {
    const { aiRateLimit } = await loadFreshMiddleware();
    const app = buildApp(aiRateLimit);
    const agent = supertest(app);

    // Burn through the allowance (max=20 in production config).
    for (let i = 0; i < 20; i++) {
      const ok = await agent.post("/ai").send({});
      expect(ok.status).toBe(200);
    }

    const limited = await agent.post("/ai").send({});
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe("rate_limited");
    expect(typeof limited.body.retryAfterSeconds).toBe("number");
    expect(limited.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(limited.body.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(limited.body.limit).toBe(20);
    const header = limited.headers["retry-after"];
    expect(header).toBeDefined();
    expect(Number(header)).toBeGreaterThan(0);
  });
});
