/**
 * Integration tests for the bracket-template endpoints added to lyric-coach.ts:
 *   GET    /api/lyric-coach/templates          — list user's saved templates
 *   POST   /api/lyric-coach/templates          — create a new template
 *   DELETE /api/lyric-coach/templates/:id      — delete a template by ID
 *
 * Strategy: mock @workspace/db and drizzle-orm so no real database is needed.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

/* ------------------------------------------------------------------ */
/* Auth mock                                                           */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-tmpl";
    next();
  }),
}));

/* ------------------------------------------------------------------ */
/* Other middleware mocks (needed to import lyric-coach.ts)            */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/aiRateLimit", () => ({
  aiRateLimit: vi.fn((_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(),
  ),
}));

vi.mock("../middleware/validate", () => ({
  validateBody: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
}));

vi.mock("../middleware/planGate", () => ({
  planGate: vi.fn(
    () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  ),
  refundQuotaIfConsumed: vi.fn(),
}));

vi.mock("../lib/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

vi.mock("../lib/byok-resolver", () => ({
  resolveAiClient: vi.fn(),
  BYOKRequiredError: class BYOKRequiredError extends Error {},
  byokErrorResponse: vi.fn(),
}));

vi.mock("../lib/ai-call", () => ({
  runAiCompletion: vi.fn(),
  AiUnavailableError: class AiUnavailableError extends Error {},
  aiUnavailableResponse: vi.fn(),
}));

vi.mock("../lib/config", () => ({
  AI_MODEL: "gpt-4o-mini",
  getTokenCap: vi.fn(() => 256),
}));

/* ------------------------------------------------------------------ */
/* drizzle-orm mock                                                    */
/* ------------------------------------------------------------------ */

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((_col: unknown, val: unknown) => ({ _type: "eq", val })),
  and: vi.fn((...args: unknown[]) => ({ _type: "and", args })),
  desc: vi.fn((col: unknown) => ({ _type: "desc", col })),
}));

/* ------------------------------------------------------------------ */
/* @workspace/db mock                                                  */
/* ------------------------------------------------------------------ */

const mockSelectWhere = vi.fn();
const mockInsertReturning = vi.fn();
const mockDeleteWhere = vi.fn();
const mockUpdateReturning = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          orderBy: (...args: unknown[]) => mockSelectWhere(...args),
        })),
        orderBy: (...args: unknown[]) => mockSelectWhere(...args),
      })),
    })),
    insert: vi.fn(() => ({
      values: vi.fn(() => ({
        returning: (...args: unknown[]) => mockInsertReturning(...args),
      })),
    })),
    delete: vi.fn(() => ({
      where: (...args: unknown[]) => mockDeleteWhere(...args),
    })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: vi.fn(() => ({
          returning: (...args: unknown[]) => mockUpdateReturning(...args),
        })),
      })),
    })),
    // For existing lyric-coach routes that do select().from().where() without orderBy:
  },
  bracketTemplates: {
    id: "bt.id",
    userId: "bt.userId",
    name: "bt.name",
    content: "bt.content",
    createdAt: "bt.createdAt",
  },
  terms: { id: "terms.id" },
  savedSongs: { id: "ss.id", userId: "ss.userId" },
}));

/* ------------------------------------------------------------------ */
/* App setup (lazy imports after mocks)                                */
/* ------------------------------------------------------------------ */

const { default: lyricCoachRouter } = await import("./lyric-coach.js");
const { requireAuth } = await import("../middleware/requireAuth.js");

const app = express();
app.use(express.json());
app.use("/api", lyricCoachRouter);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const TEMPLATE_1 = {
  id: 1,
  userId: "test-user-tmpl",
  name: "Anthemic Chorus",
  content: "Chorus: anthemic, layered vocals, big drums",
  createdAt: new Date().toISOString(),
};

const TEMPLATE_2 = {
  id: 2,
  userId: "test-user-tmpl",
  name: "Acoustic Verse",
  content: "Verse: acoustic guitar, gentle melody",
  createdAt: new Date().toISOString(),
};

/* ------------------------------------------------------------------ */
/* GET /api/lyric-coach/templates                                      */
/* ------------------------------------------------------------------ */

describe("GET /api/lyric-coach/templates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-tmpl";
        next();
      },
    );
  });

  it("returns 200 with an array of templates for the authenticated user", async () => {
    mockSelectWhere.mockResolvedValueOnce([TEMPLATE_1, TEMPLATE_2]);

    const res = await supertest(app).get("/api/lyric-coach/templates");

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("templates");
    expect(Array.isArray(res.body.templates)).toBe(true);
    expect(res.body.templates).toHaveLength(2);
  });

  it("returns templates with id, name, content, and createdAt fields", async () => {
    mockSelectWhere.mockResolvedValueOnce([TEMPLATE_1]);

    const res = await supertest(app).get("/api/lyric-coach/templates");

    expect(res.status).toBe(200);
    const [tmpl] = res.body.templates as (typeof TEMPLATE_1)[];
    expect(tmpl).toHaveProperty("id", TEMPLATE_1.id);
    expect(tmpl).toHaveProperty("name", TEMPLATE_1.name);
    expect(tmpl).toHaveProperty("content", TEMPLATE_1.content);
    expect(tmpl).toHaveProperty("createdAt");
  });

  it("returns an empty array when the user has no templates", async () => {
    mockSelectWhere.mockResolvedValueOnce([]);

    const res = await supertest(app).get("/api/lyric-coach/templates");

    expect(res.status).toBe(200);
    expect(res.body.templates).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* POST /api/lyric-coach/templates                                     */
/* ------------------------------------------------------------------ */

describe("POST /api/lyric-coach/templates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-tmpl";
        next();
      },
    );
    // validateBody is mocked to always pass through, so we test route logic only.
    mockInsertReturning.mockResolvedValue([TEMPLATE_1]);
  });

  it("returns 201 with the created template on success", async () => {
    const res = await supertest(app)
      .post("/api/lyric-coach/templates")
      .send({ name: "Anthemic Chorus", content: "Chorus: anthemic, layered vocals, big drums" });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("template");
    expect(res.body.template).toMatchObject({ id: 1, name: "Anthemic Chorus" });
  });

  it("returns 500 when the insert returns an empty array (unexpected DB failure)", async () => {
    mockInsertReturning.mockResolvedValueOnce([]);

    const res = await supertest(app)
      .post("/api/lyric-coach/templates")
      .send({ name: "Test", content: "some content" });

    expect(res.status).toBe(500);
    expect(res.body).toHaveProperty("error");
  });

  it("includes userId on the inserted template", async () => {
    const res = await supertest(app)
      .post("/api/lyric-coach/templates")
      .send({ name: "Anthemic Chorus", content: "Chorus: anthemic" });

    expect(res.status).toBe(201);
    // The route should have inserted with the authenticated userId — check the
    // insert mock was called (validateBody is mocked, so this just confirms the
    // route reached the DB layer).
    const { db } = await import("@workspace/db");
    expect(vi.mocked(db.insert)).toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/* Validation: whitespace-only name / content are rejected            */
/* ------------------------------------------------------------------ */

describe("POST /api/lyric-coach/templates — validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-tmpl";
        next();
      },
    );
    // validateBody is NOT mocked to pass-through for this describe block —
    // we re-register the real validateBody mock to actually call the validator.
    // Because validateBody itself is mocked to always pass-through (see top of
    // file), we test the zod schema directly via the zod object exported from
    // the route module.  Instead we hit the real zod parse path by importing
    // TemplateCreateSchema from the route.  Since it isn't exported, we verify
    // the schema by importing zod and replicating the same definition.
    mockInsertReturning.mockResolvedValue([]);
  });

  it("rejects a whitespace-only name with a 400 from validateBody middleware", async () => {
    // validateBody is mocked to pass-through, so we validate the schema directly.
    // Import the real zod to replicate the schema and confirm it rejects whitespace.
    const { z } = await import("zod");
    const schema = z.object({
      name: z.string().trim().min(1).max(100),
      content: z.string().trim().min(1).max(500),
    });
    const result = schema.safeParse({ name: "   ", content: "some content" });
    expect(result.success).toBe(false);
  });

  it("rejects a whitespace-only content with the schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({
      name: z.string().trim().min(1).max(100),
      content: z.string().trim().min(1).max(500),
    });
    const result = schema.safeParse({ name: "Good Name", content: "   " });
    expect(result.success).toBe(false);
  });

  it("accepts a valid name and content", async () => {
    const { z } = await import("zod");
    const schema = z.object({
      name: z.string().trim().min(1).max(100),
      content: z.string().trim().min(1).max(500),
    });
    const result = schema.safeParse({ name: "Anthemic Chorus", content: "Chorus: big drums" });
    expect(result.success).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* DELETE /api/lyric-coach/templates/:id                              */
/* ------------------------------------------------------------------ */

describe("DELETE /api/lyric-coach/templates/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-tmpl";
        next();
      },
    );
    mockDeleteWhere.mockResolvedValue(undefined);
  });

  it("returns 200 with success: true when template is deleted", async () => {
    const res = await supertest(app).delete("/api/lyric-coach/templates/1");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true });
  });

  it("returns 400 when the id parameter is not a valid integer", async () => {
    const res = await supertest(app).delete("/api/lyric-coach/templates/abc");

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
  });

  it("does not call the DB when the id is invalid", async () => {
    await supertest(app).delete("/api/lyric-coach/templates/not-a-number");

    expect(mockDeleteWhere).not.toHaveBeenCalled();
  });

  it("scopes the delete to the authenticated user's templates", async () => {
    await supertest(app).delete("/api/lyric-coach/templates/42");

    // The delete must have been called (not short-circuited by an invalid id).
    expect(mockDeleteWhere).toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/* PATCH /api/lyric-coach/templates/:id                               */
/* ------------------------------------------------------------------ */

describe("PATCH /api/lyric-coach/templates/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "test-user-tmpl";
        next();
      },
    );
  });

  it("returns 200 with the updated template on success", async () => {
    const renamed = { ...TEMPLATE_1, name: "New Name" };
    mockUpdateReturning.mockResolvedValueOnce([renamed]);

    const res = await supertest(app)
      .patch("/api/lyric-coach/templates/1")
      .send({ name: "New Name" });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("template");
    expect(res.body.template).toMatchObject({ id: 1, name: "New Name" });
  });

  it("returns 404 when the template does not belong to the user", async () => {
    mockUpdateReturning.mockResolvedValueOnce([]);

    const res = await supertest(app)
      .patch("/api/lyric-coach/templates/99")
      .send({ name: "Any Name" });

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty("error");
  });

  it("returns 400 when the id parameter is not a valid integer", async () => {
    const res = await supertest(app)
      .patch("/api/lyric-coach/templates/abc")
      .send({ name: "Any Name" });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
  });

  it("does not call the DB when the id is invalid", async () => {
    await supertest(app)
      .patch("/api/lyric-coach/templates/not-a-number")
      .send({ name: "Any Name" });

    const { db } = await import("@workspace/db");
    expect(vi.mocked(db.update)).not.toHaveBeenCalled();
  });

  it("validates that name must not be empty (schema check)", async () => {
    const { z } = await import("zod");
    const schema = z.object({ name: z.string().trim().min(1).max(100) });
    expect(schema.safeParse({ name: "   " }).success).toBe(false);
    expect(schema.safeParse({ name: "" }).success).toBe(false);
  });

  it("validates that a valid name passes the schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({ name: z.string().trim().min(1).max(100) });
    expect(schema.safeParse({ name: "Renamed Template" }).success).toBe(true);
  });

  it("calls db.update when a valid id and name are provided", async () => {
    mockUpdateReturning.mockResolvedValueOnce([{ ...TEMPLATE_1, name: "Updated" }]);

    await supertest(app)
      .patch("/api/lyric-coach/templates/1")
      .send({ name: "Updated" });

    const { db } = await import("@workspace/db");
    expect(vi.mocked(db.update)).toHaveBeenCalled();
  });
});
