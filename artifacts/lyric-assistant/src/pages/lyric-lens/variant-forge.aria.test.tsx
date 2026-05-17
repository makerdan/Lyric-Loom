import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { VariantCard } from "@workspace/api-client-react";

/* ------------------------------------------------------------------ */
/* Mutable state shared between mock and tests                          */
/* ------------------------------------------------------------------ */

/**
 * Tests set this before rendering; the mock's onSuccess handler reads
 * from it so the returned variants can be varied per-test without
 * nesting vi.mock() calls (which get hoisted and break other tests).
 */
let mockVariantsToReturn: VariantCard[] = [];

/**
 * The onSuccess callback captured from useGenerateVariants. Tests call
 * this directly to simulate a successful generation without going through
 * the real mutation lifecycle.
 */
let _capturedOnSuccess:
  | ((data: { variants: VariantCard[]; partialFailure?: boolean }) => void)
  | null = null;

/** The onError callback captured from useGenerateVariants for quota-error tests. */
let _capturedOnError: ((err: unknown) => void) | null = null;

/** Set to true before rendering to simulate a partial-failure response. */
let mockPartialFailureToReturn = false;

const mockMutate = vi.fn();

/* ------------------------------------------------------------------ */
/* Module mocks                                                         */
/* ------------------------------------------------------------------ */

vi.mock("wouter", () => ({
  useLocation: () => ["/lyric-lens/variant-forge", vi.fn()],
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

vi.mock("@/components/ai-parse-failed-banner", () => ({
  AiParseFailedBanner: () => null,
}));

vi.mock("@workspace/api-client-react", () => ({
  useGenerateVariants: ({
    mutation,
  }: {
    mutation: {
      onSuccess: (data: { variants: VariantCard[]; partialFailure?: boolean }) => void;
      onError: (err: unknown) => void;
    };
  }) => {
    _capturedOnSuccess = mutation.onSuccess;
    _capturedOnError = mutation.onError;
    mockMutate.mockImplementation(() => {
      mutation.onSuccess({
        variants: mockVariantsToReturn,
        partialFailure: mockPartialFailureToReturn,
      });
    });
    return { mutate: mockMutate, isPending: false, error: null, reset: vi.fn() };
  },
  useSaveSong: () => ({ mutate: vi.fn() }),
  useCreateBranch: () => ({ mutate: vi.fn() }),
  getListSongsQueryKey: () => ["songs"],
  getListBranchesQueryKey: (id: number) => ["branches", id],
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

/* ------------------------------------------------------------------ */
/* Test data                                                            */
/* ------------------------------------------------------------------ */

const THREE_VARIANTS: VariantCard[] = [
  {
    flavorId: "metaphorical",
    flavorName: "More Metaphorical",
    lines: ["Under the silver moon"],
    metrics: { syllableConsistency: 80, rhymeStrength: 75, thematicAlignment: 90 },
  },
  {
    flavorId: "catchier",
    flavorName: "Catchier Hook",
    lines: ["Hook it to the sky"],
    metrics: { syllableConsistency: 85, rhymeStrength: 90, thematicAlignment: 80 },
  },
  {
    flavorId: "darker",
    flavorName: "Darker",
    lines: ["Through the broken dark"],
    metrics: { syllableConsistency: 78, rhymeStrength: 70, thematicAlignment: 85 },
  },
];

const ONE_VARIANT: VariantCard[] = [THREE_VARIANTS[0]!];

/* Import after mocks */
import { VariantForgePage } from "./variant-forge";

/* ------------------------------------------------------------------ */
/* Tests                                                                */
/* ------------------------------------------------------------------ */

describe("Variant Forge — aria-live region", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    _capturedOnSuccess = null;
    mockVariantsToReturn = THREE_VARIANTS;
    mockPartialFailureToReturn = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders an aria-live=polite, aria-atomic=true sr-only region", () => {
    render(<VariantForgePage />);

    const region = screen.getByTestId("variant-forge-live-region");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveClass("sr-only");
  });

  it("announces the variant count after generation completes (plural)", async () => {
    mockVariantsToReturn = THREE_VARIANTS;
    vi.useFakeTimers();

    render(<VariantForgePage />);

    const region = screen.getByTestId("variant-forge-live-region");
    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);

    fireEvent.change(textarea, { target: { value: "Some lyrics here" } });
    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("3 variants ready");
  });

  it("uses the singular form when exactly 1 variant is returned", async () => {
    mockVariantsToReturn = ONE_VARIANT;
    vi.useFakeTimers();

    render(<VariantForgePage />);

    const region = screen.getByTestId("variant-forge-live-region");
    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);

    fireEvent.change(textarea, { target: { value: "Some lyrics here" } });
    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("1 variant ready");
  });

  it("does not announce before the 500 ms debounce window closes", async () => {
    mockVariantsToReturn = THREE_VARIANTS;
    vi.useFakeTimers();

    render(<VariantForgePage />);

    const region = screen.getByTestId("variant-forge-live-region");
    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);

    fireEvent.change(textarea, { target: { value: "Some lyrics here" } });
    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    await vi.advanceTimersByTimeAsync(300);

    expect(region.textContent).toBe("");
  });
});

describe("Variant Forge — partialFailure handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    mockVariantsToReturn = THREE_VARIANTS;
    mockPartialFailureToReturn = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the partial-failure notice when partialFailure is true", () => {
    mockPartialFailureToReturn = true;

    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: "Some lyrics here" } });
    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    expect(screen.getByTestId("partial-failure-notice")).toBeInTheDocument();
    expect(screen.getByTestId("partial-failure-notice")).toHaveTextContent(/originals were kept/i);
  });

  it("does not show the partial-failure notice when partialFailure is false", () => {
    mockPartialFailureToReturn = false;

    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: "Some lyrics here" } });
    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    expect(screen.queryByTestId("partial-failure-notice")).not.toBeInTheDocument();
  });

  it("shows 'Originals kept' badge on individual failed variant cards", () => {
    mockPartialFailureToReturn = true;
    mockVariantsToReturn = [
      {
        flavorId: "metaphorical",
        flavorName: "More Metaphorical",
        lines: ["Under the silver moon"],
        metrics: { syllableConsistency: 80, rhymeStrength: 75, thematicAlignment: 90 },
        failed: true,
      },
      {
        flavorId: "catchier",
        flavorName: "Catchier Hook",
        lines: ["Hook it to the sky"],
        metrics: { syllableConsistency: 85, rhymeStrength: 90, thematicAlignment: 80 },
      },
    ];

    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: "Some lyrics here" } });
    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    // The failed flavor shows "Originals kept" badge
    expect(screen.getByTestId("flavor-failed-metaphorical")).toBeInTheDocument();
    expect(screen.getByTestId("flavor-failed-metaphorical")).toHaveTextContent(/originals kept/i);

    // The successful flavor does not show the badge
    expect(screen.queryByTestId("flavor-failed-catchier")).not.toBeInTheDocument();
  });

  it("does not show 'Originals kept' badges when no variants failed", () => {
    mockPartialFailureToReturn = false;
    mockVariantsToReturn = THREE_VARIANTS;

    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: "Some lyrics here" } });
    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    expect(screen.queryByText(/originals kept/i)).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Quota-exceeded nudge (task #819)                                     */
/* ------------------------------------------------------------------ */

const QUOTA_402_BODY = {
  code: "quota_exceeded" as const,
  message: "Monthly variant_forge limit of 3 reached",
  feature: "variant_forge",
  limit: 3,
  used: 3,
};

describe("Variant Forge — quota-exceeded nudge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    _capturedOnError = null;
    mockVariantsToReturn = THREE_VARIANTS;
    mockPartialFailureToReturn = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the quota nudge when onError receives a quota_exceeded error", () => {
    render(<VariantForgePage />);

    expect(_capturedOnError).not.toBeNull();
    act(() => {
      _capturedOnError!({ code: "quota_exceeded" as const, detail: QUOTA_402_BODY });
    });

    expect(screen.getByTestId("variant-forge-quota-nudge")).toBeInTheDocument();
  });

  it("quota nudge includes the limit count from the error detail", () => {
    render(<VariantForgePage />);

    act(() => {
      _capturedOnError!({ code: "quota_exceeded" as const, detail: QUOTA_402_BODY });
    });

    expect(screen.getByTestId("variant-forge-quota-nudge")).toHaveTextContent("3");
  });

  it("quota nudge contains a /pricing link", () => {
    render(<VariantForgePage />);

    act(() => {
      _capturedOnError!({ code: "quota_exceeded" as const, detail: QUOTA_402_BODY });
    });

    const link = screen.getByRole("link", { name: /pricing/i });
    expect(link).toHaveAttribute("href", "/pricing");
  });

  it("dismissing the quota nudge hides it", () => {
    render(<VariantForgePage />);

    act(() => {
      _capturedOnError!({ code: "quota_exceeded" as const, detail: QUOTA_402_BODY });
    });
    expect(screen.getByTestId("variant-forge-quota-nudge")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /dismiss quota limit notice/i }));
    expect(screen.queryByTestId("variant-forge-quota-nudge")).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Scheme lock (task #925)                                              */
/* ------------------------------------------------------------------ */

const RHYMING_INPUT = "I feel the pain\nfalling in the rain";

const SCHEME_PASSING_VARIANTS: VariantCard[] = [
  {
    flavorId: "metaphorical",
    flavorName: "More Metaphorical",
    lines: ["I feel the grief", "searching for relief"],
    metrics: { syllableConsistency: 80, rhymeStrength: 75, thematicAlignment: 90 },
  },
];

const SCHEME_FAILING_VARIANTS: VariantCard[] = [
  {
    flavorId: "darker",
    flavorName: "Darker",
    lines: ["I feel the light", "walking through the forest"],
    metrics: { syllableConsistency: 78, rhymeStrength: 40, thematicAlignment: 85 },
  },
];

const MIXED_SCHEME_VARIANTS: VariantCard[] = [
  ...SCHEME_FAILING_VARIANTS,
  ...SCHEME_PASSING_VARIANTS,
];

describe("Variant Forge — scheme lock (task #925)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    mockVariantsToReturn = THREE_VARIANTS;
    mockPartialFailureToReturn = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the scheme lock toggle when input has detectable rhymes", () => {
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    expect(screen.getByTestId("scheme-lock-toggle")).toBeInTheDocument();
  });

  it("does not show the scheme lock toggle for free-verse input (no rhymes)", () => {
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, {
      target: { value: "I walk alone\nsearching for meaning\nunder the sky\nlost in time" },
    });

    expect(screen.queryByTestId("scheme-lock-toggle")).not.toBeInTheDocument();
  });

  it("shows the detected scheme badge alongside the toggle", () => {
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    expect(screen.getByTestId("detected-scheme-badge")).toBeInTheDocument();
    expect(screen.getByTestId("detected-scheme-badge").textContent).toMatch(/^[A-Z]+$/);
  });

  it("toggle button starts unlocked (aria-pressed=false)", () => {
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    const toggle = screen.getByTestId("scheme-lock-toggle");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  it("clicking the toggle locks the scheme (aria-pressed=true, label changes)", () => {
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    const toggle = screen.getByTestId("scheme-lock-toggle");
    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toHaveTextContent(/scheme locked/i);
  });

  it("clicking the toggle a second time unlocks it again", () => {
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    const toggle = screen.getByTestId("scheme-lock-toggle");
    fireEvent.click(toggle);
    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveTextContent(/lock scheme/i);
  });

  it("when locked, a passing variant does not show 'Breaks locked scheme'", () => {
    mockVariantsToReturn = SCHEME_PASSING_VARIANTS;
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    const toggle = screen.getByTestId("scheme-lock-toggle");
    fireEvent.click(toggle);

    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    expect(screen.queryByTestId("scheme-lock-fail-metaphorical")).not.toBeInTheDocument();
  });

  it("when locked, a failing variant shows 'Breaks locked scheme' badge", () => {
    mockVariantsToReturn = SCHEME_FAILING_VARIANTS;
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    const toggle = screen.getByTestId("scheme-lock-toggle");
    fireEvent.click(toggle);

    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    expect(screen.getByTestId("scheme-lock-fail-darker")).toBeInTheDocument();
    expect(screen.getByTestId("scheme-lock-fail-darker")).toHaveTextContent(
      /breaks locked scheme/i,
    );
  });

  it("when unlocked, failing variants do not show 'Breaks locked scheme'", () => {
    mockVariantsToReturn = SCHEME_FAILING_VARIANTS;
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    expect(screen.queryByTestId("scheme-lock-fail-darker")).not.toBeInTheDocument();
  });

  it("when locked, failing variants are sorted after passing variants", () => {
    mockVariantsToReturn = MIXED_SCHEME_VARIANTS;
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    const toggle = screen.getByTestId("scheme-lock-toggle");
    fireEvent.click(toggle);

    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    const passingCard = screen.getByTestId("variant-card-metaphorical");
    const failingCard = screen.getByTestId("variant-card-darker");
    expect(
      passingCard.compareDocumentPosition(failingCard) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("when unlocked, variant order matches the original API order", () => {
    mockVariantsToReturn = MIXED_SCHEME_VARIANTS;
    render(<VariantForgePage />);

    const textarea = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea, { target: { value: RHYMING_INPUT } });

    fireEvent.click(screen.getByRole("button", { name: /forge variants/i }));

    const darkerCard = screen.getByTestId("variant-card-darker");
    const metaphoricalCard = screen.getByTestId("variant-card-metaphorical");
    expect(
      darkerCard.compareDocumentPosition(metaphoricalCard) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("scheme lock is isolated per section — locking in Verse 1 does not auto-lock Chorus", () => {
    const LENS_LOAD_KEY = "lyric-loom-lens-load";
    const SECTION_KEY = "lyric-loom-variant-forge-section";
    const FORGE_STATE_BASE = "lyric-loom-variant-forge-state";

    sessionStorage.setItem(LENS_LOAD_KEY, JSON.stringify({ id: 42 }));

    // --- Session 1: Verse 1 — lock the scheme ---
    sessionStorage.setItem(SECTION_KEY, "Verse 1");
    const { unmount: unmount1 } = render(<VariantForgePage />);

    const textarea1 = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea1, { target: { value: RHYMING_INPUT } });
    const toggle1 = screen.getByTestId("scheme-lock-toggle");
    fireEvent.click(toggle1);
    expect(toggle1).toHaveAttribute("aria-pressed", "true");

    // The persisted state should be under the Verse 1 scoped key.
    expect(sessionStorage.getItem(`${FORGE_STATE_BASE}-42-Verse_1`)).not.toBeNull();

    unmount1();

    // --- Session 2: Chorus — lock must be off ---
    sessionStorage.setItem(SECTION_KEY, "Chorus");
    render(<VariantForgePage />);

    // Toggle is hidden until rhyming input is entered — type first, then query.
    const textarea2 = screen.getByPlaceholderText(/paste your lyrics here/i);
    fireEvent.change(textarea2, { target: { value: RHYMING_INPUT } });

    const toggle2 = screen.getByTestId("scheme-lock-toggle");
    expect(toggle2).toHaveAttribute("aria-pressed", "false");
    expect(toggle2).toHaveTextContent(/lock scheme/i);
  });
});
