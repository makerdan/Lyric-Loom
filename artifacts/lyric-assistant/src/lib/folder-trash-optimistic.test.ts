import { describe, test, expect, beforeEach, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  getListFoldersQueryKey,
  getListSongsQueryKey,
  type Folder,
  type SavedSongList,
  type SavedSongSummary,
} from "@workspace/api-client-react";
import {
  applyOptimisticFolderDelete,
  rollbackOptimisticFolderDelete,
  buildFolderUndoPayload,
  orchestrateUndoFolderDelete,
} from "./folder-trash-optimistic";

/**
 * These tests guard the rollback contract for the folder-trash optimistic
 * update. The two scenarios we care about most:
 *   1. Happy-path optimism — folder + its songs disappear from the active
 *      caches and the songs appear in the trash cache.
 *   2. Rollback after a simulated server failure — every cache returns to
 *      its pre-mutation state, including the trash cache that we wrote
 *      to. This is the regression the task explicitly asks for.
 */

const FOLDER_A: Folder = {
  id: 1,
  parentId: null,
  name: "Folder A",
  color: "#fff",
  icon: "folder",
  sortOrder: 0,
  isSmart: false,
  smartFilter: null,
  createdAt: "2025-01-01T00:00:00.000Z",
};
const FOLDER_A_CHILD: Folder = { ...FOLDER_A, id: 2, parentId: 1, name: "Folder A child" };
const FOLDER_B: Folder = { ...FOLDER_A, id: 3, parentId: null, name: "Folder B" };

function makeSong(id: number, folderId: number | null): SavedSongSummary {
  return {
    id,
    songTitle: `Song ${id}`,
    snippet: "",
    keywordStyles: "",
    styleDescription: "",
    notes: "",
    excludeStyles: "",
    createdAt: "2025-01-01T00:00:00.000Z",
    folderId,
    isStarred: false,
    lastOpenedAt: null,
    isDeleted: false,
    deletedAt: null,
    originalFolderId: null,
    originalFolderName: null,
    branchCount: 0,
    explainerGeneratedAt: null,
    sunoUrl: null,
  };
}

function seed(qc: QueryClient) {
  // Folders: A (with child) and B.
  qc.setQueryData<Folder[]>(getListFoldersQueryKey(), [FOLDER_A, FOLDER_A_CHILD, FOLDER_B]);

  // Active list contains 4 songs: 2 in A, 1 in A's child, 1 in B.
  const activeSongs = [makeSong(10, 1), makeSong(11, 1), makeSong(12, 2), makeSong(13, 3)];
  qc.setQueryData<SavedSongList>(getListSongsQueryKey({ limit: 200 }), {
    items: activeSongs,
    total: activeSongs.length,
  });

  // Trash already contains an unrelated song so we can confirm we don't
  // clobber it on rollback.
  const trashed = makeSong(99, null);
  trashed.isDeleted = true;
  trashed.deletedAt = "2025-01-02T00:00:00.000Z";
  qc.setQueryData<SavedSongList>(getListSongsQueryKey({ view: "trash", limit: 200 }), {
    items: [trashed],
    total: 1,
  });
}

describe("buildFolderUndoPayload", () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seed(qc);
  });

  test("captures the deleted folder's own fields verbatim", () => {
    const payload = buildFolderUndoPayload(qc, FOLDER_A);

    expect(payload.folder.name).toBe("Folder A");
    expect(payload.folder.color).toBe("#fff");
    expect(payload.folder.icon).toBe("folder");
    expect(payload.folder.parentId).toBeNull();
    expect(payload.folder.sortOrder).toBe(0);
  });

  test("captures songs from the target folder and all its descendants", () => {
    // Folder A (id=1) owns songs 10, 11; its child (id=2) owns song 12.
    const payload = buildFolderUndoPayload(qc, FOLDER_A);

    expect(payload.songIds.sort((a, b) => a - b)).toEqual([10, 11, 12]);
  });

  test("does NOT include songs from unrelated folders", () => {
    // Folder B (id=3) owns song 13; deleting Folder A should not touch it.
    const payload = buildFolderUndoPayload(qc, FOLDER_A);

    expect(payload.songIds).not.toContain(13);
  });

  test("returns an empty songIds array when the folder has no songs", () => {
    // Folder B has song 13, but if we delete a leaf with no songs …
    // Use a fresh folder that doesn't own any cache entries.
    const emptyFolder: Folder = { ...FOLDER_A, id: 99, name: "Empty" };
    const payload = buildFolderUndoPayload(qc, emptyFolder);

    expect(payload.songIds).toEqual([]);
  });
});

describe("orchestrateUndoFolderDelete", () => {
  test("calls createFolder then restoreSong + moveSong for each song", async () => {
    const createdFolder: Folder = { ...FOLDER_A, id: 42, name: "Folder A" };

    const createFolder = vi.fn().mockResolvedValue(createdFolder);
    const restoreSong = vi.fn().mockResolvedValue(undefined);
    const moveSong = vi.fn().mockResolvedValue(undefined);

    const payload = {
      folder: {
        name: FOLDER_A.name,
        color: FOLDER_A.color,
        icon: FOLDER_A.icon,
        parentId: FOLDER_A.parentId,
        sortOrder: FOLDER_A.sortOrder,
      },
      songIds: [10, 11],
    };

    await orchestrateUndoFolderDelete(payload, { createFolder, restoreSong, moveSong });

    expect(createFolder).toHaveBeenCalledOnce();
    expect(createFolder).toHaveBeenCalledWith(payload.folder);

    // Each song should be restored then moved into the new folder (id=42).
    expect(restoreSong).toHaveBeenCalledTimes(2);
    expect(moveSong).toHaveBeenCalledTimes(2);
    expect(restoreSong).toHaveBeenNthCalledWith(1, 10);
    expect(moveSong).toHaveBeenNthCalledWith(1, 10, 42);
    expect(restoreSong).toHaveBeenNthCalledWith(2, 11);
    expect(moveSong).toHaveBeenNthCalledWith(2, 11, 42);
  });

  test("does nothing beyond createFolder when songIds is empty", async () => {
    const createdFolder: Folder = { ...FOLDER_A, id: 42, name: "Empty Folder" };
    const createFolder = vi.fn().mockResolvedValue(createdFolder);
    const restoreSong = vi.fn().mockResolvedValue(undefined);
    const moveSong = vi.fn().mockResolvedValue(undefined);

    await orchestrateUndoFolderDelete(
      {
        folder: {
          name: "Empty Folder",
          color: "#fff",
          icon: "folder",
          parentId: null,
          sortOrder: FOLDER_A.sortOrder,
        },
        songIds: [],
      },
      { createFolder, restoreSong, moveSong },
    );

    expect(createFolder).toHaveBeenCalledOnce();
    expect(restoreSong).not.toHaveBeenCalled();
    expect(moveSong).not.toHaveBeenCalled();
  });

  test("propagates createFolder errors so the caller can show an error toast", async () => {
    const createFolder = vi.fn().mockRejectedValue(new Error("Network error"));
    const restoreSong = vi.fn();
    const moveSong = vi.fn();

    await expect(
      orchestrateUndoFolderDelete(
        {
          folder: {
            name: "A",
            color: "#fff",
            icon: "folder",
            parentId: null,
            sortOrder: FOLDER_A.sortOrder,
          },
          songIds: [10],
        },
        { createFolder, restoreSong, moveSong },
      ),
    ).rejects.toThrow("Network error");

    expect(restoreSong).not.toHaveBeenCalled();
    expect(moveSong).not.toHaveBeenCalled();
  });
});

describe("folder-trash-optimistic", () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seed(qc);
  });

  test("optimistically removes the folder and moves its songs to trash", () => {
    applyOptimisticFolderDelete(qc, 1);

    const folders = qc.getQueryData<Folder[]>(getListFoldersQueryKey());
    expect(folders?.map((f) => f.id).sort()).toEqual([3]); // only Folder B remains

    const active = qc.getQueryData<SavedSongList>(getListSongsQueryKey({ limit: 200 }));
    expect(active?.items.map((s) => s.id).sort()).toEqual([13]);
    expect(active?.total).toBe(1);

    const trash = qc.getQueryData<SavedSongList>(
      getListSongsQueryKey({ view: "trash", limit: 200 }),
    );
    // Pre-existing song 99 + the three moved songs (10, 11, 12).
    expect(trash?.items.map((s) => s.id).sort((a, b) => a - b)).toEqual([10, 11, 12, 99]);
    expect(trash?.total).toBe(4);

    // The moved songs should carry the soft-delete metadata mirroring the server.
    const moved10 = trash?.items.find((s) => s.id === 10);
    expect(moved10?.isDeleted).toBe(true);
    expect(moved10?.originalFolderId).toBe(1);
    expect(moved10?.deletedAt).not.toBeNull();
  });

  test("rollback restores every touched cache to its pre-mutation state on simulated failure", () => {
    const foldersBefore = qc.getQueryData<Folder[]>(getListFoldersQueryKey());
    const activeBefore = qc.getQueryData<SavedSongList>(getListSongsQueryKey({ limit: 200 }));
    const trashBefore = qc.getQueryData<SavedSongList>(
      getListSongsQueryKey({ view: "trash", limit: 200 }),
    );

    const ctx = applyOptimisticFolderDelete(qc, 1);

    // Sanity: caches really did change before we roll back.
    expect(qc.getQueryData<Folder[]>(getListFoldersQueryKey())).not.toEqual(foldersBefore);

    // Simulate the server returning an error.
    rollbackOptimisticFolderDelete(qc, ctx);

    expect(qc.getQueryData<Folder[]>(getListFoldersQueryKey())).toEqual(foldersBefore);
    expect(qc.getQueryData<SavedSongList>(getListSongsQueryKey({ limit: 200 }))).toEqual(
      activeBefore,
    );
    expect(
      qc.getQueryData<SavedSongList>(getListSongsQueryKey({ view: "trash", limit: 200 })),
    ).toEqual(trashBefore);
  });

  test("rollback also restores the trash cache when it had no entry at all", () => {
    // Remove the trash cache entry completely so the helper has to snapshot
    // its absence and re-create that absence on rollback.
    qc.removeQueries({ queryKey: getListSongsQueryKey({ view: "trash", limit: 200 }) });
    expect(
      qc.getQueryData<SavedSongList>(getListSongsQueryKey({ view: "trash", limit: 200 })),
    ).toBeUndefined();

    const ctx = applyOptimisticFolderDelete(qc, 3); // Folder B (1 song, no descendants)

    rollbackOptimisticFolderDelete(qc, ctx);

    // Trash cache should still be undefined — rollback shouldn't conjure
    // an empty list where there was none.
    expect(
      qc.getQueryData<SavedSongList>(getListSongsQueryKey({ view: "trash", limit: 200 })),
    ).toBeUndefined();
    // And the active cache + folders should be back to their seed state.
    const active = qc.getQueryData<SavedSongList>(getListSongsQueryKey({ limit: 200 }));
    expect(active?.items.map((s) => s.id).sort((a, b) => a - b)).toEqual([10, 11, 12, 13]);
    const folders = qc.getQueryData<Folder[]>(getListFoldersQueryKey());
    expect(folders?.map((f) => f.id).sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });
});
