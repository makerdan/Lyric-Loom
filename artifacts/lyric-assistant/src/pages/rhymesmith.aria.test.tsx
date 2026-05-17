import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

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

/* Mock the rhyme engine so local suggestion counts are deterministic.
   vi.hoisted ensures the ref is available inside the hoisted vi.mock factory. */
const { mockGetToolkit } = vi.hoisted(() => ({ mockGetToolkit: vi.fn() }));
vi.mock("@/lib/rhyme-engine", () => ({
  RhymeSmithToolkit: vi.fn().mockImplementation(() => ({
    getToolkit: mockGetToolkit,
  })),
  inferGenres: vi.fn().mockReturnValue([]),
}));

/* Import after mocks */
import RhymeSmithPage from "./rhymesmith";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function makeLocalResult(overrides?: {
  perfect?: Array<{
    word: string;
    syllables: number;
    suitability: {
      syllableMatch: number;
      thematicFit: number;
      emotionalTone: number;
      total: number;
    };
  }>;
}) {
  return {
    perfect: overrides?.perfect ?? [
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
  };
}

/* AI result with all-empty buckets and no synonyms: total = 0 */
const MOCK_AI_RESULT_EMPTY = {
  enrichedSuggestions: {
    perfect: [],
    slant: [],
    multisyllabic: [],
    internal: [],
  },
  sampleLines: {} as Record<string, string>,
};

/* AI result with no AI-exclusive synonyms: total = local count only */
const MOCK_AI_RESULT_SINGLE = {
  enrichedSuggestions: {
    perfect: [{ word: "moon", syllableMatch: 3, thematicFit: 2, emotionalTone: 2 }],
    slant: [],
    multisyllabic: [],
    internal: [],
  },
  sampleLines: { moon: "Under the silver moon" },
};

/* AI result with 2 rhyming synonyms: local(1) + synonyms(2) = 3 total */
const MOCK_AI_RESULT_MULTI = {
  enrichedSuggestions: {
    perfect: [{ word: "moon", syllableMatch: 3, thematicFit: 2, emotionalTone: 2 }],
    slant: [],
    multisyllabic: [],
    internal: [],
    rhymingSynonyms: [
      { word: "tune", syllableMatch: 2, thematicFit: 2, emotionalTone: 2 },
      { word: "june", syllableMatch: 2, thematicFit: 1, emotionalTone: 2 },
    ],
  },
  sampleLines: { moon: "Under the silver moon" },
};

function makeRhymeSmithFetch(data: unknown = MOCK_AI_RESULT_SINGLE) {
  return vi.fn().mockResolvedValue({
    ok: true,
    headers: { get: () => null },
    json: () => Promise.resolve(data),
  });
}

/**
 * Select a word in the lyrics textarea and fire a double-click event.
 * This triggers handleDoubleClick which fires AI enrichment.
 */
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

describe("RhymeSmith — aria-live region", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    mockGetToolkit.mockReturnValue(makeLocalResult());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders an aria-live=polite, aria-atomic=true sr-only region", () => {
    vi.stubGlobal("fetch", vi.fn());
    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveClass("sr-only");
  });

  it("announces '1 rhyme ready' when exactly 1 suggestion is present", async () => {
    const fetchMock = makeRhymeSmithFetch(MOCK_AI_RESULT_SINGLE);
    vi.stubGlobal("fetch", fetchMock);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");

    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("1 rhyme ready");
  });

  it("announces 'N rhymes ready' (plural) when multiple suggestions are present", async () => {
    /* local(1) + rhymingSynonyms(2) = 3 */
    const fetchMock = makeRhymeSmithFetch(MOCK_AI_RESULT_MULTI);
    vi.stubGlobal("fetch", fetchMock);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");

    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("3 rhymes ready");
  });

  it("announces 'Showing rhyme suggestions for <word>' immediately on double-click", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () => Promise.resolve(MOCK_AI_RESULT_SINGLE),
      }),
    );

    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");

    selectWordAndDoubleClick("moon", "moon is bright tonight");

    expect(region.textContent).toBe("Showing rhyme suggestions for moon");
  });

  it("announces 'No rhymes found' immediately when all buckets and synonyms are empty", async () => {
    // Local result has no rhymes; AI returns all-empty buckets — total = 0.
    mockGetToolkit.mockReturnValue(makeLocalResult({ perfect: [] }));
    const fetchMock = makeRhymeSmithFetch(MOCK_AI_RESULT_EMPTY);
    vi.stubGlobal("fetch", fetchMock);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");

    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    // announceImmediate bypasses the debounce — no timer advance needed.
    expect(region.textContent).toBe("No rhymes found");
  });

  it("count announcement does not appear before the 500 ms debounce window closes", async () => {
    const fetchMock = makeRhymeSmithFetch(MOCK_AI_RESULT_SINGLE);
    vi.stubGlobal("fetch", fetchMock);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");

    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    await vi.advanceTimersByTimeAsync(300);

    expect(region.textContent).toBe("Showing rhyme suggestions for moon");
    expect(region.textContent).not.toContain("rhyme ready");
  });
});

/* ------------------------------------------------------------------ */
/* Quota-exceeded nudge (task #819)                                     */
/* ------------------------------------------------------------------ */

const QUOTA_402_BODY = {
  code: "quota_exceeded",
  message: "Monthly rhymesmith limit of 8 reached",
  feature: "rhymesmith",
  limit: 8,
  used: 8,
};

describe("RhymeSmith — quota-exceeded nudge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    mockGetToolkit.mockReturnValue(makeLocalResult());
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 402,
        headers: { get: () => null },
        json: () => Promise.resolve(QUOTA_402_BODY),
      }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the quota nudge banner when /api/rhymes returns 402", async () => {
    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("moon", "moon is bright tonight");

    const nudge = await screen.findByTestId("rhymesmith-quota-nudge");
    expect(nudge).toBeInTheDocument();
  });

  it("nudge includes the limit count from the 402 body", async () => {
    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("moon", "moon is bright tonight");

    const nudge = await screen.findByTestId("rhymesmith-quota-nudge");
    expect(nudge).toHaveTextContent("8");
  });

  it("nudge contains a /pricing link", async () => {
    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await screen.findByTestId("rhymesmith-quota-nudge");
    const link = screen.getByRole("link", { name: /pricing/i });
    expect(link).toHaveAttribute("href", "/pricing");
  });

  it("dismissing the quota nudge hides it", async () => {
    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await screen.findByTestId("rhymesmith-quota-nudge");
    fireEvent.click(screen.getByRole("button", { name: /dismiss quota limit notice/i }));

    expect(screen.queryByTestId("rhymesmith-quota-nudge")).not.toBeInTheDocument();
  });
});
