import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Module mocks (hoisted before imports)                               */
/* ------------------------------------------------------------------ */

vi.mock("@clerk/react", () => ({
  useAuth: () => ({ getToken: vi.fn().mockResolvedValue("test-token") }),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/lyric-lens", vi.fn()],
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@workspace/api-client-react", () => ({
  useListSongs: () => ({ data: { items: [] }, isLoading: false }),
  useGetSong: () => ({ data: undefined, isLoading: false }),
  getGetSongQueryKey: (id: number) => ["song", id],
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    defaultModel: "gpt-4o-mini",
    autoSave: false,
    showWordCount: false,
    lineNumbers: false,
    spellcheck: true,
    reduceMotion: false,
    fontSize: "medium",
    theme: "system",
    colorAccent: "blue",
    compactMode: false,
    shortcutOverrides: null,
  }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: () => ({ data: undefined, isLoading: false, error: null }),
}));

const mockLoadCachedAnalysis = vi.fn();
const mockSaveCachedAnalysis = vi.fn();
const mockMakeLyricsHash = vi.fn(() => "test-hash");
const mockFindAnalysisAcrossHashes = vi.fn(() => null);
const mockClearCacheForLyrics = vi.fn(() => 0);

vi.mock("@/lib/deconstructor-cache", () => ({
  makeLyricsHash: () => mockMakeLyricsHash(),
  loadCachedAnalysis: (hash: string, lineId: string) => mockLoadCachedAnalysis(hash, lineId),
  loadCachedAnalysisWithLegacy: (_lyrics: string, hash: string, lineId: string) =>
    mockLoadCachedAnalysis(hash, lineId),
  saveCachedAnalysis: (...args: unknown[]) => mockSaveCachedAnalysis(...args),
  findAnalysisAcrossHashes: (_lineId: string, _hash: string) => mockFindAnalysisAcrossHashes(),
  clearCacheForLyrics: (_hash: string) => mockClearCacheForLyrics(),
}));

vi.mock("@/hooks/use-speech-playback", () => ({
  useSpeechPlayback: () => ({
    state: "idle",
    isSupported: false,
    toggle: vi.fn(),
    stop: vi.fn(),
    activeLineId: null,
    voices: [],
  }),
}));

vi.mock("@/hooks/use-unsaved-changes-guard", () => ({
  useUnsavedChangesGuard: () => undefined,
}));

vi.mock("@/hooks/use-keyboard-shortcuts", () => ({
  useKeyboardShortcuts: () => undefined,
}));

vi.mock("@/hooks/use-edit-history", () => ({
  useEditHistory: (_value: string, setter: (v: string) => void) => ({
    undo: vi.fn(() => false),
    redo: vi.fn(() => false),
    set: setter,
  }),
}));

vi.mock("@/contexts/RateLimitContext", () => ({
  useRateLimit: () => ({
    isLimited: false,
    remaining: null,
    remainingRequests: undefined,
    requestLimit: undefined,
    updateFromHeaders: vi.fn(),
    tripFromError: vi.fn(() => null),
  }),
}));

vi.mock("@/contexts/PaywallContext", () => ({
  triggerPaywall: vi.fn(),
}));

vi.mock("@/components/evolve-panel", () => ({
  EvolvePanel: () => null,
}));

vi.mock("@/components/song-map-graph", () => ({
  SongMapGraph: () => null,
  DEFAULT_TRANSFORM: { x: 0, y: 0, scale: 1 },
}));

vi.mock("@/components/app-error-boundary", () => ({
  AppErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/cohesion-meter", () => ({
  CohesionMeter: () => null,
}));

vi.mock("@/components/connection-map-view", () => ({
  ConnectionMapView: () => null,
}));

vi.mock("@/components/read-aloud-bar", () => ({
  ReadAloudBar: () => null,
}));

vi.mock("@/components/ai-parse-failed-banner", () => ({
  AiParseFailedBanner: () => null,
}));

vi.mock("@/lib/studio-handoff", () => ({
  setStudioLoadPayload: vi.fn(),
  consumeStudioLoadPayload: vi.fn(() => null),
  peekStudioLoadPayload: vi.fn(() => null),
  STUDIO_BRANCH_KEY: "studio-branch-key",
}));

vi.mock("@/hooks/use-rate-limit-countdown", () => ({
  useRateLimitCountdown: () => ({ remaining: null }),
}));

/* Import component after all mocks */
import { LyricLensPage } from "./lyric-lens";

/* ------------------------------------------------------------------ */
/* Test helpers                                                         */
/* ------------------------------------------------------------------ */

const SIMPLE_LYRICS = "[Verse 1]\nLine one here\nLine two there";

function setupLyrics() {
  sessionStorage.setItem("lyric-loom-lens-load", SIMPLE_LYRICS);
}

const MOCK_ENRICHMENT = {
  literalMeaning: "A simple statement",
  metaphorEngine: { deviceType: "Conceptual", explanation: "Direct voice" },
  literaryDevices: ["Imagery"],
  emotionalContribution: { mood: "Neutral", intensity: 5, role: "Builder" },
  cohesion: { score: 60, summary: "Good cohesion" },
};

function makeFetch(data = MOCK_ENRICHMENT) {
  return vi.fn().mockResolvedValue({
    ok: true,
    headers: { get: () => null },
    json: () => Promise.resolve(data),
  });
}

/** Find a lyric line button by its text. Line buttons have role="listitem". */
function getLineItem(name: string | RegExp) {
  return screen.getByRole("listitem", { name });
}

/* ------------------------------------------------------------------ */
/* Tests                                                                */
/* ------------------------------------------------------------------ */

describe("Deconstructor — aria-live region", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadCachedAnalysis.mockReturnValue(null);
    mockFindAnalysisAcrossHashes.mockReturnValue(null);
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders an aria-live=polite, aria-atomic=true sr-only region for the deconstructor", () => {
    setupLyrics();
    vi.stubGlobal("fetch", vi.fn());

    render(<LyricLensPage />);

    const region = screen.getByTestId("deconstructor-live-region");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveClass("sr-only");
  });

  it("fires an announcement when AI analysis completes after clicking a line", async () => {
    setupLyrics();
    vi.stubGlobal("fetch", makeFetch());

    render(<LyricLensPage />);

    const lineBtn = getLineItem(/Analyze: Line one here/i);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(lineBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/deconstructor",
        expect.objectContaining({ method: "POST" }),
      );
    });

    await vi.advanceTimersByTimeAsync(600);

    const region = screen.getByTestId("deconstructor-live-region");
    expect(region.textContent).toBe("Analysis ready");
  });

  it("fires an announcement when analysis is loaded from cache", async () => {
    setupLyrics();

    mockLoadCachedAnalysis.mockReturnValue({
      heuristic: null,
      ai: MOCK_ENRICHMENT,
      savedAt: Date.now(),
      quote: "Line one here",
    });

    vi.stubGlobal("fetch", vi.fn());

    render(<LyricLensPage />);

    const lineBtn = getLineItem(/Analyze: Line one here/i);

    vi.useFakeTimers();
    fireEvent.click(lineBtn);

    await vi.advanceTimersByTimeAsync(600);

    const region = screen.getByTestId("deconstructor-live-region");
    expect(region.textContent).toBe("Analysis ready");
  });

  it("does not announce before the 500 ms debounce window closes", async () => {
    setupLyrics();
    vi.stubGlobal("fetch", makeFetch());

    render(<LyricLensPage />);

    const lineBtn = getLineItem(/Analyze: Line one here/i);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(lineBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/deconstructor",
        expect.objectContaining({ method: "POST" }),
      );
    });

    await vi.advanceTimersByTimeAsync(300);

    const region = screen.getByTestId("deconstructor-live-region");
    expect(region.textContent).toBe("");
  });
});
