import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";

const { flags, mockToast, mockSaveMutate, mockSendMutate } = vi.hoisted(() => ({
  flags: { sendIsPending: false, autoSave: false },
  mockToast: vi.fn(),
  mockSaveMutate: vi.fn(),
  mockSendMutate: vi.fn(),
}));

vi.mock("@workspace/api-client-react", () => ({
  useSendChatMessage: () => ({
    get isPending() {
      return flags.sendIsPending;
    },
    mutate: mockSendMutate,
  }),
  useSaveSong: () => ({ isPending: false, mutate: mockSaveMutate }),
  useUpdateSong: () => ({ isPending: false, mutate: vi.fn() }),
  useUpdateSettings: () => ({ isPending: false, mutate: vi.fn() }),
  useEnsureMainBranch: () => ({ isPending: false, mutate: vi.fn() }),
  useCreateSnapshot: () => ({ isPending: false, mutate: vi.fn() }),
  useListBranches: () => ({ data: [], isLoading: false }),
  createSnapshot: vi.fn().mockResolvedValue({}),
  listSnapshots: vi.fn().mockResolvedValue([]),
  getListSongsQueryKey: () => ["songs"],
  getListBranchesQueryKey: () => ["branches"],
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock("@/contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    autoSave: flags.autoSave,
    showWordCount: false,
    lineNumbers: false,
    spellcheck: true,
    reduceMotion: false,
    fontSize: "medium",
    theme: "system",
    colorAccent: "blue",
    compactMode: false,
  }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

const mockClipboardWriteText = vi.fn();

Object.defineProperty(navigator, "clipboard", {
  value: { writeText: mockClipboardWriteText },
  writable: true,
  configurable: true,
});

beforeEach(() => {
  mockToast.mockClear();
  mockSaveMutate.mockClear();
  mockSendMutate.mockClear();
  mockClipboardWriteText.mockClear();
  flags.sendIsPending = false;
  flags.autoSave = false;
  sessionStorage.clear();
  localStorage.clear();
});

import { ChatPage } from "./chat";

describe("ChatPage — empty-state guards", () => {
  it("shows an info toast and does NOT write to the clipboard when Copy Song is clicked with all fields empty", () => {
    render(<ChatPage />);

    fireEvent.click(screen.getByRole("button", { name: /copy song/i }));

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Nothing to copy yet — generate a song first",
      }),
    );
    expect(mockClipboardWriteText).not.toHaveBeenCalled();
  });

  it("shows an info toast and does NOT call the save API when Save Song is clicked with all fields empty", () => {
    render(<ChatPage />);

    fireEvent.click(screen.getByRole("button", { name: /save song/i }));

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Nothing to save yet — generate a song first",
      }),
    );
    expect(mockSaveMutate).not.toHaveBeenCalled();
  });
});

describe("ChatPage — generation lock-out (isPending)", () => {
  it("disables New Chat, Copy Song, and every output-box Copy/Clear button while generation is pending", () => {
    flags.sendIsPending = true;
    render(<ChatPage />);

    expect(screen.getByRole("button", { name: /new chat/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /copy song/i })).toBeDisabled();

    for (const testId of [
      "btn-clear-keywords",
      "btn-copy-keywords",
      "btn-clear-description",
      "btn-copy-description",
      "btn-clear-lyrics",
      "btn-copy-lyrics",
      "btn-clear-notes",
      "btn-copy-notes",
    ]) {
      expect(screen.getByTestId(testId)).toBeDisabled();
    }
  });
});

describe("ChatPage — New Chat confirmation", () => {
  it("shows inline confirmation when interactions exist, and only clears history on Confirm", () => {
    render(<ChatPage />);

    const promptInput = screen.getByTestId("input-prompt");
    fireEvent.change(promptInput, { target: { value: "Write me a song" } });
    fireEvent.click(screen.getByTestId("button-send"));

    fireEvent.click(screen.getByRole("button", { name: /new chat/i }));

    expect(screen.getByRole("button", { name: /confirm/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(screen.queryByRole("button", { name: /confirm/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /new chat/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm/i }));

    expect(screen.queryByRole("button", { name: /confirm/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel/i })).not.toBeInTheDocument();

    expect(screen.getByRole("heading", { name: /what are we writing today/i })).toBeInTheDocument();
  });
});

describe("ChatPage — auto-save interval", () => {
  const AUTO_SAVE_KEY = "lyric-loom-autosave";

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    flags.autoSave = false;
  });

  it("writes to localStorage after 30 s and again after another 30 s when autoSave is on", () => {
    flags.autoSave = true;
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    render(<ChatPage />);

    // No auto-save calls before the first tick
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(0);

    act(() => { vi.advanceTimersByTime(30_000); });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(1);

    act(() => { vi.advanceTimersByTime(30_000); });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(2);
  });

  it("does not write to localStorage when autoSave is off", () => {
    // flags.autoSave remains false (set by outer beforeEach)
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    render(<ChatPage />);

    act(() => { vi.advanceTimersByTime(60_000); });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(0);
  });

  it("stops firing after the component unmounts (interval is cleared)", () => {
    flags.autoSave = true;
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    const { unmount } = render(<ChatPage />);

    act(() => { vi.advanceTimersByTime(30_000); });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(1);

    unmount();
    setItemSpy.mockClear(); // only count calls that happen after unmount

    act(() => { vi.advanceTimersByTime(30_000); });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(0);
  });
});
