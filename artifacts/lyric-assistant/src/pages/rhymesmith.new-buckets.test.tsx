/**
 * Task #972 — Smoke tests confirming that words from the nine new phoneme
 * bucket keys (EYL, EYS, EYV, AARM, AHNG, AHNGK, EHLT, AOL, OWD) are
 * actually rendered in the RhymeSmith suggestion panel.
 *
 * These are component-level rendering tests: the rhyme engine is mocked so
 * the toolkit returns predetermined words from each bucket, then we assert
 * those words appear on screen in the correct tab.
 *
 * Coverage:
 *   EYL  → "tale"   (perfect rhymes tab)
 *   AARM → "charm"  (perfect rhymes tab)
 *   AHNG → "lung"   (perfect rhymes tab)
 *   AHNGK→ "trunk"  (perfect rhymes tab)
 *   AOL  → "call"   (perfect rhymes tab)
 *   EYS  → "grace"  (assonance tab)
 *   EYV  → "cave"   (assonance tab)
 *   EHLT → "melt"   (assonance tab)
 *   OWD  → "code"   (assonance tab)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Module mocks — must mirror rhymesmith.aria.test.tsx exactly so that */
/* the same component can be rendered in this environment.             */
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

/* Mock the rhyme engine so that the fallback toolkit returns deterministic
   results.  vi.hoisted ensures the ref is available inside the factory. */
const { mockGetToolkit } = vi.hoisted(() => ({ mockGetToolkit: vi.fn() }));
vi.mock("@/lib/rhyme-engine", () => ({
  RhymeSmithToolkit: vi.fn().mockImplementation(() => ({
    getToolkit: mockGetToolkit,
  })),
  inferGenres: vi.fn().mockReturnValue([]),
}));

/* ------------------------------------------------------------------ */
/* Component import — after all mocks                                   */
/* ------------------------------------------------------------------ */

import RhymeSmithPage from "./rhymesmith";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function makeSuggestion(word: string, syllables = 1) {
  return {
    word,
    syllables,
    suitability: { syllableMatch: 2, thematicFit: 2, emotionalTone: 2, total: 6 },
  };
}

/**
 * Mock toolkit result containing exactly one word from each of the nine
 * new phoneme bucket keys.  Five go into the perfect bucket (rendered in
 * the default tab) and four into the assonance bucket.
 */
function makeNewBucketResult() {
  return {
    targetWord: "bail",
    targetSyllables: 1,
    perfect: [
      makeSuggestion("tale"), // EYL
      makeSuggestion("charm"), // AARM
      makeSuggestion("lung"), // AHNG
      makeSuggestion("trunk"), // AHNGK
      makeSuggestion("call"), // AOL
    ],
    slant: [],
    multisyllabic: [],
    internal: [],
    assonance: [
      makeSuggestion("grace"), // EYS
      makeSuggestion("cave"), // EYV
      makeSuggestion("melt"), // EHLT
      makeSuggestion("code"), // OWD
    ],
    consonance: [],
    homophones: [],
    rhymingSynonyms: [],
    plainSynonyms: [],
  };
}

/** Minimal AI response — no AI-exclusive suggestions. */
const EMPTY_AI_RESPONSE = {
  enrichedSuggestions: { perfect: [], slant: [], multisyllabic: [], internal: [] },
  sampleLines: {},
};

/**
 * Type a word into the lyrics textarea and fire a double-click.
 * This follows the same pattern used in rhymesmith.aria.test.tsx.
 */
function selectWordAndDoubleClick(word: string, lyrics: string) {
  const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.change(textarea, { target: { value: lyrics } });
  const start = lyrics.indexOf(word);
  textarea.selectionStart = start;
  textarea.selectionEnd = start + word.length;
  fireEvent.doubleClick(textarea);
}

/* ------------------------------------------------------------------ */
/* Tests                                                                */
/* ------------------------------------------------------------------ */

describe("RhymeSmith — new phoneme bucket rendering (Task #972)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    mockGetToolkit.mockReturnValue(makeNewBucketResult());
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () => Promise.resolve(EMPTY_AI_RESPONSE),
      }),
    );
  });

  it("renders one word from each of EYL, AARM, AHNG, AHNGK and AOL in the Perfect rhymes tab", async () => {
    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("bail", "bail me out tonight");

    // Wait for the suggestion panel to populate — "tale" is the EYL sentinel
    await screen.findByText("tale");

    expect(screen.getByText("tale")).toBeInTheDocument(); // EYL
    expect(screen.getByText("charm")).toBeInTheDocument(); // AARM
    expect(screen.getByText("lung")).toBeInTheDocument(); // AHNG
    expect(screen.getByText("trunk")).toBeInTheDocument(); // AHNGK
    expect(screen.getByText("call")).toBeInTheDocument(); // AOL
  });

  it("renders one word from each of EYS, EYV, EHLT and OWD in the Assonance tab", async () => {
    const user = userEvent.setup();
    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("bail", "bail me out tonight");

    // The assonance tab trigger is only mounted when assonance.length > 0,
    // so waiting for it confirms that localResult has been set with the mock result.
    const assonanceTab = await screen.findByRole("tab", { name: /assonance/i });

    // userEvent.click fires the full pointer-event chain that Radix UI Tabs
    // needs to actually switch the active panel and mount the new content.
    await user.click(assonanceTab);

    // After the tab mounts its content, each bucket sentinel should be visible.
    expect(await screen.findByText("grace")).toBeInTheDocument(); // EYS
    expect(screen.getByText("cave")).toBeInTheDocument(); // EYV
    expect(screen.getByText("melt")).toBeInTheDocument(); // EHLT
    expect(screen.getByText("code")).toBeInTheDocument(); // OWD
  });
});
