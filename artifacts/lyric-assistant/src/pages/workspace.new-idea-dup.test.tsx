/**
 * Tests for duplicate-name detection in NewIdeaDialog.
 *
 * Covers:
 *   1. No warning when the title field is empty.
 *   2. Amber warning appears when the typed title matches an existing song.
 *   3. No warning when the title is unique.
 *   4. The Save Idea button is NOT disabled when a duplicate exists (advisory only).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// ---------------------------------------------------------------------------
// Hoisted mocks
// ---------------------------------------------------------------------------

const { mockUseListSongs } = vi.hoisted(() => ({
  mockUseListSongs: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock("@/hooks/use-debounce", () => ({
  useDebounce: (v: unknown) => v,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@workspace/api-client-react", () => ({
  useListSongs: mockUseListSongs,
  useListFolders: () => ({ data: [], isLoading: false }),
  useListStarredSongs: () => ({ data: [], isLoading: false }),
  useListRecentSongs: () => ({ data: [], isLoading: false }),
  useSaveSong: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateFolder: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateFolder: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useDeleteFolder: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useMoveSong: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useRestoreFromTrash: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useEmptyTrash: () => ({ mutate: vi.fn(), isPending: false }),
  useGetSearchStatus: () => ({ data: { semanticSearchAvailable: false }, isLoading: false }),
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

vi.mock("@/components/workspace/FolderTree", () => ({
  FolderTree: () => null,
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
// Helpers
// ---------------------------------------------------------------------------

const EXISTING_SONG = {
  id: 1,
  songTitle: "Midnight Rain",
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

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function openCaptureIdeaDialog() {
  fireEvent.click(screen.getByRole("button", { name: /capture idea/i }));
}

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { WorkspacePage } from "./workspace";

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("NewIdeaDialog — duplicate name detection", () => {
  beforeEach(() => {
    mockUseListSongs.mockReturnValue({ data: { items: [], total: 0 }, isLoading: false });
  });

  it("shows no warning when the title field is empty", () => {
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <WorkspacePage />
      </QueryClientProvider>,
    );

    openCaptureIdeaDialog();

    expect(screen.queryByText(/another song already has this name/i)).not.toBeInTheDocument();
  });

  it("shows the amber warning when the typed title matches an existing song", async () => {
    mockUseListSongs.mockImplementation((params: { q?: string } | undefined) => {
      if (params?.q === "midnight rain") {
        return { data: { items: [EXISTING_SONG], total: 1 }, isLoading: false };
      }
      return { data: { items: [], total: 0 }, isLoading: false };
    });

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <WorkspacePage />
      </QueryClientProvider>,
    );

    openCaptureIdeaDialog();

    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Midnight Rain" },
    });

    await waitFor(() => {
      expect(screen.getByText(/another song already has this name/i)).toBeInTheDocument();
    });
  });

  it("shows no warning when the typed title is unique", async () => {
    mockUseListSongs.mockReturnValue({ data: { items: [], total: 0 }, isLoading: false });

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <WorkspacePage />
      </QueryClientProvider>,
    );

    openCaptureIdeaDialog();

    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Brand New Tune" },
    });

    await waitFor(() => {
      expect(screen.queryByText(/another song already has this name/i)).not.toBeInTheDocument();
    });
  });

  it("does NOT disable the Save Idea button when a duplicate exists (advisory only)", async () => {
    mockUseListSongs.mockImplementation((params: { q?: string } | undefined) => {
      if (params?.q === "midnight rain") {
        return { data: { items: [EXISTING_SONG], total: 1 }, isLoading: false };
      }
      return { data: { items: [], total: 0 }, isLoading: false };
    });

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <WorkspacePage />
      </QueryClientProvider>,
    );

    openCaptureIdeaDialog();

    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Midnight Rain" },
    });

    await waitFor(() => {
      expect(screen.getByText(/another song already has this name/i)).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: /save idea/i })).not.toBeDisabled();
  });
});
