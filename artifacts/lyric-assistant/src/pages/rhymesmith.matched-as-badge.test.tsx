/**
 * Task #1004 — Pronunciation badge on compound / multi-word rhyme suggestions.
 *
 * Verifies that the amber italic /word/ badge shown by SuggestionCard for
 * alternate-pronunciation matches is rendered for:
 *
 *   1. Multisyllabic ("multi") suggestions — local-engine compound path.
 *   2. RhymingSynonyms — AI compound path, when matchedAs is present in the
 *      AI response item.
 *   3. PlainSynonyms — AI compound path, same guard.
 *
 * It also checks that NO badge appears when matchedAs is absent (the primary-
 * pronunciation case).
 *
 * Existing single-word badge tests (rhymesmith.aria.test.tsx, etc.) are
 * preserved and exercised separately; this file focuses purely on compound
 * suggestion paths.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Module mocks — mirror the pattern in rhymesmith.new-buckets.test.tsx */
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

/* ------------------------------------------------------------------ */
/* Component import — after all mocks                                   */
/* ------------------------------------------------------------------ */

import RhymeSmithPage from "./rhymesmith";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function makeSuggestion(word: string, syllables = 1, matchedAs?: string) {
  return {
    word,
    syllables,
    suitability: { syllableMatch: 2, thematicFit: 2, emotionalTone: 2, total: 6 },
    ...(matchedAs ? { matchedAs } : {}),
  };
}

function makeToolkitResult(overrides?: { multisyllabic?: ReturnType<typeof makeSuggestion>[] }) {
  return {
    targetWord: "write",
    targetSyllables: 1,
    perfect: [makeSuggestion("night")],
    slant: [],
    multisyllabic: overrides?.multisyllabic ?? [],
    internal: [],
    assonance: [],
    consonance: [],
    homophones: [],
    rhymingSynonyms: [],
    plainSynonyms: [],
  };
}

function selectWordAndDoubleClick(word: string, lyrics: string) {
  const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.change(textarea, { target: { value: lyrics } });
  const start = lyrics.indexOf(word);
  textarea.selectionStart = start;
  textarea.selectionEnd = start + word.length;
  fireEvent.doubleClick(textarea);
}

/* ------------------------------------------------------------------ */
/* Tests — 1. multisyllabic (local compound path)                       */
/* ------------------------------------------------------------------ */

describe("RhymeSmith — matchedAs badge on multisyllabic (compound) suggestions (Task #1004)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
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
  });

  it("shows the amber /word/ badge when a multisyllabic suggestion has matchedAs set", async () => {
    mockGetToolkit.mockReturnValue(
      makeToolkitResult({
        multisyllabic: [makeSuggestion("underground", 3, "found")],
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("write", "write it underground");

    // Wait for the local compute to complete — "night" appears in the default
    // Perfect tab once localResult is set by the mock toolkit.
    await screen.findByText("night");

    const multisylTab = screen.getByRole("tab", { name: /multisyl/i });
    await userEvent.click(multisylTab);

    expect(await screen.findByText("underground")).toBeInTheDocument();
    expect(screen.getByText("/found/")).toBeInTheDocument();
  });

  it("does NOT show the badge when the multisyllabic suggestion has no matchedAs", async () => {
    mockGetToolkit.mockReturnValue(
      makeToolkitResult({
        multisyllabic: [makeSuggestion("celebration", 5)],
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("write", "write a celebration");

    // Wait for compute to finish — "night" appears in the Perfect tab.
    await screen.findByText("night");

    const multisylTab = screen.getByRole("tab", { name: /multisyl/i });
    await userEvent.click(multisylTab);

    await screen.findByText("celebration");
    expect(screen.queryByText(/\/.*\//)).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Tests — 2. rhymingSynonyms (AI compound path)                        */
/* ------------------------------------------------------------------ */

describe("RhymeSmith — matchedAs badge on rhymingSynonyms (Task #1004)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    mockGetToolkit.mockReturnValue(makeToolkitResult());
  });

  it("shows the badge on a rhymingSynonym when the AI response includes matchedAs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({
            enrichedSuggestions: {
              perfect: [],
              slant: [],
              multisyllabic: [],
              internal: [],
              rhymingSynonyms: [
                {
                  word: "ignite",
                  syllableMatch: 3,
                  thematicFit: 3,
                  emotionalTone: 3,
                  matchedAs: "lit",
                },
              ],
              plainSynonyms: [],
            },
            sampleLines: {},
          }),
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("write", "write until we ignite");

    const rsynTab = await screen.findByRole("tab", { name: /rhyme\+syn/i });
    await userEvent.click(rsynTab);

    expect(await screen.findByText("ignite")).toBeInTheDocument();
    expect(screen.getByText("/lit/")).toBeInTheDocument();
  });

  it("does NOT show the badge on a rhymingSynonym when matchedAs is absent", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({
            enrichedSuggestions: {
              perfect: [],
              slant: [],
              multisyllabic: [],
              internal: [],
              rhymingSynonyms: [
                { word: "excite", syllableMatch: 3, thematicFit: 3, emotionalTone: 3 },
              ],
              plainSynonyms: [],
            },
            sampleLines: {},
          }),
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("write", "write to excite");

    const rsynTab = await screen.findByRole("tab", { name: /rhyme\+syn/i });
    await userEvent.click(rsynTab);

    await screen.findByText("excite");
    expect(screen.queryByText(/\/.*\//)).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Tests — 3. plainSynonyms (AI compound path)                          */
/* ------------------------------------------------------------------ */

describe("RhymeSmith — matchedAs badge on plainSynonyms (Task #1004)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    mockGetToolkit.mockReturnValue(makeToolkitResult());
  });

  it("shows the badge on a plainSynonym when the AI response includes matchedAs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({
            enrichedSuggestions: {
              perfect: [],
              slant: [],
              multisyllabic: [],
              internal: [],
              rhymingSynonyms: [],
              plainSynonyms: [
                {
                  word: "compose",
                  syllableMatch: 2,
                  thematicFit: 3,
                  emotionalTone: 2,
                  matchedAs: "rose",
                },
              ],
            },
            sampleLines: {},
          }),
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("write", "write and compose");

    const synTab = await screen.findByRole("tab", { name: /^synonyms/i });
    await userEvent.click(synTab);

    expect(await screen.findByText("compose")).toBeInTheDocument();
    expect(screen.getByText("/rose/")).toBeInTheDocument();
  });

  it("does NOT show the badge on a plainSynonym when matchedAs is absent", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({
            enrichedSuggestions: {
              perfect: [],
              slant: [],
              multisyllabic: [],
              internal: [],
              rhymingSynonyms: [],
              plainSynonyms: [
                { word: "create", syllableMatch: 2, thematicFit: 3, emotionalTone: 2 },
              ],
            },
            sampleLines: {},
          }),
      }),
    );

    render(<RhymeSmithPage />);
    selectWordAndDoubleClick("write", "write and create");

    const synTab = await screen.findByRole("tab", { name: /^synonyms/i });
    await userEvent.click(synTab);

    await screen.findByText("create");
    expect(screen.queryByText(/\/.*\//)).not.toBeInTheDocument();
  });
});
