import { useState, useMemo, useRef, useCallback } from "react";
import { useDebounce } from "@/hooks/use-debounce";
import {
  FolderOpen,
  Loader2,
  Music2,
  Plus,
  X,
  Star,
  Clock,
  Trash2,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Filter,
  Search,
  ArrowUpDown,
  ChevronsUpDown,
  Lightbulb,
  Upload,
  Download,
  CheckSquare,
} from "lucide-react";
import { FilterChipTray, hasFilterToken, FILTER_CHIPS } from "@/components/FilterChipTray";
import { ImportSongsDialog, type ImportSongsDialogHandle } from "@/components/ImportSongsDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertTriangle } from "lucide-react";

import {
  useListSongs,
  useListFolders,
  useListStarredSongs,
  useListRecentSongs,
  useSaveSong,
  useCreateFolder,
  useUpdateFolder,
  useDeleteFolder,
  useMoveSong,
  useRestoreFromTrash,
  useEmptyTrash,
  useGetSearchStatus,
  useExportSongsZip,
  getGetSearchStatusQueryKey,
  getListSongsQueryKey,
  getListFoldersQueryKey,
  getListStarredSongsQueryKey,
  getListRecentSongsQueryKey,
  getExportFolderUrl,
  type SavedSongSummary,
  type SavedSongList,
  type Folder,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

import {
  applyOptimisticFolderDelete,
  rollbackOptimisticFolderDelete,
  buildFolderUndoPayload,
  orchestrateUndoFolderDelete,
  type FolderDeleteOptimisticContext,
  type FolderUndoPayload,
} from "@/lib/folder-trash-optimistic";
import { ToastAction } from "@/components/ui/toast";
import { FolderTree } from "@/components/workspace/FolderTree";
import { KeyboardSongList } from "@/components/workspace/KeyboardSongList";
import { SongCardFull } from "@/components/workspace/SongCardFull";
import { FolderDialog, type FolderDialogValues } from "@/components/workspace/FolderDialog";
import {
  SmartFolderDialog,
  type SmartFolderValues,
} from "@/components/workspace/SmartFolderDialog";
import { MoveSongDialog } from "@/components/workspace/MoveSongDialog";
import { SunoLinksEditor } from "@/components/workspace/SunoLinksEditor";
import { BookmarkChipTray } from "@/components/workspace/BookmarkChipTray";
import { usePersistedBookmarks } from "@/hooks/use-persisted-bookmarks";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

type SongFormFields = {
  songTitle: string;
  keywordStyles: string;
  styleDescription: string;
  lyrics: string;
  notes: string;
  excludeStyles: string;
  sunoUrls: string[];
};

const EMPTY_FORM: SongFormFields = {
  songTitle: "",
  keywordStyles: "",
  styleDescription: "",
  lyrics: "",
  notes: "",
  excludeStyles: "",
  sunoUrls: [],
};

/* ------------------------------------------------------------------ */
/* New Song Panel (inline form)                                         */
/* ------------------------------------------------------------------ */
function NewSongPanel({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const saveMutation = useSaveSong();
  const [fields, setFields] = useState<SongFormFields>(EMPTY_FORM);
  const set = (key: keyof SongFormFields) => (val: string) =>
    setFields((prev) => ({ ...prev, [key]: val }));

  const [styleBookmarks, setStyleBookmarks] = usePersistedBookmarks<{
    id: number;
    keyword: string;
  }>("lyric-loom-style-bookmarks", "/api/settings/bookmarks");

  const removeBookmark = useCallback(
    (id: number) => {
      const next = styleBookmarks.filter((bm) => bm.id !== id);
      setStyleBookmarks(next);
      // Sync immediately so the removal reaches the server even if the panel
      // closes before the hook's 800 ms debounce fires.  keepalive: true keeps
      // the request alive past component unmount (equivalent to sendBeacon).
      fetch("/api/settings/bookmarks", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: next }),
        keepalive: true,
      }).catch(() => {
        // Tolerated — if offline the hook's "online" retry will catch it.
      });
    },
    [styleBookmarks, setStyleBookmarks],
  );

  const appendBookmark = useCallback((keyword: string) => {
    setFields((prev) => {
      const existing = prev.keywordStyles.trim();
      const parts = existing
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (parts.includes(keyword.toLowerCase())) return prev;
      return { ...prev, keywordStyles: existing ? `${existing}, ${keyword}` : keyword };
    });
  }, []);

  const firstTitleLine = fields.songTitle.split("\n")[0]?.trim().toLowerCase() ?? "";
  const debouncedTitleLine = useDebounce(firstTitleLine, 350);

  // Server-side duplicate detection — works across the full library regardless of size.
  const dupParams = debouncedTitleLine ? { q: debouncedTitleLine, limit: 10 } : undefined;
  const { data: dupSearchData } = useListSongs(dupParams, {
    query: { queryKey: getListSongsQueryKey(dupParams), enabled: debouncedTitleLine.length > 0 },
  });
  const hasDuplicateName =
    debouncedTitleLine.length > 0 &&
    (dupSearchData?.items ?? []).some(
      (s: SavedSongSummary) =>
        s.songTitle.split("\n")[0]?.trim().toLowerCase() === debouncedTitleLine,
    );

  const hasUrlErrors = fields.sunoUrls.some((u) => {
    const t = u.trim();
    if (t.length === 0) return false;
    try {
      const parsed = new URL(t);
      return parsed.protocol !== "http:" && parsed.protocol !== "https:";
    } catch {
      return true;
    }
  });

  const handleSave = () => {
    saveMutation.mutate(
      { data: { ...fields, sunoUrls: fields.sunoUrls.filter((u) => u.trim().length > 0) } },
      {
        onSuccess: () => {
          toast({ title: "Song saved to Song Library" });
          queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
          onDone();
        },
        onError: (err) => {
          toast({ title: "Failed to save", description: err.message, variant: "destructive" });
        },
      },
    );
  };

  return (
    <div className="rounded-lg border border-primary/30 bg-card/50 p-5 space-y-4">
      <h2 className="text-sm font-semibold flex items-center gap-2">
        <Plus className="w-4 h-4 text-primary" />
        New Song
      </h2>
      <div className="space-y-3">
        {(
          [
            {
              key: "songTitle",
              label: "Song Title Options",
              ph: "Title option 1\nTitle option 2…",
              rows: 3,
            },
            {
              key: "keywordStyles",
              label: "Style (Keywords)",
              ph: "lo-fi, hip-hop, chill…",
              rows: 2,
            },
            {
              key: "styleDescription",
              label: "Style (Description)",
              ph: "A slow-burning lo-fi track…",
              rows: 2,
            },
            { key: "lyrics", label: "Lyrics", ph: "[Verse 1]\n…\n\n[Chorus]\n…", rows: 6 },
            { key: "notes", label: "Notes", ph: "Tempo ideas, references…", rows: 2 },
          ] as const
        ).map(({ key, label, ph, rows }) => (
          <div key={key} className="space-y-1">
            <label className="text-xs font-mono uppercase tracking-wider">{label}</label>
            <textarea
              value={fields[key]}
              onChange={(e) => set(key)(e.target.value)}
              placeholder={ph}
              rows={rows}
              className="w-full font-mono text-sm resize-y bg-transparent border border-border rounded-md px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {key === "songTitle" && hasDuplicateName && (
              <p className="flex items-center gap-1.5 text-xs text-amber-500">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                Another song already has this name
              </p>
            )}
            {key === "keywordStyles" && (
              <BookmarkChipTray
                bookmarks={styleBookmarks}
                onAppend={appendBookmark}
                onRemove={removeBookmark}
                className="pt-1"
              />
            )}
          </div>
        ))}
      </div>
      <SunoLinksEditor
        urls={fields.sunoUrls}
        onChange={(urls) => setFields((prev) => ({ ...prev, sunoUrls: urls }))}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onDone} disabled={saveMutation.isPending}>
          <X className="h-3.5 w-3.5 mr-1.5" />
          Cancel
        </Button>
        <Button size="sm" onClick={handleSave} disabled={saveMutation.isPending || hasUrlErrors}>
          {saveMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5 mr-1.5" />
          )}
          Save
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* New Idea Dialog (lightweight capture — title + notes only)          */
/* ------------------------------------------------------------------ */
function NewIdeaDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const saveMutation = useSaveSong();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");

  const firstTitleLine = title.split("\n")[0]?.trim().toLowerCase() ?? "";
  const debouncedTitleLine = useDebounce(firstTitleLine, 350);

  const dupParams = debouncedTitleLine ? { q: debouncedTitleLine, limit: 10 } : undefined;
  const { data: dupSearchData } = useListSongs(dupParams, {
    query: { queryKey: getListSongsQueryKey(dupParams), enabled: debouncedTitleLine.length > 0 },
  });
  const hasDuplicateName =
    debouncedTitleLine.length > 0 &&
    (dupSearchData?.items ?? []).some(
      (s: SavedSongSummary) =>
        s.songTitle.split("\n")[0]?.trim().toLowerCase() === debouncedTitleLine,
    );

  const handleSave = () => {
    saveMutation.mutate(
      {
        data: {
          songTitle: title.trim() || "Untitled idea",
          lyrics: "",
          keywordStyles: "",
          styleDescription: "",
          notes,
          excludeStyles: "",
          isIdea: true,
        },
      },
      {
        onSuccess: () => {
          toast({ title: "Idea saved to Song Library" });
          queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
          setTitle("");
          setNotes("");
          onClose();
        },
        onError: (err) => {
          toast({ title: "Failed to save idea", description: err.message, variant: "destructive" });
        },
      },
    );
  };

  const handleOpenChange = (v: boolean) => {
    if (!v) {
      setTitle("");
      setNotes("");
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-500" />
            Capture Idea
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="idea-title" className="text-xs font-mono uppercase tracking-wider">
              Title
            </Label>
            <Input
              id="idea-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="My song idea…"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSave();
                }
              }}
            />
            {hasDuplicateName && (
              <p className="flex items-center gap-1.5 text-xs text-amber-500">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                Another song already has this name
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="idea-notes" className="text-xs font-mono uppercase tracking-wider">
              Notes
            </Label>
            <Textarea
              id="idea-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Jot down melody ideas, lyrics, mood, references…"
              rows={5}
              className="resize-y"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saveMutation.isPending}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Lightbulb className="h-3.5 w-3.5 mr-1.5" />
            )}
            Save Idea
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Collapsible Section Heading                                          */
/* ------------------------------------------------------------------ */
function SectionHeading({
  icon,
  label,
  count,
  open,
  onToggle,
  action,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 select-none">
      <button
        onClick={onToggle}
        className="flex items-center gap-2 flex-1 min-w-0 py-1 text-left hover:text-foreground transition-colors"
      >
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        )}
        {icon}
        <span className="text-sm font-semibold">{label}</span>
        {count !== undefined && (
          <span className="text-xs text-muted-foreground font-normal ml-0.5">({count})</span>
        )}
      </button>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main WorkspacePage                                                   */
/* ------------------------------------------------------------------ */
export function WorkspacePage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  /* Search / sort */
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [searchInputFocused, setSearchInputFocused] = useState(false);

  /* Ideas filter & dialog */
  const [ideaFilter, setIdeaFilter] = useState(false);
  const [showNewIdeaDialog, setShowNewIdeaDialog] = useState(false);

  /* Data queries */
  const activeListParams = useMemo(
    () => ({
      limit: 200,
      ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
      ...(ideaFilter ? { isIdea: true } : {}),
    }),
    [searchQuery, ideaFilter],
  );
  const { data: activeListData, isLoading: songsLoading } = useListSongs(activeListParams);

  /* Search telemetry — derive searchEventId synchronously from the current
   * query response so SongCardFull always receives the right value in the same
   * render cycle. Evaluates to null immediately when the query is empty or
   * before the first response for a new query arrives. */
  const searchEventId = useMemo(
    () => (searchQuery.trim() ? (activeListData?._telemetry?.searchEventId ?? null) : null),
    [searchQuery, activeListData],
  );

  const { data: trashListData } = useListSongs({ view: "trash", limit: 200 });
  const { data: folders = [], isLoading: foldersLoading } = useListFolders();
  const { data: starredSongsRaw = [] } = useListStarredSongs();
  const { data: recentSongsRaw = [] } = useListRecentSongs();
  const starredSongs = ideaFilter ? starredSongsRaw.filter((s) => s.isIdea) : starredSongsRaw;
  const recentSongs = ideaFilter ? recentSongsRaw.filter((s) => s.isIdea) : recentSongsRaw;

  /* Derived lists */
  const activeSongs = useMemo<SavedSongSummary[]>(
    () => activeListData?.items ?? [],
    [activeListData],
  );
  const trashedSongs = useMemo<SavedSongSummary[]>(
    () => trashListData?.items ?? [],
    [trashListData],
  );
  const unfiledSongs = useMemo(() => activeSongs.filter((s) => s.folderId === null), [activeSongs]);
  const totalActiveCount = activeListData?.total ?? 0;

  const filteredUnfiled = useMemo(() => {
    // Search is server-side via the FTS query above; only sort here.
    const list = [...unfiledSongs];
    return list.sort((a, b) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return sortOrder === "newest" ? -diff : diff;
    });
  }, [unfiledSongs, sortOrder]);

  /* Mutations */
  const createFolderMutation = useCreateFolder();
  const updateFolderMutation = useUpdateFolder();
  // Delete folder: optimistically remove the folder (and descendants) from
  // the folders cache, move their songs to the trash cache, and roll back
  // every touched cache if the server rejects. Mirrors the song trash
  // patterns below so the UI feels instant. See folder-trash-optimistic.ts
  // for the cache surgery and its dedicated rollback test.
  const deleteFolderMutation = useDeleteFolder<Error, FolderDeleteOptimisticContext>({
    mutation: {
      onMutate: async ({ id }) => {
        await Promise.all([
          queryClient.cancelQueries({ queryKey: getListFoldersQueryKey() }),
          queryClient.cancelQueries({ queryKey: getListSongsQueryKey() }),
        ]);
        return applyOptimisticFolderDelete(queryClient, id);
      },
      onError: (err, _vars, context) => {
        if (context) rollbackOptimisticFolderDelete(queryClient, context);
        toast({
          title: "Failed to delete folder",
          description: err.message,
          variant: "destructive",
        });
      },
      onSettled: () => {
        invalidateAll();
      },
    },
  });

  // Restore: optimistically remove the song from the trash cache immediately,
  // and re-insert it into non-trash, non-search active-list caches so the
  // folder it belongs to re-populates before the network round-trip completes.
  // Item-level rollback: only the restored song is touched, so concurrent
  // restores on different songs don't clobber each other.
  const restoreTrashMutation = useRestoreFromTrash<
    Error,
    { snapshot: SavedSongSummary | null; trashIndex: number }
  >({
    mutation: {
      onMutate: async ({ id }) => {
        await queryClient.cancelQueries({ queryKey: getListSongsQueryKey() });

        const trashKey = getListSongsQueryKey({ view: "trash", limit: 200 });
        const trashData = queryClient.getQueryData<SavedSongList>(trashKey);
        const trashIndex = trashData?.items.findIndex((s) => s.id === id) ?? -1;
        const snapshot = trashIndex >= 0 ? (trashData?.items[trashIndex] ?? null) : null;

        // Remove from trash cache
        queryClient.setQueryData<SavedSongList>(trashKey, (data) =>
          data
            ? {
                ...data,
                items: data.items.filter((s) => s.id !== id),
                total: Math.max(0, data.total - 1),
              }
            : data,
        );

        // Add the restored song to non-trash, non-search active-list caches
        if (snapshot) {
          const restored: SavedSongSummary = { ...snapshot, isDeleted: false, deletedAt: null };
          const allCaches = queryClient.getQueriesData<SavedSongList>({
            queryKey: getListSongsQueryKey(),
          });
          for (const [cacheKey, data] of allCaches) {
            if (!data) continue;
            // Skip the trash view and any full-text-search caches
            const hasView = (cacheKey as unknown[]).some(
              (k) => k !== null && typeof k === "object" && "view" in (k as object),
            );
            const hasQ = (cacheKey as unknown[]).some(
              (k) => k !== null && typeof k === "object" && "q" in (k as object),
            );
            if (hasView || hasQ) continue;
            if (data.items.some((s) => s.id === id)) continue;
            queryClient.setQueryData<SavedSongList>(cacheKey, {
              ...data,
              items: [restored, ...data.items],
              total: data.total + 1,
            });
          }
        }

        return { snapshot, trashIndex };
      },
      onError: (err, { id }, context) => {
        // Restore the song back into the trash cache at its original position
        if (context?.snapshot) {
          const { snapshot, trashIndex } = context;
          queryClient.setQueryData<SavedSongList>(
            getListSongsQueryKey({ view: "trash", limit: 200 }),
            (data) => {
              if (!data) return data;
              if (data.items.some((s) => s.id === id)) return data;
              const items = data.items.slice();
              items.splice(Math.min(trashIndex, items.length), 0, snapshot);
              return { ...data, items, total: data.total + 1 };
            },
          );
        }
        // Undo the optimistic add from active-list caches only — must use
        // the same hasView/hasQ guard as onMutate so we don't clobber the
        // trash cache entry we just re-inserted above.
        const allCachesOnError = queryClient.getQueriesData<SavedSongList>({
          queryKey: getListSongsQueryKey(),
        });
        for (const [cacheKey, cacheData] of allCachesOnError) {
          if (!cacheData) continue;
          const hasView = (cacheKey as unknown[]).some(
            (k) => k !== null && typeof k === "object" && "view" in (k as object),
          );
          const hasQ = (cacheKey as unknown[]).some(
            (k) => k !== null && typeof k === "object" && "q" in (k as object),
          );
          if (hasView || hasQ) continue;
          if (!cacheData.items.some((s) => s.id === id)) continue;
          queryClient.setQueryData<SavedSongList>(cacheKey, {
            ...cacheData,
            items: cacheData.items.filter((s) => s.id !== id),
            total: Math.max(0, cacheData.total - 1),
          });
        }
        toast({ title: "Failed to restore", description: err.message, variant: "destructive" });
      },
      onSettled: () => {
        invalidateAll();
      },
    },
  });

  // Empty Trash: optimistically clear the trash cache immediately.
  // Whole-cache rollback is fine here because emptying trash is not concurrent
  // with other trash operations in normal usage.
  const emptyTrashMutation = useEmptyTrash<Error, { trashSnapshot: SavedSongList | undefined }>({
    mutation: {
      onMutate: async () => {
        await queryClient.cancelQueries({ queryKey: getListSongsQueryKey() });
        const trashKey = getListSongsQueryKey({ view: "trash", limit: 200 });
        const trashSnapshot = queryClient.getQueryData<SavedSongList>(trashKey);
        queryClient.setQueryData<SavedSongList>(trashKey, (data) =>
          data ? { ...data, items: [], total: 0 } : data,
        );
        return { trashSnapshot };
      },
      onError: (err, _, context) => {
        if (context?.trashSnapshot) {
          queryClient.setQueryData<SavedSongList>(
            getListSongsQueryKey({ view: "trash", limit: 200 }),
            context.trashSnapshot,
          );
        }
        toast({ title: "Failed to empty trash", description: err.message, variant: "destructive" });
      },
      onSettled: () => {
        invalidateAll();
      },
    },
  });

  // Move song: optimistically update the song's folderId in all cached lists
  // so it disappears from the source folder and appears in the destination
  // immediately. Rollback only the affected song on error.
  const moveSongMutation = useMoveSong<Error, { prevFolderId: number | null | undefined }>({
    mutation: {
      onMutate: async ({ id, data }) => {
        await Promise.all([
          queryClient.cancelQueries({ queryKey: getListSongsQueryKey() }),
          queryClient.cancelQueries({ queryKey: getListStarredSongsQueryKey() }),
          queryClient.cancelQueries({ queryKey: getListRecentSongsQueryKey() }),
        ]);
        let prevFolderId: number | null | undefined;
        const lists = queryClient.getQueriesData<SavedSongList>({
          queryKey: getListSongsQueryKey(),
        });
        for (const [, value] of lists) {
          const prev = value?.items.find((s) => s.id === id);
          if (prev) {
            prevFolderId = prev.folderId;
            break;
          }
        }

        const applyList = (data2?: SavedSongList) =>
          data2
            ? {
                ...data2,
                items: data2.items.map((s) =>
                  s.id === id ? { ...s, folderId: data.folderId } : s,
                ),
              }
            : data2;
        const applyArr = (list?: SavedSongSummary[]) =>
          list?.map((s) => (s.id === id ? { ...s, folderId: data.folderId } : s));
        queryClient.setQueriesData<SavedSongList>({ queryKey: getListSongsQueryKey() }, applyList);
        queryClient.setQueryData<SavedSongSummary[]>(getListStarredSongsQueryKey(), applyArr);
        queryClient.setQueryData<SavedSongSummary[]>(getListRecentSongsQueryKey(), applyArr);

        return { prevFolderId };
      },
      onError: (err, { id }, context) => {
        if (context && context.prevFolderId !== undefined) {
          const restoreList = (data2?: SavedSongList) =>
            data2
              ? {
                  ...data2,
                  items: data2.items.map((s) =>
                    s.id === id ? { ...s, folderId: context.prevFolderId! } : s,
                  ),
                }
              : data2;
          const restoreArr = (list?: SavedSongSummary[]) =>
            list?.map((s) => (s.id === id ? { ...s, folderId: context.prevFolderId! } : s));
          queryClient.setQueriesData<SavedSongList>(
            { queryKey: getListSongsQueryKey() },
            restoreList,
          );
          queryClient.setQueryData<SavedSongSummary[]>(getListStarredSongsQueryKey(), restoreArr);
          queryClient.setQueryData<SavedSongSummary[]>(getListRecentSongsQueryKey(), restoreArr);
        }
        toast({ title: "Failed to move song", description: err.message, variant: "destructive" });
      },
      onSettled: () => {
        queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListStarredSongsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListRecentSongsQueryKey() });
      },
    },
  });

  /* Section open/close state */
  const [showNewForm, setShowNewForm] = useState(false);
  const importDialogRef = useRef<ImportSongsDialogHandle>(null);

  /* Drag-and-drop import (page-level — distinct from the folder-tree drop handlers) */
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);

  const handlePageDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (Array.from(e.dataTransfer.types).includes("Files")) {
      dragCounter.current++;
      setIsDragging(true);
    }
  }, []);

  const handlePageDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current--;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDragging(false);
    }
  }, []);

  const handlePageDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const handlePageDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      dragCounter.current = 0;
      setIsDragging(false);

      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) return;

      const ACCEPTED = [".txt", ".md", ".json"];
      const accepted: File[] = [];
      const rejected: string[] = [];

      for (const file of files) {
        const ext = "." + (file.name.split(".").pop()?.toLowerCase() ?? "");
        if (ACCEPTED.includes(ext)) {
          accepted.push(file);
        } else {
          rejected.push(file.name);
        }
      }

      if (rejected.length > 0) {
        toast({
          title: "Unsupported file type",
          description: `${rejected.join(", ")} — only .txt, .md, and .json files are supported.`,
          variant: "destructive",
        });
      }

      if (accepted.length > 0) {
        await importDialogRef.current?.loadFiles(accepted);
      }
    },
    [toast],
  );
  const [starredOpen, setStarredOpen] = useState(true);
  const [recentOpen, setRecentOpen] = useState(true);
  const [unfiledOpen, setUnfiledOpen] = useState(true);
  const [trashOpen, setTrashOpen] = useState(false);

  /* Folder dialogs */
  const [folderDialog, setFolderDialog] = useState<{
    open: boolean;
    mode: "create" | "edit";
    folder?: Folder;
  }>({ open: false, mode: "create" });
  const [smartFolderDialog, setSmartFolderDialog] = useState(false);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<Folder | null>(null);

  /* Move dialogs */
  const [moveSongTarget, setMoveSongTarget] = useState<SavedSongSummary | null>(null);
  const [moveFolderTarget, setMoveFolderTarget] = useState<Folder | null>(null);

  /* Selection mode */
  const [selectedSongs, setSelectedSongs] = useState<Set<number>>(new Set());
  const selectMode = selectedSongs.size > 0;

  const exportZipMutation = useExportSongsZip();

  const handleSelectAll = useCallback(() => {
    setSelectedSongs(new Set(activeSongs.map((s) => s.id)));
  }, [activeSongs]);

  const handleExportSelected = useCallback(
    (format: "txt" | "md") => {
      const ids = Array.from(selectedSongs);
      exportZipMutation.mutate(
        { data: { ids, format } },
        {
          onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "songs.zip";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            toast({
              title: `${ids.length} song${ids.length !== 1 ? "s" : ""} exported`,
            });
            setSelectedSongs(new Set());
          },
          onError: (err) => {
            toast({
              title: "Export failed",
              description: err.message,
              variant: "destructive",
            });
          },
        },
      );
    },
    [selectedSongs, exportZipMutation, toast],
  );

  /* Collapse/expand all (ticker pattern for FolderTree) */
  const [collapseAllTick, setCollapseAllTick] = useState(0);
  const [expandAllTick, setExpandAllTick] = useState(0);

  /* Keyboard cut-and-paste state for folder tree items */
  const [cutItem, setCutItem] = useState<{ type: "song" | "folder"; id: number } | null>(null);

  /* Semantic search availability — polled every 60 s so the banner
     disappears automatically if the server is fixed and restarted. */
  const { data: searchStatusData } = useGetSearchStatus({
    query: {
      queryKey: getGetSearchStatusQueryKey(),
      refetchInterval: 60_000,
      staleTime: 30_000,
    },
  });
  const [searchBannerDismissed, setSearchBannerDismissed] = useState(false);
  const showSemanticSearchBanner =
    !searchBannerDismissed && searchStatusData?.semanticSearchAvailable === false;

  /* Accessibility live region */
  const announceRef = useRef<((msg: string) => void) | null>(null);
  announceRef.current = (msg: string) => {
    const el = document.getElementById("workspace-live-region");
    if (el) el.textContent = msg;
  };

  /* ---- Invalidate helpers ---- */
  const invalidateAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListFoldersQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListStarredSongsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListRecentSongsQueryKey() });
  }, [queryClient]);

  /* ---- Folder operations ---- */
  const handleCreateFolder = (values: FolderDialogValues) => {
    createFolderMutation.mutate(
      {
        data: {
          name: values.name,
          color: values.color,
          icon: values.icon,
          sortOrder: values.sortOrder,
        },
      },
      {
        onSuccess: () => {
          toast({ title: "Folder created" });
          setFolderDialog({ open: false, mode: "create" });
          invalidateAll();
        },
        onError: (err) => {
          toast({
            title: "Failed to create folder",
            description: err.message,
            variant: "destructive",
          });
        },
      },
    );
  };

  const handleEditFolder = (values: FolderDialogValues) => {
    if (!folderDialog.folder) return;
    updateFolderMutation.mutate(
      {
        id: folderDialog.folder.id,
        data: {
          name: values.name,
          color: values.color,
          icon: values.icon,
          sortOrder: values.sortOrder,
        },
      },
      {
        onSuccess: () => {
          toast({ title: "Folder updated" });
          setFolderDialog({ open: false, mode: "edit" });
          invalidateAll();
        },
        onError: (err) => {
          toast({
            title: "Failed to update folder",
            description: err.message,
            variant: "destructive",
          });
        },
      },
    );
  };

  const handleCreateSmartFolder = (values: SmartFolderValues) => {
    createFolderMutation.mutate(
      {
        data: {
          name: values.name,
          color: values.color,
          icon: values.icon,
          isSmart: true,
          smartFilter: values.smartFilter as Record<string, unknown>,
        },
      },
      {
        onSuccess: () => {
          toast({ title: "Smart folder created" });
          setSmartFolderDialog(false);
          invalidateAll();
        },
        onError: (err) => {
          toast({
            title: "Failed to create smart folder",
            description: err.message,
            variant: "destructive",
          });
        },
      },
    );
  };

  const handleUndoFolderDelete = async (payload: FolderUndoPayload) => {
    try {
      await orchestrateUndoFolderDelete(payload, {
        createFolder: (data) =>
          createFolderMutation.mutateAsync({
            data: {
              name: data.name,
              color: data.color,
              icon: data.icon,
              parentId: data.parentId,
              sortOrder: data.sortOrder,
            },
          }),
        restoreSong: (songId) =>
          restoreTrashMutation.mutateAsync({ type: "song", id: songId }).then(() => undefined),
        moveSong: (songId, folderId) =>
          moveSongMutation.mutateAsync({ id: songId, data: { folderId } }).then(() => undefined),
      });
      toast({ title: "Folder restored" });
      invalidateAll();
    } catch (err) {
      toast({
        title: "Failed to restore folder",
        description: err instanceof Error ? err.message : "Please try again",
        variant: "destructive",
      });
    }
  };

  const handleDeleteFolder = () => {
    if (!deleteFolderTarget) return;
    const folder = deleteFolderTarget;
    const folderId = folder.id;

    // Capture the undo payload while the folder and its songs are still
    // visible in the QueryClient cache (before the optimistic update fires).
    const undoPayload = buildFolderUndoPayload(queryClient, folder);

    // Close dialog immediately for instant feel.
    setDeleteFolderTarget(null);

    // Record the deadline before creating the toast so the closure captures it.
    const undoDeadlineMs = Date.now() + 5_000;

    const { dismiss } = toast({
      title: "Folder deleted",
      // Auto-dismiss after 5 s so the Undo window is clearly time-bounded.
      duration: 5000,
      action: (
        <ToastAction
          altText="Undo folder delete"
          data-testid="undo-folder-delete"
          onClick={() => {
            dismiss();
            if (Date.now() > undoDeadlineMs) {
              toast({ title: "Too late — restore songs from Trash" });
              return;
            }
            void handleUndoFolderDelete(undoPayload);
          }}
        >
          Undo
        </ToastAction>
      ),
    });

    // Mutation handles optimistic cache updates, rollback on error, and
    // the error toast — nothing extra needed here.
    deleteFolderMutation.mutate({ id: folderId });
  };

  const handleFolderMove = (folder: Folder) => {
    setMoveFolderTarget(folder);
  };

  const handleFolderMoveConfirm = (targetFolderId: number | null) => {
    if (!moveFolderTarget) return;
    updateFolderMutation.mutate(
      { id: moveFolderTarget.id, data: { parentId: targetFolderId } },
      {
        onSuccess: () => {
          toast({ title: "Folder moved" });
          setMoveFolderTarget(null);
          invalidateAll();
        },
        onError: (err) => {
          toast({
            title: "Failed to move folder",
            description: err.message,
            variant: "destructive",
          });
        },
      },
    );
  };

  const handleFolderExport = (folder: Folder) => {
    const url = getExportFolderUrl(folder.id);
    window.open(url, "_blank");
  };

  const handleDrop = (
    targetFolderId: number | null,
    source?: { type: "song" | "folder"; id: number },
  ) => {
    if (!source) return;
    if (source.type === "song") {
      toast({ title: "Song moved" });
      moveSongMutation.mutate(
        { id: source.id, data: { folderId: targetFolderId } },
        { onSuccess: () => setCutItem(null) },
      );
    } else {
      updateFolderMutation.mutate(
        { id: source.id, data: { parentId: targetFolderId } },
        {
          onSuccess: () => {
            setCutItem(null);
            toast({ title: "Folder moved" });
            invalidateAll();
          },
          onError: (err) => {
            toast({
              title: "Failed to move folder",
              description: err.message,
              variant: "destructive",
            });
          },
        },
      );
    }
  };

  /* ---- Song move ---- */
  const handleMoveSongConfirm = (targetFolderId: number | null) => {
    if (!moveSongTarget) return;
    const songId = moveSongTarget.id;
    // Close dialog and toast immediately for instant feel; hook handles
    // optimistic cache update, rollback, and error toast.
    setMoveSongTarget(null);
    toast({ title: "Song moved" });
    moveSongMutation.mutate({ id: songId, data: { folderId: targetFolderId } });
  };

  /* ---- Trash operations ---- */
  const handleRestoreSong = (song: SavedSongSummary) => {
    // Toast immediately; optimistic update is handled in onMutate,
    // rollback + error toast in onError, background refresh in onSettled.
    toast({ title: "Song restored" });
    restoreTrashMutation.mutate({ type: "song", id: song.id });
  };

  const handleEmptyTrash = () => {
    toast({ title: "Trash emptied" });
    emptyTrashMutation.mutate(undefined);
  };

  /* ---- Selection ---- */
  const handleToggleSelect = (song: SavedSongSummary, shift?: boolean) => {
    setSelectedSongs((prev) => {
      const next = new Set(prev);
      if (next.has(song.id)) {
        next.delete(song.id);
      } else {
        next.add(song.id);
      }
      return next;
    });
    void shift;
  };

  const renderSong = (song: SavedSongSummary, _folderId: number | null) => (
    <SongCardFull
      key={song.id}
      song={song}
      onMoveRequest={(s) => setMoveSongTarget(s)}
      isSelected={selectedSongs.has(song.id)}
      onToggleSelect={handleToggleSelect}
      selectMode={selectMode}
      announceRef={announceRef}
      searchEventId={searchEventId}
      searchPosition={activeSongs.indexOf(song)}
    />
  );

  const isLoading = songsLoading || foldersLoading;

  /* ---------------------------------------------------------------- */
  return (
    <div
      className="flex flex-col h-full overflow-y-auto p-8 pb-[50vh] bg-background"
      onDragEnter={handlePageDragEnter}
      onDragLeave={handlePageDragLeave}
      onDragOver={handlePageDragOver}
      onDrop={handlePageDrop}
    >
      {/* Drag-and-drop import overlay */}
      {isDragging && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm pointer-events-none"
        >
          <div className="flex flex-col items-center gap-4 text-center px-8 py-10 rounded-2xl border-2 border-dashed border-primary/70 bg-card/80 shadow-xl">
            <Upload className="w-12 h-12 text-primary" />
            <p className="text-xl font-semibold text-primary">Drop files to import</p>
            <p className="text-sm text-muted-foreground">.txt, .md, or .json files accepted</p>
          </div>
        </div>
      )}

      {/* Accessibility live region */}
      <div id="workspace-live-region" role="status" aria-live="polite" className="sr-only" />

      <div className="max-w-3xl mx-auto w-full space-y-6">
        {/* ---- Header ---- */}
        <div className="flex items-center gap-3">
          <FolderOpen className="w-6 h-6 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">Song Library</h1>
          <div className="ml-auto flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => importDialogRef.current?.trigger()}
            >
              <Upload className="w-4 h-4" />
              Import
            </Button>

            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => setShowNewIdeaDialog(true)}
            >
              <Lightbulb className="w-4 h-4" />
              Capture Idea
            </Button>

            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => setShowNewForm((v) => !v)}
            >
              {showNewForm ? (
                <>
                  <X className="w-4 h-4" />
                  Cancel
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  New Song
                </>
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="gap-2">
                  <FolderPlus className="w-4 h-4" />
                  New Folder
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setFolderDialog({ open: true, mode: "create" })}>
                  <FolderPlus className="w-4 h-4 mr-2" />
                  New Folder
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSmartFolderDialog(true)}>
                  <Filter className="w-4 h-4 mr-2" />
                  New Smart Folder
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <p className="text-muted-foreground text-sm -mt-3">
          Your saved songs and lyric drafts, organized into folders.
        </p>

        {/* ---- New Song Panel ---- */}
        {showNewForm && <NewSongPanel onDone={() => setShowNewForm(false)} />}

        {/* ---- Search + Sort + Collapse/Expand ---- */}
        {!isLoading && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                <Input
                  type="search"
                  placeholder="Search songs… or use filters below"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => setSearchInputFocused(true)}
                  onBlur={() => setSearchInputFocused(false)}
                  className="pl-8 h-9 text-sm"
                />
              </div>
              <Button
                variant={ideaFilter ? "default" : "outline"}
                size="sm"
                className="h-9 gap-1.5 shrink-0"
                onClick={() => setIdeaFilter((v) => !v)}
                title={ideaFilter ? "Showing ideas only — click to clear" : "Filter to ideas only"}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span className="text-xs">Ideas</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 shrink-0"
                onClick={() => setSortOrder((o) => (o === "newest" ? "oldest" : "newest"))}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span className="text-xs">{sortOrder === "newest" ? "Newest" : "Oldest"}</span>
              </Button>
              {activeSongs.length > 0 && (
                <Button
                  variant={selectMode ? "default" : "outline"}
                  size="sm"
                  className="h-9 gap-1.5 shrink-0"
                  onClick={handleSelectAll}
                  title="Select all visible songs"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span className="text-xs">Select all</span>
                </Button>
              )}
              {folders.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-9 gap-1.5 shrink-0">
                      <ChevronsUpDown className="w-3.5 h-3.5" />
                      <span className="text-xs">All Folders</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setExpandAllTick((n) => n + 1)}>
                      Expand All
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setCollapseAllTick((n) => n + 1)}>
                      Collapse All
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            {/* ---- Search Filter Chips ---- */}
            {(searchInputFocused ||
              !searchQuery.trim() ||
              FILTER_CHIPS.some(({ token }) => hasFilterToken(searchQuery, token))) && (
              <FilterChipTray query={searchQuery} onQueryChange={setSearchQuery} />
            )}
          </div>
        )}

        {/* ---- Semantic Search Degraded Banner ---- */}
        {showSemanticSearchBanner && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-start gap-2.5 px-3 py-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-300"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <p className="text-xs leading-relaxed flex-1">
              <strong>Smart search temporarily limited.</strong> Semantic (meaning-based) search is
              unavailable right now — results are based on tags and keywords only.
            </p>
            <button
              type="button"
              aria-label="Dismiss search warning"
              onClick={() => setSearchBannerDismissed(true)}
              className="shrink-0 text-amber-600 hover:text-amber-900 dark:text-amber-400 dark:hover:text-amber-100 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ---- Selection Bar ---- */}
        {selectMode && (
          <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-primary/10 border border-primary/20">
            <span className="text-sm font-medium text-primary">{selectedSongs.size} selected</span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  className="h-7 text-xs gap-1.5"
                  disabled={exportZipMutation.isPending}
                >
                  {exportZipMutation.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Export selected
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onClick={() => handleExportSelected("txt")}>
                  Export as .txt
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExportSelected("md")}>
                  Export as .md
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-7 text-xs"
              onClick={() => setSelectedSongs(new Set())}
            >
              <X className="w-3.5 h-3.5 mr-1" />
              Deselect all
            </Button>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground py-8">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">Loading…</span>
          </div>
        ) : (
          <>
            {/* ---- Starred ---- */}
            {starredSongs.length > 0 && (
              <section
                className="space-y-2"
                onKeyDown={(e) => {
                  if (e.key === "Escape" && cutItem) {
                    setCutItem(null);
                    announceRef.current?.("Cut cancelled");
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key === "v" && cutItem) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDrop(null, cutItem);
                    announceRef.current?.("Pasted to Unfiled");
                  }
                }}
              >
                <SectionHeading
                  icon={<Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />}
                  label="Starred"
                  count={starredSongs.length}
                  open={starredOpen}
                  onToggle={() => setStarredOpen((v) => !v)}
                />
                {starredOpen && (
                  <KeyboardSongList
                    songs={starredSongs}
                    renderSong={renderSong}
                    folderIdOf={(s) => s.folderId}
                    ariaLabel="Starred songs"
                    cutItemId={cutItem}
                    onCut={setCutItem}
                    announceRef={announceRef}
                  />
                )}
              </section>
            )}

            {/* ---- Recently Opened ---- */}
            {recentSongs.length > 0 && (
              <section
                className="space-y-2"
                onKeyDown={(e) => {
                  if (e.key === "Escape" && cutItem) {
                    setCutItem(null);
                    announceRef.current?.("Cut cancelled");
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key === "v" && cutItem) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDrop(null, cutItem);
                    announceRef.current?.("Pasted to Unfiled");
                  }
                }}
              >
                <SectionHeading
                  icon={<Clock className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                  label="Recently Opened"
                  count={recentSongs.length}
                  open={recentOpen}
                  onToggle={() => setRecentOpen((v) => !v)}
                />
                {recentOpen && (
                  <KeyboardSongList
                    songs={recentSongs}
                    renderSong={renderSong}
                    folderIdOf={(s) => s.folderId}
                    ariaLabel="Recently opened songs"
                    cutItemId={cutItem}
                    onCut={setCutItem}
                    announceRef={announceRef}
                  />
                )}
              </section>
            )}

            {/* ---- My Folders (FolderTree) ---- */}
            {folders.length > 0 ? (
              <section className="space-y-2">
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="text-sm font-semibold">My Folders</span>
                  <span className="text-xs text-muted-foreground">({folders.length})</span>
                </div>
                <div
                  className="border border-border rounded-lg p-2 bg-card/30"
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && cutItem) {
                      setCutItem(null);
                      announceRef.current?.("Cut cancelled");
                    }
                  }}
                >
                  <FolderTree
                    folders={folders}
                    songs={activeSongs}
                    renderSong={renderSong}
                    onFolderEdit={(folder) => setFolderDialog({ open: true, mode: "edit", folder })}
                    onFolderDelete={(folder) => setDeleteFolderTarget(folder)}
                    onFolderMove={handleFolderMove}
                    onFolderExport={handleFolderExport}
                    collapseAll={collapseAllTick}
                    expandAll={expandAllTick}
                    announceRef={announceRef}
                    cutItemId={cutItem}
                    onCut={setCutItem}
                    onPaste={handleDrop}
                  />
                </div>
              </section>
            ) : (
              !showNewForm &&
              totalActiveCount === 0 && (
                <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
                    <Music2 className="w-8 h-8 text-primary" />
                  </div>
                  <h2 className="text-xl font-semibold">No saved songs yet</h2>
                  <p className="text-muted-foreground max-w-sm text-sm">
                    Click <strong>New Song</strong> to add one manually, or save a session from the
                    Studio.
                  </p>
                </div>
              )
            )}

            {/* ---- Unfiled ---- */}
            {filteredUnfiled.length > 0 && (
              <section
                className="space-y-2"
                onKeyDown={(e) => {
                  if (e.key === "Escape" && cutItem) {
                    setCutItem(null);
                    announceRef.current?.("Cut cancelled");
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key === "v" && cutItem) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDrop(null, cutItem);
                    announceRef.current?.("Pasted to Unfiled");
                  }
                }}
              >
                <SectionHeading
                  icon={<Music2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                  label="Unfiled"
                  count={filteredUnfiled.length}
                  open={unfiledOpen}
                  onToggle={() => setUnfiledOpen((v) => !v)}
                />
                {unfiledOpen && (
                  <KeyboardSongList
                    songs={filteredUnfiled}
                    renderSong={renderSong}
                    folderIdOf={() => null}
                    ariaLabel="Unfiled songs"
                    cutItemId={cutItem}
                    onCut={setCutItem}
                    announceRef={announceRef}
                  />
                )}
              </section>
            )}

            {/* ---- Trash ---- */}
            {trashedSongs.length > 0 && (
              <section className="space-y-2">
                <SectionHeading
                  icon={<Trash2 className="w-3.5 h-3.5 text-destructive shrink-0" />}
                  label="Trash"
                  count={trashedSongs.length}
                  open={trashOpen}
                  onToggle={() => setTrashOpen((v) => !v)}
                  action={
                    trashOpen && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={handleEmptyTrash}
                      >
                        Empty Trash
                      </Button>
                    )
                  }
                />
                {trashOpen && (
                  <div className="space-y-1.5 pl-5">
                    {trashedSongs.map((song) => {
                      // Determine the label for where this song came from.
                      // originalFolderName is written at delete time (denormalized);
                      // we check the live folders list to decide whether to suffix
                      // "(deleted)" — the folder may still exist if the song was
                      // individually trashed rather than trashed via a folder delete.
                      const folderStillExists =
                        song.originalFolderId != null &&
                        folders.some((f) => f.id === song.originalFolderId);
                      const folderLabel =
                        song.originalFolderId == null
                          ? "Unfiled"
                          : song.originalFolderName
                            ? folderStillExists
                              ? song.originalFolderName
                              : `${song.originalFolderName} (deleted)`
                            : folderStillExists
                              ? (folders.find((f) => f.id === song.originalFolderId)?.name ??
                                "Unknown folder")
                              : `Folder #${song.originalFolderId} (deleted)`;
                      return (
                        <div
                          key={song.id}
                          className="flex items-center gap-3 px-3 py-2 rounded-lg border border-border bg-card/30 opacity-60 hover:opacity-80 transition-opacity"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-destructive shrink-0" />
                          <div className="flex flex-col min-w-0 flex-1">
                            <span className="text-sm truncate">
                              {song.songTitle.split("\n")[0] || "Untitled"}
                            </span>
                            <span className="text-xs text-muted-foreground truncate">
                              from {folderLabel}
                            </span>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs shrink-0"
                            onClick={() => handleRestoreSong(song)}
                          >
                            Restore
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {/* ---- Dialogs ---- */}

      {/* Create / Edit Folder */}
      <FolderDialog
        key={folderDialog.folder?.id ?? "create"}
        open={folderDialog.open}
        onOpenChange={(open) => setFolderDialog((d) => ({ ...d, open }))}
        mode={folderDialog.mode}
        initial={
          folderDialog.folder
            ? {
                name: folderDialog.folder.name,
                color: folderDialog.folder.color,
                icon: folderDialog.folder.icon,
                sortOrder: folderDialog.folder.sortOrder,
              }
            : undefined
        }
        onSave={folderDialog.mode === "create" ? handleCreateFolder : handleEditFolder}
        isSaving={createFolderMutation.isPending || updateFolderMutation.isPending}
      />

      {/* Smart Folder */}
      <SmartFolderDialog
        open={smartFolderDialog}
        onOpenChange={setSmartFolderDialog}
        onSave={handleCreateSmartFolder}
        isSaving={createFolderMutation.isPending}
      />

      {/* Delete Folder confirm */}
      <AlertDialog
        open={!!deleteFolderTarget}
        onOpenChange={(open) => !open && setDeleteFolderTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder?</AlertDialogTitle>
            <AlertDialogDescription>
              This will delete the folder <strong>&ldquo;{deleteFolderTarget?.name}&rdquo;</strong>.
              Songs inside will become unfiled. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteFolder}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              disabled={deleteFolderMutation.isPending}
            >
              {deleteFolderMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : null}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* New Idea Dialog */}
      <NewIdeaDialog open={showNewIdeaDialog} onClose={() => setShowNewIdeaDialog(false)} />

      {/* Bulk Import Dialog */}
      <ImportSongsDialog
        ref={importDialogRef}
        onSuccess={(count) => {
          void queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
          toast({
            title: `${count} song${count !== 1 ? "s" : ""} imported to your Song Library`,
          });
        }}
      />

      {/* Move Song */}
      <MoveSongDialog
        key={moveSongTarget?.id ?? "no-song"}
        open={!!moveSongTarget}
        onOpenChange={(open) => !open && setMoveSongTarget(null)}
        folders={folders}
        currentFolderId={moveSongTarget?.folderId ?? null}
        onMove={handleMoveSongConfirm}
        isSaving={moveSongMutation.isPending}
        title={moveSongTarget?.songTitle.split("\n")[0] ?? "Song"}
      />

      {/* Move Folder */}
      <MoveSongDialog
        key={moveFolderTarget?.id ?? "no-folder"}
        open={!!moveFolderTarget}
        onOpenChange={(open) => !open && setMoveFolderTarget(null)}
        folders={folders.filter((f) => f.id !== moveFolderTarget?.id)}
        currentFolderId={moveFolderTarget?.parentId ?? null}
        onMove={handleFolderMoveConfirm}
        isSaving={updateFolderMutation.isPending}
        title={`Move "${moveFolderTarget?.name ?? "Folder"}"`}
      />
    </div>
  );
}

export default WorkspacePage;
