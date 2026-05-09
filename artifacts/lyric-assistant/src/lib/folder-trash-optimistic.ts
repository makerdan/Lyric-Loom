import type { QueryClient, QueryKey } from "@tanstack/react-query";
import {
  getListFoldersQueryKey,
  getListSongsQueryKey,
  type Folder,
  type SavedSongList,
  type SavedSongSummary,
} from "@workspace/api-client-react";

/**
 * Optimistic-update helpers for folder "trash" actions in the workspace.
 *
 * Background: deleting a folder is the closest folder analog to song
 * trash actions in this product — the folder disappears from the UI and
 * its songs (and any descendant folders' songs) move to the song trash
 * with isDeleted=true and originalFolderId pointing back at the source
 * folder. The server already does this transactionally; these helpers
 * mirror the same effect on the React Query cache so the UI updates
 * before the network round-trip completes.
 *
 * The helpers are split out of workspace.tsx so they can be unit-tested
 * directly with a real QueryClient — no React rendering required.
 */

export type FolderDeleteOptimisticContext = {
  /** Snapshot of the folders cache before the optimistic edit. */
  foldersSnapshot: Folder[] | undefined;
  /**
   * Snapshots of every song-list cache that we touched (active lists +
   * the trash list). Stored as raw [key, value] pairs so rollback can
   * restore each one verbatim, including caches we *added* the moved
   * songs into.
   */
  songSnapshots: Array<[QueryKey, SavedSongList | undefined]>;
};

const TRASH_KEY = getListSongsQueryKey({ view: "trash", limit: 200 });

function isTrashKey(key: QueryKey): boolean {
  return (key as unknown[]).some(
    (k) =>
      k !== null &&
      typeof k === "object" &&
      "view" in (k as object) &&
      (k as { view?: unknown }).view === "trash",
  );
}

/**
 * Compute the set of folder IDs affected by deleting `id` — the target
 * folder plus every transitive descendant. Uses the snapshot of the
 * folders cache (so it's deterministic against the same view the user
 * just clicked from).
 */
function collectAffectedFolderIds(allFolders: Folder[], id: number): Set<number> {
  const affected = new Set<number>([id]);
  // Iterate to a fixed point. Folder trees are small, so an O(n*depth)
  // loop is fine and avoids needing to build a child-index map.
  let added = true;
  while (added) {
    added = false;
    for (const f of allFolders) {
      if (f.parentId !== null && affected.has(f.parentId) && !affected.has(f.id)) {
        affected.add(f.id);
        added = true;
      }
    }
  }
  return affected;
}

/**
 * Apply the optimistic edits for "delete folder" to the given QueryClient
 * and return a context object that can be passed to
 * `rollbackOptimisticFolderDelete` to undo every edit on failure.
 *
 * Steps:
 *   1. Snapshot + remove the folder (and descendants) from the folders cache.
 *   2. Snapshot + remove their songs from every active song-list cache.
 *   3. Snapshot + insert those songs (marked deleted) into the trash cache,
 *      mirroring the server's soft-delete behavior.
 */
export function applyOptimisticFolderDelete(
  qc: QueryClient,
  id: number,
): FolderDeleteOptimisticContext {
  const songSnapshots: Array<[QueryKey, SavedSongList | undefined]> = [];

  const foldersSnapshot = qc.getQueryData<Folder[]>(getListFoldersQueryKey());
  const allFolders = foldersSnapshot ?? [];
  const affected = collectAffectedFolderIds(allFolders, id);

  // 1. Remove folder + descendants from the folders cache.
  qc.setQueryData<Folder[]>(getListFoldersQueryKey(), (data) =>
    data ? data.filter((f) => !affected.has(f.id)) : data,
  );

  // 2. Walk all song-list caches: snapshot first, then remove affected
  //    songs from non-trash caches. We collect the union of removed
  //    songs so step 3 can re-insert them into the trash cache.
  const removedById = new Map<number, SavedSongSummary>();
  const allCaches = qc.getQueriesData<SavedSongList>({ queryKey: getListSongsQueryKey() });
  const nowIso = new Date().toISOString();

  for (const [cacheKey, data] of allCaches) {
    songSnapshots.push([cacheKey, data]);
    if (!data) continue;
    if (isTrashKey(cacheKey)) continue;

    const removed = data.items.filter((s) => s.folderId !== null && affected.has(s.folderId));
    if (removed.length === 0) continue;

    for (const s of removed) {
      if (!removedById.has(s.id)) {
        removedById.set(s.id, {
          ...s,
          isDeleted: true,
          deletedAt: nowIso,
          originalFolderId: s.folderId,
        });
      }
    }

    qc.setQueryData<SavedSongList>(cacheKey, {
      ...data,
      items: data.items.filter((s) => !(s.folderId !== null && affected.has(s.folderId))),
      total: Math.max(0, data.total - removed.length),
    });
  }

  // 3. Insert the now-trashed songs into the trash cache, if it exists.
  //    If the trash cache wasn't already snapshotted in step 2 (because it
  //    had no entry at all), snapshot it now so rollback is symmetric.
  const trashSnapshotted = songSnapshots.some(([k]) => isTrashKey(k));
  const trashData = qc.getQueryData<SavedSongList>(TRASH_KEY);
  if (!trashSnapshotted) {
    songSnapshots.push([TRASH_KEY, trashData]);
  }

  if (trashData && removedById.size > 0) {
    const newSongs = Array.from(removedById.values()).filter(
      (s) => !trashData.items.some((x) => x.id === s.id),
    );
    if (newSongs.length > 0) {
      qc.setQueryData<SavedSongList>(TRASH_KEY, {
        ...trashData,
        items: [...newSongs, ...trashData.items],
        total: trashData.total + newSongs.length,
      });
    }
  }

  return { foldersSnapshot, songSnapshots };
}

// ── Undo payload ──────────────────────────────────────────────────────────

/**
 * Everything needed to undo a folder delete in the UI:
 *   - The deleted folder's own fields so it can be recreated exactly.
 *   - The IDs of the songs that were in the folder (and its descendants)
 *     so they can be restored from trash and re-filed.
 *
 * Build this with `buildFolderUndoPayload` BEFORE calling the delete
 * mutation — the caches will be wiped by the optimistic update.
 */
export interface FolderUndoPayload {
  folder: Pick<Folder, "name" | "color" | "icon" | "parentId" | "sortOrder">;
  songIds: number[];
}

/**
 * Capture the folder's metadata and the IDs of its songs from the
 * QueryClient caches.  Must be called before the delete mutation fires.
 */
export function buildFolderUndoPayload(qc: QueryClient, folder: Folder): FolderUndoPayload {
  const allFolders = qc.getQueryData<Folder[]>(getListFoldersQueryKey()) ?? [];
  const affected = collectAffectedFolderIds(allFolders, folder.id);

  const songIds = new Set<number>();
  const allCaches = qc.getQueriesData<SavedSongList>({ queryKey: getListSongsQueryKey() });
  for (const [, data] of allCaches) {
    if (!data) continue;
    for (const s of data.items) {
      if (s.folderId !== null && affected.has(s.folderId)) {
        songIds.add(s.id);
      }
    }
  }

  return {
    folder: {
      name: folder.name,
      color: folder.color,
      icon: folder.icon,
      parentId: folder.parentId,
      sortOrder: folder.sortOrder,
    },
    songIds: Array.from(songIds),
  };
}

// ── Undo orchestration ────────────────────────────────────────────────────

/**
 * Callbacks the caller must supply to execute the undo sequence.
 * Using callbacks instead of React mutation hooks keeps this function
 * pure (no React context required) and makes it unit-testable.
 */
export interface UndoFolderDeleteCallbacks {
  /** Create a new folder; must return the created Folder with its server ID. */
  createFolder: (
    data: Pick<Folder, "name" | "color" | "icon" | "parentId" | "sortOrder">,
  ) => Promise<Folder>;
  /** Restore a single trashed song (by ID) back to the active list. */
  restoreSong: (songId: number) => Promise<void>;
  /** Move a song (by ID) into the specified folder. */
  moveSong: (songId: number, folderId: number) => Promise<void>;
}

/**
 * Execute the undo sequence for a folder delete:
 *   1. Re-create the folder with the same metadata.
 *   2. For each song that was in the folder (or its descendants):
 *      a. Restore it from trash.
 *      b. Move it into the newly created folder.
 *
 * The function is intentionally framework-free so it can be tested in
 * plain Vitest without mounting any React components.
 */
export async function orchestrateUndoFolderDelete(
  payload: FolderUndoPayload,
  callbacks: UndoFolderDeleteCallbacks,
): Promise<void> {
  const newFolder = await callbacks.createFolder(payload.folder);

  for (const songId of payload.songIds) {
    await callbacks.restoreSong(songId);
    await callbacks.moveSong(songId, newFolder.id);
  }
}

/**
 * Restore every cache that `applyOptimisticFolderDelete` modified back
 * to its pre-mutation snapshot. Safe to call even if some caches were
 * already invalidated and refetched in the meantime — `setQueryData`
 * will simply replace them with the captured snapshot.
 */
export function rollbackOptimisticFolderDelete(
  qc: QueryClient,
  ctx: FolderDeleteOptimisticContext,
): void {
  // Folders first so that any code reading both caches in a single tick
  // sees a consistent pre-mutation state.
  qc.setQueryData<Folder[] | undefined>(getListFoldersQueryKey(), ctx.foldersSnapshot);
  for (const [cacheKey, snap] of ctx.songSnapshots) {
    qc.setQueryData<SavedSongList | undefined>(cacheKey, snap);
  }
}
