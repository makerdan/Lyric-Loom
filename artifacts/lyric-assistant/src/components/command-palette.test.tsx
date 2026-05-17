/**
 * Tests for the CommandPalette global song search bar.
 *
 * Covered behaviours:
 *  1. Typing < 2 chars does NOT trigger a searchSongs call.
 *  2. Rapid keystrokes produce exactly ONE debounced searchSongs call.
 *  3. Stale in-flight responses are discarded when the query changes.
 *  4. Selecting a result calls getSong, writes the studio handoff payload,
 *     fires logSearchClickEvent with the right fields, and navigates to /studio.
 *  5. Empty / error responses render "No results found." without crashing.
 *  6. Closing the dialog before the debounce fires cancels the pending timer so
 *     searchSongs is never called.
 *  7. An in-flight response that resolves after the dialog closes does not
 *     re-populate results in the DOM.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

// cmdk calls scrollIntoView on items when the selection changes; jsdom does
// not implement it, so stub it globally to prevent TypeError noise.
Element.prototype.scrollIntoView = vi.fn();

/* ------------------------------------------------------------------ */
/* Hoisted mocks — must be declared before any static imports that     */
/* transitively pull in the mocked modules.                            */
/* ------------------------------------------------------------------ */

const {
  mockSearchSongs,
  mockGetSong,
  mockLogSearchClickEvent,
  mockSetStudioLoadPayload,
  mockNavigate,
  mockToast,
} = vi.hoisted(() => ({
  mockSearchSongs: vi.fn(),
  mockGetSong: vi.fn(),
  mockLogSearchClickEvent: vi.fn(),
  mockSetStudioLoadPayload: vi.fn(),
  mockNavigate: vi.fn(),
  mockToast: vi.fn(),
}));

vi.mock("@workspace/api-client-react", () => ({
  searchSongs: (...args: unknown[]) => mockSearchSongs(...args),
  getSong: (...args: unknown[]) => mockGetSong(...args),
  logSearchClickEvent: (...args: unknown[]) => mockLogSearchClickEvent(...args),
}));

vi.mock("@/lib/studio-handoff", () => ({
  setStudioLoadPayload: (...args: unknown[]) => mockSetStudioLoadPayload(...args),
}));

vi.mock("@/contexts/NavigationGuardContext", () => ({
  useGuardedNavigate: () => mockNavigate,
}));

vi.mock("@/contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({ shortcutOverrides: null }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

/* Import the component after all mocks are in place. */
import { CommandPalette } from "./command-palette";

/* ------------------------------------------------------------------ */
/* Test helpers                                                         */
/* ------------------------------------------------------------------ */

const DEBOUNCE_MS = 250;

function renderPalette(onClose = vi.fn()) {
  return render(<CommandPalette open={true} onClose={onClose} />);
}

function getSearchInput(): HTMLElement {
  return screen.getByPlaceholderText(/search your songs/i);
}

function typeQuery(value: string) {
  fireEvent.change(getSearchInput(), { target: { value } });
}

/**
 * Advance fake timers by the debounce window and flush the microtask queue
 * so React processes the resulting state updates before we make assertions.
 *
 * Note: We deliberately avoid screen.findByText / waitFor in fake-timer tests
 * because those helpers poll via real setTimeout, which never fires under
 * vi.useFakeTimers(). Instead we flush the promise queue manually here.
 */
async function advanceDebounce() {
  await act(async () => {
    vi.advanceTimersByTime(DEBOUNCE_MS);
    // Flush multiple microtask ticks so the searchSongs promise resolves and
    // React's batched state update is committed.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

/* ------------------------------------------------------------------ */
/* Suite                                                                */
/* ------------------------------------------------------------------ */

describe("CommandPalette — song search bar", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockSearchSongs.mockReset();
    mockGetSong.mockReset();
    mockLogSearchClickEvent.mockReset();
    mockSetStudioLoadPayload.mockReset();
    mockNavigate.mockReset();
    mockToast.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /* ---------------------------------------------------------------- */
  /* 1. Min-char guard                                                  */
  /* ---------------------------------------------------------------- */

  it("does NOT call searchSongs when fewer than 2 chars are typed", async () => {
    renderPalette();

    typeQuery("a");
    await advanceDebounce();

    expect(mockSearchSongs).not.toHaveBeenCalled();
  });

  it("does NOT call searchSongs for an empty query", async () => {
    renderPalette();

    typeQuery("");
    await advanceDebounce();

    expect(mockSearchSongs).not.toHaveBeenCalled();
  });

  /* ---------------------------------------------------------------- */
  /* 2. Debounce — exactly one call after rapid keystrokes             */
  /* ---------------------------------------------------------------- */

  it("calls searchSongs exactly once after rapid keystrokes (debounce collapses them)", async () => {
    mockSearchSongs.mockResolvedValue({
      items: [],
      _telemetry: { searchEventId: "evt-1" },
    });

    renderPalette();

    typeQuery("h");
    typeQuery("he");
    typeQuery("hel");
    typeQuery("hell");
    typeQuery("hello");

    // Nothing fired before the debounce window closes.
    expect(mockSearchSongs).not.toHaveBeenCalled();

    await advanceDebounce();

    expect(mockSearchSongs).toHaveBeenCalledTimes(1);
    expect(mockSearchSongs).toHaveBeenCalledWith({ query: "hello" });
  });

  it("calls searchSongs with the trimmed query (ignores leading/trailing spaces)", async () => {
    mockSearchSongs.mockResolvedValue({
      items: [],
      _telemetry: { searchEventId: "evt-trim" },
    });

    renderPalette();

    typeQuery("  hi  ");
    await advanceDebounce();

    expect(mockSearchSongs).toHaveBeenCalledOnce();
    expect(mockSearchSongs).toHaveBeenCalledWith({ query: "hi" });
  });

  /* ---------------------------------------------------------------- */
  /* 3. Race-safety — stale responses are discarded                    */
  /* ---------------------------------------------------------------- */

  it("discards the stale first response when the query changes mid-flight", async () => {
    let resolveFirst!: (v: unknown) => void;
    const firstInFlight = new Promise((res) => {
      resolveFirst = res;
    });

    mockSearchSongs.mockReturnValueOnce(firstInFlight).mockResolvedValue({
      items: [{ id: 99, songTitle: "Second Result", keywordStyles: "" }],
      _telemetry: { searchEventId: "evt-2" },
    });

    renderPalette();

    // First search in flight — debounce fires, promise hangs.
    typeQuery("he");
    await advanceDebounce();

    // User keeps typing — new debounce starts, increments the seq ref.
    typeQuery("hello");
    await advanceDebounce();

    // Now resolve the first (now stale) promise.
    await act(async () => {
      resolveFirst({
        items: [{ id: 1, songTitle: "Stale Result", keywordStyles: "" }],
        _telemetry: { searchEventId: "evt-1" },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    // Stale result must not appear in the document.
    expect(screen.queryByText("Stale Result")).not.toBeInTheDocument();
  });

  /* ---------------------------------------------------------------- */
  /* 4. Song selection flow                                             */
  /* ---------------------------------------------------------------- */

  it("calls getSong, writes the studio handoff payload, fires logSearchClickEvent, and navigates to /studio when a result is selected", async () => {
    const summary = { id: 42, songTitle: "My Song", keywordStyles: "pop rock" };
    const full = {
      id: 42,
      songTitle: "My Song",
      keywordStyles: "pop rock",
      styleDescription: "upbeat",
      lyrics: "la la la",
      notes: "some notes",
      excludeStyles: "",
    };

    mockSearchSongs.mockResolvedValue({
      items: [summary],
      _telemetry: { searchEventId: "evt-click" },
    });
    mockGetSong.mockResolvedValue(full);
    mockLogSearchClickEvent.mockResolvedValue(undefined);

    renderPalette();

    typeQuery("my");
    await advanceDebounce();

    // The result title must now be in the DOM (synchronous — fake timers are
    // in effect so we cannot use findByText which relies on real setInterval).
    const songItem = screen.getByText("My Song");

    await act(async () => {
      fireEvent.click(songItem);
      // Flush microtasks so the async handleSongSelect body completes.
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockGetSong).toHaveBeenCalledOnce();
    expect(mockGetSong).toHaveBeenCalledWith(42);

    expect(mockSetStudioLoadPayload).toHaveBeenCalledOnce();
    expect(mockSetStudioLoadPayload).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 42,
        songTitle: "My Song",
        keywordStyles: "pop rock",
        styleDescription: "upbeat",
        lyrics: "la la la",
        notes: "some notes",
      }),
    );

    expect(mockLogSearchClickEvent).toHaveBeenCalledOnce();
    expect(mockLogSearchClickEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        searchEventId: "evt-click",
        songId: 42,
        action: "open",
        position: 0,
      }),
    );

    expect(mockNavigate).toHaveBeenCalledOnce();
    expect(mockNavigate).toHaveBeenCalledWith("/studio");
  });

  it("records the correct position index for the second result in the list", async () => {
    const songs = [
      { id: 1, songTitle: "First Song", keywordStyles: "" },
      { id: 2, songTitle: "Second Song", keywordStyles: "" },
    ];
    const full = {
      id: 2,
      songTitle: "Second Song",
      keywordStyles: "",
      styleDescription: "",
      lyrics: "",
      notes: "",
      excludeStyles: "",
    };

    mockSearchSongs.mockResolvedValue({
      items: songs,
      _telemetry: { searchEventId: "evt-pos" },
    });
    mockGetSong.mockResolvedValue(full);
    mockLogSearchClickEvent.mockResolvedValue(undefined);

    renderPalette();

    typeQuery("so");
    await advanceDebounce();

    const secondItem = screen.getByText("Second Song");

    await act(async () => {
      fireEvent.click(secondItem);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockLogSearchClickEvent).toHaveBeenCalledOnce();
    expect(mockLogSearchClickEvent).toHaveBeenCalledWith(expect.objectContaining({ position: 1 }));
  });

  /* ---------------------------------------------------------------- */
  /* 5. Empty / error state                                             */
  /* ---------------------------------------------------------------- */

  it("renders 'No results found.' when searchSongs returns an empty items array", async () => {
    mockSearchSongs.mockResolvedValue({
      items: [],
      _telemetry: { searchEventId: "evt-empty" },
    });

    renderPalette();

    // "xyz" does not appear in any nav item label, so cmdk hides the Navigate
    // group too, allowing CommandEmpty to show.
    typeQuery("xyz");
    await advanceDebounce();

    expect(screen.getByText(/no results found/i)).toBeInTheDocument();
  });

  it("renders 'No results found.' and does not crash when searchSongs rejects", async () => {
    mockSearchSongs.mockRejectedValue(new Error("Network error"));

    renderPalette();

    // Use "qzx" — not present in any nav label, so cmdk hides the Navigate
    // group and CommandEmpty becomes visible.
    typeQuery("qzx");
    await advanceDebounce();

    expect(screen.getByText(/no results found/i)).toBeInTheDocument();
  });

  it("shows a destructive toast and does NOT navigate when getSong rejects", async () => {
    mockSearchSongs.mockResolvedValue({
      items: [{ id: 5, songTitle: "Broken Song", keywordStyles: "" }],
      _telemetry: { searchEventId: "evt-fail" },
    });
    mockGetSong.mockRejectedValue(new Error("404 Not Found"));

    renderPalette();

    typeQuery("br");
    await advanceDebounce();

    // "Broken Song" should be in the DOM now (synchronous assertion).
    const item = screen.getByText("Broken Song");

    await act(async () => {
      fireEvent.click(item);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockToast).toHaveBeenCalledOnce();
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /* ---------------------------------------------------------------- */
  /* 6. Pending debounce is cancelled when the dialog closes           */
  /* ---------------------------------------------------------------- */

  it("does NOT call searchSongs when the dialog closes before the debounce fires", async () => {
    const onClose = vi.fn();
    const { rerender } = render(<CommandPalette open={true} onClose={onClose} />);

    // Type a long-enough query to pass the min-char guard.
    typeQuery("hello");

    // Close the dialog BEFORE the debounce window expires.
    rerender(<CommandPalette open={false} onClose={onClose} />);

    // Advance past the debounce threshold — the cancelled timer must not fire.
    await advanceDebounce();

    expect(mockSearchSongs).not.toHaveBeenCalled();
  });

  /* ---------------------------------------------------------------- */
  /* 6b. Filter chips                                                   */
  /* ---------------------------------------------------------------- */

  it("shows filter chips when the query is empty", () => {
    renderPalette();
    expect(screen.getByRole("button", { name: /ideas/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /songs/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /starred/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /unfinished/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /last 7 days/i })).toBeInTheDocument();
  });

  it("hides filter chips when a non-filter text query is typed with no active chips", () => {
    renderPalette();
    typeQuery("hello");
    expect(screen.queryByRole("button", { name: /ideas/i })).not.toBeInTheDocument();
  });

  it("clicking a chip appends its token to the query", () => {
    renderPalette();
    const chip = screen.getByRole("button", { name: /starred/i });
    fireEvent.mouseDown(chip);
    expect(getSearchInput()).toHaveValue("is:starred");
  });

  it("shows a dismiss × on an active chip", () => {
    renderPalette();
    fireEvent.mouseDown(screen.getByRole("button", { name: /ideas/i }));
    const activeChip = screen.getByRole("button", { name: /ideas/i });
    expect(activeChip.querySelector("svg")).toBeInTheDocument();
  });

  it("clicking an active chip removes its token from the query", () => {
    renderPalette();
    const chip = () => screen.getByRole("button", { name: /unfinished/i });
    fireEvent.mouseDown(chip());
    expect(getSearchInput()).toHaveValue("is:unfinished");
    fireEvent.mouseDown(chip());
    expect(getSearchInput()).toHaveValue("");
  });

  it("keeps chips visible when a filter chip is active alongside a text query", () => {
    renderPalette();
    fireEvent.mouseDown(screen.getByRole("button", { name: /starred/i }));
    typeQuery("is:starred love");
    expect(screen.getByRole("button", { name: /starred/i })).toBeInTheDocument();
  });

  /* ---------------------------------------------------------------- */
  /* 7. In-flight response after close does not repopulate results     */
  /* ---------------------------------------------------------------- */

  it("does not show stale results when an in-flight promise resolves after the dialog closes and the dialog is reopened", async () => {
    let resolveSearch!: (v: unknown) => void;
    const hangingPromise = new Promise((res) => {
      resolveSearch = res;
    });

    // First search hangs indefinitely; second call (new debounce after reopen)
    // also hangs so it can never deliver results — this isolates what is in
    // songResults solely to what the now-stale first promise contributed.
    const secondHang = new Promise(() => {});
    mockSearchSongs.mockReturnValueOnce(hangingPromise).mockReturnValueOnce(secondHang);

    const onClose = vi.fn();
    const { rerender } = render(<CommandPalette open={true} onClose={onClose} />);

    // Type a query and let the debounce fire so searchSongs is called.
    typeQuery("hello");
    await advanceDebounce();

    expect(mockSearchSongs).toHaveBeenCalledTimes(1);

    // Close the dialog while the search promise is still in-flight.
    // The seq-bump on close must invalidate the hanging promise.
    rerender(<CommandPalette open={false} onClose={onClose} />);

    // Resolve the hanging (now-stale) promise with a real song.
    await act(async () => {
      resolveSearch({
        items: [{ id: 99, songTitle: "Late Result", keywordStyles: "" }],
        _telemetry: { searchEventId: "evt-late" },
      });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // Reopen the dialog.
    rerender(<CommandPalette open={true} onClose={onClose} />);

    // Type a ≥2-char query so showSongs becomes true and songResults would be
    // rendered if they contained anything. The new debounce has not fired yet.
    // On the OLD implementation (no seq-bump on close) the stale promise would
    // have populated songResults, making "Late Result" visible here.
    typeQuery("he");

    // The stale result must NOT appear before the new search resolves.
    expect(screen.queryByText("Late Result")).not.toBeInTheDocument();
  });
});
