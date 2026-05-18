/**
 * Regression tests for task #1003: Ctrl+V on root level (outside a folder)
 * moves the cut item to Unfiled (folderId: null).
 *
 * The section wrappers for Starred, Recently Opened, and Unfiled all
 * handle Ctrl+V by calling handleDrop(null, cutItem).  These tests verify:
 *
 *   1. Ctrl+V in the Unfiled section calls moveSong with folderId: null.
 *   2. Ctrl+V in the Starred section calls moveSong with folderId: null.
 *   3. Ctrl+V in the Recently Opened section calls moveSong with folderId: null.
 *   4. Ctrl+V without a prior cut (cutItem === null) does nothing.
 *   5. Plain 'v' (no Ctrl/Meta) does nothing.
 *   6. "Pasted to Unfiled" is announced via the aria-live region.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/* ------------------------------------------------------------------ */
/* Hoisted mock state                                                    */
/* ------------------------------------------------------------------ */

const { mockMoveSongMutate } = vi.hoisted(() => ({
  mockMoveSongMutate: vi.fn(),
}));

/* ------------------------------------------------------------------ */
/* Module mocks                                                          */
/* ------------------------------------------------------------------ */

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/components/ui/toast", () => ({
  ToastAction: React.forwardRef(
    (
      {
        children,
        onClick,
        altText: _altText,
        ...rest
      }: React.ButtonHTMLAttributes<HTMLButtonElement> & { altText?: string },
      ref: React.Ref<HTMLButtonElement>,
    ) => (
      <button ref={ref} {...rest} onClick={onClick}>
        {children}
      </button>
    ),
  ),
}));

const UNFILED_SONG = {
  id: 42,
  songTitle: "Unfiled Track",
  snippet: "",
  keywordStyles: "",
  styleDescription: "",
  notes: "",
  excludeStyles: "",
  createdAt: "2025-01-01T00:00:00.000Z",
  folderId: null,
  isStarred: false,
  lastOpenedAt: null,
  isDeleted: false,
  deletedAt: null,
  originalFolderId: null,
  originalFolderName: null,
  branchCount: 0,
  explainerGeneratedAt: null,
  sunoUrls: [],
  isIdea: false,
};

const STARRED_SONG = { ...UNFILED_SONG, id: 55, songTitle: "Starred Track", isStarred: true };
const RECENT_SONG = { ...UNFILED_SONG, id: 66, songTitle: "Recent Track" };

vi.mock("@workspace/api-client-react", () => ({
  useListSongs: () => ({
    data: { items: [UNFILED_SONG], total: 1 },
    isLoading: false,
  }),
  useListFolders: () => ({ data: [], isLoading: false }),
  useListStarredSongs: () => ({ data: [STARRED_SONG], isLoading: false }),
  useListRecentSongs: () => ({ data: [RECENT_SONG], isLoading: false }),
  useSaveSong: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateFolder: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useUpdateFolder: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
  useDeleteFolder: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
  useMoveSong: () => ({
    mutate: mockMoveSongMutate,
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useRestoreFromTrash: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useEmptyTrash: () => ({ mutate: vi.fn(), isPending: false }),
  useGetSearchStatus: () => ({ data: { semanticSearchAvailable: true }, isLoading: false }),
  getGetSearchStatusQueryKey: () => ["search-status"],
  getListSongsQueryKey: (params?: unknown) =>
    params !== undefined ? ["songs", params] : ["songs"],
  getListFoldersQueryKey: () => ["folders"],
  getListStarredSongsQueryKey: () => ["starred"],
  getListRecentSongsQueryKey: () => ["recent"],
  getExportFolderUrl: (id: number) => `/api/folders/${id}/export`,
  useImportSongs: () => ({ mutate: vi.fn(), isPending: false }),
  useExportSongsZip: () => ({ mutate: vi.fn(), isPending: false }),
}));

/**
 * Mock KeyboardSongList renders a focusable div that:
 *   - calls onCut({ type: 'song', id: songs[0].id }) on Ctrl+X so we can
 *     drive the cut state from outside
 *   - uses aria-label for section lookup in tests
 */
vi.mock("@/components/workspace/KeyboardSongList", () => ({
  KeyboardSongList: ({
    songs,
    onCut,
    ariaLabel,
  }: {
    songs: Array<{ id: number }>;
    onCut?: (item: { type: "song"; id: number }) => void;
    ariaLabel?: string;
  }) => (
    <div
      role="list"
      aria-label={ariaLabel}
      tabIndex={0}
      data-testid={`song-list-${ariaLabel}`}
      onKeyDown={(e: React.KeyboardEvent) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "x") {
          onCut?.({ type: "song", id: songs[0]?.id ?? 0 });
        }
      }}
    />
  ),
}));

vi.mock("@/components/workspace/FolderTree", () => ({
  FolderTree: () => <div data-testid="folder-tree" />,
}));
vi.mock("@/components/workspace/SongCardFull", () => ({
  SongCardFull: () => null,
}));
vi.mock("@/components/workspace/FolderDialog", () => ({
  FolderDialog: () => null,
}));
vi.mock("@/components/workspace/SmartFolderDialog", () => ({
  SmartFolderDialog: () => null,
}));
vi.mock("@/components/workspace/MoveSongDialog", () => ({
  MoveSongDialog: () => null,
}));
vi.mock("@/components/workspace/SunoLinksEditor", () => ({
  SunoLinksEditor: () => null,
}));

/* ------------------------------------------------------------------ */
/* Helpers                                                               */
/* ------------------------------------------------------------------ */

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

import { WorkspacePage } from "./workspace";

function renderPage() {
  const qc = makeQueryClient();
  render(
    <QueryClientProvider client={qc}>
      <WorkspacePage />
    </QueryClientProvider>,
  );
}

/* ------------------------------------------------------------------ */
/* Tests                                                                 */
/* ------------------------------------------------------------------ */

beforeEach(() => {
  mockMoveSongMutate.mockReset();
});

describe("WorkspacePage — Ctrl+V paste to Unfiled (task #1003)", () => {
  it("Ctrl+V in the Unfiled section calls moveSong with folderId: null", () => {
    renderPage();

    const list = screen.getByRole("list", { name: "Unfiled songs" });

    // 1. Cut the song via the mock KeyboardSongList's Ctrl+X handler.
    act(() => {
      fireEvent.keyDown(list, { key: "x", ctrlKey: true });
    });

    // 2. Ctrl+V bubbles from the list up to the section wrapper's onKeyDown.
    fireEvent.keyDown(list, { key: "v", ctrlKey: true });

    expect(mockMoveSongMutate).toHaveBeenCalledTimes(1);
    expect(mockMoveSongMutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 42, data: expect.objectContaining({ folderId: null }) }),
      expect.anything(),
    );
  });

  it("Ctrl+V in the Starred section calls moveSong with folderId: null", () => {
    renderPage();

    const list = screen.getByRole("list", { name: "Starred songs" });

    act(() => {
      fireEvent.keyDown(list, { key: "x", ctrlKey: true });
    });
    fireEvent.keyDown(list, { key: "v", ctrlKey: true });

    expect(mockMoveSongMutate).toHaveBeenCalledTimes(1);
    expect(mockMoveSongMutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 55, data: expect.objectContaining({ folderId: null }) }),
      expect.anything(),
    );
  });

  it("Ctrl+V in the Recently Opened section calls moveSong with folderId: null", () => {
    renderPage();

    const list = screen.getByRole("list", { name: "Recently opened songs" });

    act(() => {
      fireEvent.keyDown(list, { key: "x", ctrlKey: true });
    });
    fireEvent.keyDown(list, { key: "v", ctrlKey: true });

    expect(mockMoveSongMutate).toHaveBeenCalledTimes(1);
    expect(mockMoveSongMutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 66, data: expect.objectContaining({ folderId: null }) }),
      expect.anything(),
    );
  });

  it("Ctrl+V without a prior cut does nothing", () => {
    renderPage();

    const list = screen.getByRole("list", { name: "Unfiled songs" });

    // No Ctrl+X first — cutItem is null.
    fireEvent.keyDown(list, { key: "v", ctrlKey: true });

    expect(mockMoveSongMutate).not.toHaveBeenCalled();
  });

  it("plain 'v' (no Ctrl) does nothing even after a cut", () => {
    renderPage();

    const list = screen.getByRole("list", { name: "Unfiled songs" });

    act(() => {
      fireEvent.keyDown(list, { key: "x", ctrlKey: true });
    });
    fireEvent.keyDown(list, { key: "v" });

    expect(mockMoveSongMutate).not.toHaveBeenCalled();
  });

  it("announces 'Pasted to Unfiled' via the aria-live region after Ctrl+V", () => {
    renderPage();

    const list = screen.getByRole("list", { name: "Unfiled songs" });

    act(() => {
      fireEvent.keyDown(list, { key: "x", ctrlKey: true });
    });
    fireEvent.keyDown(list, { key: "v", ctrlKey: true });

    const liveRegion = document.getElementById("workspace-live-region");
    expect(liveRegion?.textContent).toBe("Pasted to Unfiled");
  });
});
