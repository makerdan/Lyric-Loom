import { useState, useRef, useCallback, useMemo } from "react";
import { useLocation } from "wouter";
import {
  ChevronDown,
  ChevronRight,
  Pencil,
  Loader2,
  X,
  Check,
  Clapperboard,
  Trash2,
  MoreHorizontal,
  Star,
  Copy,
  FolderInput,
  Download,
  Microscope,
  FlaskConical,
  BarChart3,
  GitBranch,
  GitMerge,
  AlertTriangle,
  Lightbulb,
  BookmarkCheck,
} from "lucide-react";
import { SongTypeIcon } from "@/components/SongTypeIcon";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ExternalLink } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { parseSunoLabel } from "@/lib/suno-url";
import { useDebounce } from "@/hooks/use-debounce";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useEditHistory } from "@/hooks/use-edit-history";
import {
  useDeleteSong,
  useUpdateSong,
  useDuplicateSong,
  useStarSong,
  useTouchSong,
  useGetSong,
  useListSongs,
  getSong,
  getGetSongQueryKey,
  getListSongsQueryKey,
  getListStarredSongsQueryKey,
  getListRecentSongsQueryKey,
  getExportSongUrl,
  logSearchClickEvent,
  logSearchFeedbackEvent,
  type SavedSong,
  type SavedSongSummary,
  type SavedSongList,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import { ContextMenu, type ContextMenuEntry, type ContextMenuPosition } from "./ContextMenu";
import { BranchesModal } from "./BranchesModal";
import { LineageModal, LINEAGE_USE_PROMPT_KEY } from "@/components/lineage-modal";
import { MergeSongDialog } from "./MergeSongDialog";
import { SunoLinksEditor } from "./SunoLinksEditor";

import { setStudioLoadPayload } from "@/lib/studio-handoff";
import { usePersistedBookmarks } from "@/hooks/use-persisted-bookmarks";

interface BookmarkedStyleTerm {
  id: number;
  keyword: string;
  elementType: string | null;
}

const LENS_LOAD_KEY = "lyric-loom-lens-load";
const RHYMESMITH_LOAD_KEY = "lyric-loom-rhymesmith-load";
const OVERVIEW_LOAD_KEY = "lyric-loom-overview-load";
const AUTO_SAVE_KEY = "lyric-loom-autosave";

function hasUnsavedStudioContent(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_SAVE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { outputs?: Record<string, string>; notes?: string };
    const outputsHaveContent =
      parsed.outputs &&
      Object.values(parsed.outputs).some((v) => typeof v === "string" && v.trim().length > 0);
    const notesHaveContent = typeof parsed.notes === "string" && parsed.notes.trim().length > 0;
    return !!(outputsHaveContent || notesHaveContent);
  } catch {
    return false;
  }
}

type SongFormFields = {
  songTitle: string;
  keywordStyles: string;
  styleDescription: string;
  lyrics: string;
  notes: string;
  excludeStyles: string;
  sunoUrls: string[];
};

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function FormField({
  label,
  value,
  onChange,
  minHeight,
  placeholder,
  textareaRef,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  minHeight?: string;
  placeholder?: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-mono uppercase tracking-wider text-foreground">{label}</label>
      <Textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`font-mono text-sm resize-y bg-transparent border border-white/30 rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-white/50 ${minHeight ?? "min-h-[80px]"}`}
      />
    </div>
  );
}

function SongEditorForm({
  initial,
  onSave,
  onCancel,
  isSaving,
  currentSongId,
}: {
  initial: SongFormFields;
  onSave: (fields: SongFormFields) => void;
  onCancel: () => void;
  isSaving: boolean;
  currentSongId?: number;
}) {
  const [fields, setFields] = useState<SongFormFields>(initial);
  const set = (key: keyof SongFormFields) => (val: string) =>
    setFields((prev) => ({ ...prev, [key]: val }));

  const [styleBookmarks, setStyleBookmarks] = usePersistedBookmarks<BookmarkedStyleTerm>(
    "lyric-loom-style-bookmarks",
    "/api/settings/bookmarks",
  );

  const removeBookmark = useCallback(
    (id: number) => {
      setStyleBookmarks((prev) => prev.filter((bm) => bm.id !== id));
    },
    [setStyleBookmarks],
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

  // Server-side duplicate detection: search for the debounced title across the
  // full library. The API's full-text search covers all songs regardless of total
  // count; we do a final exact-match check on the result to avoid false positives.
  const dupParams = debouncedTitleLine ? { q: debouncedTitleLine, limit: 10 } : undefined;
  const { data: dupSearchData } = useListSongs(dupParams, {
    query: {
      queryKey: getListSongsQueryKey(dupParams),
      enabled: debouncedTitleLine.length > 0,
    },
  });
  const hasDuplicateName = useMemo(() => {
    if (!debouncedTitleLine) return false;
    return (dupSearchData?.items ?? []).some(
      (s) =>
        s.id !== currentSongId &&
        s.songTitle.split("\n")[0]?.trim().toLowerCase() === debouncedTitleLine,
    );
  }, [dupSearchData, debouncedTitleLine, currentSongId]);
  const hasUrlErrors = fields.sunoUrls.some((u) => {
    const t = u.trim();
    return t.length > 0 && !isValidHttpUrl(t);
  });
  const handleSave = () => {
    onSave({ ...fields, sunoUrls: fields.sunoUrls.filter((u) => u.trim().length > 0) });
  };

  const lyricsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const setLyrics = useCallback(
    (val: string) => setFields((prev) => ({ ...prev, lyrics: val })),
    [],
  );
  const lyricsHistory = useEditHistory(fields.lyrics, setLyrics);

  const isLyricsFocused = () =>
    !!lyricsTextareaRef.current && document.activeElement === lyricsTextareaRef.current;

  useKeyboardShortcuts([
    {
      actionId: "library.save",
      handler: () => {
        if (isSaving || hasUrlErrors) return false;
        handleSave();
        return true;
      },
    },
    {
      actionId: "library.undo",
      handler: () => {
        if (!isLyricsFocused()) return false;
        return lyricsHistory.undo();
      },
    },
    {
      actionId: "library.redo",
      handler: () => {
        if (!isLyricsFocused()) return false;
        return lyricsHistory.redo();
      },
    },
  ]);

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <FormField
          label="Song Title Options"
          value={fields.songTitle}
          onChange={set("songTitle")}
          minHeight="min-h-[120px]"
          placeholder={"Title option 1\nTitle option 2\nTitle option 3…"}
        />
        {hasDuplicateName && (
          <p className="flex items-center gap-1.5 text-xs text-amber-500">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            Another song already has this name
          </p>
        )}
      </div>
      <FormField
        label="Style (Keywords)"
        value={fields.keywordStyles}
        onChange={set("keywordStyles")}
        minHeight="min-h-[60px]"
        placeholder="lo-fi, hip-hop, chill, melancholic…"
      />
      {styleBookmarks.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-mono uppercase tracking-wider text-foreground/60 flex items-center gap-1.5">
            <BookmarkCheck className="w-3 h-3" />
            Bookmarks
          </p>
          <div className="flex flex-wrap gap-1.5">
            {styleBookmarks.map((bm) => (
              <span
                key={bm.id}
                className="inline-flex items-center gap-0.5 rounded-full text-xs border border-primary/25 bg-primary/10 text-primary"
              >
                <button
                  type="button"
                  onClick={() => appendBookmark(bm.keyword)}
                  title={`Add "${bm.keyword}" to keyword styles`}
                  className="px-2 py-0.5 hover:bg-primary/20 rounded-l-full transition-colors cursor-pointer"
                >
                  {bm.keyword}
                </button>
                <button
                  type="button"
                  onClick={() => removeBookmark(bm.id)}
                  title={`Remove "${bm.keyword}" bookmark`}
                  aria-label={`Remove "${bm.keyword}" bookmark`}
                  className="pr-1.5 pl-0.5 py-0.5 hover:bg-primary/20 rounded-r-full transition-colors cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
      <FormField
        label="Style (Description)"
        value={fields.styleDescription}
        onChange={set("styleDescription")}
        minHeight="min-h-[80px]"
        placeholder="A slow-burning lo-fi track with…"
      />
      <FormField
        label="Lyrics"
        value={fields.lyrics}
        onChange={set("lyrics")}
        minHeight="min-h-[240px]"
        placeholder={"[Verse 1]\n…\n\n[Chorus]\n…"}
        textareaRef={lyricsTextareaRef}
      />
      <FormField
        label="Notes"
        value={fields.notes}
        onChange={set("notes")}
        minHeight="min-h-[80px]"
        placeholder="Tempo ideas, references, remix notes…"
      />
      <SunoLinksEditor
        urls={fields.sunoUrls}
        onChange={(urls) => setFields((prev) => ({ ...prev, sunoUrls: urls }))}
      />
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" size="sm" onClick={onCancel} disabled={isSaving}>
          <X className="h-3.5 w-3.5 mr-1.5" />
          Cancel
        </Button>
        <Button size="sm" onClick={handleSave} disabled={isSaving || hasUrlErrors}>
          {isSaving ? (
            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5 mr-1.5" />
          )}
          Save
        </Button>
      </div>
    </div>
  );
}

function ReadField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-mono uppercase tracking-wider text-foreground">{label}</p>
      <pre className="whitespace-pre-wrap font-mono text-xs text-foreground bg-background/40 rounded p-2 border border-border">
        {value}
      </pre>
    </div>
  );
}

function postSearchClick(
  searchEventId: string,
  songId: number,
  action: "open" | "star" | "branch" | "export",
  position: number | null,
): void {
  void logSearchClickEvent({
    searchEventId,
    songId,
    action,
    position: position ?? undefined,
  }).catch(() => {});
}

function postSearchFeedback(searchEventId: string, clickedSongId: number, rank: number): void {
  void logSearchFeedbackEvent({
    searchEventId,
    clickedSongId,
    rank,
  }).catch(() => {});
}

export function SongCardFull({
  song,
  onMoveRequest,
  isSelected,
  onToggleSelect,
  selectMode,
  announceRef,
  searchEventId,
  searchPosition,
}: {
  song: SavedSongSummary;
  onMoveRequest: (song: SavedSongSummary) => void;
  isSelected: boolean;
  onToggleSelect: (song: SavedSongSummary, shift?: boolean) => void;
  selectMode: boolean;
  announceRef: React.RefObject<((msg: string) => void) | null>;
  searchEventId?: string | null;
  searchPosition?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showOverwriteDialog, setShowOverwriteDialog] = useState(false);
  const [branchesModalOpen, setBranchesModalOpen] = useState(false);
  const [lineageOpen, setLineageOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [_navLoading, setNavLoading] = useState<
    null | "studio" | "lens" | "rhymesmith" | "overview"
  >(null);
  const [contextMenu, setContextMenu] = useState<{
    position: ContextMenuPosition;
    items: ContextMenuEntry[];
  } | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const updateMutation = useUpdateSong();
  const duplicateMutation = useDuplicateSong();
  const touchMutation = useTouchSong();
  const [, navigate] = useLocation();
  const prefs = useUserPreferences();

  // Lazy-fetch the full song (with lyrics, explainer, etc.) only when
  // the user expands the card or starts editing — the list view itself
  // works off the slim summary.
  const needsFull = expanded || isEditing;
  const { data: fullSong, isLoading: fullSongLoading } = useGetSong(song.id, {
    query: { queryKey: getGetSongQueryKey(song.id), enabled: needsFull, staleTime: 30_000 },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListStarredSongsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListRecentSongsQueryKey() });
  };

  const cancelSongLists = async () => {
    await Promise.all([
      queryClient.cancelQueries({ queryKey: getListSongsQueryKey() }),
      queryClient.cancelQueries({ queryKey: getListStarredSongsQueryKey() }),
      queryClient.cancelQueries({ queryKey: getListRecentSongsQueryKey() }),
    ]);
  };

  // Star: optimistically toggle isStarred across all three caches.
  // Item-level rollback so concurrent star toggles on different songs don't
  // clobber each other.
  const starMutation = useStarSong<
    Error,
    { prevStarred: boolean; snapshot: SavedSongSummary | null }
  >({
    mutation: {
      onMutate: async ({ id }) => {
        await cancelSongLists();
        let snapshot: SavedSongSummary | null = null;
        const lists = queryClient.getQueriesData<SavedSongList>({
          queryKey: getListSongsQueryKey(),
        });
        for (const [, value] of lists) {
          const found = value?.items.find((s) => s.id === id);
          if (found) {
            snapshot = found;
            break;
          }
        }
        if (!snapshot) {
          const starred = queryClient.getQueryData<SavedSongSummary[]>(
            getListStarredSongsQueryKey(),
          );
          snapshot = starred?.find((s) => s.id === id) ?? null;
        }
        const prevStarred = snapshot?.isStarred ?? false;

        const toggleList = (data?: SavedSongList) =>
          data
            ? {
                ...data,
                items: data.items.map((s) => (s.id === id ? { ...s, isStarred: !s.isStarred } : s)),
              }
            : data;
        const toggleArr = (list?: SavedSongSummary[]) =>
          list?.map((s) => (s.id === id ? { ...s, isStarred: !s.isStarred } : s));
        queryClient.setQueriesData<SavedSongList>({ queryKey: getListSongsQueryKey() }, toggleList);
        queryClient.setQueryData<SavedSongSummary[]>(getListRecentSongsQueryKey(), toggleArr);
        queryClient.setQueryData<SavedSongSummary[]>(getListStarredSongsQueryKey(), (list) => {
          if (!list) return list;
          if (prevStarred) return list.filter((s) => s.id !== id);
          if (!snapshot) return list;
          return [{ ...snapshot, isStarred: true }, ...list];
        });

        return { prevStarred, snapshot };
      },
      onError: (err, { id }, context) => {
        if (!context) return;
        const { prevStarred, snapshot } = context;
        const restoreList = (data?: SavedSongList) =>
          data
            ? {
                ...data,
                items: data.items.map((s) => (s.id === id ? { ...s, isStarred: prevStarred } : s)),
              }
            : data;
        const restoreArr = (list?: SavedSongSummary[]) =>
          list?.map((s) => (s.id === id ? { ...s, isStarred: prevStarred } : s));
        queryClient.setQueriesData<SavedSongList>(
          { queryKey: getListSongsQueryKey() },
          restoreList,
        );
        queryClient.setQueryData<SavedSongSummary[]>(getListRecentSongsQueryKey(), restoreArr);
        queryClient.setQueryData<SavedSongSummary[]>(getListStarredSongsQueryKey(), (list) => {
          if (!list) return list;
          if (prevStarred) {
            if (list.some((s) => s.id === id)) return list;
            if (!snapshot) return list;
            return [{ ...snapshot, isStarred: true }, ...list];
          }
          return list.filter((s) => s.id !== id);
        });
        toast({
          title: "Failed to update favorite",
          description: err.message,
          variant: "destructive",
        });
      },
      onSettled: () => {
        invalidateAll();
      },
    },
  });

  // Delete: optimistically remove from the active list cache and strip from
  // starred / recent lists. On error, restore the affected song only.
  const deleteMutation = useDeleteSong<
    Error,
    {
      prevSong: SavedSongSummary | null;
      activeIndex: number;
      wasInStarred: boolean;
      starredIndex: number;
      recentSnapshot: SavedSongSummary | null;
      recentIndex: number;
    }
  >({
    mutation: {
      onMutate: async ({ id }) => {
        await cancelSongLists();
        let prevSong: SavedSongSummary | null = null;
        let activeIndex = -1;
        const lists = queryClient.getQueriesData<SavedSongList>({
          queryKey: getListSongsQueryKey(),
        });
        for (const [, value] of lists) {
          const idx = value?.items.findIndex((s) => s.id === id) ?? -1;
          if (idx >= 0 && value) {
            prevSong = value.items[idx] ?? null;
            activeIndex = idx;
            break;
          }
        }

        const starred = queryClient.getQueryData<SavedSongSummary[]>(getListStarredSongsQueryKey());
        const recent = queryClient.getQueryData<SavedSongSummary[]>(getListRecentSongsQueryKey());
        const starredIndex = starred?.findIndex((s) => s.id === id) ?? -1;
        const wasInStarred = starredIndex >= 0;
        const recentIndex = recent?.findIndex((s) => s.id === id) ?? -1;
        const recentSnapshot = recentIndex >= 0 ? (recent?.[recentIndex] ?? null) : null;

        queryClient.setQueriesData<SavedSongList>({ queryKey: getListSongsQueryKey() }, (data) =>
          data
            ? {
                ...data,
                items: data.items.filter((s) => s.id !== id),
                total: Math.max(0, data.total - (data.items.some((s) => s.id === id) ? 1 : 0)),
              }
            : data,
        );
        queryClient.setQueryData<SavedSongSummary[]>(getListStarredSongsQueryKey(), (list) =>
          list?.filter((s) => s.id !== id),
        );
        queryClient.setQueryData<SavedSongSummary[]>(getListRecentSongsQueryKey(), (list) =>
          list?.filter((s) => s.id !== id),
        );

        return { prevSong, activeIndex, wasInStarred, starredIndex, recentSnapshot, recentIndex };
      },
      onError: (err, { id }, context) => {
        if (context?.prevSong) {
          const restored = context.prevSong;
          queryClient.setQueriesData<SavedSongList>(
            { queryKey: getListSongsQueryKey() },
            (data) => {
              if (!data) return data;
              if (data.items.some((s) => s.id === id)) return data;
              const items = data.items.slice();
              const idx = Math.min(context.activeIndex, items.length);
              items.splice(idx, 0, restored);
              return { ...data, items, total: data.total + 1 };
            },
          );
        }
        if (context?.wasInStarred && context.prevSong) {
          const toReinsert = context.prevSong;
          queryClient.setQueryData<SavedSongSummary[]>(getListStarredSongsQueryKey(), (list) => {
            if (!list) return list;
            if (list.some((s) => s.id === id)) return list;
            const next = list.slice();
            const idx = Math.min(context.starredIndex, next.length);
            next.splice(idx, 0, toReinsert);
            return next;
          });
        }
        if (context?.recentSnapshot) {
          const toReinsert = context.recentSnapshot;
          queryClient.setQueryData<SavedSongSummary[]>(getListRecentSongsQueryKey(), (list) => {
            if (!list) return list;
            if (list.some((s) => s.id === id)) return list;
            const next = list.slice();
            const idx = Math.min(context.recentIndex, next.length);
            next.splice(idx, 0, toReinsert);
            return next;
          });
        }
        toast({ title: "Failed to delete", description: err.message, variant: "destructive" });
      },
      onSettled: () => {
        invalidateAll();
      },
    },
  });

  // Fetch the full song lazily for hand-off to other tools, sharing the cache
  // with `useGetSong` so an already-expanded card doesn't refetch.
  const ensureFullSong = async (): Promise<SavedSong> => {
    return await queryClient.fetchQuery({
      queryKey: getGetSongQueryKey(song.id),
      queryFn: () => getSong(song.id),
      staleTime: 30_000,
    });
  };

  const buildStudioPayload = (full: SavedSong) => ({
    id: full.id,
    songTitle: full.songTitle,
    keywordStyles: full.keywordStyles,
    styleDescription: full.styleDescription,
    lyrics: full.lyrics,
    notes: full.notes,
    excludeStyles: full.excludeStyles ?? "",
  });

  const doOpenInStudio = async () => {
    setNavLoading("studio");
    try {
      const full = await ensureFullSong();
      if (searchEventId) {
        postSearchClick(searchEventId, song.id, "open", searchPosition ?? null);
        if (searchPosition != null) {
          postSearchFeedback(searchEventId, song.id, searchPosition);
        }
      }
      setStudioLoadPayload(buildStudioPayload(full));
      touchMutation.mutate({ id: song.id });
      navigate("/studio");
    } catch (err) {
      toast({
        title: "Failed to load song",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setNavLoading(null);
    }
  };

  const handleOpenInStudio = () => {
    if (prefs.autoSave && hasUnsavedStudioContent()) {
      setShowOverwriteDialog(true);
    } else {
      void doOpenInStudio();
    }
  };

  const handleSwitchToBranch = async (branchId: number) => {
    setNavLoading("studio");
    try {
      const full = await ensureFullSong();
      if (searchEventId) {
        postSearchClick(searchEventId, song.id, "branch", searchPosition ?? null);
      }
      setStudioLoadPayload(buildStudioPayload(full), { branchId });
      touchMutation.mutate({ id: song.id });
      navigate("/studio");
    } catch (err) {
      toast({
        title: "Failed to load song",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setNavLoading(null);
    }
  };

  const handleDelete = () => {
    // Optimistic removal + toast; hook-level onError handles rollback + error toast.
    toast({ title: "Song moved to Trash" });
    announceRef.current?.(`${previewTitle} moved to Trash`);
    deleteMutation.mutate({ id: song.id });
  };

  const handleUpdate = (fields: SongFormFields) => {
    updateMutation.mutate(
      { id: song.id, data: fields },
      {
        onSuccess: () => {
          toast({ title: "Song updated" });
          invalidateAll();
          setIsEditing(false);
          setExpanded(true);
        },
        onError: (err) => {
          toast({ title: "Failed to update", description: err.message, variant: "destructive" });
        },
      },
    );
  };

  const handleDuplicate = () => {
    duplicateMutation.mutate(
      { id: song.id },
      {
        onSuccess: () => {
          toast({ title: "Song duplicated" });
          invalidateAll();
        },
        onError: (err) => {
          toast({ title: "Failed to duplicate", description: err.message, variant: "destructive" });
        },
      },
    );
  };

  const handleStar = () => {
    if (searchEventId) {
      postSearchClick(searchEventId, song.id, "star", searchPosition ?? null);
    }
    // Announce based on the optimistic next state (current is being toggled).
    announceRef.current?.(
      song.isStarred
        ? `${previewTitle} removed from Favorites`
        : `${previewTitle} added to Favorites`,
    );
    starMutation.mutate({ id: song.id });
  };

  const handleExport = (format: "txt" | "md") => {
    if (searchEventId) {
      postSearchClick(searchEventId, song.id, "export", searchPosition ?? null);
    }
    const url = getExportSongUrl(song.id, { format });
    window.location.href = url;
  };

  const handleOpenInLyricLens = async () => {
    setNavLoading("lens");
    try {
      const full = await ensureFullSong();
      try {
        sessionStorage.setItem(
          LENS_LOAD_KEY,
          JSON.stringify({
            id: full.id,
            songTitle: full.songTitle,
            keywordStyles: full.keywordStyles,
            styleDescription: full.styleDescription,
            lyrics: full.lyrics,
            notes: full.notes,
            excludeStyles: full.excludeStyles ?? "",
          }),
        );
      } catch {}
      navigate("/lyric-lens");
    } catch (err) {
      toast({
        title: "Failed to load song",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setNavLoading(null);
    }
  };

  const handleOpenInRhymeSmith = async () => {
    setNavLoading("rhymesmith");
    try {
      const full = await ensureFullSong();
      try {
        sessionStorage.setItem(
          RHYMESMITH_LOAD_KEY,
          JSON.stringify({
            id: full.id,
            songTitle: full.songTitle,
            keywordStyles: full.keywordStyles,
            styleDescription: full.styleDescription,
            lyrics: full.lyrics,
          }),
        );
      } catch {}
      navigate("/lyric-lens/rhymesmith");
    } catch (err) {
      toast({
        title: "Failed to load song",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setNavLoading(null);
    }
  };

  const handleViewOverview = async () => {
    setNavLoading("overview");
    try {
      const full = await ensureFullSong();
      try {
        sessionStorage.setItem(
          OVERVIEW_LOAD_KEY,
          JSON.stringify({
            id: full.id,
            lyrics: full.lyrics,
            songTitle: full.songTitle,
            keywordStyles: full.keywordStyles,
            styleDescription: full.styleDescription,
            notes: full.notes,
            excludeStyles: full.excludeStyles,
          }),
        );
      } catch {}
      navigate("/lyric-lens/overview");
    } catch (err) {
      toast({
        title: "Failed to load song",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setNavLoading(null);
    }
  };

  const formattedDate = new Date(song.createdAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const previewTitle = song.songTitle.split("\n")[0] || "Untitled";

  const contextMenuItems: ContextMenuEntry[] = [
    { label: "Open in Studio", onClick: handleOpenInStudio },
    { label: "Analyze in Lyric Lens", onClick: handleOpenInLyricLens },
    { label: "Open in RhymeSmith →", onClick: handleOpenInRhymeSmith },
    { label: "View Song Overview →", onClick: handleViewOverview },
    { label: "Branches…", onClick: () => setBranchesModalOpen(true) },
    { label: "Cover art…", onClick: () => navigate("/cover-art") },
    {
      label: "Edit",
      onClick: () => {
        setIsEditing(true);
        setExpanded(true);
      },
    },
    { label: song.isStarred ? "Remove from Favorites" : "Add to Favorites", onClick: handleStar },
    { label: "Duplicate", onClick: handleDuplicate },
    { label: "Merge into another song…", onClick: () => setMergeOpen(true) },
    { label: "Move to Folder…", onClick: () => onMoveRequest(song) },
    { label: "View song lineage", onClick: () => setLineageOpen(true) },
    { label: "View full Song Lineage tree", onClick: () => navigate(`/song-lineage/${song.id}`) },
    { separator: true },
    { label: "Export as .txt", onClick: () => handleExport("txt") },
    { label: "Export as .md", onClick: () => handleExport("md") },
    { separator: true },
    { label: "Delete", danger: true, onClick: handleDelete },
  ];

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ position: { x: e.clientX, y: e.clientY }, items: contextMenuItems });
  };

  return (
    <div
      className={`rounded-lg border overflow-hidden transition-colors ${
        isSelected ? "border-primary/50 bg-primary/5" : "border-border bg-card/50"
      }`}
      onContextMenu={handleContextMenu}
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        {selectMode && (
          <input
            type="checkbox"
            checked={isSelected}
            onChange={(e) =>
              onToggleSelect(
                song,
                e.nativeEvent instanceof MouseEvent
                  ? (e.nativeEvent as MouseEvent).shiftKey
                  : false,
              )
            }
            className="w-4 h-4 rounded border-border accent-primary cursor-pointer shrink-0"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Select ${previewTitle}`}
          />
        )}

        <button
          onClick={() => {
            if (isEditing) return;
            if (selectMode) {
              onToggleSelect(song);
              return;
            }
            setExpanded((v) => !v);
          }}
          className="flex items-center gap-2 flex-1 min-w-0 text-left"
          aria-label={expanded ? "Collapse song" : "Expand song"}
        >
          {expanded || isEditing ? (
            <ChevronDown className="w-4 h-4 text-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-foreground shrink-0" />
          )}
          <SongTypeIcon isIdea={song.isIdea} className="w-4 h-4" />
          <span className="font-bold text-sm truncate">{previewTitle}</span>
          {song.branchCount > 1 && (
            <span
              className="shrink-0 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-medium leading-none"
              title={`${song.branchCount} branches`}
            >
              <GitBranch className="w-2.5 h-2.5" />
              {song.branchCount}
            </span>
          )}
          {song.isIdea && (
            <span
              className="shrink-0 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-medium leading-none"
              title="Song idea"
            >
              <Lightbulb className="w-2.5 h-2.5" />
              Idea
            </span>
          )}
        </button>

        {!isEditing &&
          (() => {
            const urls = song.sunoUrls ?? [];
            if (urls.length === 0) return null;
            if (urls.length === 1) {
              const label = parseSunoLabel(urls[0], "Suno");
              return (
                <a
                  href={urls[0]}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === " ") {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }}
                  className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-medium leading-none hover:bg-primary/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title={`Open Suno link: ${urls[0]}`}
                  aria-label="Open Suno link in new tab"
                >
                  <ExternalLink className="h-2.5 w-2.5" />
                  <span>{label}</span>
                </a>
              );
            }
            return (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    onClick={(e) => e.stopPropagation()}
                    className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-medium leading-none hover:bg-primary/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    aria-label={`${urls.length} Suno links`}
                    title={`${urls.length} Suno links`}
                  >
                    <ExternalLink className="h-2.5 w-2.5" />
                    <span>Suno {urls.length}</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-56 p-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <p className="text-xs font-semibold text-foreground/70 mb-1.5 px-1">Suno links</p>
                  <div
                    className="flex flex-col gap-1"
                    onKeyDown={(e) => {
                      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                      e.preventDefault();
                      const links = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("a"));
                      const idx = links.indexOf(document.activeElement as HTMLElement);
                      if (e.key === "ArrowDown") {
                        links[(idx + 1) % links.length]?.focus();
                      } else {
                        links[(idx - 1 + links.length) % links.length]?.focus();
                      }
                    }}
                  >
                    {urls.map((url, i) => (
                      <a
                        key={`${url}-${i}`}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 px-1 py-1 rounded text-xs text-primary hover:bg-primary/10 transition-colors truncate focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        title={url}
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span className="truncate">{parseSunoLabel(url, `Suno ${i + 1}`)}</span>
                      </a>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            );
          })()}

        <span className="text-xs text-foreground shrink-0 hidden sm:block">{formattedDate}</span>

        {!isEditing && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className={`h-7 w-7 shrink-0 transition-colors ${
                song.isStarred
                  ? "text-yellow-500 hover:text-yellow-400"
                  : "text-foreground/40 hover:text-yellow-500"
              }`}
              aria-label={song.isStarred ? "Remove from favorites" : "Add to favorites"}
              title={song.isStarred ? "Remove from favorites" : "Add to favorites"}
              onClick={handleStar}
            >
              <Star className={`h-3.5 w-3.5 ${song.isStarred ? "fill-current" : ""}`} />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-foreground hover:text-primary shrink-0"
              aria-label="Open in Studio Session"
              title="Open in Studio Session"
              onClick={handleOpenInStudio}
            >
              <Clapperboard className="h-3.5 w-3.5" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-foreground hover:text-foreground shrink-0"
              aria-label="Edit song"
              title="Edit song"
              onClick={() => {
                setIsEditing(true);
                setExpanded(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-foreground/60 hover:text-foreground shrink-0"
                  aria-label="More actions"
                  title="More actions"
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={handleOpenInLyricLens}>
                  <Microscope className="h-3.5 w-3.5 mr-2" />
                  Analyze in Lyric Lens
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleOpenInRhymeSmith}>
                  <FlaskConical className="h-3.5 w-3.5 mr-2" />
                  Open in RhymeSmith
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleViewOverview}>
                  <BarChart3 className="h-3.5 w-3.5 mr-2" />
                  View Song Overview
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setBranchesModalOpen(true)}>
                  <GitBranch className="h-3.5 w-3.5 mr-2" />
                  Branches…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleDuplicate}>
                  <Copy className="h-3.5 w-3.5 mr-2" />
                  Duplicate
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setMergeOpen(true)}>
                  <GitMerge className="h-3.5 w-3.5 mr-2" />
                  Merge into another song…
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onMoveRequest(song)}>
                  <FolderInput className="h-3.5 w-3.5 mr-2" />
                  Move to Folder
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => handleExport("txt")}>
                  <Download className="h-3.5 w-3.5 mr-2" />
                  Export as .txt
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport("md")}>
                  <Download className="h-3.5 w-3.5 mr-2" />
                  Export as .md
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}

        <AlertDialog open={showOverwriteDialog} onOpenChange={setShowOverwriteDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Replace Studio Session content?</AlertDialogTitle>
              <AlertDialogDescription>
                You have unsaved Studio Session content. Opening &ldquo;{previewTitle}&rdquo; will
                replace it. Continue?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={doOpenInStudio}>Open anyway</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-foreground hover:text-destructive shrink-0"
              aria-label="Delete song"
              title="Delete song"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Move to Trash?</AlertDialogTitle>
              <AlertDialogDescription>
                &ldquo;{previewTitle}&rdquo; will be moved to Trash. You can restore it later.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDelete}
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              >
                Move to Trash
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {(expanded || isEditing) && (
        <div className="border-t border-border px-4 py-4">
          {fullSongLoading || !fullSong ? (
            <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Loading song…
            </div>
          ) : isEditing ? (
            <SongEditorForm
              initial={{
                songTitle: fullSong.songTitle,
                keywordStyles: fullSong.keywordStyles,
                styleDescription: fullSong.styleDescription,
                lyrics: fullSong.lyrics,
                notes: fullSong.notes,
                excludeStyles: fullSong.excludeStyles ?? "",
                sunoUrls: fullSong.sunoUrls ?? [],
              }}
              onSave={handleUpdate}
              onCancel={() => setIsEditing(false)}
              isSaving={updateMutation.isPending}
              currentSongId={song.id}
            />
          ) : (
            <div className="space-y-4 text-sm">
              {fullSong.songTitle && (
                <ReadField label="Song Title Options" value={fullSong.songTitle} />
              )}
              {fullSong.keywordStyles && (
                <ReadField label="Style (Keywords)" value={fullSong.keywordStyles} />
              )}
              {fullSong.styleDescription && (
                <ReadField label="Style (Description)" value={fullSong.styleDescription} />
              )}
              {fullSong.lyrics && <ReadField label="Lyrics" value={fullSong.lyrics} />}
              {fullSong.notes && <ReadField label="Notes" value={fullSong.notes} />}
            </div>
          )}
        </div>
      )}

      {contextMenu && (
        <ContextMenu
          position={contextMenu.position}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      <LineageModal
        open={lineageOpen}
        onClose={() => setLineageOpen(false)}
        songId={song.id}
        songTitle={previewTitle}
        onUsePrompt={(prompt) => {
          try {
            sessionStorage.setItem(LINEAGE_USE_PROMPT_KEY, prompt);
          } catch {}
          setLineageOpen(false);
          navigate("/studio");
        }}
      />
      <BranchesModal
        open={branchesModalOpen}
        songId={song.id}
        songTitle={previewTitle}
        onClose={() => setBranchesModalOpen(false)}
        onSwitchToBranch={handleSwitchToBranch}
      />

      <MergeSongDialog
        songId={song.id}
        songTitle={previewTitle}
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        onSuccess={invalidateAll}
      />
    </div>
  );
}
