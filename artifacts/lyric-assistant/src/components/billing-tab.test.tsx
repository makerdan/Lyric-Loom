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
  useUser: () => ({ user: { id: "user-test-123" } }),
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
const mockDeleteByokKey = vi.fn();
const mockRevalidateStoredByokKey = vi.fn();
const mockSaveByokKey = vi.fn();
vi.mock("@/lib/billing-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/billing-client")>();
  return {
    ...real,
    fetchBillingMe: () => mockFetchBillingMe(),
    deleteByokKey: (...args: unknown[]) => mockDeleteByokKey(...args),
    revalidateStoredByokKey: (...args: unknown[]) => mockRevalidateStoredByokKey(...args),
    saveByokKey: (...args: unknown[]) => mockSaveByokKey(...args),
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
  localStorage.clear();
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
/* Dismissal persistence (localStorage)                                */
/* ------------------------------------------------------------------ */

describe("BillingTab — banner dismissal persistence", () => {
  const DISMISSAL_KEY = "byok-banner-dismissed:user-test-123";
  const brokenData = () => makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] });

  it("banner is hidden on remount when the same provider was previously dismissed", async () => {
    // Pre-seed localStorage as if the user had already dismissed on a prior visit
    localStorage.setItem(DISMISSAL_KEY, JSON.stringify(["openai"]));
    mockFetchBillingMe.mockResolvedValue(brokenData());

    render(<BillingTab />);

    // After data loads the banner should stay hidden
    await waitFor(() => {
      expect(screen.queryByTestId("byok-broken-banner")).not.toBeInTheDocument();
    });
  });

  it("writes the broken provider IDs to localStorage when the user dismisses the banner", async () => {
    mockFetchBillingMe.mockResolvedValue(brokenData());

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /dismiss api key warning/i }));

    expect(screen.queryByTestId("byok-broken-banner")).not.toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(DISMISSAL_KEY) ?? "[]") as string[];
    expect(stored).toContain("openai");
  });

  it("banner re-shows when a new provider becomes broken that was not in the dismissed set", async () => {
    // openai was already dismissed
    localStorage.setItem(DISMISSAL_KEY, JSON.stringify(["openai"]));
    // Now anthropic is also broken
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({
        byok: [
          makeByokEntry("openai", "Invalid API key"),
          makeByokEntry("anthropic", "Rate limit exceeded"),
        ],
      }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });
  });

  it("dismissal for one userId does not suppress the banner for a different userId", async () => {
    // Seed a dismissal for a different user
    localStorage.setItem("byok-banner-dismissed:other-user-456", JSON.stringify(["openai"]));
    mockFetchBillingMe.mockResolvedValue(brokenData());

    render(<BillingTab />);

    // Our user (user-test-123) has never dismissed → banner should appear
    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });
  });
});

/* ------------------------------------------------------------------ */
/* Stale dismissal clearing on delete / re-validation                  */
/* ------------------------------------------------------------------ */

describe("BillingTab — clear stale dismissal on delete or re-validation", () => {
  const DISMISSAL_KEY = "byok-banner-dismissed:user-test-123";

  it("removes the provider from localStorage when a key is deleted", async () => {
    // Pre-seed: openai was previously dismissed
    localStorage.setItem(DISMISSAL_KEY, JSON.stringify(["openai"]));
    mockDeleteByokKey.mockResolvedValue(undefined);
    // After delete, reload returns a clean (no-key) state
    mockFetchBillingMe
      .mockResolvedValueOnce(
        makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }),
      )
      .mockResolvedValue(makeBillingData({ byok: [] }));

    render(<BillingTab />);

    // Wait for the component to load data
    await waitFor(() => expect(mockFetchBillingMe).toHaveBeenCalled());

    // Find and click the Remove button for openai
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /remove openai key/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /remove openai key/i }));

    await waitFor(() => expect(mockDeleteByokKey).toHaveBeenCalled());

    const stored = JSON.parse(localStorage.getItem(DISMISSAL_KEY) ?? "[]") as string[];
    expect(stored).not.toContain("openai");
  });

  it("banner re-shows after delete + new broken key for the same provider", async () => {
    // Pre-seed: openai was previously dismissed
    localStorage.setItem(DISMISSAL_KEY, JSON.stringify(["openai"]));
    mockDeleteByokKey.mockResolvedValue(undefined);
    // After delete reload: broken key came back (simulate re-add)
    mockFetchBillingMe
      .mockResolvedValueOnce(
        makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }),
      )
      .mockResolvedValue(makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }));

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /remove openai key/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /remove openai key/i }));

    await waitFor(() => expect(mockDeleteByokKey).toHaveBeenCalled());

    // Dismissal was cleared → banner should re-appear for the broken key
    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });
  });

  it("removes the provider from localStorage when re-validation succeeds", async () => {
    // Pre-seed: openai was previously dismissed
    localStorage.setItem(DISMISSAL_KEY, JSON.stringify(["openai"]));
    mockRevalidateStoredByokKey.mockResolvedValue({ valid: true });
    // After re-test reload returns a clean state
    mockFetchBillingMe
      .mockResolvedValueOnce(
        makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }),
      )
      .mockResolvedValue(makeBillingData({ byok: [makeByokEntry("openai", null)] }));

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /re-test openai key/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /re-test openai key/i }));

    await waitFor(() => expect(mockRevalidateStoredByokKey).toHaveBeenCalled());

    const stored = JSON.parse(localStorage.getItem(DISMISSAL_KEY) ?? "[]") as string[];
    expect(stored).not.toContain("openai");
  });

  it("banner re-shows after successful re-validation + same provider becomes broken again", async () => {
    // Pre-seed: openai was previously dismissed
    localStorage.setItem(DISMISSAL_KEY, JSON.stringify(["openai"]));
    mockRevalidateStoredByokKey.mockResolvedValue({ valid: true });
    // After re-test: first reload shows the key healthy, then a second fetch
    // simulates the key breaking again (e.g. rotated credential)
    mockFetchBillingMe
      .mockResolvedValueOnce(
        makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }),
      )
      .mockResolvedValueOnce(makeBillingData({ byok: [makeByokEntry("openai", null)] }))
      .mockResolvedValue(makeBillingData({ byok: [makeByokEntry("openai", "Unauthorized")] }));

    const { rerender } = render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /re-test openai key/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /re-test openai key/i }));

    await waitFor(() => expect(mockRevalidateStoredByokKey).toHaveBeenCalled());

    // Dismissal was cleared → simulate the provider breaking again by remounting
    rerender(<BillingTab key="broken-again" />);

    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });
  });

  it("does NOT remove the provider from localStorage when re-validation fails", async () => {
    // Pre-seed: openai was previously dismissed
    localStorage.setItem(DISMISSAL_KEY, JSON.stringify(["openai"]));
    mockRevalidateStoredByokKey.mockResolvedValue({ valid: false, error: "Unauthorized" });
    mockFetchBillingMe.mockResolvedValue(
      makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }),
    );

    render(<BillingTab />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /re-test openai key/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /re-test openai key/i }));

    await waitFor(() => expect(mockRevalidateStoredByokKey).toHaveBeenCalled());

    // Key is still broken — dismissal must remain so banner stays hidden
    const stored = JSON.parse(localStorage.getItem(DISMISSAL_KEY) ?? "[]") as string[];
    expect(stored).toContain("openai");
  });

  it("banner re-shows when a newly saved key arrives broken and the provider was previously dismissed", async () => {
    // Pre-seed: openai was previously dismissed (user had dismissed the banner before)
    localStorage.setItem(DISMISSAL_KEY, JSON.stringify(["openai"]));
    mockSaveByokKey.mockResolvedValue(undefined);
    // Initial fetch: no key saved yet for openai → input form is shown
    mockFetchBillingMe
      .mockResolvedValueOnce(makeBillingData({ byok: [] }))
      // After save: the new key is stored but has a validationError (wrong key pasted)
      .mockResolvedValue(makeBillingData({ byok: [makeByokEntry("openai", "Invalid API key")] }));

    render(<BillingTab />);

    // Wait for data to load — input form for OpenAI should be visible
    await waitFor(() => {
      expect(screen.getByLabelText("OpenAI API key")).toBeInTheDocument();
    });

    // Type a key into the OpenAI input
    fireEvent.change(screen.getByLabelText("OpenAI API key"), {
      target: { value: "sk-validlooking12345" },
    });

    // Click the first Save button (OpenAI is listed first in BYOK_PROVIDER_INFO)
    const saveButtons = screen.getAllByRole("button", { name: /^save$/i });
    fireEvent.click(saveButtons[0]);

    await waitFor(() => expect(mockSaveByokKey).toHaveBeenCalled());

    // removeDismissedProvider was called during save → stale dismissal cleared
    // Reload returned a broken key → banner must now re-appear
    await waitFor(() => {
      expect(screen.getByTestId("byok-broken-banner")).toBeInTheDocument();
    });

    // Confirm the provider was removed from localStorage
    const stored = JSON.parse(localStorage.getItem(DISMISSAL_KEY) ?? "[]") as string[];
    expect(stored).not.toContain("openai");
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
