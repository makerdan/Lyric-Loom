/**
 * Integration tests for:
 *   POST /api/terms/import  — admin-only .xlsx bulk import
 *   GET  /api/terms          — public FTS search with pagination
 *
 * Strategy: mock @workspace/db (db.execute), drizzle-orm (sql), @clerk/express
 * (getAuth), requireAdmin, and exceljs so no real database or file system is
 * needed. Tests verify:
 *   POST /api/terms/import
 *     1. Valid .xlsx upload → 201 with imported/skipped counts
 *     2. No file → 400
 *     3. Wrong file type (.txt) → 400
 *     4. Oversized file → multer 500 (the file exceeds multer limits)
 *     5. Spreadsheet with no valid rows → 422
 *   GET /api/terms
 *     6. Empty result set when the DB returns no rows → 200 []
 *     7. FTS search path (?q=) returns results
 *     8. Pagination fields echoed in response
 *     9. Full response shape on each term row
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

/* ------------------------------------------------------------------ */
/* @clerk/express mock — getAuth returns no userId by default          */
/* ------------------------------------------------------------------ */

const mockGetAuth = vi.fn((_req: unknown) => ({ userId: null }));

vi.mock("@clerk/express", () => ({
  getAuth: (req: unknown) => mockGetAuth(req),
  clerkMiddleware: vi.fn(() => (_req: unknown, _res: unknown, next: () => void) => next()),
}));

/* ------------------------------------------------------------------ */
/* requireAdmin mock — defaults to granting admin access              */
/* ------------------------------------------------------------------ */

const mockRequireAdmin = vi.fn(
  (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "admin-user";
    next();
  },
);

vi.mock("../middleware/requireAdmin", () => ({
  requireAdmin: (req: express.Request, res: express.Response, next: express.NextFunction) =>
    mockRequireAdmin(req, res, next),
  isAdminUser: vi.fn(() => true),
}));

/* ------------------------------------------------------------------ */
/* drizzle-orm mock                                                    */
/* ------------------------------------------------------------------ */

vi.mock("drizzle-orm", () => ({
  sql: Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => ({
      _type: "sql",
      strings,
      values,
    }),
    { raw: vi.fn() },
  ),
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
}));

/* ------------------------------------------------------------------ */
/* @workspace/db mock                                                  */
/* ------------------------------------------------------------------ */

const mockDbExecute = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    execute: (...args: unknown[]) => mockDbExecute(...args),
  },
}));

/* ------------------------------------------------------------------ */
/* exceljs mock                                                        */
/* The mock returns a controllable workbook/worksheet object.          */
/* ------------------------------------------------------------------ */

type MockRow = {
  cells: Record<number, { value: unknown }>;
};

type MockWorksheet = {
  rows: MockRow[];
  eachRow: (
    cb: (
      row: { eachCell: (cb: (cell: { value: unknown }, col: number) => void) => void },
      rowNum: number,
    ) => void,
  ) => void;
};

const mockWorksheets: MockWorksheet[] = [];

vi.mock("exceljs", () => {
  return {
    default: {
      Workbook: class MockWorkbook {
        worksheets = mockWorksheets;
        xlsx = {
          // Route uses read(stream) — the mock ignores the stream argument
          // and leaves mockWorksheets as the workbook state.
          read: vi.fn(async () => {}),
        };
      },
    },
  };
});

/* ------------------------------------------------------------------ */
/* App setup (lazy import — after all mocks are in place)             */
/* ------------------------------------------------------------------ */

const { default: termsRouter } = await import("./terms.js");

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/api", termsRouter);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const MOCK_TERM_ROW = {
  id: 1,
  keyword: "blues scale",
  definition: "A six-note scale used in blues music.",
  category: "Scale",
  tier: 2,
  elementType: "Melody",
  subElement: null,
  verified: "Yes",
  source: "Suno Verified",
  createdAt: "2024-01-01T00:00:00.000Z",
  globallyVerified: true,
  userVerified: false,
};

/** Makes db.execute resolve to [termsList, countResult] for Promise.all */
function mockExecutePair(rows: unknown[], count = rows.length) {
  mockDbExecute.mockResolvedValueOnce({ rows }).mockResolvedValueOnce({ rows: [{ count }] });
}

/**
 * Builds a fake worksheet with a header row + data rows in the format
 * that the terms/import handler expects via ExcelJS's eachRow / eachCell API.
 */
function makeWorksheet(headers: string[], dataRows: Record<string, unknown>[]): MockWorksheet {
  return {
    rows: [],
    eachRow(cb) {
      // Row 1: headers
      const headerRow = {
        eachCell(cellCb: (cell: { value: unknown }, col: number) => void) {
          headers.forEach((h, i) => cellCb({ value: h }, i + 1));
        },
      };
      cb(headerRow, 1);
      // Subsequent rows: data
      dataRows.forEach((rowData, idx) => {
        const dataRow = {
          eachCell(cellCb: (cell: { value: unknown }, col: number) => void) {
            headers.forEach((h, i) => cellCb({ value: rowData[h] }, i + 1));
          },
        };
        cb(dataRow, idx + 2);
      });
    },
  };
}

/** Helper: create a minimal valid .xlsx Buffer (content doesn't matter since exceljs is mocked) */
function xlsxBuffer(size = 100): Buffer {
  return Buffer.alloc(size, 0x50); // 'P' byte — not parsed by the mock
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("POST /api/terms/import", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset mockWorksheets to empty (splice preserves reference)
    mockWorksheets.splice(0, mockWorksheets.length);
    mockRequireAdmin.mockImplementation(
      (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        (req as express.Request & { userId: string }).userId = "admin-user";
        next();
      },
    );
  });

  describe("valid .xlsx upload", () => {
    it("returns 201 with imported count when the spreadsheet contains valid rows", async () => {
      mockWorksheets.push(
        makeWorksheet(
          ["keyword", "definition", "category"],
          [
            { keyword: "blues scale", definition: "A six-note scale", category: "Scale" },
            { keyword: "pentatonic", definition: "A five-note scale", category: "Scale" },
          ],
        ),
      );
      mockDbExecute.mockResolvedValue({ rows: [{ id: 1 }, { id: 2 }] });

      const res = await supertest(app).post("/api/terms/import").attach("file", xlsxBuffer(), {
        filename: "terms.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ imported: 2, skipped: 0 });
    });

    it("reports skipped count for rows with missing keyword or definition", async () => {
      mockWorksheets.push(
        makeWorksheet(
          ["keyword", "definition"],
          [
            { keyword: "blues scale", definition: "A six-note scale" },
            { keyword: "", definition: "Missing keyword row" }, // invalid → skipped
          ],
        ),
      );
      mockDbExecute.mockResolvedValue({ rows: [{ id: 1 }] });

      const res = await supertest(app).post("/api/terms/import").attach("file", xlsxBuffer(), {
        filename: "terms.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect(res.status).toBe(201);
      expect(res.body.imported).toBe(1);
      expect(res.body.skipped).toBeGreaterThanOrEqual(1);
    });

    it("calls db.execute once for the bulk INSERT", async () => {
      mockWorksheets.push(
        makeWorksheet(
          ["keyword", "definition"],
          [{ keyword: "reverb", definition: "An audio echo effect" }],
        ),
      );
      mockDbExecute.mockResolvedValue({ rows: [{ id: 10 }] });

      await supertest(app).post("/api/terms/import").attach("file", xlsxBuffer(), {
        filename: "terms.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect(mockDbExecute).toHaveBeenCalledOnce();
    });
  });

  describe("no file uploaded", () => {
    it("returns 400 when no file is included", async () => {
      const res = await supertest(app).post("/api/terms/import").send({});

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: "No file uploaded" });
    });
  });

  describe("wrong file type", () => {
    it("returns 400 when a .txt file is uploaded", async () => {
      const res = await supertest(app)
        .post("/api/terms/import")
        .attach("file", Buffer.from("keyword,definition\nblues,test"), {
          filename: "terms.txt",
          contentType: "text/plain",
        });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("returns 400 when a .pdf file is uploaded", async () => {
      const res = await supertest(app)
        .post("/api/terms/import")
        .attach("file", Buffer.from("%PDF-1.4 content"), {
          filename: "document.pdf",
          contentType: "application/pdf",
        });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });

    it("does not call db.execute when the file type is invalid", async () => {
      await supertest(app).post("/api/terms/import").attach("file", Buffer.from("csv,data"), {
        filename: "terms.csv",
        contentType: "text/csv",
      });

      expect(mockDbExecute).not.toHaveBeenCalled();
    });
  });

  describe("oversized file rejection", () => {
    it("returns 400 or 500 when the file exceeds the 10 MB multer limit", async () => {
      // Multer rejects oversized files before the route handler runs.
      // The exact status depends on Express error handling; we assert it is not 2xx.
      const oversize = Buffer.alloc(11 * 1024 * 1024, 0x41); // 11 MB

      const res = await supertest(app).post("/api/terms/import").attach("file", oversize, {
        filename: "big.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(mockDbExecute).not.toHaveBeenCalled();
    });
  });

  describe("spreadsheet with no valid rows", () => {
    it("returns 422 when the workbook has no worksheets", async () => {
      // mockWorksheets is empty — wb.worksheets[0] will be undefined
      mockDbExecute.mockResolvedValue({ rows: [] });

      const res = await supertest(app).post("/api/terms/import").attach("file", xlsxBuffer(), {
        filename: "empty.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect(res.status).toBe(422);
      expect(res.body).toHaveProperty("error");
    });

    it("returns 422 when the spreadsheet has no valid term rows", async () => {
      mockWorksheets.push(
        makeWorksheet(
          ["keyword", "definition"],
          [
            { keyword: "", definition: "" }, // both empty → skipped by mapExcelRow
          ],
        ),
      );
      mockDbExecute.mockResolvedValue({ rows: [] });

      const res = await supertest(app).post("/api/terms/import").attach("file", xlsxBuffer(), {
        filename: "empty-rows.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect(res.status).toBe(422);
      expect(res.body).toHaveProperty("error");
    });
  });

  describe("access control", () => {
    it("returns 401 or 403 when the caller is not an admin", async () => {
      mockRequireAdmin.mockImplementation((_req: express.Request, res: express.Response) => {
        res.status(403).json({ error: "Forbidden" });
      });

      const res = await supertest(app).post("/api/terms/import").attach("file", xlsxBuffer(), {
        filename: "terms.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect([401, 403]).toContain(res.status);
      expect(mockDbExecute).not.toHaveBeenCalled();
    });
  });
});

describe("GET /api/terms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("empty result set", () => {
    it("returns 200 with an empty terms array and zero total when no rows exist", async () => {
      mockExecutePair([], 0);

      const res = await supertest(app).get("/api/terms");

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ terms: [], total: 0, offset: 0, limit: 50 });
    });
  });

  describe("FTS search path (?q=)", () => {
    it("returns 200 with matching terms when a search query is provided", async () => {
      mockExecutePair([MOCK_TERM_ROW], 1);

      const res = await supertest(app).get("/api/terms?q=blues");

      expect(res.status).toBe(200);
      expect(res.body.terms).toHaveLength(1);
      expect(res.body.terms[0]).toMatchObject({
        id: 1,
        keyword: "blues scale",
        globallyVerified: true,
        userVerified: false,
      });
      expect(res.body.total).toBe(1);
    });

    it("calls db.execute twice (list + count) for the FTS path", async () => {
      mockExecutePair([MOCK_TERM_ROW], 1);

      await supertest(app).get("/api/terms?q=blues");

      expect(mockDbExecute).toHaveBeenCalledTimes(2);
    });
  });

  describe("pagination", () => {
    it("echoes limit and offset from query params in the response", async () => {
      mockExecutePair([], 0);

      const res = await supertest(app).get("/api/terms?limit=10&offset=20");

      expect(res.status).toBe(200);
      // Query params are coerced by Zod but Express req.query stores strings;
      // the route echoes them back as-is, so compare as coerced numbers by
      // casting both sides to Number to be resilient to either representation.
      expect(Number(res.body.limit)).toBe(10);
      expect(Number(res.body.offset)).toBe(20);
    });

    it("uses default limit=50 and offset=0 when not specified", async () => {
      mockExecutePair([], 0);

      const res = await supertest(app).get("/api/terms");

      expect(res.body.limit).toBe(50);
      expect(res.body.offset).toBe(0);
    });
  });

  describe("response shape", () => {
    it("maps all expected fields from the DB row into the response", async () => {
      mockExecutePair([MOCK_TERM_ROW], 1);

      const res = await supertest(app).get("/api/terms");

      const term = res.body.terms[0];
      expect(term).toHaveProperty("id");
      expect(term).toHaveProperty("keyword");
      expect(term).toHaveProperty("definition");
      expect(term).toHaveProperty("category");
      expect(term).toHaveProperty("tier");
      expect(term).toHaveProperty("elementType");
      expect(term).toHaveProperty("subElement");
      expect(term).toHaveProperty("verified");
      expect(term).toHaveProperty("source");
      expect(term).toHaveProperty("createdAt");
      expect(term).toHaveProperty("globallyVerified");
      expect(term).toHaveProperty("userVerified");
    });
  });
});
