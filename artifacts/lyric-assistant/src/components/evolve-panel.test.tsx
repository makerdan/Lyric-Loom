import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { EvolveSuggestion } from "./evolve-panel";

/* ------------------------------------------------------------------ */
/* Module mocks (hoisted before imports)                               */
/* ------------------------------------------------------------------ */

vi.mock("@clerk/react", () => ({
  useAuth: () => ({ getToken: vi.fn().mockResolvedValue("test-token") }),
}));

vi.mock("@/contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({ defaultModel: "gpt-4o-mini" }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isLoading: false, error: null }),
}));

const mockLoadEvolveCache = vi.fn();
const mockSaveEvolveCache = vi.fn();
const mockClearEvolveCache = vi.fn();
const mockHashLyrics = vi.fn((lyrics: string) => `hash-${lyrics.length}`);

vi.mock("@/lib/evolve-cache", () => ({
  hashLyrics: (lyrics: string) => mockHashLyrics(lyrics),
  loadEvolveCache: (hash: string) => mockLoadEvolveCache(hash),
  // Legacy-aware lookup delegates to the same mock so existing tests that
  // configure mockLoadEvolveCache continue to work unchanged.
  loadEvolveCacheWithLegacy: (_lyrics: string, hash: string) => mockLoadEvolveCache(hash),
  saveEvolveCache: (hash: string, suggestions: EvolveSuggestion[]) =>
    mockSaveEvolveCache(hash, suggestions),
  clearEvolveCache: (hash: string) => mockClearEvolveCache(hash),
}));

/* Import component after mocks */
import { EvolvePanel } from "./evolve-panel";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const MOCK_SUGGESTIONS: EvolveSuggestion[] = [
  { type: "Rhyme", title: "Slant rhyme", detail: "Try slant rhyming the third line." },
  { type: "Motif", title: "Water motif", detail: "Repeat the water imagery." },
];

function makeFetch(suggestions: EvolveSuggestion[] = MOCK_SUGGESTIONS) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ suggestions }),
  });
}

const BASE_PROPS = {
  lyrics: "Verse one\nLine two",
  metadata: {},
  onClose: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockLoadEvolveCache.mockReturnValue(null);
});

/* ------------------------------------------------------------------ */
/* Cache hit — fetch must not be called                                */
/* ------------------------------------------------------------------ */

describe("EvolvePanel — cache hit", () => {
  it("renders cached suggestions immediately without calling fetch", async () => {
    mockLoadEvolveCache.mockReturnValue({
      suggestions: MOCK_SUGGESTIONS,
      savedAt: Date.now(),
    });

    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    render(<EvolvePanel {...BASE_PROPS} />);

    expect(screen.getByText("Slant rhyme")).toBeInTheDocument();
    expect(screen.getByText("Water motif")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not call saveEvolveCache when suggestions come from cache", async () => {
    mockLoadEvolveCache.mockReturnValue({
      suggestions: MOCK_SUGGESTIONS,
      savedAt: Date.now(),
    });
    vi.stubGlobal("fetch", vi.fn());

    render(<EvolvePanel {...BASE_PROPS} />);

    await waitFor(() => {
      expect(mockSaveEvolveCache).not.toHaveBeenCalled();
    });
  });

  it("shows the refresh button when suggestions are loaded from cache", () => {
    mockLoadEvolveCache.mockReturnValue({
      suggestions: MOCK_SUGGESTIONS,
      savedAt: Date.now(),
    });
    vi.stubGlobal("fetch", vi.fn());

    render(<EvolvePanel {...BASE_PROPS} />);

    expect(screen.getByRole("button", { name: /refresh/i })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Cache miss — fetch must run and result must be saved               */
/* ------------------------------------------------------------------ */

describe("EvolvePanel — cache miss", () => {
  it("calls fetch when no cache entry exists", async () => {
    mockLoadEvolveCache.mockReturnValue(null);
    const fetchMock = makeFetch();
    vi.stubGlobal("fetch", fetchMock);

    render(<EvolvePanel {...BASE_PROPS} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("calls fetch with POST to /api/evolve", async () => {
    mockLoadEvolveCache.mockReturnValue(null);
    const fetchMock = makeFetch();
    vi.stubGlobal("fetch", fetchMock);

    render(<EvolvePanel {...BASE_PROPS} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/evolve",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("renders suggestions returned by the API after fetch resolves", async () => {
    mockLoadEvolveCache.mockReturnValue(null);
    vi.stubGlobal("fetch", makeFetch());

    render(<EvolvePanel {...BASE_PROPS} />);

    await waitFor(() => {
      expect(screen.getByText("Slant rhyme")).toBeInTheDocument();
    });
    expect(screen.getByText("Water motif")).toBeInTheDocument();
  });

  it("saves the API result to cache after a successful fetch", async () => {
    mockLoadEvolveCache.mockReturnValue(null);
    vi.stubGlobal("fetch", makeFetch());

    render(<EvolvePanel {...BASE_PROPS} />);

    await waitFor(() => {
      expect(mockSaveEvolveCache).toHaveBeenCalledTimes(1);
    });

    expect(mockSaveEvolveCache).toHaveBeenCalledTimes(1);
    expect(mockSaveEvolveCache).toHaveBeenCalledWith(expect.any(String), MOCK_SUGGESTIONS);
  });

  it("shows an error message when the API returns a non-ok response", async () => {
    mockLoadEvolveCache.mockReturnValue(null);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ error: "Server error" }),
      }),
    );

    render(<EvolvePanel {...BASE_PROPS} />);

    await waitFor(() => {
      expect(screen.getByText(/server error/i)).toBeInTheDocument();
    });
  });
});

/* ------------------------------------------------------------------ */
/* Refresh — cache is cleared and a new fetch is triggered            */
/* ------------------------------------------------------------------ */

describe("EvolvePanel — refresh", () => {
  it("calls clearEvolveCache when the refresh button is clicked", async () => {
    mockLoadEvolveCache.mockReturnValue({
      suggestions: MOCK_SUGGESTIONS,
      savedAt: Date.now(),
    });
    const fetchMock = makeFetch();
    vi.stubGlobal("fetch", fetchMock);

    render(<EvolvePanel {...BASE_PROPS} />);

    const refreshBtn = screen.getByRole("button", { name: /refresh/i });
    fireEvent.click(refreshBtn);

    expect(mockClearEvolveCache).toHaveBeenCalledTimes(1);
  });

  it("triggers a new fetch after refresh regardless of cache", async () => {
    mockLoadEvolveCache.mockReturnValue({
      suggestions: MOCK_SUGGESTIONS,
      savedAt: Date.now(),
    });
    const fetchMock = makeFetch();
    vi.stubGlobal("fetch", fetchMock);

    render(<EvolvePanel {...BASE_PROPS} />);

    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("saves the refreshed result to cache", async () => {
    const refreshedSuggestions = [
      { type: "Structure" as const, title: "Bridge gap", detail: "Add a bridge section." },
    ];

    mockLoadEvolveCache.mockReturnValue({
      suggestions: MOCK_SUGGESTIONS,
      savedAt: Date.now(),
    });

    vi.stubGlobal("fetch", makeFetch(refreshedSuggestions));

    render(<EvolvePanel {...BASE_PROPS} />);

    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));

    await waitFor(() => {
      expect(mockSaveEvolveCache).toHaveBeenCalledTimes(1);
      expect(mockSaveEvolveCache).toHaveBeenCalledWith(expect.any(String), refreshedSuggestions);
    });
  });
});

/* ------------------------------------------------------------------ */
/* onClose                                                              */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* aria-live announcements                                              */
/* ------------------------------------------------------------------ */

describe("EvolvePanel — aria-live announcements", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders an aria-live=polite region for screen readers", () => {
    mockLoadEvolveCache.mockReturnValue({
      suggestions: MOCK_SUGGESTIONS,
      savedAt: Date.now(),
    });
    vi.stubGlobal("fetch", vi.fn());

    render(<EvolvePanel {...BASE_PROPS} />);

    const region = screen.getByTestId("evolve-live-region");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
  });

  it("announces the suggestion count after the fetch completes", async () => {
    mockLoadEvolveCache.mockReturnValue(null);
    vi.stubGlobal("fetch", makeFetch());

    render(<EvolvePanel {...BASE_PROPS} />);

    await waitFor(() => {
      expect(mockSaveEvolveCache).toHaveBeenCalled();
    });

    await act(() => vi.advanceTimersByTimeAsync(600));

    const region = screen.getByTestId("evolve-live-region");
    expect(region.textContent).toBe("2 evolve suggestions ready");
  });
});

describe("EvolvePanel — onClose", () => {
  it("calls onClose when the back button is pressed", () => {
    mockLoadEvolveCache.mockReturnValue({
      suggestions: MOCK_SUGGESTIONS,
      savedAt: Date.now(),
    });
    vi.stubGlobal("fetch", vi.fn());

    const onClose = vi.fn();
    render(<EvolvePanel {...BASE_PROPS} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: /back to lyrics/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------ */
/* Quota-exceeded nudge (task #819)                                     */
/* ------------------------------------------------------------------ */

const QUOTA_402_BODY = {
  code: "quota_exceeded",
  message: "Monthly evolve limit of 5 reached",
  feature: "evolve",
  limit: 5,
  used: 5,
};

describe("EvolvePanel — quota-exceeded nudge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadEvolveCache.mockReturnValue(null);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 402,
        json: () => Promise.resolve(QUOTA_402_BODY),
      }),
    );
  });

  it("shows the quota nudge when /api/evolve returns 402", async () => {
    render(<EvolvePanel {...BASE_PROPS} />);

    const nudge = await screen.findByTestId("evolve-quota-nudge");
    expect(nudge).toBeInTheDocument();
  });

  it("nudge includes the limit count", async () => {
    render(<EvolvePanel {...BASE_PROPS} />);

    const nudge = await screen.findByTestId("evolve-quota-nudge");
    expect(nudge).toHaveTextContent("5");
  });

  it("nudge contains a link to /pricing", async () => {
    render(<EvolvePanel {...BASE_PROPS} />);

    await screen.findByTestId("evolve-quota-nudge");
    const link = screen.getByRole("link", { name: /pricing/i });
    expect(link).toHaveAttribute("href", "/pricing");
  });

  it("does not show a generic error message when quota is exceeded", async () => {
    render(<EvolvePanel {...BASE_PROPS} />);

    await screen.findByTestId("evolve-quota-nudge");
    expect(screen.queryByText(/analysis failed/i)).not.toBeInTheDocument();
  });

  it("dismissing the quota nudge hides it", async () => {
    render(<EvolvePanel {...BASE_PROPS} />);

    await screen.findByTestId("evolve-quota-nudge");
    fireEvent.click(screen.getByRole("button", { name: /dismiss quota limit notice/i }));

    expect(screen.queryByTestId("evolve-quota-nudge")).not.toBeInTheDocument();
  });
});
