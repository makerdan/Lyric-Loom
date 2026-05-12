/**
 * Integration tests for the user-terms routes:
 *   POST   /api/user-terms/:termId/verify   — mark a term as verified
 *   DELETE /api/user-terms/:termId/verify   — unmark a term
 *
 * Task #737 — user-terms 201/200 status split:
 *   POST returns 201 when the row is newly inserted (alreadyVerified: false).
 *   POST returns 200 when the term was already verified (alreadyVerified: true)
 *   because the db INSERT hits the ON CONFLICT DO NOTHING clause.
 *
 * Strategy: mock @workspace/db and drizzle-orm so no real database is needed.
 * The select chain controls whether the term exists; the insert chain controls
 * whether the row was already present.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

/* ------------------------------------------------------------------ */
/* Auth mock                                                           */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-ut";
    next();
  }),
}));

/* ------------------------------------------------------------------ */
/* drizzle-orm mock                                                    */
/* ------------------------------------------------------------------ */

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
}));

/* ------------------------------------------------------------------ */
/* @workspace/db mock                                                  */
/*                                                                     */
/* The select chain: db.select({id}).from(terms).where(eq(...))        */
/* The insert chain: db.insert(uvt).values({}).onConflictDoNothing()   */
/*                      .returning()                                   */
/* The delete chain: db.delete(uvt).where(and(...))                   */
/* ------------------------------------------------------------------ */

const mockSelectWhere = vi.fn();
const mockInsertReturning = vi.fn();
const mockDeleteWhere = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: (...args: unknown[]) => mockSelectWhere(...args),
      })),
    })),
    insert: vi.fn(() => ({
      values: vi.fn(() => ({
        onConflictDoNothing: vi.fn(() => ({
          returning: (...args: unknown[]) => mockInsertReturning(...args),
        })),
      })),
    })),
    delete: vi.fn(() => ({
      where: (...args: unknown[]) => mockDeleteWhere(...args),
    })),
  },
  userVerifiedTerms: { userId: "uvt.userId", termId: "uvt.termId" },
  terms: { id: "terms.id" },
}));

/* ------------------------------------------------------------------ */
/* App setup (lazy imports after mocks)                                */
/* ------------------------------------------------------------------ */

const { default: userTermsRouter } = await import("./user-terms.js");
const { requireAuth } = await import("../middleware/requireAuth.js");

const app = express();
app.use(express.json());
app.use("/api", userTermsRouter);

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("POST /api/user-terms/:termId/verify", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-ut";
        next();
      },
    );
    // Default: term exists in the DB.
    mockSelectWhere.mockResolvedValue([{ id: 42 }]);
    // Default: row was newly inserted (not a duplicate).
    mockInsertReturning.mockResolvedValue([{ userId: "test-user-ut", termId: 42 }]);
  });

  /* ---------------------------------------------------------------- */
  /* 201 — new verification                                            */
  /* ---------------------------------------------------------------- */

  describe("201 — new verification", () => {
    it("returns 201 with alreadyVerified: false when the row is newly inserted", async () => {
      mockInsertReturning.mockResolvedValueOnce([{ userId: "test-user-ut", termId: 42 }]);

      const res = await supertest(app).post("/api/user-terms/42/verify");

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        termId: 42,
        userVerified: true,
        alreadyVerified: false,
      });
    });

    it("sets userVerified: true on a 201 response", async () => {
      const res = await supertest(app).post("/api/user-terms/42/verify");

      expect(res.status).toBe(201);
      expect(res.body.userVerified).toBe(true);
    });
  });

  /* ---------------------------------------------------------------- */
  /* 200 — already verified (ON CONFLICT DO NOTHING)                  */
  /* ---------------------------------------------------------------- */

  describe("200 — already verified", () => {
    it("returns 200 with alreadyVerified: true when the term was already verified", async () => {
      // Simulate ON CONFLICT DO NOTHING: insert returns an empty array.
      mockInsertReturning.mockResolvedValueOnce([]);

      const res = await supertest(app).post("/api/user-terms/42/verify");

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        termId: 42,
        userVerified: true,
        alreadyVerified: true,
      });
    });

    it("still returns userVerified: true on a 200 already-verified response", async () => {
      mockInsertReturning.mockResolvedValueOnce([]);

      const res = await supertest(app).post("/api/user-terms/42/verify");

      expect(res.status).toBe(200);
      expect(res.body.userVerified).toBe(true);
    });
  });

  /* ---------------------------------------------------------------- */
  /* 201 vs 200 — discriminating assertion                             */
  /* ---------------------------------------------------------------- */

  it("the status code is the only way to tell new (201) from duplicate (200) — both have userVerified: true", async () => {
    // First call: new insertion → 201
    mockInsertReturning.mockResolvedValueOnce([{ userId: "test-user-ut", termId: 7 }]);
    const newRes = await supertest(app).post("/api/user-terms/7/verify");
    expect(newRes.status).toBe(201);
    expect(newRes.body.alreadyVerified).toBe(false);

    // Second call (re-verify): conflict → 200
    mockSelectWhere.mockResolvedValueOnce([{ id: 7 }]);
    mockInsertReturning.mockResolvedValueOnce([]);
    const dupRes = await supertest(app).post("/api/user-terms/7/verify");
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.alreadyVerified).toBe(true);

    // Both have userVerified: true.
    expect(newRes.body.userVerified).toBe(true);
    expect(dupRes.body.userVerified).toBe(true);
  });

  /* ---------------------------------------------------------------- */
  /* 400 — invalid termId                                              */
  /* ---------------------------------------------------------------- */

  describe("400 — invalid termId", () => {
    it("returns 400 when termId is not a number", async () => {
      const res = await supertest(app).post("/api/user-terms/abc/verify");

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("does not call the DB when termId is invalid", async () => {
      await supertest(app).post("/api/user-terms/not-a-number/verify");

      expect(mockSelectWhere).not.toHaveBeenCalled();
      expect(mockInsertReturning).not.toHaveBeenCalled();
    });
  });

  /* ---------------------------------------------------------------- */
  /* 404 — term not found                                              */
  /* ---------------------------------------------------------------- */

  describe("404 — term not found", () => {
    it("returns 404 when no term with the given ID exists", async () => {
      mockSelectWhere.mockResolvedValueOnce([]); // term lookup returns nothing

      const res = await supertest(app).post("/api/user-terms/999/verify");

      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty("error");
    });

    it("does not call the insert path when the term is not found", async () => {
      mockSelectWhere.mockResolvedValueOnce([]);

      await supertest(app).post("/api/user-terms/999/verify");

      expect(mockInsertReturning).not.toHaveBeenCalled();
    });
  });
});

/* ------------------------------------------------------------------ */
/* DELETE /api/user-terms/:termId/verify                              */
/* ------------------------------------------------------------------ */

describe("DELETE /api/user-terms/:termId/verify", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-ut";
        next();
      },
    );
    mockSelectWhere.mockResolvedValue([{ id: 42 }]);
    mockDeleteWhere.mockResolvedValue(undefined);
  });

  it("returns 200 with userVerified: false after successful deletion", async () => {
    const res = await supertest(app).delete("/api/user-terms/42/verify");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ termId: 42, userVerified: false });
  });

  it("returns 400 when termId is not a number", async () => {
    const res = await supertest(app).delete("/api/user-terms/abc/verify");

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
  });

  it("returns 404 when the term does not exist", async () => {
    mockSelectWhere.mockResolvedValueOnce([]);

    const res = await supertest(app).delete("/api/user-terms/999/verify");

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty("error");
  });
});
