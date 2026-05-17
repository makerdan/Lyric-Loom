import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Global fetch mock                                                    */
/* ------------------------------------------------------------------ */

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const MOCK_BRACKETS = [
  {
    bracketIndex: 0,
    originalText: "upbeat",
    position: 10,
    suggestions: [
      { id: 1, keyword: "energetic", tier: 2, elementType: "Mood", subElement: null, score: 88 },
    ],
  },
  {
    bracketIndex: 1,
    originalText: "acoustic guitar",
    position: 42,
    suggestions: [
      { id: 2, keyword: "folk", tier: 1, elementType: "Genre", subElement: null, score: 91 },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Module mocks                                                         */
/* ------------------------------------------------------------------ */

const MOCK_SONG = {
  id: 1,
  songTitle: "Rain Song",
  lyrics: "[upbeat] Rain falls on the [acoustic guitar] strings",
  keywordStyles: "folk, acoustic",
  styleDescription: "Gentle folk ballad",
  notes: "",
  excludeStyles: "",
  folderId: null,
  createdAt: "2024-01-01T00:00:00Z",
  updatedAt: "2024-01-01T00:00:00Z",
  userId: "test-user",
};

const MOCK_SONG_B = {
  id: 2,
  songTitle: "Sunshine Song",
  lyrics: "[bright] Sunshine on the [electric guitar] strings",
  keywordStyles: "pop, electric",
  styleDescription: "Upbeat pop track",
  notes: "",
  excludeStyles: "",
  folderId: null,
  createdAt: "2024-01-02T00:00:00Z",
  updatedAt: "2024-01-02T00:00:00Z",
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

vi.mock("@workspace/api-client-react", () => ({
  useListSongs: () => ({ data: { items: [MOCK_SONG, MOCK_SONG_B] } }),
  useListRecentSongs: () => ({ data: [MOCK_SONG] }),
  useGetSong: () => ({ data: MOCK_SONG }),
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
import LyricCoachPage from "./lyric-coach";

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("Lyric Coach — aria-live region", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/analyze")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ brackets: MOCK_BRACKETS }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ templates: [] }),
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders an aria-live=polite, aria-atomic=true sr-only region", () => {
    render(<LyricCoachPage />);

    const region = screen.getByTestId("lyric-coach-live-region");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveClass("sr-only");
  });

  it("announces the bracket count after analysis completes (plural)", async () => {
    vi.useFakeTimers();

    render(<LyricCoachPage />);

    const region = screen.getByTestId("lyric-coach-live-region");

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("2 brackets found");
  });

  it("uses the singular form when exactly 1 bracket is returned", async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/analyze")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ brackets: [MOCK_BRACKETS[0]] }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ templates: [] }),
      });
    });

    render(<LyricCoachPage />);

    const region = screen.getByTestId("lyric-coach-live-region");

    await vi.advanceTimersByTimeAsync(600);

    expect(region.textContent).toBe("1 bracket found");
  });

  it("announces 'No brackets found' immediately when the API returns an empty brackets array", async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/analyze")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ brackets: [] }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ templates: [] }),
      });
    });

    render(<LyricCoachPage />);

    const region = screen.getByTestId("lyric-coach-live-region");

    await vi.advanceTimersByTimeAsync(0);

    expect(region.textContent).toBe("No brackets found");
  });

  it("does not announce before the 500 ms debounce window closes", async () => {
    vi.useFakeTimers();

    render(<LyricCoachPage />);

    const region = screen.getByTestId("lyric-coach-live-region");

    await vi.advanceTimersByTimeAsync(300);

    expect(region.textContent).toBe("");
  });

  it("announces 'Switched — loading new analysis' when the song changes mid-analysis", async () => {
    vi.useFakeTimers();

    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/analyze")) {
        return new Promise(() => {});
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ templates: [] }),
      });
    });

    render(<LyricCoachPage />);

    await vi.advanceTimersByTimeAsync(0);

    const region = screen.getByTestId("lyric-coach-live-region");
    const songSelect = screen.getByRole("combobox");

    fireEvent.change(songSelect, { target: { value: "2" } });

    await vi.advanceTimersByTimeAsync(0);

    expect(region.textContent).toBe("Switched — loading new analysis");
  });
});

/* ------------------------------------------------------------------ */
/* Quota-exceeded nudge                                                 */
/* ------------------------------------------------------------------ */

const QUOTA_402_BODY = {
  code: "quota_exceeded",
  message: "Monthly lyric_coach limit of 5 reached",
  feature: "lyric_coach",
  limit: 5,
  used: 5,
};

describe("Lyric Coach — quota-exceeded nudge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/analyze")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ brackets: MOCK_BRACKETS }),
        });
      }
      if (String(url).includes("/rewrite-bracket")) {
        return Promise.resolve({
          ok: false,
          status: 402,
          json: () => Promise.resolve(QUOTA_402_BODY),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ templates: [] }),
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the inline quota nudge when AI Rewrite returns 402 quota_exceeded", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<LyricCoachPage />);
    await vi.advanceTimersByTimeAsync(600);

    const [firstRewriteBtn] = screen.getAllByRole("button", { name: /AI Rewrite/i });
    await act(async () => {
      fireEvent.click(firstRewriteBtn);
    });

    const nudge = await screen.findByTestId("lyric-coach-quota-nudge");
    expect(nudge).toBeInTheDocument();
  });

  it("quota nudge includes the limit count from the 402 body", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<LyricCoachPage />);
    await vi.advanceTimersByTimeAsync(600);

    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /AI Rewrite/i })[0]);
    });

    const nudge = await screen.findByTestId("lyric-coach-quota-nudge");
    expect(nudge).toHaveTextContent("5 AI rewrites");
  });

  it("quota nudge contains a link to /pricing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<LyricCoachPage />);
    await vi.advanceTimersByTimeAsync(600);

    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /AI Rewrite/i })[0]);
    });

    await screen.findByTestId("lyric-coach-quota-nudge");

    const pricingLink = screen.getByRole("link", { name: /pricing/i });
    expect(pricingLink).toHaveAttribute("href", "/pricing");
  });

  it("AI Rewrite buttons are disabled while the quota nudge is visible", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<LyricCoachPage />);
    await vi.advanceTimersByTimeAsync(600);

    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /AI Rewrite/i })[0]);
    });

    await screen.findByTestId("lyric-coach-quota-nudge");

    for (const btn of screen.getAllByRole("button", { name: /AI Rewrite/i })) {
      expect(btn).toBeDisabled();
    }
  });

  it("dismissing the nudge hides it and re-enables AI Rewrite buttons", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<LyricCoachPage />);
    await vi.advanceTimersByTimeAsync(600);

    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /AI Rewrite/i })[0]);
    });

    await screen.findByTestId("lyric-coach-quota-nudge");

    fireEvent.click(screen.getByRole("button", { name: /dismiss quota limit notice/i }));

    expect(screen.queryByTestId("lyric-coach-quota-nudge")).not.toBeInTheDocument();
    for (const btn of screen.getAllByRole("button", { name: /AI Rewrite/i })) {
      expect(btn).not.toBeDisabled();
    }
  });
});

/* ------------------------------------------------------------------ */
/* Analyze-path 402 quota nudge (task #818)                            */
/* ------------------------------------------------------------------ */

describe("Lyric Coach — quota nudge on analyze-path 402", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    // analyze itself returns 402 — no brackets ever load
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/analyze")) {
        return Promise.resolve({
          ok: false,
          status: 402,
          json: () => Promise.resolve(QUOTA_402_BODY),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ templates: [] }),
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the amber quota nudge when /analyze itself returns 402", async () => {
    render(<LyricCoachPage />);

    const nudge = await screen.findByTestId("lyric-coach-quota-nudge");
    expect(nudge).toBeInTheDocument();
  });

  it("nudge includes the limit count from the analyze 402 body", async () => {
    render(<LyricCoachPage />);

    const nudge = await screen.findByTestId("lyric-coach-quota-nudge");
    expect(nudge).toHaveTextContent("5 AI rewrites");
  });

  it("nudge contains a link to /pricing when analyze returns 402", async () => {
    render(<LyricCoachPage />);

    await screen.findByTestId("lyric-coach-quota-nudge");
    const link = screen.getByRole("link", { name: /pricing/i });
    expect(link).toHaveAttribute("href", "/pricing");
  });

  it("does not show the generic 'No bracket instructions found' message when 402 quota exceeded", async () => {
    render(<LyricCoachPage />);

    await screen.findByTestId("lyric-coach-quota-nudge");
    expect(screen.queryByText(/no bracket instructions found/i)).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Regression: quota nudge clears when user switches songs (task #846) */
/* ------------------------------------------------------------------ */

describe("Lyric Coach — quota nudge clears on song switch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not persist the quota nudge from song A when the user switches to song B (which returns 200)", async () => {
    // Phase 1: all analyze calls return 402 so the nudge reliably appears for
    // song A regardless of how many analyze runs fire during initial mount.
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/analyze")) {
        return Promise.resolve({
          ok: false,
          status: 402,
          json: () => Promise.resolve(QUOTA_402_BODY),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ templates: [] }),
      });
    });

    render(<LyricCoachPage />);

    // Confirm the quota nudge is visible for song A
    await screen.findByTestId("lyric-coach-quota-nudge");

    // Phase 2: future analyze calls (triggered by the song switch) return 200
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/analyze")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ brackets: MOCK_BRACKETS }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ templates: [] }),
      });
    });

    // Switch to song B by changing the song selector
    const songSelect = screen.getByRole("combobox");
    await act(async () => {
      fireEvent.change(songSelect, { target: { value: String(MOCK_SONG_B.id) } });
    });

    // The stale nudge from song A must no longer be visible
    expect(screen.queryByTestId("lyric-coach-quota-nudge")).not.toBeInTheDocument();
  });
});
