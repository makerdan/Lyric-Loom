import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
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
  useListSongs: () => ({ data: { items: [MOCK_SONG] } }),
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

  it("does not announce before the 500 ms debounce window closes", async () => {
    vi.useFakeTimers();

    render(<LyricCoachPage />);

    const region = screen.getByTestId("lyric-coach-live-region");

    await vi.advanceTimersByTimeAsync(300);

    expect(region.textContent).toBe("");
  });
});
