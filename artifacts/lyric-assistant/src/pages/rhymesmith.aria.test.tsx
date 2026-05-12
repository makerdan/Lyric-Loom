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
  Link: ({ children }: { children: React.ReactNode }) => <>{children}</>,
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

/* Import after mocks */
import RhymeSmithPage from "./rhymesmith";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const MOCK_AI_RESULT = {
  enrichedSuggestions: {
    perfect: [{ word: "moon", syllableMatch: 3, thematicFit: 2, emotionalTone: 2 }],
    slant: [],
    multisyllabic: [],
    internal: [],
  },
  sampleLines: { moon: "Under the silver moon" },
};

function makeRhymeSmithFetch(data = MOCK_AI_RESULT) {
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

  it("announces 'Rhyme suggestions ready' after AI enrichment completes", async () => {
    const fetchMock = makeRhymeSmithFetch();
    vi.stubGlobal("fetch", fetchMock);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");

    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/rhymesmith",
        expect.objectContaining({ method: "POST" }),
      );
    });

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("Rhyme suggestions ready");
  });

  it("announces 'Showing rhyme suggestions for <word>' immediately on double-click", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () => Promise.resolve(MOCK_AI_RESULT),
      }),
    );

    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");

    selectWordAndDoubleClick("moon", "moon is bright tonight");

    expect(region.textContent).toBe("Showing rhyme suggestions for moon");
  });

  it("'Rhyme suggestions ready' does not appear before the 500 ms debounce window closes", async () => {
    const fetchMock = makeRhymeSmithFetch();
    vi.stubGlobal("fetch", fetchMock);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<RhymeSmithPage />);

    const region = screen.getByTestId("rhymesmith-live-region");

    selectWordAndDoubleClick("moon", "moon is bright tonight");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/rhymesmith",
        expect.objectContaining({ method: "POST" }),
      );
    });

    await vi.advanceTimersByTimeAsync(300);

    expect(region.textContent).toBe("Showing rhyme suggestions for moon");
    expect(region.textContent).not.toBe("Rhyme suggestions ready");
  });
});
