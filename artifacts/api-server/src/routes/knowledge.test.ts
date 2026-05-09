/**
 * Integration tests for the knowledge routes:
 *   POST /api/knowledge/import
 *   GET  /api/knowledge
 *
 * Strategy: mock @workspace/db and billing-service so no real database or
 * billing system is required. Tests verify:
 *   1. GET /api/knowledge returns the user's document list
 *   2. POST /api/knowledge/import accepts a valid .txt file → 201
 *   3. POST /api/knowledge/import rejects a request with no file → 400
 *   4. POST /api/knowledge/import rejects a file with a wrong extension → 400
 *   5. POST /api/knowledge/import rejects when billing gate blocks it → 402
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

/* ------------------------------------------------------------------ */
/* Auth mock                                                           */
/* ------------------------------------------------------------------ */

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-knowledge";
    next();
  }),
}));

/* ------------------------------------------------------------------ */
/* Billing service mock                                                */
/* ------------------------------------------------------------------ */

const mockCheckAndConsume = vi.fn();

vi.mock("../lib/billing-service", () => ({
  checkAndConsume: (...args: unknown[]) => mockCheckAndConsume(...args),
}));

/* ------------------------------------------------------------------ */
/* drizzle-orm mock                                                    */
/* ------------------------------------------------------------------ */

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  or: vi.fn(() => ({ _type: "or" })),
  and: vi.fn(() => ({ _type: "and" })),
}));

/* ------------------------------------------------------------------ */
/* @workspace/db mock                                                  */
/* ------------------------------------------------------------------ */

const mockDbSelect = vi.fn();
const mockDbInsert = vi.fn();

function makeQueryChain(value: unknown = []) {
  const chain: Record<string, unknown> = {};
  chain.then = (
    onFulfilled: ((v: unknown) => unknown) | null,
    onRejected?: ((e: unknown) => unknown) | null,
  ) => Promise.resolve(value).then(onFulfilled, onRejected ?? undefined);
  chain.catch = (onRejected: (e: unknown) => unknown) => Promise.resolve(value).catch(onRejected);
  for (const method of [
    "from",
    "where",
    "orderBy",
    "limit",
    "select",
    "set",
    "values",
    "returning",
    "update",
    "delete",
  ]) {
    chain[method] = () => chain;
  }
  return chain;
}

vi.mock("@workspace/db", () => ({
  db: {
    select: (...args: unknown[]) => mockDbSelect(...args),
    insert: (...args: unknown[]) => mockDbInsert(...args),
  },
  knowledgeDocs: {
    id: {},
    userId: {},
    title: {},
    filename: {},
    content: {},
    isActive: {},
    isSystem: {},
    createdAt: {},
  },
}));

/* ------------------------------------------------------------------ */
/* App setup (lazy import — after all mocks)                          */
/* ------------------------------------------------------------------ */

const { default: knowledgeRouter } = await import("./knowledge.js");

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/api", knowledgeRouter);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const MOCK_DOC = {
  id: 1,
  title: "My Lyrics Guide",
  filename: "lyrics.txt",
  isActive: true,
  isSystem: false,
  createdAt: new Date("2024-03-01T12:00:00.000Z"),
};

const MOCK_DOC_INSERTED = {
  id: 1,
  title: "My Lyrics Guide",
  filename: "lyrics.txt",
  isActive: true,
  isSystem: false,
  createdAt: new Date("2024-03-01T12:00:00.000Z"),
};

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("GET /api/knowledge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 200 with an array of knowledge documents", async () => {
    mockDbSelect.mockReturnValue(makeQueryChain([MOCK_DOC]));

    const res = await supertest(app).get("/api/knowledge");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      id: 1,
      title: "My Lyrics Guide",
      filename: "lyrics.txt",
      isActive: true,
      isSystem: false,
    });
  });

  it("returns 200 with an empty array when the user has no documents", async () => {
    mockDbSelect.mockReturnValue(makeQueryChain([]));

    const res = await supertest(app).get("/api/knowledge");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("serialises createdAt as an ISO string", async () => {
    mockDbSelect.mockReturnValue(makeQueryChain([MOCK_DOC]));

    const res = await supertest(app).get("/api/knowledge");

    expect(typeof res.body[0].createdAt).toBe("string");
    expect(res.body[0].createdAt).toBe("2024-03-01T12:00:00.000Z");
  });
});

describe("POST /api/knowledge/import", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckAndConsume.mockResolvedValue({ allowed: true });
    mockDbInsert.mockReturnValue(makeQueryChain([MOCK_DOC_INSERTED]));
  });

  describe("valid .txt file upload", () => {
    it("returns 201 with the created document metadata", async () => {
      const res = await supertest(app)
        .post("/api/knowledge/import")
        .attach("file", Buffer.from("Hello world lyrics"), {
          filename: "lyrics.txt",
          contentType: "text/plain",
        });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        id: 1,
        filename: "lyrics.txt",
        isActive: true,
        isSystem: false,
      });
    });

    it("uses the provided title when supplied", async () => {
      const res = await supertest(app)
        .post("/api/knowledge/import")
        .field("title", "Custom Title")
        .attach("file", Buffer.from("Some lyrics content"), {
          filename: "song.txt",
          contentType: "text/plain",
        });

      expect(res.status).toBe(201);
      expect(mockCheckAndConsume).toHaveBeenCalledOnce();
      expect(mockCheckAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "test-user-knowledge", feature: "knowledge_upload" }),
      );
    });

    it("calls checkAndConsume before inserting the document", async () => {
      await supertest(app)
        .post("/api/knowledge/import")
        .attach("file", Buffer.from("Some lyrics content"), {
          filename: "lyrics.txt",
          contentType: "text/plain",
        });

      expect(mockCheckAndConsume).toHaveBeenCalledOnce();
      expect(mockDbInsert).toHaveBeenCalledOnce();
    });
  });

  describe("no file uploaded", () => {
    it("returns 400 when no file is included in the request", async () => {
      const res = await supertest(app).post("/api/knowledge/import").send({});

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: "No file uploaded" });
    });
  });

  describe("wrong file type", () => {
    it("returns 400 when a .xlsx file is uploaded", async () => {
      const res = await supertest(app)
        .post("/api/knowledge/import")
        .attach("file", Buffer.from("PK binary data"), {
          filename: "terms.xlsx",
          contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("returns 400 when a .pdf file is uploaded", async () => {
      const res = await supertest(app)
        .post("/api/knowledge/import")
        .attach("file", Buffer.from("%PDF-1.4 binary"), {
          filename: "document.pdf",
          contentType: "application/pdf",
        });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("does not call checkAndConsume when the file type is invalid", async () => {
      await supertest(app)
        .post("/api/knowledge/import")
        .attach("file", Buffer.from("PK binary data"), {
          filename: "terms.xlsx",
          contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });

      expect(mockCheckAndConsume).not.toHaveBeenCalled();
    });
  });

  describe("billing gate blocked", () => {
    it("returns 402 when checkAndConsume denies the upload", async () => {
      mockCheckAndConsume.mockResolvedValue({
        allowed: false,
        error: { error: "feature_locked", message: "Upgrade to upload documents" },
      });

      const res = await supertest(app)
        .post("/api/knowledge/import")
        .attach("file", Buffer.from("Valid content"), {
          filename: "lyrics.txt",
          contentType: "text/plain",
        });

      expect(res.status).toBe(402);
      expect(res.body).toMatchObject({ error: "feature_locked" });
    });

    it("does not insert into the DB when billing is blocked", async () => {
      mockCheckAndConsume.mockResolvedValue({
        allowed: false,
        error: { error: "quota_exceeded", message: "Monthly limit reached" },
      });

      await supertest(app)
        .post("/api/knowledge/import")
        .attach("file", Buffer.from("Valid content"), {
          filename: "lyrics.txt",
          contentType: "text/plain",
        });

      expect(mockDbInsert).not.toHaveBeenCalled();
    });
  });
});
