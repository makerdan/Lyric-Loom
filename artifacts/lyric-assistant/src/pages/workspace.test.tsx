/**
 * Tests for the folder-delete Undo toast flow in WorkspacePage.
 *
 * Covers:
 *   1. "Folder deleted" toast with an Undo action button appears after
 *      the user confirms deletion in the AlertDialog.
 *   2. Clicking Undo calls createFolder → restoreTrash → moveSong (in that
 *      order) for every song that was in the folder.
 *   3. Clicking Undo after the 5-second window has elapsed shows
 *      "Too late — restore songs from Trash" instead of running the
 *      restore mutations.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// ---------------------------------------------------------------------------
// Hoisted mock state — must be declared before vi.mock calls so Vitest can
// hoist the factories to the top of the file.
// ---------------------------------------------------------------------------

const {
  mockToast,
  mockDismiss,
  mockCreateFolderMutateAsync,
  mockRestoreTrashMutateAsync,
  mockMoveSongMutateAsync,
  mockDeleteFolderMutate,
} = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockDismiss: vi.fn(),
  mockCreateFolderMutateAsync: vi.fn(),
  mockRestoreTrashMutateAsync: vi.fn(),
  mockMoveSongMutateAsync: vi.fn(),
  mockDeleteFolderMutate: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

// Make ToastAction render as a plain button so we can click it outside of a
// Radix Toast provider in the separate action-element render step.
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

vi.mock("@workspace/api-client-react", () => ({
  useListSongs: () => ({ data: { items: [], total: 0 }, isLoading: false }),
  useListFolders: () => ({
    data: [
      {
        id: 1,
        name: "Test Folder",
        color: null,
        icon: null,
        parentId: null,
        sortOrder: "newest",
        isSmart: false,
        smartFilter: null,
        createdAt: "2025-01-01T00:00:00.000Z",
      },
    ],
    isLoading: false,
  }),
  useListStarredSongs: () => ({ data: [], isLoading: false }),
  useListRecentSongs: () => ({ data: [], isLoading: false }),
  useSaveSong: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateFolder: () => ({
    mutate: vi.fn(),
    mutateAsync: mockCreateFolderMutateAsync,
    isPending: false,
  }),
  useUpdateFolder: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
  useDeleteFolder: () => ({
    mutate: mockDeleteFolderMutate,
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
  useMoveSong: () => ({
    mutate: vi.fn(),
    mutateAsync: mockMoveSongMutateAsync,
    isPending: false,
  }),
  useRestoreFromTrash: () => ({
    mutate: vi.fn(),
    mutateAsync: mockRestoreTrashMutateAsync,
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

// Expose a delete-trigger button per folder so tests can open the AlertDialog
// without needing to navigate the full FolderTree UI.
vi.mock("@/components/workspace/FolderTree", () => ({
  FolderTree: ({
    onFolderDelete,
    folders,
  }: {
    onFolderDelete: (f: unknown) => void;
    folders: unknown[];
  }) => (
    <div data-testid="folder-tree">
      {(folders as Array<{ id: number; name: string }>).map((f) => (
        <button
          key={f.id}
          data-testid={`trigger-delete-folder-${f.id}`}
          onClick={() => onFolderDelete(f)}
        >
          Delete {f.name}
        </button>
      ))}
    </div>
  ),
}));

vi.mock("@/components/workspace/KeyboardSongList", () => ({
  KeyboardSongList: () => null,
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

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const TEST_FOLDER = {
  id: 1,
  name: "Test Folder",
  color: null,
  icon: null,
  parentId: null,
  sortOrder: "newest",
  isSmart: false,
  smartFilter: null,
  createdAt: "2025-01-01T00:00:00.000Z",
};

const TEST_SONG = {
  id: 101,
  songTitle: "Song One",
  snippet: "",
  keywordStyles: "",
  styleDescription: "",
  notes: "",
  excludeStyles: "",
  createdAt: "2025-01-01T00:00:00.000Z",
  folderId: 1,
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeQueryClient() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // Pre-seed caches so buildFolderUndoPayload can read them.
  qc.setQueryData(["folders"], [TEST_FOLDER]);
  qc.setQueryData(["songs"], { items: [TEST_SONG], total: 1 });
  return qc;
}

/** Open the AlertDialog for folder 1 via the mock FolderTree button. */
function openDeleteDialog() {
  fireEvent.click(screen.getByTestId("trigger-delete-folder-1"));
}

/** Confirm the delete by clicking the "Delete" button in the AlertDialog. */
function confirmDelete() {
  fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
}

/** Return the toast options from the first "Folder deleted" toast call. */
function getFolderDeletedToastOpts() {
  const call = mockToast.mock.calls.find(
    ([opts]: [{ title?: string }]) => opts?.title === "Folder deleted",
  );
  expect(call, "Expected a 'Folder deleted' toast to have been called").toBeDefined();
  return call![0] as {
    title: string;
    duration?: number;
    action?: React.ReactElement;
  };
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  mockToast.mockReset();
  mockDismiss.mockReset();
  mockDeleteFolderMutate.mockReset();
  mockCreateFolderMutateAsync.mockReset();
  mockRestoreTrashMutateAsync.mockReset();
  mockMoveSongMutateAsync.mockReset();

  // Default resolution values for the undo mutations.
  mockCreateFolderMutateAsync.mockResolvedValue({
    id: 99,
    name: "Test Folder",
    color: null,
    icon: null,
    parentId: null,
    sortOrder: "newest",
    isSmart: false,
    smartFilter: null,
    createdAt: "2025-01-01T00:00:00.000Z",
  });
  mockRestoreTrashMutateAsync.mockResolvedValue({});
  mockMoveSongMutateAsync.mockResolvedValue({});

  mockToast.mockReturnValue({ dismiss: mockDismiss, id: "toast-1", update: vi.fn() });
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Import the component after all vi.mock calls are registered
// ---------------------------------------------------------------------------

import { WorkspacePage } from "./workspace";

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("WorkspacePage — folder-delete Undo toast", () => {
  it("shows a 'Folder deleted' toast with an Undo action button after the user confirms delete", async () => {
    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <WorkspacePage />
      </QueryClientProvider>,
    );

    // FolderTree renders because we have one folder; open the delete dialog.
    openDeleteDialog();

    // AlertDialog should now be visible.
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    // Confirm deletion.
    confirmDelete();

    // Dialog closes immediately.
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    // The delete mutation was called.
    expect(mockDeleteFolderMutate).toHaveBeenCalledTimes(1);
    expect(mockDeleteFolderMutate).toHaveBeenCalledWith({ id: 1 });

    // A "Folder deleted" toast was shown with a 5-second duration.
    const opts = getFolderDeletedToastOpts();
    expect(opts.duration).toBe(5000);
    expect(opts.action).toBeDefined();

    // Render the action element in isolation and confirm "Undo" is present.
    const { getByRole } = render(opts.action!);
    expect(getByRole("button", { name: /undo/i })).toBeInTheDocument();
  });

  it("clicking Undo calls createFolder then restoreTrash then moveSong for each song", async () => {
    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <WorkspacePage />
      </QueryClientProvider>,
    );

    openDeleteDialog();
    confirmDelete();

    // Click the Undo button embedded in the toast action.
    const { getByRole } = render(getFolderDeletedToastOpts().action!);

    await act(async () => {
      fireEvent.click(getByRole("button", { name: /undo/i }));
    });

    // createFolder was called exactly once with the captured folder metadata.
    expect(mockCreateFolderMutateAsync).toHaveBeenCalledTimes(1);
    expect(mockCreateFolderMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: "Test Folder" }),
      }),
    );

    // restoreTrash was called once for the one song in the folder.
    expect(mockRestoreTrashMutateAsync).toHaveBeenCalledTimes(1);
    expect(mockRestoreTrashMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ type: "song", id: 101 }),
    );

    // moveSong was called once, targeting the new folder returned by createFolder (id 99).
    expect(mockMoveSongMutateAsync).toHaveBeenCalledTimes(1);
    expect(mockMoveSongMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ id: 101, data: expect.objectContaining({ folderId: 99 }) }),
    );

    // Verify order: createFolder must have been called before restoreTrash.
    const createOrder = mockCreateFolderMutateAsync.mock.invocationCallOrder[0];
    const restoreOrder = mockRestoreTrashMutateAsync.mock.invocationCallOrder[0];
    const moveOrder = mockMoveSongMutateAsync.mock.invocationCallOrder[0];
    expect(createOrder).toBeLessThan(restoreOrder);
    expect(restoreOrder).toBeLessThan(moveOrder);

    // A "Folder restored" success toast is shown.
    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledTimes(2);
      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Folder restored" }));
    });
  });

  it("clicking Undo after the 5-second window shows 'Too late' and skips the restore mutations", async () => {
    vi.useFakeTimers();

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <WorkspacePage />
      </QueryClientProvider>,
    );

    openDeleteDialog();
    confirmDelete();

    // Advance past the 5-second undo window.
    vi.advanceTimersByTime(6_000);

    const { getByRole } = render(getFolderDeletedToastOpts().action!);

    await act(async () => {
      fireEvent.click(getByRole("button", { name: /undo/i }));
    });

    // No restore mutations should have run.
    expect(mockCreateFolderMutateAsync).not.toHaveBeenCalled();
    expect(mockRestoreTrashMutateAsync).not.toHaveBeenCalled();
    expect(mockMoveSongMutateAsync).not.toHaveBeenCalled();

    // A "Too late" toast is shown instead (two calls: the initial delete toast
    // plus this one).
    expect(mockToast).toHaveBeenCalledTimes(2);
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Too late — restore songs from Trash",
      }),
    );
  });
});
