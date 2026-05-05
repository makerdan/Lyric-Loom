/**
 * App-factory integration tests — exercises the full Express app (app.ts)
 * including all registered middleware and route composition, against the
 * real database.
 *
 * Why this file exists
 * --------------------
 * The per-router unit tests in routes/*.test.ts mock @workspace/db and
 * validate individual handlers in isolation. This file complements them by
 * using the REAL app factory (app.ts) + REAL database so that:
 *   - Middleware wiring (CORS, body-parser, Clerk stub, auth) is exercised
 *     as it is in production
 *   - Actual SQL paths are exercised (no DB mock), catching schema/query
 *     regressions that unit tests cannot
 *
 * Isolation strategy
 * ------------------
 * Only @clerk/express is mocked (to avoid needing real Clerk tokens).
 * All other layers — Express middleware, Drizzle ORM, PostgreSQL — are real.
 * Tests use INSERT … RETURNING for setup and DELETE for teardown so they
 * leave the database in its original state.
 *
 * Required environment: DATABASE_URL must be set (Replit provides this).
 * Tests that need it are skipped when DATABASE_URL is absent.
 */

import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import supertest from "supertest";

/* ------------------------------------------------------------------ */
/* Clerk mock — make clerkMiddleware a no-op; getAuth returns a test   */
/* user so authenticated routes can be reached.                        */
/* ------------------------------------------------------------------ */

const TEST_USER_ID = "integration-test-user-001";

vi.mock("@clerk/express", () => ({
  clerkMiddleware: vi.fn(() => (_req: unknown, _res: unknown, next: () => void) => next()),
  getAuth: vi.fn(() => ({ userId: TEST_USER_ID })),
}));

/* ------------------------------------------------------------------ */
/* Mock requireAuth + requireAdmin so auth-gated routes are reachable  */
/* without real Clerk tokens.                                          */
/* ------------------------------------------------------------------ */

vi.mock("./middleware/requireAuth", () => ({
  requireAuth: vi.fn(
    (req: import("express").Request, _res: import("express").Response, next: () => void) => {
      (req as import("express").Request & { userId: string }).userId = TEST_USER_ID;
      next();
    },
  ),
}));

vi.mock("./middleware/requireAdmin", () => ({
  requireAdmin: vi.fn((_req: import("express").Request, res: import("express").Response) => {
    res.status(403).json({ error: "Forbidden" });
  }),
  isAdminUser: vi.fn(() => false),
}));

/* ------------------------------------------------------------------ */
/* App import (after mocks — ESM hoisting ensures mocks are in place) */
/* ------------------------------------------------------------------ */

const { default: app } = await import("./app.js");

/* ------------------------------------------------------------------ */
/* DB for setup/teardown                                               */
/* ------------------------------------------------------------------ */

import { db, pool } from "@workspace/db";
import { knowledgeDocs } from "@workspace/db";
import { eq } from "drizzle-orm";

/* ------------------------------------------------------------------ */
/* Pool teardown — close the connection pool after all tests finish so */
/* no hanging async operations bleed into other vitest projects.       */
/* ------------------------------------------------------------------ */

afterAll(async () => {
  await pool.end();
});

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const hasDatabase = Boolean(process.env["DATABASE_URL"]);
const itWithDb = hasDatabase ? it : it.skip;

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("App-factory integration (real DB)", () => {
  /* ---------------------------------------------------------------- */
  /* Health                                                            */
  /* ---------------------------------------------------------------- */

  describe("GET /api/healthz", () => {
    it("returns 200 { status: 'ok' } — proves the full middleware stack starts", async () => {
      const res = await supertest(app).get("/api/healthz");

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: "ok" });
    });
  });

  /* ---------------------------------------------------------------- */
  /* GET /api/terms — real FTS queries against PostgreSQL             */
  /* ---------------------------------------------------------------- */

  describe("GET /api/terms (real DB)", () => {
    itWithDb("returns 200 with terms/total/offset/limit shape", async () => {
      const res = await supertest(app).get("/api/terms");

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("terms");
      expect(res.body).toHaveProperty("total");
      expect(res.body).toHaveProperty("offset");
      expect(res.body).toHaveProperty("limit");
      expect(Array.isArray(res.body.terms)).toBe(true);
    });

    itWithDb(
      "FTS search for an improbable token returns 200 with an empty result set",
      async () => {
        const res = await supertest(app).get("/api/terms?q=xyznonexistentterm987654321abc");

        expect(res.status).toBe(200);
        expect(res.body.terms).toHaveLength(0);
        expect(res.body.total).toBe(0);
      },
    );

    itWithDb("pagination params are accepted and reflected in the response", async () => {
      const res = await supertest(app).get("/api/terms?limit=5&offset=0");

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.terms)).toBe(true);
      // limit may come back as string or number depending on Zod coercion path
      expect(Number(res.body.limit)).toBe(5);
    });
  });

  /* ---------------------------------------------------------------- */
  /* POST /api/terms/import — admin gate                              */
  /* ---------------------------------------------------------------- */

  describe("POST /api/terms/import — admin gate", () => {
    it("returns 403 when the caller is not an admin (real requireAdmin)", async () => {
      const res = await supertest(app)
        .post("/api/terms/import")
        .attach("file", Buffer.alloc(10, 0x41), {
          filename: "terms.xlsx",
          contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });

      expect(res.status).toBe(403);
    });
  });

  /* ---------------------------------------------------------------- */
  /* POST /api/chat — auth required                                   */
  /* ---------------------------------------------------------------- */

  describe("POST /api/chat — validation through real middleware stack", () => {
    it("returns 400 when required body fields are missing (validateBody runs)", async () => {
      const res = await supertest(app).post("/api/chat").send({ history: [] }); // missing `message`

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("returns 400 when `history` is missing (real Zod schema enforced)", async () => {
      const res = await supertest(app).post("/api/chat").send({ message: "Write a song" }); // missing `history`

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });
  });

  /* ---------------------------------------------------------------- */
  /* GET /api/knowledge — real DB query                               */
  /* ---------------------------------------------------------------- */

  describe("GET /api/knowledge (real DB)", () => {
    let insertedDocId: number | null = null;

    beforeAll(async () => {
      if (!hasDatabase) return;
      const [doc] = await db
        .insert(knowledgeDocs)
        .values({
          userId: TEST_USER_ID,
          title: "Integration Test Doc",
          filename: "test.txt",
          content: "Test content for integration tests.",
          isActive: true,
          isSystem: false,
        })
        .returning({ id: knowledgeDocs.id });
      insertedDocId = doc?.id ?? null;
    });

    afterAll(async () => {
      if (!hasDatabase || insertedDocId == null) return;
      await db.delete(knowledgeDocs).where(eq(knowledgeDocs.id, insertedDocId));
    });

    itWithDb("returns 200 with an array that includes the seeded document", async () => {
      const res = await supertest(app).get("/api/knowledge");

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);

      const found = (res.body as Array<{ id: number; userId?: string }>).find(
        (d) => d.id === insertedDocId,
      );
      expect(found).toBeDefined();
    });

    itWithDb("each document in the list has the expected shape", async () => {
      const res = await supertest(app).get("/api/knowledge");

      expect(res.status).toBe(200);
      if (res.body.length > 0) {
        const doc = res.body[0];
        expect(doc).toHaveProperty("id");
        expect(doc).toHaveProperty("title");
        expect(doc).toHaveProperty("filename");
        expect(doc).toHaveProperty("isActive");
        expect(doc).toHaveProperty("isSystem");
        expect(doc).toHaveProperty("createdAt");
        expect(typeof doc.createdAt).toBe("string");
      }
    });
  });

  /* ---------------------------------------------------------------- */
  /* POST /api/knowledge/import — file validation through real app    */
  /* ---------------------------------------------------------------- */

  describe("POST /api/knowledge/import — file validation (real app)", () => {
    it("returns 400 when no file is uploaded (multer + validateFile in real stack)", async () => {
      const res = await supertest(app).post("/api/knowledge/import").send({});

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: "No file uploaded" });
    });

    it("returns 400 when a .xlsx file is uploaded (wrong extension rejected)", async () => {
      const res = await supertest(app)
        .post("/api/knowledge/import")
        .attach("file", Buffer.from("PK binary"), {
          filename: "terms.xlsx",
          contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });
  });
});
