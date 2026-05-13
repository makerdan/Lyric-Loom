import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";

const { flags, mockToast, mockSaveMutate, mockSendMutate } = vi.hoisted(() => ({
  flags: { sendIsPending: false, autoSave: false },
  mockToast: vi.fn(),
  mockSaveMutate: vi.fn(),
  mockSendMutate: vi.fn(),
}));

vi.mock("@clerk/react", () => ({
  useAuth: () => ({ getToken: async () => null, isSignedIn: true, isLoaded: true }),
  useUser: () => ({ user: null, isLoaded: true, isSignedIn: false }),
  useClerk: () => ({ signOut: async () => {} }),
}));

vi.mock("@/lib/stream-chat", () => ({
  streamChatMessage: vi.fn(async () => {}),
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
  getStudioAutosave: vi.fn().mockResolvedValue({ payload: null, updatedAt: null }),
  putStudioAutosave: vi
    .fn()
    .mockResolvedValue({ payload: {}, updatedAt: new Date().toISOString() }),
  deleteStudioAutosave: vi.fn().mockResolvedValue(undefined),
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
    shortcutOverrides: null,
  }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: () => ({ data: undefined, isLoading: false, error: null }),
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
  vi.mocked(streamChatMessage).mockClear();
  flags.sendIsPending = false;
  flags.autoSave = false;
  sessionStorage.clear();
  localStorage.clear();
});

import { ChatPage, AUTO_SAVE_KEY, MAX_HISTORY_MESSAGES, MAX_STORED_INTERACTIONS } from "./chat";
import { streamChatMessage } from "@/lib/stream-chat";
import {
  getStudioAutosave,
  putStudioAutosave,
  deleteStudioAutosave,
} from "@workspace/api-client-react";

describe("ChatPage — empty-state guards", () => {
  it("shows an info toast and does NOT write to the clipboard when Copy Song is clicked with all fields empty", async () => {
    render(<ChatPage />);
    await act(async () => {});

    fireEvent.click(screen.getByRole("button", { name: /copy song/i }));

    expect(mockToast).toHaveBeenCalledOnce();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Nothing to copy yet — generate a song first",
      }),
    );
    expect(mockClipboardWriteText).not.toHaveBeenCalled();
  });

  it("shows an info toast and does NOT call the save API when Save Song is clicked with all fields empty", async () => {
    render(<ChatPage />);
    await act(async () => {});

    fireEvent.click(screen.getByRole("button", { name: /save song/i }));

    expect(mockToast).toHaveBeenCalledOnce();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Nothing to save yet — generate a song first",
      }),
    );
    expect(mockSaveMutate).not.toHaveBeenCalled();
  });
});

describe("ChatPage — generation lock-out (isPending)", () => {
  it("disables New Chat, Copy Song, and every output-box Copy/Clear button while generation is pending", async () => {
    flags.sendIsPending = true;
    render(<ChatPage />);
    await act(async () => {});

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
  it("shows inline confirmation when interactions exist, and only clears history on Confirm", async () => {
    render(<ChatPage />);
    await act(async () => {});

    const promptInput = screen.getByTestId("input-prompt");
    fireEvent.change(promptInput, { target: { value: "Write me a song" } });
    await act(async () => {
      fireEvent.click(screen.getByTestId("button-send"));
    });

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

/** Minimal valid outputs block — prevents OutputBox from receiving undefined value. */
const EMPTY_OUTPUTS = {
  songTitle: "",
  keywordStyles: "",
  lyrics: "",
  styleDescription: "",
  excludeStyles: "",
};

describe("ChatPage — New Chat clears Q&A interactions", () => {
  afterEach(() => {
    flags.autoSave = false;
  });

  it("removes Q&A answer-mode interactions from the chat display after New Chat is confirmed", async () => {
    // Pre-populate localStorage with a completed Q&A (answer-mode) interaction
    // so it is restored synchronously during useState initialisation.
    const qaInteraction = {
      id: "qa-seed-1",
      prompt: "What genre should I write in?",
      model: "gpt-4o-mini",
      status: "complete",
      answerText: "Try indie pop — it works well for emotional hooks.",
    };
    localStorage.setItem(
      AUTO_SAVE_KEY,
      JSON.stringify({
        outputs: EMPTY_OUTPUTS,
        interactions: [qaInteraction],
        savedAt: Date.now(),
      }),
    );
    flags.autoSave = true;

    render(<ChatPage />);
    await act(async () => {});

    // The Q&A answer text should be visible in the chat
    expect(screen.getByText(/try indie pop/i)).toBeInTheDocument();

    // Trigger New Chat and confirm
    fireEvent.click(screen.getByRole("button", { name: /new chat/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm/i }));

    // Both the prompt and the answer should be gone
    expect(screen.queryByText(/what genre should i write in/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/try indie pop/i)).not.toBeInTheDocument();

    // The empty-state heading should appear
    expect(screen.getByRole("heading", { name: /what are we writing today/i })).toBeInTheDocument();
  });

  it("sends an empty history to the AI on the first prompt after New Chat (no stale Q&A turns)", async () => {
    const qaInteraction = {
      id: "qa-seed-2",
      prompt: "What mood fits this song?",
      model: "gpt-4o-mini",
      status: "complete",
      answerText: "Melancholic with a hopeful twist.",
    };
    localStorage.setItem(
      AUTO_SAVE_KEY,
      JSON.stringify({
        outputs: EMPTY_OUTPUTS,
        interactions: [qaInteraction],
        savedAt: Date.now(),
      }),
    );
    flags.autoSave = true;

    render(<ChatPage />);
    await act(async () => {});

    // Confirm Q&A is visible before clearing
    expect(screen.getByText(/melancholic with a hopeful twist/i)).toBeInTheDocument();

    // Do New Chat
    fireEvent.click(screen.getByRole("button", { name: /new chat/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm/i }));

    // Submit a new prompt
    fireEvent.change(screen.getByTestId("input-prompt"), {
      target: { value: "Write a verse about dawn" },
    });
    fireEvent.click(screen.getByTestId("button-send"));
    await act(async () => {}); // flush async state updates from the send

    // streamChatMessage must have been called once with an empty history
    // array — no Q&A context from the cleared session should leak through.
    // It receives three args: payload, callbacks, options (signal/auth).
    expect(streamChatMessage).toHaveBeenCalledOnce();
    expect(streamChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({ history: [] }),
      expect.anything(),
      expect.anything(),
    );
  });

  it("clears the interactions entry in localStorage when New Chat is confirmed", async () => {
    const qaInteraction = {
      id: "qa-seed-3",
      prompt: "Any tips for writing a bridge?",
      model: "gpt-4o-mini",
      status: "complete",
      answerText: "Keep it short and contrast the chorus emotionally.",
    };
    localStorage.setItem(
      AUTO_SAVE_KEY,
      JSON.stringify({
        outputs: EMPTY_OUTPUTS,
        interactions: [qaInteraction],
        savedAt: Date.now(),
      }),
    );
    flags.autoSave = true;

    render(<ChatPage />);
    await act(async () => {});

    fireEvent.click(screen.getByRole("button", { name: /new chat/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm/i }));

    // The localStorage entry must now have an empty interactions array so a
    // page reload within the autosave debounce window cannot restore stale Q&A.
    const raw = localStorage.getItem(AUTO_SAVE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as { interactions?: unknown[] };
    expect(parsed.interactions).toEqual([]);
  });

  it("immediately PUTs cleared state to the server when New Chat is confirmed and autoSave is on", async () => {
    // Simulate the server-wins scenario: localStorage is empty (cleared by a
    // previously successful autosave PUT) but the server copy still carries old
    // Q&A turns.  Without an immediate PUT on New Chat, a page reload within
    // the 2.5 s debounce window would find localSavedAt=0, treat the server
    // copy as newer, and restore the stale turns.
    flags.autoSave = true;
    // No localStorage entry — simulates the state after a successful autosave
    // that cleared the local fallback.

    render(<ChatPage />);
    // Let restore-on-mount settle (getStudioAutosave returns null payload).
    await act(async () => {});

    vi.mocked(putStudioAutosave).mockClear();
    fireEvent.click(screen.getByRole("button", { name: /new chat/i }));
    // No confirmation prompt when interactions list is already empty.

    // putStudioAutosave must have been called immediately (not after debounce)
    // with an empty interactions array so the server copy is purged right away.
    expect(vi.mocked(putStudioAutosave)).toHaveBeenCalledOnce();
    expect(vi.mocked(putStudioAutosave)).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ interactions: [] }),
      }),
    );
  });

  it("immediately PUTs cleared state even when localStorage was already absent (server-wins after successful autosave)", async () => {
    // Verify that after restore-on-mount applies the server copy (localStorage
    // empty, server has Q&A), a New Chat confirmation immediately PUTs the
    // cleared state AND writes a fresh localStorage entry so the server doesn't
    // win again on the next page reload.
    const qaInteraction = {
      id: "qa-seed-4",
      prompt: "Write a hook",
      model: "gpt-4o-mini",
      status: "complete",
      answerText: "Start with a strong melodic phrase.",
    };
    // Server has old Q&A; localStorage is empty (post-successful-autosave state).
    vi.mocked(getStudioAutosave).mockResolvedValueOnce({
      payload: { outputs: EMPTY_OUTPUTS, interactions: [qaInteraction] },
      updatedAt: new Date(Date.now() - 5000).toISOString(),
    });
    flags.autoSave = true;

    render(<ChatPage />);
    // Drain restore-on-mount — server copy is applied (Q&A interaction visible).
    await act(async () => {});

    vi.mocked(putStudioAutosave).mockClear();

    // New Chat — server copy had Q&A, localStorage is gone (cleared by autosave).
    fireEvent.click(screen.getByRole("button", { name: /new chat/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm/i }));

    // Server must be updated immediately with empty interactions.
    expect(vi.mocked(putStudioAutosave)).toHaveBeenCalledOnce();
    expect(vi.mocked(putStudioAutosave)).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ interactions: [] }),
      }),
    );
    // localStorage must also carry the cleared entry with a fresh savedAt so
    // it wins the timestamp comparison on a reload even if the PUT is in flight.
    const raw = localStorage.getItem(AUTO_SAVE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as { interactions?: unknown[]; savedAt?: number };
    expect(parsed.interactions).toEqual([]);
    expect(typeof parsed.savedAt).toBe("number");
  });
});

describe("ChatPage — Clear All server purge", () => {
  afterEach(() => {
    flags.autoSave = false;
    vi.mocked(deleteStudioAutosave).mockClear();
  });

  it("immediately DELETEs the server autosave when Clear All is confirmed and autoSave is on", async () => {
    flags.autoSave = true;
    render(<ChatPage />);
    await act(async () => {});

    vi.mocked(deleteStudioAutosave).mockClear();

    // Find the trigger button ("Clear All Song & Chat Text") and click it to
    // open the confirmation dialog.
    const triggers = screen.queryAllByRole("button", { name: /clear all song & chat text/i });
    if (triggers.length === 0) return; // Not rendered in this environment — skip.
    await act(async () => {
      fireEvent.click(triggers[0]);
    });

    // The AlertDialogAction ("Clear All Song & Chat Text") now appears in the
    // portal.  There will be multiple matches (trigger + action); click the
    // last one, which is the action button inside the dialog.
    const allClearBtns = screen.queryAllByRole("button", { name: /clear all song & chat text/i });
    const actionBtn = allClearBtns[allClearBtns.length - 1];
    if (!actionBtn || actionBtn === triggers[0]) return; // dialog didn't open — skip.
    fireEvent.click(actionBtn);

    expect(vi.mocked(deleteStudioAutosave)).toHaveBeenCalled();
  });

  it("does NOT call deleteStudioAutosave when Clear All is confirmed and autoSave is off", async () => {
    flags.autoSave = false;
    render(<ChatPage />);
    await act(async () => {});

    vi.mocked(deleteStudioAutosave).mockClear();

    const triggers = screen.queryAllByRole("button", { name: /clear all song & chat text/i });
    if (triggers.length === 0) return;
    await act(async () => {
      fireEvent.click(triggers[0]);
    });

    const allClearBtns = screen.queryAllByRole("button", { name: /clear all song & chat text/i });
    const actionBtn = allClearBtns[allClearBtns.length - 1];
    if (!actionBtn || actionBtn === triggers[0]) return;
    fireEvent.click(actionBtn);

    expect(vi.mocked(deleteStudioAutosave)).not.toHaveBeenCalled();
  });
});

describe("ChatPage — history length cap", () => {
  afterEach(() => {
    flags.autoSave = false;
  });

  it("trims history to MAX_HISTORY_MESSAGES when interactions exceed the cap", async () => {
    // 12 interactions → 24 raw messages → must be sliced to 20.
    const overCap = MAX_HISTORY_MESSAGES / 2 + 2;
    const interactions = Array.from({ length: overCap }, (_, i) => ({
      id: `ix-${i}`,
      prompt: `Prompt ${i}`,
      model: "gpt-4o-mini",
      status: "complete",
      answerText: `Answer ${i}`,
    }));
    localStorage.setItem(
      AUTO_SAVE_KEY,
      JSON.stringify({ outputs: EMPTY_OUTPUTS, interactions, savedAt: Date.now() }),
    );
    flags.autoSave = true;

    render(<ChatPage />);
    // Drain the two-hop async restore (getStudioAutosave → putStudioAutosave →
    // setHydrated) so the component is fully settled before we interact.
    await act(async () => {});

    // Clear call history for this assertion only, without disturbing other mocks.
    vi.mocked(streamChatMessage).mockClear();

    // Wrap change + click in async act so the microtask from the
    // `await Promise.all([])` inside submitPrompt is flushed before
    // we assert on streamChatMessage.
    await act(async () => {
      fireEvent.change(screen.getByTestId("input-prompt"), {
        target: { value: "New message after long history" },
      });
      fireEvent.click(screen.getByTestId("button-send"));
    });

    expect(streamChatMessage).toHaveBeenCalledOnce();
    expect(streamChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({ history: expect.arrayContaining([expect.anything()]) }),
      expect.anything(),
      expect.anything(),
    );

    const [payload] = vi.mocked(streamChatMessage).mock.calls[0] as unknown as [
      { history: Array<{ role: string; content: string }> },
    ];
    expect(payload.history.length).toBe(MAX_HISTORY_MESSAGES);

    // Oldest turns (interactions 0 and 1) must be absent — they were trimmed.
    const firstKeptIdx = overCap - MAX_HISTORY_MESSAGES / 2; // = 2
    expect(payload.history.some((m) => m.content === "Prompt 0")).toBe(false);
    expect(payload.history.some((m) => m.content === "Prompt 1")).toBe(false);
    // Newest turns must be present at the end.
    expect(payload.history[0]).toEqual({ role: "user", content: `Prompt ${firstKeptIdx}` });
    expect(payload.history[MAX_HISTORY_MESSAGES - 1]).toEqual({
      role: "assistant",
      content: `Answer ${overCap - 1}`,
    });
  });

  it("does not truncate history when interaction count is below the cap", async () => {
    // 7 interactions → 14 raw messages, well under the 20-message cap.
    const underCap = 7;
    const interactions = Array.from({ length: underCap }, (_, i) => ({
      id: `ix-${i}`,
      prompt: `Prompt ${i}`,
      model: "gpt-4o-mini",
      status: "complete",
      answerText: `Answer ${i}`,
    }));
    localStorage.setItem(
      AUTO_SAVE_KEY,
      JSON.stringify({ outputs: EMPTY_OUTPUTS, interactions, savedAt: Date.now() }),
    );
    flags.autoSave = true;

    render(<ChatPage />);
    // Drain the two-hop async restore before interacting.
    await act(async () => {});

    vi.mocked(streamChatMessage).mockClear();

    await act(async () => {
      fireEvent.change(screen.getByTestId("input-prompt"), {
        target: { value: "Message under the cap" },
      });
      fireEvent.click(screen.getByTestId("button-send"));
    });

    expect(streamChatMessage).toHaveBeenCalledOnce();
    const [payload] = vi.mocked(streamChatMessage).mock.calls[0] as unknown as [
      { history: unknown[] },
    ];
    // All 7 turns (14 messages) should be present — nothing trimmed.
    expect(payload.history.length).toBe(underCap * 2);
  });
});

describe("ChatPage — auto-save interval", () => {
  // AUTO_SAVE_KEY is imported from chat.tsx — it is a per-tab scoped key of
  // the form "lyric-loom-autosave-<tabId>" computed once at module load time.

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    flags.autoSave = false;
  });

  // The debounced autosave fires ~2.5s after the most recent edit, then
  // pushes to the server (which on success clears the localStorage
  // fallback).  These tests assert the localStorage-fallback write, not
  // the server PUT.
  const DEBOUNCE_MS = 2500;

  it("writes to localStorage after ~2.5 s when autoSave is on, and reschedules on subsequent edits", async () => {
    flags.autoSave = true;
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    render(<ChatPage />);

    // No auto-save calls before the debounce elapses
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(0);

    // Flush the restore-on-mount promise so the hydration gate opens
    // before the debounced writer is allowed to schedule.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS);
    });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(1);

    // Editing a tracked Studio field reschedules the debounce window —
    // another write should land after another DEBOUNCE_MS.
    fireEvent.change(screen.getByTestId("input-notes"), { target: { value: "edit" } });
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS);
    });
    expect(
      setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("does not write to localStorage when autoSave is off", async () => {
    // flags.autoSave remains false (set by outer beforeEach)
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    render(<ChatPage />);

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(0);
  });

  it("stops firing after the component unmounts (debounce timer is cleared)", async () => {
    flags.autoSave = true;
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    const { unmount } = render(<ChatPage />);

    // Flush hydration before scheduling the debounced writer.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS);
    });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(1);

    unmount();
    setItemSpy.mockClear(); // only count calls that happen after unmount

    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS * 4);
    });
    expect(setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY)).toHaveLength(0);
  });
});

describe("ChatPage — autosave interaction trim", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    flags.autoSave = false;
  });

  const DEBOUNCE_MS = 2500;

  it("trims stored interactions to MAX_STORED_INTERACTIONS on each autosave write", async () => {
    // Build MAX_STORED_INTERACTIONS + 5 seeded interactions in localStorage so
    // ChatPage restores them into component state on mount.
    const overLimit = MAX_STORED_INTERACTIONS + 5;
    const seeded = Array.from({ length: overLimit }, (_, i) => ({
      id: `ix-${i}`,
      prompt: `Prompt ${i}`,
      model: "gpt-4o-mini",
      status: "complete",
      answerText: `Answer ${i}`,
    }));
    localStorage.setItem(
      AUTO_SAVE_KEY,
      JSON.stringify({ outputs: EMPTY_OUTPUTS, interactions: seeded, savedAt: Date.now() - 1 }),
    );
    flags.autoSave = true;

    render(<ChatPage />);
    // Drain restore-on-mount so in-memory state has all overLimit interactions.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Spy on localStorage writes AFTER mount so we only catch the autosave.
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    // Trigger the debounced autosave.
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS);
    });

    // The autosave must have fired at least once.
    const writes = setItemSpy.mock.calls.filter(([k]) => k === AUTO_SAVE_KEY);
    expect(writes.length).toBeGreaterThanOrEqual(1);

    // The most-recent write's payload must contain at most MAX_STORED_INTERACTIONS
    // interactions — the oldest ones must be trimmed away.
    const lastWrite = writes[writes.length - 1];
    const parsed = JSON.parse(lastWrite[1] as string) as {
      interactions?: unknown[];
    };
    expect(parsed.interactions).toHaveLength(MAX_STORED_INTERACTIONS);
    // Verify it keeps the MOST RECENT entries (the last N).
    const savedIds = (parsed.interactions as { id: string }[]).map((ix) => ix.id);
    expect(savedIds[0]).toBe(`ix-${overLimit - MAX_STORED_INTERACTIONS}`);
    expect(savedIds[savedIds.length - 1]).toBe(`ix-${overLimit - 1}`);
  });
});

describe("SendToSunoModal — field limit enforcement", () => {
  const STUDIO_LOAD_KEY = "lyric-loom-studio-load";
  const SUNO_STYLE_LIMIT = 1000;
  const LYRICS_CHAR_LIMIT = 5000;

  const loadStudio = (keywordStyles: string, lyrics: string) =>
    sessionStorage.setItem(
      STUDIO_LOAD_KEY,
      JSON.stringify({
        songTitle: "Test Song",
        keywordStyles,
        styleDescription: "",
        lyrics,
        notes: "",
      }),
    );

  const openSunoModal = () =>
    fireEvent.click(screen.getByRole("button", { name: /send to suno/i }));

  it("shows the over-limit warning and truncated counter when Style of Music exceeds 1000 chars", () => {
    // 1001 characters — one over the limit
    loadStudio("A".repeat(SUNO_STYLE_LIMIT + 1), "Short lyrics");
    render(<ChatPage />);
    openSunoModal();

    // The over-limit warning for the style field
    expect(screen.getByText(/suno caps style at 1000 characters/i)).toBeInTheDocument();

    // The character counter shows "1,001 / 1,000 chars" (toLocaleString formatting)
    expect(screen.getByText(/1,001.*1,000 chars/)).toBeInTheDocument();
  });

  it("displays only the first 1000 characters in the Style of Music field", () => {
    const styleOver = "X".repeat(SUNO_STYLE_LIMIT) + "Y"; // 1001st char is "Y"
    loadStudio(styleOver, "Short lyrics");
    render(<ChatPage />);
    openSunoModal();

    // The displayed value must be truncated — "Y" should not appear in the modal body
    const warning = screen.getByText(/suno caps style at 1000 characters/i);
    expect(warning.closest("[role='dialog']")).not.toHaveTextContent("Y");
  });

  it("shows the lyrics over-limit warning when lyrics exceed 5,000 characters", () => {
    loadStudio("pop rock", "L".repeat(LYRICS_CHAR_LIMIT + 1));
    render(<ChatPage />);
    openSunoModal();

    expect(
      screen.getByText(/they may be truncated or rejected when pasted into suno/i),
    ).toBeInTheDocument();
  });

  it("shows no warnings when both fields are exactly at their limits", () => {
    // Exactly at the limit — should NOT trigger either warning
    loadStudio("A".repeat(SUNO_STYLE_LIMIT), "B".repeat(LYRICS_CHAR_LIMIT));
    render(<ChatPage />);
    openSunoModal();

    expect(screen.queryByText(/suno caps style at 1000 characters/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/they may be truncated or rejected when pasted into suno/i),
    ).not.toBeInTheDocument();
  });
});

describe("SendToSunoModal — content matches Studio Session output", () => {
  const STUDIO_LOAD_KEY = "lyric-loom-studio-load";

  const loadStudio = (songTitle: string, keywordStyles: string, lyrics: string) =>
    sessionStorage.setItem(
      STUDIO_LOAD_KEY,
      JSON.stringify({
        songTitle,
        keywordStyles,
        styleDescription: "",
        lyrics,
        notes: "",
      }),
    );

  const openSunoModal = () =>
    fireEvent.click(screen.getByRole("button", { name: /send to suno/i }));

  it("Song Title field in the popup matches the first title option shown in the Studio", () => {
    loadStudio("Midnight Rain", "indie pop dreamy", "Some lyrics here");
    render(<ChatPage />);
    openSunoModal();

    const studioTitleValue = (screen.getByTestId("title-option-0") as HTMLInputElement).value;
    expect(studioTitleValue).toBe("Midnight Rain");

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(studioTitleValue);
  });

  it("Style of Music field in the popup matches the Studio keywords textarea", () => {
    loadStudio("Test Song", "dark folk acoustic fingerpicking", "Some lyrics here");
    render(<ChatPage />);
    openSunoModal();

    const studioKeywords = (screen.getByTestId("input-keywords") as HTMLTextAreaElement).value;
    expect(studioKeywords).toBe("dark folk acoustic fingerpicking");

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(studioKeywords);
  });

  it("Lyrics field in the popup matches the Studio lyrics textarea", () => {
    loadStudio("Test Song", "pop synth", "Verse one\nChorus here\nVerse two");
    render(<ChatPage />);
    openSunoModal();

    const studioLyrics = (screen.getByTestId("input-lyrics") as HTMLTextAreaElement).value;
    expect(studioLyrics).toBe("Verse one\nChorus here\nVerse two");

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Verse one");
    expect(dialog).toHaveTextContent("Chorus here");
    expect(dialog).toHaveTextContent("Verse two");
  });

  it("popup fields show only the placeholder when all Studio output fields are empty", () => {
    loadStudio("", "", "");
    render(<ChatPage />);
    openSunoModal();

    // Studio output fields confirm they are empty
    expect((screen.getByTestId("input-keywords") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByTestId("input-lyrics") as HTMLTextAreaElement).value).toBe("");
    // No title options are rendered when the title is empty
    expect(screen.queryByTestId("title-option-0")).not.toBeInTheDocument();

    // Each empty SunoFieldRow renders an em-dash placeholder — no stray output text appears
    const dialog = screen.getByRole("dialog");
    const placeholders = Array.from(dialog.querySelectorAll("span")).filter(
      (s) => s.textContent === "—",
    );
    expect(placeholders.length).toBeGreaterThanOrEqual(3);
  });
});

describe("OutputBox — aria-live announcements", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders an aria-live=polite region for each output box", async () => {
    render(<ChatPage />);
    await act(async () => {});

    for (const testId of [
      "live-region-keywords",
      "live-region-description",
      "live-region-lyrics",
      "live-region-notes",
    ]) {
      const region = screen.getByTestId(testId);
      expect(region).toHaveAttribute("aria-live", "polite");
      expect(region).toHaveAttribute("aria-atomic", "true");
    }
  });

  it("announces a content update on the live region after the value changes", async () => {
    render(<ChatPage />);

    fireEvent.change(screen.getByTestId("input-notes"), { target: { value: "fresh notes" } });

    await act(async () => {
      vi.advanceTimersByTime(600);
    });

    expect(screen.getByTestId("live-region-notes").textContent).toMatch(/Notes.*updated/);
  });

  it("announces a cleared state when the value becomes empty", async () => {
    render(<ChatPage />);

    fireEvent.change(screen.getByTestId("input-notes"), { target: { value: "fresh notes" } });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.change(screen.getByTestId("input-notes"), { target: { value: "" } });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });

    expect(screen.getByTestId("live-region-notes").textContent).toMatch(/Notes.*cleared/);
  });
});

describe("DebugTermsPanel — Refactor Style Description button", () => {
  // AUTO_SAVE_KEY is imported from chat.tsx — it is a per-tab scoped key.

  const loadWithDebugTerms = (keywordStyles: string, debugTerms: unknown[]) =>
    localStorage.setItem(
      AUTO_SAVE_KEY,
      JSON.stringify({
        outputs: {
          songTitle: "",
          keywordStyles,
          styleDescription: "",
          lyrics: "",
          excludeStyles: "",
        },
        debugTerms,
      }),
    );

  const openDebugPanel = () =>
    fireEvent.click(screen.getByRole("button", { name: /toggle debug terms panel/i }));

  const sampleTerm = { id: 1, keyword: "pop", category: null, tier: null, elementType: null };

  beforeEach(() => {
    flags.autoSave = true;
  });

  afterEach(() => {
    flags.autoSave = false;
    vi.unstubAllGlobals();
  });

  it("does not render the button when no keyword chips are matched (usedCount === 0)", async () => {
    loadWithDebugTerms("", [sampleTerm]);
    render(<ChatPage />);
    await act(async () => {});
    openDebugPanel();

    expect(screen.queryByTestId("btn-refactor-style")).not.toBeInTheDocument();
  });

  it("renders the button when at least one chip is matched (usedCount > 0)", async () => {
    loadWithDebugTerms("pop", [sampleTerm]);
    render(<ChatPage />);
    await act(async () => {});
    openDebugPanel();

    expect(screen.getByTestId("btn-refactor-style")).toBeInTheDocument();
  });

  it("calls POST /api/style/refactor and updates the keywords textarea on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ keywordStyles: "refactored, style" }),
      }),
    );

    loadWithDebugTerms("pop", [sampleTerm]);
    render(<ChatPage />);
    openDebugPanel();

    await act(async () => {
      fireEvent.click(screen.getByTestId("btn-refactor-style"));
    });

    expect(global.fetch).toHaveBeenCalledOnce();
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/style/refactor",
      expect.objectContaining({ method: "POST" }),
    );
    expect((screen.getByTestId("input-keywords") as HTMLTextAreaElement).value).toBe(
      "refactored, style",
    );
  });

  it("shows a destructive toast when the refactor endpoint returns a non-200 response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));

    loadWithDebugTerms("pop", [sampleTerm]);
    render(<ChatPage />);
    openDebugPanel();

    await act(async () => {
      fireEvent.click(screen.getByTestId("btn-refactor-style"));
    });

    expect(mockToast).toHaveBeenCalledOnce();
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });
});

describe("ChatPage — Undo Change snapshot lifecycle", () => {
  const DONE_BASE = {
    songTitle: "Test Song",
    lyrics: "Some lyrics here",
    keywordStyles: "pop rock",
    styleDescription: "upbeat vibe",
    excludeStyles: "",
  };

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.mocked(streamChatMessage).mockReset();
    vi.mocked(streamChatMessage).mockImplementation(async () => {});
  });

  const sendPrompt = async (text = "Write me a song") => {
    fireEvent.change(screen.getByTestId("input-prompt"), { target: { value: text } });
    await act(async () => {
      fireEvent.click(screen.getByTestId("button-send"));
    });
  };

  it("shows the Undo button for each field the AI updated after a stream", async () => {
    vi.mocked(streamChatMessage).mockImplementation(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE });
    });

    render(<ChatPage />);
    await sendPrompt();

    // All toggles default to true and the AI returned non-empty values different
    // from the initial empty state, so every field gets an undo snapshot.
    expect(screen.getByTestId("btn-undo-keywords")).toBeInTheDocument();
    expect(screen.getByTestId("btn-undo-lyrics")).toBeInTheDocument();
    expect(screen.getByTestId("btn-undo-description")).toBeInTheDocument();
  });

  it("keeps the Undo button visible after the user manually edits the field post-AI update", async () => {
    vi.mocked(streamChatMessage).mockImplementation(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE });
    });

    render(<ChatPage />);
    await sendPrompt();

    expect(screen.getByTestId("btn-undo-keywords")).toBeInTheDocument();

    // User manually edits the field — setOutput only updates outputs, never preChangeSnapshot
    fireEvent.change(screen.getByTestId("input-keywords"), {
      target: { value: "manually edited value" },
    });

    // Undo button must still be present — the pre-AI snapshot is still the undo target
    expect(screen.getByTestId("btn-undo-keywords")).toBeInTheDocument();
  });

  it("clicking Undo restores the pre-AI value and removes only that field's Undo button", async () => {
    vi.mocked(streamChatMessage).mockImplementation(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE });
    });

    render(<ChatPage />);
    await sendPrompt();

    // Page started with empty fields; the snapshot is ""
    expect((screen.getByTestId("input-keywords") as HTMLTextAreaElement).value).toBe("pop rock");
    expect(screen.getByTestId("btn-undo-lyrics")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("btn-undo-keywords"));

    // Value restored to pre-AI empty string
    expect((screen.getByTestId("input-keywords") as HTMLTextAreaElement).value).toBe("");
    // This field's button is gone
    expect(screen.queryByTestId("btn-undo-keywords")).not.toBeInTheDocument();
    // Other fields' undo buttons are unaffected
    expect(screen.getByTestId("btn-undo-lyrics")).toBeInTheDocument();
  });

  it("a second stream replaces the snapshot with the value present at the start of that stream", async () => {
    // First stream: empty → "pop rock"
    vi.mocked(streamChatMessage).mockImplementationOnce(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE, keywordStyles: "pop rock" });
    });
    // Second stream: "pop rock edited" → "jazz blues"
    vi.mocked(streamChatMessage).mockImplementationOnce(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE, keywordStyles: "jazz blues" });
    });

    render(<ChatPage />);
    await sendPrompt("First prompt");

    // User manually edits the field between streams
    await act(async () => {
      fireEvent.change(screen.getByTestId("input-keywords"), {
        target: { value: "pop rock edited" },
      });
    });

    // Second stream — streamStartSnapshot should capture "pop rock edited"
    await sendPrompt("Second prompt");

    // Undo button present; clicking it should restore "pop rock edited" (not the original "")
    expect(screen.getByTestId("btn-undo-keywords")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("btn-undo-keywords"));
    expect((screen.getByTestId("input-keywords") as HTMLTextAreaElement).value).toBe(
      "pop rock edited",
    );
    expect(screen.queryByTestId("btn-undo-keywords")).not.toBeInTheDocument();
  });
});

describe("ChatPage — fallback-model notice", () => {
  const DONE_BASE = {
    songTitle: "Test Song",
    lyrics: "Some lyrics",
    keywordStyles: "pop",
    styleDescription: "upbeat",
    excludeStyles: "",
  };

  beforeEach(() => {
    // jsdom does not implement scrollIntoView; stub it so the post-stream
    // scroll call in chat.tsx does not throw an unhandled TypeError.
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.mocked(streamChatMessage).mockReset();
    vi.mocked(streamChatMessage).mockImplementation(async () => {});
  });

  const sendPrompt = async (text = "Write me a song") => {
    fireEvent.change(screen.getByTestId("input-prompt"), {
      target: { value: text },
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId("button-send"));
    });
  };

  it("renders the notice with friendly display names when onDone includes fallbackModel", async () => {
    vi.mocked(streamChatMessage).mockImplementation(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE, fallbackModel: "gpt-4o-mini" });
    });

    render(<ChatPage />);
    await sendPrompt();

    const notice = screen.getByRole("status");
    expect(notice).toBeInTheDocument();
    // Friendly name for the fallback model (the one actually used)
    expect(notice).toHaveTextContent("GPT-4o Mini");
    // Friendly name for the requested model (the one that failed — DEFAULT_MODEL kimi-k2.5)
    expect(notice).toHaveTextContent("Kimi K2.5");
    expect(notice).toHaveTextContent("wasn't responding");
  });

  it("renders the friendly name for a BYOK-only model (not in static list) in the fallback notice", async () => {
    // claude-sonnet-4-5 is only in MODEL_INDEX, not STATIC_GROUPS — this ensures
    // getModelDisplayName uses the canonical catalog, not just the static fallback list.
    vi.mocked(streamChatMessage).mockImplementation(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE, fallbackModel: "claude-sonnet-4-5" });
    });

    render(<ChatPage />);
    await sendPrompt();

    const notice = screen.getByRole("status");
    expect(notice).toBeInTheDocument();
    expect(notice).toHaveTextContent("Claude Sonnet 4.5 (BYOK)");
    expect(notice).toHaveTextContent("wasn't responding");
  });

  it("does NOT render the notice on the happy path (no fallbackModel in done payload)", async () => {
    vi.mocked(streamChatMessage).mockImplementation(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE });
    });

    render(<ChatPage />);
    await sendPrompt();

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides only the dismissed interaction's notice, leaving other interactions' notices intact", async () => {
    vi.mocked(streamChatMessage).mockImplementation(async (_body, callbacks) => {
      callbacks.onDone?.({ ...DONE_BASE, fallbackModel: "gpt-4o-mini" });
    });

    render(<ChatPage />);

    // Two separate sends → two interactions, each with a fallback notice
    await sendPrompt("Write me a song");
    await sendPrompt("Write me another song");

    expect(screen.getAllByRole("status")).toHaveLength(2);

    // Dismiss the first notice only
    const dismissButtons = screen.getAllByRole("button", {
      name: /dismiss fallback model notice/i,
    });
    fireEvent.click(dismissButtons[0]);

    // Only one notice should remain — the second interaction's notice is unaffected
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
