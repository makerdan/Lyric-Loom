import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Global fetch mock                                                    */
/* ------------------------------------------------------------------ */

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const MOCK_TERMS = [
  {
    id: 1,
    keyword: "blues",
    tier: 1,
    elementType: "Genre",
    subElement: null,
    score: 95,
    active: true,
    genreBoosted: false,
  },
  {
    id: 2,
    keyword: "acoustic",
    tier: 2,
    elementType: "Instrumentation",
    subElement: null,
    score: 80,
    active: false,
    genreBoosted: false,
  },
  {
    id: 3,
    keyword: "melancholic",
    tier: 2,
    elementType: "Mood",
    subElement: null,
    score: 75,
    active: false,
    genreBoosted: false,
  },
];

/* ------------------------------------------------------------------ */
/* Module mocks                                                         */
/* ------------------------------------------------------------------ */

const MOCK_SONG = {
  id: 1,
  songTitle: "Delta Rain",
  lyrics: "Rain on the delta",
  keywordStyles: "blues, acoustic",
  styleDescription: "Classic delta blues",
  notes: "",
  excludeStyles: "",
  folderId: null,
  createdAt: "2024-01-01T00:00:00Z",
  updatedAt: "2024-01-01T00:00:00Z",
  userId: "test-user",
};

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

vi.mock("@/hooks/use-persisted-bookmarks", () => ({
  usePersistedBookmarks: () => [[], vi.fn()],
}));

vi.mock("@workspace/api-client-react", () => ({
  useListSongs: () => ({ data: { items: [MOCK_SONG] } }),
  useListRecentSongs: () => ({ data: [MOCK_SONG] }),
  useGetSong: () => ({ data: MOCK_SONG }),
  useUpdateSong: () => ({ mutate: vi.fn() }),
  getGetSongQueryKey: (id: number) => ["song", id],
  getListSongsQueryKey: () => ["songs"],
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
  }),
}));

/* Import after mocks */
import StyleDiscoveryPage from "./style-discovery";

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("Style Discovery — aria-live region", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ terms: MOCK_TERMS }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders an aria-live=polite, aria-atomic=true sr-only region", () => {
    render(<StyleDiscoveryPage />);

    const region = screen.getByTestId("style-discovery-live-region");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveClass("sr-only");
  });

  it("announces the suggestion count after the fetch completes (plural)", async () => {
    vi.useFakeTimers();

    render(<StyleDiscoveryPage />);

    const region = screen.getByTestId("style-discovery-live-region");

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("3 suggestions ready");
  });

  it("uses the singular form when exactly 1 term is returned", async () => {
    vi.useFakeTimers();
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ terms: [MOCK_TERMS[0]] }),
    });

    render(<StyleDiscoveryPage />);

    const region = screen.getByTestId("style-discovery-live-region");

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("1 suggestion ready");
  });

  it("announces 'No suggestions found' immediately when the API returns an empty terms array", async () => {
    vi.useFakeTimers();
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ terms: [] }),
    });

    render(<StyleDiscoveryPage />);

    const region = screen.getByTestId("style-discovery-live-region");

    await vi.advanceTimersByTimeAsync(0);

    expect(region.textContent).toBe("No suggestions found");
  });

  it("does not announce before the 500 ms debounce window closes", async () => {
    vi.useFakeTimers();

    render(<StyleDiscoveryPage />);

    const region = screen.getByTestId("style-discovery-live-region");

    await vi.advanceTimersByTimeAsync(300);

    expect(region.textContent).toBe("");
  });
});

/* ------------------------------------------------------------------ */
/* Quota-exceeded nudge (task #819)                                     */
/* ------------------------------------------------------------------ */

const QUOTA_402_BODY = {
  code: "quota_exceeded",
  message: "Monthly style_discovery limit of 10 reached",
  feature: "style_discovery",
  limit: 10,
  used: 10,
};

describe("Style Discovery — quota-exceeded nudge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    // /suggest returns 402
    mockFetch.mockResolvedValue({
      ok: false,
      status: 402,
      json: () => Promise.resolve(QUOTA_402_BODY),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the quota nudge banner when /suggest returns 402", async () => {
    render(<StyleDiscoveryPage />);

    const nudge = await screen.findByTestId("style-discovery-quota-nudge");
    expect(nudge).toBeInTheDocument();
  });

  it("nudge includes the limit count from the 402 body", async () => {
    render(<StyleDiscoveryPage />);

    const nudge = await screen.findByTestId("style-discovery-quota-nudge");
    expect(nudge).toHaveTextContent("10");
  });

  it("nudge contains a link to /pricing", async () => {
    render(<StyleDiscoveryPage />);

    await screen.findByTestId("style-discovery-quota-nudge");
    const link = screen.getByRole("link", { name: /pricing/i });
    expect(link).toHaveAttribute("href", "/pricing");
  });

  it("does not show a destructive toast when quota is exceeded", async () => {
    const toastMock = vi.fn();
    vi.doMock("@/hooks/use-toast", () => ({
      useToast: () => ({ toast: toastMock }),
    }));

    render(<StyleDiscoveryPage />);

    await screen.findByTestId("style-discovery-quota-nudge");
    expect(toastMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
  });
});
