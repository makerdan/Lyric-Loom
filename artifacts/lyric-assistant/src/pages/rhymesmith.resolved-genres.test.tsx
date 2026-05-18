import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Module mocks — same pattern as rhymesmith.aria.test.tsx             */
/* ------------------------------------------------------------------ */

vi.mock("@clerk/react", () => ({
  useAuth: () => ({ getToken: vi.fn().mockResolvedValue("test-token") }),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/lyric-lens/rhymesmith", vi.fn()],
  Link: ({ href, children }: { href?: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/contexts/RateLimitContext", () => ({
  useRateLimit: () => ({
    isLimited: false,
    remaining: null,
    updateFromHeaders: vi.fn(),
    tripFromError: vi.fn(() => null),
  }),
}));

vi.mock("@/hooks/use-unsaved-changes-guard", () => ({
  useUnsavedChangesGuard: () => undefined,
}));

vi.mock("@/components/singability-panel", () => ({
  SingabilityPanel: () => <div data-testid="singability-panel" />,
}));

vi.mock("@/components/ai-parse-failed-banner", () => ({
  AiParseFailedBanner: () => null,
}));

vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const { mockGetToolkit } = vi.hoisted(() => ({ mockGetToolkit: vi.fn() }));
vi.mock("@/lib/rhyme-engine", () => ({
  RhymeSmithToolkit: vi.fn().mockImplementation(() => ({
    getToolkit: mockGetToolkit,
  })),
  inferGenres: vi.fn().mockReturnValue(["unknown"]),
}));

import RhymeSmithPage from "./rhymesmith";

/* ------------------------------------------------------------------ */
/* Constants (mirror the private keys in rhymesmith.tsx)               */
/* ------------------------------------------------------------------ */

const RHYMESMITH_RESOLVED_GENRES_KEY = "lyric-loom-rhymesmith-resolved-genres";
const RHYMESMITH_LOAD_KEY = "lyric-loom-rhymesmith-load";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function makeLocalResult() {
  return {
    perfect: [
      {
        word: "moon",
        syllables: 1,
        suitability: { syllableMatch: 2, thematicFit: 2, emotionalTone: 2, total: 6 },
      },
    ],
    slant: [],
    multisyllabic: [],
    internal: [],
    assonance: [],
    consonance: [],
    targetWord: "tune",
  };
}

function selectWordAndDoubleClick(word: string, lyrics: string) {
  const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.change(textarea, { target: { value: lyrics } });
  const start = lyrics.indexOf(word);
  const end = start + word.length;
  textarea.selectionStart = start;
  textarea.selectionEnd = end;
  fireEvent.doubleClick(textarea);
}

/**
 * In JSDOM the Worker API is unavailable, so useRhymeWorker falls back to:
 *   toolkit.getToolkit(lineText, word, styleKeywords, genreOverride)
 * (arg order is lineText-first, matching the FallbackToolkit interface).
 * Return the genres arg (index 3) from the call where arg[1] === word and arg[0] === lineText.
 */
function genreArgForSelection(word: string, lineText: string): unknown {
  const call = (mockGetToolkit.mock.calls as unknown[][]).find(
    (c) => c[1] === word && c[0] === lineText,
  );
  return call ? call[3] : undefined;
}

/* ------------------------------------------------------------------ */
/* Tests                                                                */
/* ------------------------------------------------------------------ */

describe("RhymeSmith — resolvedGenres persisted and restored from sessionStorage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    mockGetToolkit.mockReturnValue(makeLocalResult());
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
  });

  it("passes stored genres to getToolkit when sessionStorage has RHYMESMITH_RESOLVED_GENRES_KEY set", async () => {
    sessionStorage.setItem(RHYMESMITH_RESOLVED_GENRES_KEY, JSON.stringify(["country"]));

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("tune", "I sing a tune");

    await waitFor(() => {
      const genreArg = genreArgForSelection("tune", "I sing a tune");
      expect(genreArg).toBeDefined();
      expect(genreArg).toEqual(["country"]);
    });
  });

  it("passes genres from RHYMESMITH_LOAD_KEY handoff to getToolkit on first render (no keywords)", async () => {
    sessionStorage.setItem(
      RHYMESMITH_LOAD_KEY,
      JSON.stringify({
        lyrics: "I sing a tune",
        keywordStyles: "",
        genres: ["hip-hop"],
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("tune", "I sing a tune");

    await waitFor(() => {
      const genreArg = genreArgForSelection("tune", "I sing a tune");
      expect(genreArg).toBeDefined();
      expect(genreArg).toEqual(["hip-hop"]);
    });
  });

  it("stored genres remain authoritative when LOAD_KEY provides both keywordStyles and genres", async () => {
    // This covers the critical path: LOAD_KEY sets styleKeywords which triggers
    // the keyword-sync effect. Without the lock ref, that effect would overwrite
    // the stored genres with freshly-inferred ones — breaking verbatim persistence.
    const { inferGenres } = await import("@/lib/rhyme-engine");
    // Make inferGenres return a DIFFERENT value than the stored genres so we can
    // tell whether the stored value or the inferred value won.
    vi.mocked(inferGenres).mockReturnValue(["r&b"]);

    sessionStorage.setItem(
      RHYMESMITH_LOAD_KEY,
      JSON.stringify({
        lyrics: "I sing a tune",
        keywordStyles: "country, pop",
        genres: ["country"],
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("tune", "I sing a tune");

    await waitFor(() => {
      const genreArg = genreArgForSelection("tune", "I sing a tune");
      expect(genreArg).toBeDefined();
      // Must be the stored ["country"], NOT the freshly-inferred ["r&b"].
      expect(genreArg).toEqual(["country"]);
    });
  });

  it("passes undefined genres to getToolkit when no genres are stored and styleKeywords are empty", async () => {
    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("tune", "I sing a tune");

    await waitFor(() => {
      const genreArg = genreArgForSelection("tune", "I sing a tune");
      expect(genreArg).toBeUndefined();
    });
  });

  it("writes resolved genres to sessionStorage after style keywords are loaded", async () => {
    const { inferGenres } = await import("@/lib/rhyme-engine");
    vi.mocked(inferGenres).mockReturnValue(["hip-hop"]);

    sessionStorage.setItem(RHYMESMITH_LOAD_KEY, JSON.stringify({ keywordStyles: "rap, trap" }));

    render(<RhymeSmithPage />);

    await waitFor(() => {
      const stored = sessionStorage.getItem(RHYMESMITH_RESOLVED_GENRES_KEY);
      expect(stored).toBe(JSON.stringify(["hip-hop"]));
    });
  });
});
