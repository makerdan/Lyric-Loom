// Round-trip tests for the quickAnswer preference via GET/PATCH /settings.
// Mirrors the filterCliches coverage pattern from chat.test.ts.
import { describe, it, expect, vi, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

vi.mock("../middleware/requireAuth", () => ({
  requireAuth: vi.fn((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    (req as express.Request & { userId: string }).userId = "test-user-settings";
    next();
  }),
}));

// Stateful in-memory store that simulates the DB upsert behaviour used by
// both GET and PATCH /settings (db.insert().values().onConflictDoUpdate().returning()).
const DEFAULT_SETTINGS = {
  userId: "test-user-settings",
  displayName: null,
  emailNotifications: true,
  profileImage: null,
  fontSize: "medium",
  theme: "system",
  colorAccent: "blue",
  customAccentHex: null,
  compactMode: false,
  defaultTone: "Melancholic",
  defaultGenre: "Pop",
  defaultModel: null,
  responseLength: "medium",
  language: "English",
  emojiInLyrics: "off",
  genreWeighting: true,
  filterCliches: false,
  quickAnswer: false,
  sunoProfileUrl: null,
  defaultInstrumental: false,
  autoSave: true,
  showWordCount: false,
  lineNumbers: false,
  spellcheck: true,
  showExcludeStyles: false,
  lineageViewMode: "snapshot",
  reduceMotion: false,
  highContrast: false,
  dyslexiaFont: false,
  shortcutOverrides: null,
  updatedAt: new Date("2024-01-01T00:00:00Z"),
};

let storedSettings = { ...DEFAULT_SETTINGS };

function makeInsertChain() {
  return {
    values: (_vals: Record<string, unknown>) => {
      return {
        onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => {
          // Merge: start from current store, apply the `set` fields (PATCH) or
          // just keep existing (GET no-op).  The `set` object is exactly what
          // the route passes so we apply it to the store.
          const hasUpdate = Object.keys(set).some((k) => k !== "updatedAt");
          if (hasUpdate) {
            storedSettings = { ...storedSettings, ...(set as Partial<typeof DEFAULT_SETTINGS>) };
          }
          // On first insert (no prior row), merge initial values too.
          return {
            returning: () => Promise.resolve([{ ...storedSettings }]),
          };
        },
      };
    },
  };
}

vi.mock("@workspace/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: () => Promise.resolve([]) }),
      }),
    }),
    insert: (_table: unknown) => makeInsertChain(),
  },
  userSettings: { userId: "userId", updatedAt: "updatedAt" },
  byokKeys: { userId: "userId", provider: "provider", validatedAt: "validatedAt" },
  subscriptions: { userId: "userId", tier: "tier" },
}));

vi.mock("../lib/byok-resolver", () => ({
  serverHasCredentialsFor: vi.fn(() => false),
}));

vi.mock("../lib/byok-crypto", () => ({
  SUPPORTED_BYOK_PROVIDERS: [],
  validateByokKey: vi.fn(),
}));

const { default: settingsRouter } = await import("./settings.js");

const app = express();
app.use(express.json());
app.use("/api", settingsRouter);

describe("quickAnswer preference round-trip — PATCH then GET /api/settings", () => {
  beforeEach(() => {
    storedSettings = { ...DEFAULT_SETTINGS };
    vi.clearAllMocks();
  });

  it("stores quickAnswer:true and GET /settings returns quickAnswer:true", async () => {
    const patchRes = await supertest(app).patch("/api/settings").send({ quickAnswer: true });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.quickAnswer).toBe(true);

    const getRes = await supertest(app).get("/api/settings");

    expect(getRes.status).toBe(200);
    expect(getRes.body.quickAnswer).toBe(true);
  });

  it("stores quickAnswer:false and GET /settings returns quickAnswer:false", async () => {
    // Prime the store to true first so the false write is a genuine change.
    storedSettings = { ...DEFAULT_SETTINGS, quickAnswer: true };

    const patchRes = await supertest(app).patch("/api/settings").send({ quickAnswer: false });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.quickAnswer).toBe(false);

    const getRes = await supertest(app).get("/api/settings");

    expect(getRes.status).toBe(200);
    expect(getRes.body.quickAnswer).toBe(false);
  });
});
