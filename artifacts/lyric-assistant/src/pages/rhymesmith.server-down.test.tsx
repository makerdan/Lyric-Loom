import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

/* ------------------------------------------------------------------ */
/* Module mocks                                                         */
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
  inferGenres: vi.fn().mockReturnValue([]),
}));

import RhymeSmithPage from "./rhymesmith";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function makeEmptyResult(overrides?: { rhymesUnavailable?: boolean }) {
  return {
    targetWord: "test",
    targetSyllables: 1,
    perfect: [],
    slant: [],
    multisyllabic: [],
    internal: [],
    assonance: [],
    consonance: [],
    homophones: [],
    rhymingSynonyms: [],
    plainSynonyms: [],
    ...overrides,
  };
}

function makeNormalResult() {
  return {
    targetWord: "moon",
    targetSyllables: 1,
    perfect: [
      {
        word: "tune",
        syllables: 1,
        suitability: { syllableMatch: 2, thematicFit: 1, emotionalTone: 1, total: 4 },
      },
    ],
    slant: [],
    multisyllabic: [],
    internal: [],
    assonance: [],
    consonance: [],
    homophones: [],
    rhymingSynonyms: [],
    plainSynonyms: [],
  };
}

function makeFetchStub() {
  return vi.fn().mockResolvedValue({
    ok: false,
    status: 503,
    headers: { get: () => null },
    json: () => Promise.resolve({}),
  });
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

/* ------------------------------------------------------------------ */
/* Tests                                                                */
/* ------------------------------------------------------------------ */

describe("RhymeSmith — rhymes unavailable notice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("shows the unavailable notice when getToolkit returns rhymesUnavailable", async () => {
    mockGetToolkit.mockResolvedValue(makeEmptyResult({ rhymesUnavailable: true }));
    vi.stubGlobal("fetch", makeFetchStub());

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(screen.getByTestId("rhymes-unavailable-notice")).toBeInTheDocument();
    });

    expect(screen.getByTestId("rhymes-unavailable-notice")).toHaveTextContent(
      "Rhyme suggestions temporarily unavailable",
    );
  });

  it("notice has role=status for screen readers", async () => {
    mockGetToolkit.mockResolvedValue(makeEmptyResult({ rhymesUnavailable: true }));
    vi.stubGlobal("fetch", makeFetchStub());

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(screen.getByTestId("rhymes-unavailable-notice")).toBeInTheDocument();
    });

    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("hides the notice when the server recovers on the next request", async () => {
    mockGetToolkit.mockResolvedValue(makeEmptyResult({ rhymesUnavailable: true }));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({
            enrichedSuggestions: { perfect: [], slant: [], multisyllabic: [], internal: [] },
            sampleLines: {},
          }),
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(screen.getByTestId("rhymes-unavailable-notice")).toBeInTheDocument();
    });

    mockGetToolkit.mockResolvedValue(makeNormalResult());

    selectWordAndDoubleClick("bright", "moon is bright tonight");

    await waitFor(() => {
      expect(screen.queryByTestId("rhymes-unavailable-notice")).not.toBeInTheDocument();
    });
  });

  it("does not show the notice for a normal (non-server-down) empty result", async () => {
    mockGetToolkit.mockResolvedValue(makeEmptyResult());
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({
            enrichedSuggestions: { perfect: [], slant: [], multisyllabic: [], internal: [] },
            sampleLines: {},
          }),
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("xyz", "xyz is a word tonight");

    await waitFor(() => {
      expect(screen.queryByTestId("rhymes-unavailable-notice")).not.toBeInTheDocument();
    });
  });
});
