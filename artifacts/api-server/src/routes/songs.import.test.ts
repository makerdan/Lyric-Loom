/**
 * Tests for parseSongFile and related helpers, plus the POST /songs/import route.
 *
 * Strategy:
 *   - Unit tests call the exported pure functions (parseSongFile, parseSongMd,
 *     parseSongTxt, parseSongJson) directly — no DB, no HTTP.
 *   - Round-trip tests use songToText() to build the export payload, then feed
 *     that payload back through parseSongFile() and compare field values.
 *   - Integration tests spin up an Express app with @workspace/db mocked and
 *     use supertest to exercise POST /songs/import, verifying the DB transaction,
 *     per-file parse errors, and 201 vs 200 response codes.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";
import { parseSongFile, parseSongMd, parseSongTxt, parseSongJson, songToText } from "./songs.js";

// ─────────────────────────────────────────────────────────────────────────────
// Mocks required for the router import (integration section)
// ─────────────────────────────────────────────────────────────────────────────

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-123";
    next();
  }),
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn(() => ({ _type: "eq" })),
  and: vi.fn(() => ({ _type: "and" })),
  desc: vi.fn(() => ({ _type: "desc" })),
  asc: vi.fn(() => ({ _type: "asc" })),
  isNull: vi.fn(() => ({ _type: "isNull" })),
  isNotNull: vi.fn(() => ({ _type: "isNotNull" })),
  inArray: vi.fn(() => ({ _type: "inArray" })),
  count: vi.fn(() => ({ _type: "count" })),
  or: vi.fn(() => ({ _type: "or" })),
  lt: vi.fn(() => ({ _type: "lt" })),
  sql: Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => ({
      _type: "sql",
      strings,
      values,
    }),
    { raw: vi.fn() },
  ),
}));

vi.mock("../search/normalize", () => ({ normalizeQuery: vi.fn((q: string) => q) }));
vi.mock("../search/telemetry", () => ({
  logSearchEvent: vi.fn(() => Promise.resolve(BigInt(1))),
}));

// Spy handles for DB operations — reset per test in the integration section.
const mockInsert = vi.fn();
const mockTransaction = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    select: () => makeChain([]),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: () => makeChain([]),
    delete: () => makeChain([]),
    transaction: (cb: unknown) => mockTransaction(cb),
  },
  savedSongs: {
    id: "savedSongs.id",
    userId: "savedSongs.userId",
    songTitle: "savedSongs.songTitle",
    lyrics: "savedSongs.lyrics",
    keywordStyles: "savedSongs.keywordStyles",
    styleDescription: "savedSongs.styleDescription",
    notes: "savedSongs.notes",
    excludeStyles: "savedSongs.excludeStyles",
    sunoUrls: "savedSongs.sunoUrls",
    isStarred: "savedSongs.isStarred",
    createdAt: "savedSongs.createdAt",
    lastOpenedAt: "savedSongs.lastOpenedAt",
    isDeleted: "savedSongs.isDeleted",
    deletedAt: "savedSongs.deletedAt",
    originalFolderId: "savedSongs.originalFolderId",
    originalFolderName: "savedSongs.originalFolderName",
    folderId: "savedSongs.folderId",
    isIdea: "savedSongs.isIdea",
    ftsVector: "savedSongs.ftsVector",
    searchTags: "savedSongs.searchTags",
  },
  songBranches: {
    id: "songBranches.id",
    songId: "songBranches.songId",
    name: "songBranches.name",
    isMain: "songBranches.isMain",
    snapshotCounter: "songBranches.snapshotCounter",
  },
  songSnapshots: {
    id: "songSnapshots.id",
    branchId: "songSnapshots.branchId",
    sequenceNumber: "songSnapshots.sequenceNumber",
    label: "songSnapshots.label",
    lyrics: "songSnapshots.lyrics",
  },
  generationRecords: { id: "generationRecords.id" },
  folders: { id: "folders.id" },
}));

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeChain(value: unknown = []): Record<string, unknown> {
  const chain: Record<string, unknown> = {};
  chain.then = (
    onFulfilled: ((v: unknown) => unknown) | null,
    onRejected?: ((e: unknown) => unknown) | null,
  ) => Promise.resolve(value).then(onFulfilled, onRejected ?? undefined);
  chain.catch = (onRejected: (e: unknown) => unknown) => Promise.resolve(value).catch(onRejected);
  for (const m of [
    "from",
    "where",
    "limit",
    "set",
    "groupBy",
    "orderBy",
    "innerJoin",
    "leftJoin",
    "values",
    "returning",
    "update",
    "delete",
    "select",
  ]) {
    chain[m] = () => chain;
  }
  return chain;
}

/** Build a minimal song fixture matching the savedSongs.$inferSelect shape. */
function makeSong(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    userId: "u1",
    songTitle: "My Song",
    lyrics: "verse one\nverse two",
    keywordStyles: "pop, upbeat",
    styleDescription: "bright and cheerful",
    notes: "some notes",
    excludeStyles: "",
    createdAt: new Date("2024-01-01"),
    folderId: null,
    isStarred: false,
    lastOpenedAt: null,
    isDeleted: false,
    deletedAt: null,
    originalFolderId: null,
    originalFolderName: null,
    explainer: null,
    explainerGeneratedAt: null,
    sunoUrls: null,
    isIdea: false,
    ftsVector: "",
    searchTags: null,
    lastIndexedAt: null,
    indexerVersion: null,
    tagPromptVersion: 0,
    lyricEmbedding: null,
    styleEmbedding: null,
    embeddingModel: null,
    embeddingVersion: null,
    indexedLyricHash: null,
    indexedStyleHash: null,
    ...overrides,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// parseSongMd — unit tests
// ─────────────────────────────────────────────────────────────────────────────

describe("parseSongMd", () => {
  it("parses a full markdown file with all sections", () => {
    const md = [
      "# My Song",
      "",
      "## Keyword Styles",
      "",
      "```",
      "pop, upbeat",
      "```",
      "",
      "## Style Description",
      "",
      "bright and cheerful",
      "",
      "## Lyrics",
      "",
      "verse one",
      "verse two",
      "",
      "## Notes",
      "",
      "some notes",
      "",
      "## Suno Links",
      "",
      "- https://suno.com/song/abc",
      "- https://suno.com/song/def",
      "",
    ].join("\n");

    const result = parseSongMd(md);
    expect(result.songTitle).toBe("My Song");
    expect(result.lyrics).toBe("verse one\nverse two");
    expect(result.keywordStyles).toBe("pop, upbeat");
    expect(result.styleDescription).toBe("bright and cheerful");
    expect(result.notes).toBe("some notes");
    expect(result.sunoUrls).toEqual(["https://suno.com/song/abc", "https://suno.com/song/def"]);
  });

  it("strips code-fence backticks from keyword styles", () => {
    const md = ["# Title", "## Keyword Styles", "```", "jazz, slow", "```"].join("\n");

    const result = parseSongMd(md);
    expect(result.keywordStyles).toBe("jazz, slow");
    expect(result.keywordStyles).not.toContain("```");
  });

  it("falls back to 'Untitled' when no h1 title is present", () => {
    const md = ["## Lyrics", "", "just some lyrics"].join("\n");
    const result = parseSongMd(md);
    expect(result.songTitle).toBe("Untitled");
  });

  it("returns empty strings for missing optional sections", () => {
    const md = ["# Sparse Song"].join("\n");
    const result = parseSongMd(md);
    expect(result.lyrics).toBe("");
    expect(result.keywordStyles).toBe("");
    expect(result.styleDescription).toBe("");
    expect(result.notes).toBe("");
    expect(result.sunoUrls).toEqual([]);
  });

  it("handles a file with a lyrics section but no other sections", () => {
    const md = ["# Just Lyrics", "", "## Lyrics", "", "only lyrics here"].join("\n");
    const result = parseSongMd(md);
    expect(result.lyrics).toBe("only lyrics here");
    expect(result.notes).toBe("");
  });

  it("parses suno links stripping leading dash prefix", () => {
    const md = ["# T", "## Suno Links", "", "- https://suno.com/song/zzz"].join("\n");
    const result = parseSongMd(md);
    expect(result.sunoUrls).toEqual(["https://suno.com/song/zzz"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// parseSongTxt — unit tests
// ─────────────────────────────────────────────────────────────────────────────

describe("parseSongTxt", () => {
  const SEP = "─".repeat(40);

  it("parses a full txt file with all sections", () => {
    const txt = [
      "My Song",
      SEP,
      "KEYWORD STYLES:",
      "pop, upbeat",
      "",
      "STYLE DESCRIPTION:",
      "bright and cheerful",
      "",
      "LYRICS:",
      "verse one",
      "verse two",
      "",
      "NOTES:",
      "some notes",
      "",
      "SUNO LINKS:",
      "https://suno.com/song/abc",
      "https://suno.com/song/def",
      "",
    ].join("\n");

    const result = parseSongTxt(txt);
    expect(result.songTitle).toBe("My Song");
    expect(result.lyrics).toBe("verse one\nverse two");
    expect(result.keywordStyles).toBe("pop, upbeat");
    expect(result.styleDescription).toBe("bright and cheerful");
    expect(result.notes).toBe("some notes");
    expect(result.sunoUrls).toEqual(["https://suno.com/song/abc", "https://suno.com/song/def"]);
  });

  it("falls back to 'Untitled' when no title exists before separator", () => {
    const txt = [SEP, "LYRICS:", "just some words"].join("\n");
    const result = parseSongTxt(txt);
    expect(result.songTitle).toBe("Untitled");
  });

  it("returns empty strings for missing optional sections", () => {
    const txt = ["Sparse", SEP].join("\n");
    const result = parseSongTxt(txt);
    expect(result.lyrics).toBe("");
    expect(result.keywordStyles).toBe("");
    expect(result.styleDescription).toBe("");
    expect(result.notes).toBe("");
    expect(result.sunoUrls).toEqual([]);
  });

  it("handles a file with no separator — treats whole file as body", () => {
    const txt = ["LYRICS:", "no sep lyrics"].join("\n");
    const result = parseSongTxt(txt);
    expect(result.lyrics).toBe("no sep lyrics");
    expect(result.songTitle).toBe("Untitled");
  });

  it("parses suno links as plain URLs (no dash prefix)", () => {
    const txt = ["T", SEP, "SUNO LINKS:", "https://suno.com/song/zzz"].join("\n");
    const result = parseSongTxt(txt);
    expect(result.sunoUrls).toEqual(["https://suno.com/song/zzz"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// parseSongJson — unit tests
// ─────────────────────────────────────────────────────────────────────────────

describe("parseSongJson", () => {
  it("parses a single-object JSON file", () => {
    const json = JSON.stringify({
      songTitle: "JSON Song",
      lyrics: "line one",
      keywordStyles: "rock",
      styleDescription: "heavy",
      notes: "draft",
      sunoUrls: ["https://suno.com/song/j1"],
    });
    const [result] = parseSongJson(json);
    expect(result!.songTitle).toBe("JSON Song");
    expect(result!.lyrics).toBe("line one");
    expect(result!.keywordStyles).toBe("rock");
    expect(result!.sunoUrls).toEqual(["https://suno.com/song/j1"]);
  });

  it("parses a multi-song JSON array", () => {
    const json = JSON.stringify([
      { songTitle: "Song A", lyrics: "lyrics a" },
      { songTitle: "Song B", lyrics: "lyrics b" },
    ]);
    const results = parseSongJson(json);
    expect(results).toHaveLength(2);
    expect(results[0]!.songTitle).toBe("Song A");
    expect(results[1]!.songTitle).toBe("Song B");
  });

  it("accepts 'title' as a fallback for songTitle", () => {
    const json = JSON.stringify({ title: "Via Title Field", lyrics: "" });
    const [result] = parseSongJson(json);
    expect(result!.songTitle).toBe("Via Title Field");
  });

  it("falls back to 'Untitled' when neither songTitle nor title is present", () => {
    const json = JSON.stringify({ lyrics: "orphan lyrics" });
    const [result] = parseSongJson(json);
    expect(result!.songTitle).toBe("Untitled");
  });

  it("throws on an empty JSON array", () => {
    expect(() => parseSongJson("[]")).toThrowError(/empty array/i);
  });

  it("throws on malformed JSON", () => {
    expect(() => parseSongJson("{not valid json")).toThrow();
  });

  it("throws when an array item is not an object", () => {
    const json = JSON.stringify(["not-an-object"]);
    expect(() => parseSongJson(json)).toThrowError(/not an object/i);
  });

  it("defaults sunoUrls to [] when the field is missing", () => {
    const json = JSON.stringify({ songTitle: "No URLs" });
    const [result] = parseSongJson(json);
    expect(result!.sunoUrls).toEqual([]);
  });

  it("wraps a non-array JSON object into an array of one", () => {
    const json = JSON.stringify({ songTitle: "Solo", lyrics: "solo lyrics" });
    const results = parseSongJson(json);
    expect(results).toHaveLength(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// parseSongFile — dispatch and unknown-extension tests
// ─────────────────────────────────────────────────────────────────────────────

describe("parseSongFile", () => {
  it("routes .txt files to the txt parser", () => {
    const SEP = "─".repeat(40);
    const txt = ["My Title", SEP, "LYRICS:", "hello"].join("\n");
    const [result] = parseSongFile("song.txt", txt);
    expect(result!.songTitle).toBe("My Title");
    expect(result!.lyrics).toBe("hello");
  });

  it("routes .md files to the markdown parser", () => {
    const md = ["# Markdown Song", "## Lyrics", "", "md lyrics"].join("\n");
    const [result] = parseSongFile("song.md", md);
    expect(result!.songTitle).toBe("Markdown Song");
    expect(result!.lyrics).toBe("md lyrics");
  });

  it("routes .json files to the json parser", () => {
    const json = JSON.stringify({ songTitle: "JSON Song", lyrics: "json lyrics" });
    const [result] = parseSongFile("song.json", json);
    expect(result!.songTitle).toBe("JSON Song");
  });

  it("throws on an unknown extension", () => {
    expect(() => parseSongFile("song.csv", "content")).toThrowError(/unsupported file type/i);
  });

  it("throws on a file with no extension", () => {
    expect(() => parseSongFile("nosuffix", "content")).toThrowError(/unsupported file type/i);
  });

  it("extension matching is case-insensitive", () => {
    const json = JSON.stringify({ songTitle: "Upper Ext" });
    expect(() => parseSongFile("song.JSON", json)).not.toThrow();
  });

  it("returns an array of results for a multi-song JSON array", () => {
    const json = JSON.stringify([{ songTitle: "A" }, { songTitle: "B" }, { songTitle: "C" }]);
    const results = parseSongFile("batch.json", json);
    expect(results).toHaveLength(3);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Round-trip tests: export → parse → same field values
// ─────────────────────────────────────────────────────────────────────────────

describe("round-trip: txt export → parseSongTxt", () => {
  it("preserves all fields for a song with all sections populated", () => {
    const song = makeSong({
      songTitle: "Round-trip Song",
      lyrics: "verse one\nverse two",
      keywordStyles: "pop, dance",
      styleDescription: "uplifting",
      notes: "producer notes",
      sunoUrls: ["https://suno.com/song/rt1", "https://suno.com/song/rt2"],
    }) as unknown as Parameters<typeof songToText>[0];

    const exported = songToText(song, "txt");
    const [parsed] = parseSongFile("song.txt", exported);

    expect(parsed!.songTitle).toBe(song.songTitle);
    expect(parsed!.lyrics).toBe(song.lyrics);
    expect(parsed!.keywordStyles).toBe(song.keywordStyles);
    expect(parsed!.styleDescription).toBe(song.styleDescription);
    expect(parsed!.notes).toBe(song.notes);
    expect(parsed!.sunoUrls).toEqual((song.sunoUrls as string[]).filter(Boolean));
  });

  it("preserves a song that has no optional sections", () => {
    const song = makeSong({
      songTitle: "Bare Bones",
      lyrics: "just lyrics",
      keywordStyles: "",
      styleDescription: "",
      notes: "",
      sunoUrls: null,
    }) as unknown as Parameters<typeof songToText>[0];

    const exported = songToText(song, "txt");
    const [parsed] = parseSongFile("song.txt", exported);

    expect(parsed!.songTitle).toBe("Bare Bones");
    expect(parsed!.lyrics).toBe("just lyrics");
    expect(parsed!.keywordStyles).toBe("");
    expect(parsed!.sunoUrls).toEqual([]);
  });
});

describe("round-trip: md export → parseSongMd", () => {
  it("preserves all fields for a song with all sections populated", () => {
    const song = makeSong({
      songTitle: "Markdown Round-trip",
      lyrics: "md verse one\nmd verse two",
      keywordStyles: "indie, acoustic",
      styleDescription: "mellow and introspective",
      notes: "mix it low",
      sunoUrls: ["https://suno.com/song/md1"],
    }) as unknown as Parameters<typeof songToText>[0];

    const exported = songToText(song, "md");
    const [parsed] = parseSongFile("song.md", exported);

    expect(parsed!.songTitle).toBe(song.songTitle);
    expect(parsed!.lyrics).toBe(song.lyrics);
    expect(parsed!.styleDescription).toBe(song.styleDescription);
    expect(parsed!.notes).toBe(song.notes);
    expect(parsed!.sunoUrls).toEqual((song.sunoUrls as string[]).filter(Boolean));
  });

  it("handles keyword styles with code-fence round-trip", () => {
    const song = makeSong({
      songTitle: "Styles Test",
      keywordStyles: "hip-hop, trap",
      lyrics: "",
    }) as unknown as Parameters<typeof songToText>[0];

    const exported = songToText(song, "md");
    const [parsed] = parseSongFile("song.md", exported);

    // Code fences must be stripped on import
    expect(parsed!.keywordStyles).toBe("hip-hop, trap");
    expect(parsed!.keywordStyles).not.toContain("```");
  });

  it("preserves a song with no optional sections", () => {
    const song = makeSong({
      songTitle: "Just a Title",
      lyrics: "",
      keywordStyles: "",
      styleDescription: "",
      notes: "",
      sunoUrls: [],
    }) as unknown as Parameters<typeof songToText>[0];

    const exported = songToText(song, "md");
    const [parsed] = parseSongFile("song.md", exported);

    expect(parsed!.songTitle).toBe("Just a Title");
    expect(parsed!.lyrics).toBe("");
    expect(parsed!.sunoUrls).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Integration tests: POST /songs/import
// ─────────────────────────────────────────────────────────────────────────────

const { default: songsRouter } = await import("./songs.js");

const app = express();
app.use(express.json());
app.use("/api", songsRouter);

const CREATED_SONG = {
  id: 99,
  userId: "test-user-123",
  songTitle: "Imported",
  lyrics: "some lyrics",
  keywordStyles: "",
  styleDescription: "",
  notes: "",
  excludeStyles: "",
  sunoUrls: [],
  isStarred: false,
  createdAt: new Date("2024-06-01"),
  lastOpenedAt: null,
  isDeleted: false,
  deletedAt: null,
  originalFolderId: null,
  originalFolderName: null,
  folderId: null,
  isIdea: false,
  ftsVector: "",
  searchTags: null,
  lastIndexedAt: null,
  indexerVersion: null,
  tagPromptVersion: 0,
  lyricEmbedding: null,
  styleEmbedding: null,
  embeddingModel: null,
  embeddingVersion: null,
  indexedLyricHash: null,
  indexedStyleHash: null,
  explainer: null,
  explainerGeneratedAt: null,
};

const CREATED_BRANCH = { id: 11, songId: 99 };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/songs/import", () => {
  function makeSuccessTx() {
    return async (cb: (tx: unknown) => Promise<unknown>) => {
      let insertCallCount = 0;
      const tx = {
        insert: () => ({
          values: () => ({
            returning: () => {
              insertCallCount++;
              if (insertCallCount === 1) return Promise.resolve([CREATED_SONG]);
              if (insertCallCount === 2) return Promise.resolve([CREATED_BRANCH]);
              return Promise.resolve([{ id: 55 }]);
            },
          }),
        }),
      };
      return cb(tx);
    };
  }

  it("returns 201 and imported songs when a .txt file parses successfully", async () => {
    mockTransaction.mockImplementation(makeSuccessTx());
    const SEP = "─".repeat(40);
    const content = ["Imported", SEP, "LYRICS:", "some lyrics"].join("\n");

    const res = await supertest(app)
      .post("/api/songs/import")
      .send({ files: [{ filename: "song.txt", content }] });

    expect(res.status).toBe(201);
    expect(res.body.imported).toHaveLength(1);
    expect(res.body.errors).toHaveLength(0);
  });

  it("returns 201 and imported songs when a .md file parses successfully", async () => {
    mockTransaction.mockImplementation(makeSuccessTx());
    const content = ["# Imported", "## Lyrics", "", "some lyrics"].join("\n");

    const res = await supertest(app)
      .post("/api/songs/import")
      .send({ files: [{ filename: "song.md", content }] });

    expect(res.status).toBe(201);
    expect(res.body.imported).toHaveLength(1);
    expect(res.body.errors).toHaveLength(0);
  });

  it("returns 201 when a .json file with multiple songs parses successfully", async () => {
    // For each song the route does: insert(savedSongs).returning(), insert(songBranches).returning()
    // insert(songSnapshots).values() is awaited but WITHOUT .returning() so it doesn't increment.
    // Sequence per song: [savedSongs row, songBranches row]
    const returningQueue: unknown[][] = [
      [{ ...CREATED_SONG, id: 101, songTitle: "Song A", lyrics: "lyrics a" }], // song A
      [{ id: 11, songId: 101 }], // branch A
      [{ ...CREATED_SONG, id: 102, songTitle: "Song B", lyrics: "lyrics b" }], // song B
      [{ id: 12, songId: 102 }], // branch B
    ];
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: () => ({
          values: () => ({
            returning: () => Promise.resolve(returningQueue.shift() ?? []),
          }),
        }),
      };
      return cb(tx);
    });

    const content = JSON.stringify([
      { songTitle: "Song A", lyrics: "lyrics a" },
      { songTitle: "Song B", lyrics: "lyrics b" },
    ]);

    const res = await supertest(app)
      .post("/api/songs/import")
      .send({ files: [{ filename: "batch.json", content }] });

    expect(res.status).toBe(201);
    expect(res.body.imported).toHaveLength(2);
    expect(res.body.errors).toHaveLength(0);
  });

  it("returns 200 when all files fail to parse — nothing imported", async () => {
    const res = await supertest(app)
      .post("/api/songs/import")
      .send({
        files: [
          { filename: "bad.csv", content: "a,b,c" },
          { filename: "empty.json", content: "[]" },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.imported).toHaveLength(0);
    expect(res.body.errors).toHaveLength(2);
  });

  it("records per-file parse errors with the offending filename", async () => {
    mockTransaction.mockImplementation(makeSuccessTx());
    const goodContent = ["# Good", "## Lyrics", "", "lyrics here"].join("\n");

    const res = await supertest(app)
      .post("/api/songs/import")
      .send({
        files: [
          { filename: "good.md", content: goodContent },
          { filename: "bad.csv", content: "irrelevant" },
          { filename: "broken.json", content: "{not json" },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.imported).toHaveLength(1);
    expect(res.body.errors).toHaveLength(2);
    const errorFilenames = res.body.errors.map((e: { filename: string }) => e.filename);
    expect(errorFilenames).toContain("bad.csv");
    expect(errorFilenames).toContain("broken.json");
  });

  it("returns 200 with import errors when the DB transaction throws", async () => {
    mockTransaction.mockRejectedValue(new Error("DB constraint violation"));
    const content = ["# Good Song", "## Lyrics", "", "lyrics"].join("\n");

    const res = await supertest(app)
      .post("/api/songs/import")
      .send({ files: [{ filename: "song.md", content }] });

    expect(res.status).toBe(200);
    expect(res.body.imported).toHaveLength(0);
    expect(res.body.errors).toHaveLength(1);
    expect(res.body.errors[0].error).toMatch(/import failed/i);
  });

  it("wraps all successful parses in a single DB transaction", async () => {
    mockTransaction.mockImplementation(makeSuccessTx());
    const SEP = "─".repeat(40);
    const content = ["Song Title", SEP, "LYRICS:", "lyrics"].join("\n");

    await supertest(app)
      .post("/api/songs/import")
      .send({ files: [{ filename: "song.txt", content }] });

    expect(mockTransaction).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty files array with 400", async () => {
    const res = await supertest(app).post("/api/songs/import").send({ files: [] });

    expect(res.status).toBe(400);
  });

  it("rejects a request with no files field with 400", async () => {
    const res = await supertest(app).post("/api/songs/import").send({});

    expect(res.status).toBe(400);
  });
});
