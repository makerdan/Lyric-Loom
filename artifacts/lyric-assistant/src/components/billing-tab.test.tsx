import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Module mocks                                                         */
/* ------------------------------------------------------------------ */

const mockToast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock("@clerk/react", () => ({
  useAuth: () => ({ getToken: vi.fn().mockResolvedValue("test-token") }),
}));

vi.mock("@/contexts/RateLimitContext", () => ({
  useRateLimit: () => ({
    remaining: 0,
    isLimited: false,
    limit: undefined,
    remainingRequests: undefined,
    requestLimit: undefined,
    trip: vi.fn(),
    tripFromError: vi.fn().mockReturnValue(null),
    updateFromHeaders: vi.fn(),
  }),
}));

const mockFetchBillingMe = vi.fn();
vi.mock("@/lib/billing-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/billing-client")>();
  return {
    ...real,
    fetchBillingMe: () => mockFetchBillingMe(),
  };
});

/* Import component after mocks */
import { BillingTab } from "./billing-tab";
import type { BillingMe } from "@/lib/billing-client";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function makeBillingData(overrides: Partial<BillingMe> = {}): BillingMe {
  return {
    tier: "creator",
    status: "active",
    cancelAtPeriodEnd: false,
    currentPeriodEnd: null,
    byokDiscount: false,
    hasStripeCustomer: true,
    stripeConfigured: true,
    periodKey: "2026-05",
    usage: {},
    addOns: [],
    byok: [],
    tierConfig: {
      id: "creator",
      name: "Creator",
      tagline: "For serious writers",
      monthlyPriceUsd: 12,
      annualPriceUsd: 100,
      byokDiscountUsd: 3,
      highlights: [],
      quotas: { lyric_generation: 50, cover_art: 10, kb_storage_mb: 100 },
      features: {},
      allowedModels: "all",
      maxKnowledgeDocs: 10,
      maxKnowledgeStorageMb: 100,
      maxSavedSongs: 100,
    },
    ...overrides,
  };
}

function makeByokEntry(
  provider: string,
  validationError: string | null = null,
): BillingMe["byok"][number] {
  return {
    provider,
    keyHint: "sk-…abc",
    validated: validationError === null,
    validationError,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.location.hash = "";
});

/* ------------------------------------------------------------------ */
/* Banner visibility                                                    */
/* ------------------------------------------------------------------ */

describe("BillingTab — BYOK broken-key banner", () => {
  it("does not show the banner when no BYOK keys are saved", async () => {
    mockFetchBillingMe.mockResolvedValue(makeBillingData({ byok: [] }));

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.queryByTestId("byok-broken-banner")).not.toBeInTheDocument();
    });
  });

  it("does not show the banner when all saved keys are valid", async () => {
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({ byok: [makeByokEntry("openai", null)] }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.queryByTestId("byok-broken-banner")).not.toBeInTheDocument();
    });
  });

  it("shows the amber banner when a saved BYOK key has a validationError", async () => {
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });
    expect(screen.getByText(/one of your api keys needs attention/i)).toBeInTheDocument();
  });

  it("shows the banner when at least one of multiple keys is broken", async () => {
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({
        byok: [makeByokEntry("openai", null), makeByokEntry("anthropic", "Rate limit exceeded")],
      }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });
  });

  it("banner has role=alert for screen readers", async () => {
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({ byok: [makeByokEntry("openai", "Unauthorized")] }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      const banner = screen.getByTestId("byok-broken-banner");
      expect(banner).toHaveAttribute("role", "alert");
    });
  });
});

/* ------------------------------------------------------------------ */
/* Manual dismiss                                                       */
/* ------------------------------------------------------------------ */

describe("BillingTab — banner dismiss", () => {
  it("hides the banner when the dismiss button is clicked", async () => {
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /dismiss api key warning/i }));

    expect(screen.queryByTestId("byok-broken-banner")).not.toBeInTheDocument();
  });

  it("dismiss button has an accessible label", async () => {
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /dismiss api key warning/i })).toBeInTheDocument();
    });
  });
});

/* ------------------------------------------------------------------ */
/* Auto-dismiss (data-driven)                                          */
/* ------------------------------------------------------------------ */

describe("BillingTab — banner auto-dismiss on data reload", () => {
  it("hides the banner after data reloads with no broken keys", async () => {
    const brokenData = makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] });
    const fixedData = makeBillingData({ byok: [makeByokEntry("openai", null)] });

    mockFetchBillingMe.mockResolvedValueOnce(brokenData).mockResolvedValueOnce(fixedData);

    const { rerender } = render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });

    rerender(<BillingTab key="reloaded" />);

    await waitFor(() => {
      expect(screen.queryByTestId("byok-broken-banner")).not.toBeInTheDocument();
    });
  });
});

/* ------------------------------------------------------------------ */
/* Lyric Coach usage display                                            */
/* ------------------------------------------------------------------ */

describe("BillingTab — Lyric Coach usage", () => {
  it("shows the Lyric Coach rewrites usage row with a progress bar", async () => {
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({
        usage: { lyric_coach: 3 },
        tierConfig: {
          ...makeBillingData().tierConfig,
          quotas: { lyric_generation: 10, cover_art: 10, kb_storage_mb: 5, lyric_coach: 5 },
        },
      }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByText("Lyric Coach rewrites")).toBeInTheDocument();
    });
    expect(screen.getByText("3 / 5")).toBeInTheDocument();
  });

  it("shows 0 / quota when lyric_coach counter is absent from usage", async () => {
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({
        usage: { lyric_generation: 1, cover_art: 2, kb_storage_mb: 3 },
        tierConfig: {
          ...makeBillingData().tierConfig,
          quotas: { lyric_generation: 10, cover_art: 30, kb_storage_mb: 100, lyric_coach: 5 },
        },
      }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByText("Lyric Coach rewrites")).toBeInTheDocument();
    });
    expect(screen.getByText("0 / 5")).toBeInTheDocument();
  });
});
