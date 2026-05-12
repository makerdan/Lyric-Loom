import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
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

/** Set to true before rendering to simulate a partial-failure response. */
let mockPartialFailureToReturn = false;

const mockMutate = vi.fn();

/* ------------------------------------------------------------------ */
/* Module mocks                                                         */
/* ------------------------------------------------------------------ */

vi.mock("wouter", () => ({
  useLocation: () => ["/lyric-lens/variant-forge", vi.fn()],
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
    expect(screen.getByTestId("partial-failure-notice")).toHaveTextContent(
      /originals were kept/i,
    );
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
