import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useUser } from "@clerk/react";
import {
  FolderOpen,
  Plus,
  X,
  Check,
  Loader2,
  Search,
  ArrowUpDown,
  FolderPlus,
  ChevronsUpDown,
  ChevronsDownUp,
  ListChecks,
  Trash2,
  Star,
  Clock,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Filter,
  Scissors,
  ClipboardPaste,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  useListSongs,
  useSaveSong,
  useListFolders,
  useCreateFolder,
  useUpdateFolder,
  useDeleteFolder,
  useMoveSong,
  useGetTrash,
  useRestoreFromTrash,
  useEmptyTrash,
  usePurgeAllTrash,
  useListStarredSongs,
  useListRecentSongs,
  getListSongsQueryKey,
  getListFoldersQueryKey,
  getGetTrashQueryKey,
  getListStarredSongsQueryKey,
  getListRecentSongsQueryKey,
  type SavedSong,
  type Folder,
} from "@workspace/api-client-react";
import { SongCardFull } from "@/components/workspace/SongCardFull";
import { FolderTree } from "@/components/workspace/FolderTree";
import { FolderDialog, type FolderDialogValues } from "@/components/workspace/FolderDialog";
import { SmartFolderDialog, type SmartFolderValues } from "@/components/workspace/SmartFolderDialog";
import { MoveSongDialog } from "@/components/workspace/MoveSongDialog";
import { getExportFolderUrl } from "@workspace/api-client-react";

const SONGS_FILTER_KEY = "lyric-loom-songs-filters";

type DateRange = "all" | "today" | "week" | "month" | "year";
type SongsFilters = { dateRange: DateRange; content: string[] };
const DEFAULT_SONGS_FILTERS: SongsFilters = { dateRange: "all", content: [] };

const DATE_RANGES: { id: DateRange; label: string }[] = [
  { id: "all", label: "All time" },
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "year", label: "This year" },
];

const CONTENT_FILTERS = [
  { id: "lyrics", label: "Has Lyrics" },
  { id: "keywords", label: "Has Keywords" },
  { id: "style", label: "Has Style" },
  { id: "notes", label: "Has Notes" },
];

function dateRangeStart(range: DateRange): Date | null {
  if (range === "all") return null;
  const now = new Date();
  switch (range) {
    case "today":
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    case "week": {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return d;
    }
    case "month":
      return new Date(now.getFullYear(), now.getMonth(), 1);
    case "year":
      return new Date(now.getFullYear(), 0, 1);
  }
}

type SongFormFields = {
  songTitle: string;
  keywordStyles: string;
  styleDescription: string;
  lyrics: string;
  notes: string;
};

const EMPTY_FORM: SongFormFields = {
  songTitle: "",
  keywordStyles: "",
  styleDescription: "",
  lyrics: "",
  notes: "",
};

function FormField({
  label,
  value,
  onChange,
  minHeight,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  minHeight?: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-mono uppercase tracking-wider text-foreground">{label}</label>
      <Textarea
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
}: {
  initial: SongFormFields;
  onSave: (fields: SongFormFields) => void;
  onCancel: () => void;
  isSaving: boolean;
}) {
  const [fields, setFields] = useState<SongFormFields>(initial);
  const set = (key: keyof SongFormFields) => (val: string) =>
    setFields((prev) => ({ ...prev, [key]: val }));
  return (
    <div className="space-y-4">
      <FormField label="Song Title Options" value={fields.songTitle} onChange={set("songTitle")} minHeight="min-h-[120px]" placeholder={"Title option 1\nTitle option 2\nTitle option 3…"} />
      <FormField label="Keyword Styles (Suno)" value={fields.keywordStyles} onChange={set("keywordStyles")} minHeight="min-h-[60px]" placeholder="lo-fi, hip-hop, chill, melancholic…" />
      <FormField label="Style Description (Prose)" value={fields.styleDescription} onChange={set("styleDescription")} minHeight="min-h-[80px]" placeholder="A slow-burning lo-fi track with…" />
      <FormField label="Lyrics" value={fields.lyrics} onChange={set("lyrics")} minHeight="min-h-[240px]" placeholder={"[Verse 1]\n…\n\n[Chorus]\n…"} />
      <FormField label="Notes" value={fields.notes} onChange={set("notes")} minHeight="min-h-[80px]" placeholder="Tempo ideas, references, remix notes…" />
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" size="sm" onClick={onCancel} disabled={isSaving}>
          <X className="h-3.5 w-3.5 mr-1.5" /> Cancel
        </Button>
        <Button size="sm" onClick={() => onSave(fields)} disabled={isSaving}>
          {isSaving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1.5" />}
          Save
        </Button>
      </div>
    </div>
  );
}

function NewSongPanel({ onDone, folderId }: { onDone: () => void; folderId?: number | null }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const saveMutation = useSaveSong();
  const handleSave = (fields: SongFormFields) => {
    saveMutation.mutate(
      { data: { ...fields, folderId: folderId ?? null } },
      {
        onSuccess: () => {
          toast({ title: "Song saved to My Songs" });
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
    <div className="rounded-lg border border-primary/30 bg-card/50 p-5 space-y-1">
      <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
        <Plus className="w-4 h-4 text-primary" /> New Song
      </h2>
      <SongEditorForm initial={EMPTY_FORM} onSave={handleSave} onCancel={onDone} isSaving={saveMutation.isPending} />
    </div>
  );
}

function CollapsibleSection({
  title,
  icon,
  children,
  defaultOpen = true,
  badge,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  badge?: number;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="space-y-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 w-full text-left py-1 group"
      >
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-foreground/60 group-hover:text-foreground transition-colors" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-foreground/60 group-hover:text-foreground transition-colors" />
        )}
        <span className="text-xs font-mono uppercase tracking-wider text-foreground/70 group-hover:text-foreground transition-colors flex items-center gap-1.5">
          {icon} {title}
          {badge !== undefined && badge > 0 && (
            <span className="bg-primary/15 text-primary text-[10px] px-1.5 rounded-full">{badge}</span>
          )}
        </span>
      </button>
      {open && <div className="space-y-2">{children}</div>}
    </div>
  );
}

export function WorkspacePage() {
  const { data: songs = [], isLoading } = useListSongs();
  const { data: folders = [] } = useListFolders();
  const { data: starredSongs = [] } = useListStarredSongs();
  const { data: recentSongs = [] } = useListRecentSongs();
  const { data: trashData } = useGetTrash();
  const { user } = useUser();
  const userId = user?.id;
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const createFolderMutation = useCreateFolder();
  const updateFolderMutation = useUpdateFolder();
  const deleteFolderMutation = useDeleteFolder();
  const moveSongMutation = useMoveSong();
  const restoreMutation = useRestoreFromTrash();
  const emptyTrashMutation = useEmptyTrash();
  const purgeAllMutation = usePurgeAllTrash();

  const [showNewForm, setShowNewForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [filters, setFilters] = useState<SongsFilters>(DEFAULT_SONGS_FILTERS);

  const [showNewFolderDialog, setShowNewFolderDialog] = useState(false);
  const [showSmartFolderDialog, setShowSmartFolderDialog] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<Folder | null>(null);
  const [movingSong, setMovingSong] = useState<SavedSong | null>(null);
  const [movingFolder, setMovingFolder] = useState<Folder | null>(null);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedSongs, setSelectedSongs] = useState<Set<number>>(new Set());
  const [lastSelectedSong, setLastSelectedSong] = useState<number | null>(null);

  const [collapseAll, setCollapseAll] = useState(0);
  const [expandAll, setExpandAll] = useState(0);
  const [cutItem, setCutItem] = useState<{ type: "song" | "folder"; id: number } | null>(null);
  const [searchScope, setSearchScope] = useState<"here" | "everywhere">("everywhere");
  const [activeFolderId, setActiveFolderId] = useState<number | null>(null);

  const announceRef = useRef<((msg: string) => void) | null>(null);
  const liveRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    announceRef.current = (msg: string) => {
      if (liveRef.current) {
        liveRef.current.textContent = "";
        requestAnimationFrame(() => {
          if (liveRef.current) liveRef.current.textContent = msg;
        });
      }
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    try {
      const raw = localStorage.getItem(`${SONGS_FILTER_KEY}-${userId}`);
      if (raw) setFilters({ ...DEFAULT_SONGS_FILTERS, ...(JSON.parse(raw) as Partial<SongsFilters>) });
    } catch {}
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    try {
      localStorage.setItem(`${SONGS_FILTER_KEY}-${userId}`, JSON.stringify(filters));
    } catch {}
  }, [filters, userId]);

  useEffect(() => {
    if (!selectMode) setSelectedSongs(new Set());
  }, [selectMode]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "x" && selectMode && selectedSongs.size > 0) {
        const id = [...selectedSongs][0]!;
        setCutItem({ type: "song", id });
        announceRef.current?.("Song cut. Navigate to a folder and press Ctrl+V to paste.");
        e.preventDefault();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "v" && cutItem) {
        handlePaste(activeFolderId);
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [selectMode, selectedSongs, cutItem, activeFolderId]);

  const invalidateAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListFoldersQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetTrashQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListStarredSongsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListRecentSongsQueryKey() });
  }, [queryClient]);

  const handlePaste = (folderId: number | null) => {
    if (!cutItem) return;
    if (cutItem.type === "song") {
      moveSongMutation.mutate(
        { id: cutItem.id, data: { folderId } },
        {
          onSuccess: () => {
            invalidateAll();
            setCutItem(null);
            announceRef.current?.("Song moved");
          },
        },
      );
    }
  };

  const setDateRange = (range: DateRange) => setFilters((f) => ({ ...f, dateRange: range }));
  const toggleContent = (id: string) =>
    setFilters((f) => ({
      ...f,
      content: f.content.includes(id) ? f.content.filter((c) => c !== id) : [...f.content, id],
    }));
  const clearFilters = () => setFilters(DEFAULT_SONGS_FILTERS);
  const hasActiveFilters = filters.dateRange !== "all" || filters.content.length > 0;

  const filteredSongs = useMemo(() => {
    if (!songs) return [];
    const query = searchQuery.trim().toLowerCase();
    let result = query
      ? songs.filter(
          (song) =>
            song.songTitle.toLowerCase().includes(query) ||
            song.lyrics.toLowerCase().includes(query) ||
            song.keywordStyles.toLowerCase().includes(query) ||
            song.styleDescription.toLowerCase().includes(query) ||
            song.notes.toLowerCase().includes(query),
        )
      : [...songs];

    const start = dateRangeStart(filters.dateRange);
    if (start) result = result.filter((s) => new Date(s.createdAt) >= start);
    if (filters.content.includes("lyrics")) result = result.filter((s) => s.lyrics.trim().length > 0);
    if (filters.content.includes("keywords")) result = result.filter((s) => s.keywordStyles.trim().length > 0);
    if (filters.content.includes("style")) result = result.filter((s) => s.styleDescription.trim().length > 0);
    if (filters.content.includes("notes")) result = result.filter((s) => s.notes.trim().length > 0);

    return result.sort((a, b) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return sortOrder === "newest" ? -diff : diff;
    });
  }, [songs, searchQuery, sortOrder, filters]);

  const handleToggleSelect = useCallback(
    (song: SavedSong, shift = false) => {
      setSelectedSongs((prev) => {
        const next = new Set(prev);
        if (shift && lastSelectedSong !== null) {
          const allIds = filteredSongs.map((s) => s.id);
          const a = allIds.indexOf(lastSelectedSong);
          const b = allIds.indexOf(song.id);
          const [lo, hi] = a < b ? [a, b] : [b, a];
          for (let i = lo; i <= hi; i++) next.add(allIds[i]!);
        } else {
          if (next.has(song.id)) next.delete(song.id);
          else next.add(song.id);
        }
        return next;
      });
      setLastSelectedSong(song.id);
    },
    [filteredSongs, lastSelectedSong],
  );

  const handleBulkDelete = () => {
    const ids = [...selectedSongs];
    Promise.all(
      ids.map((id) =>
        moveSongMutation.mutateAsync({ id, data: { folderId: null } }).catch(() => null),
      ),
    ).finally(() => {
      invalidateAll();
      setSelectMode(false);
    });
  };

  const handleBulkMove = (folderId: number | null) => {
    const ids = [...selectedSongs];
    Promise.all(
      ids.map((id) => moveSongMutation.mutateAsync({ id, data: { folderId } }).catch(() => null)),
    ).finally(() => {
      invalidateAll();
      setSelectMode(false);
      announceRef.current?.(`${ids.length} songs moved`);
    });
  };

  const handleCreateFolder = (values: FolderDialogValues) => {
    createFolderMutation.mutate(
      { data: { ...values, parentId: null, isSmart: false, smartFilter: null } },
      {
        onSuccess: () => {
          toast({ title: "Folder created" });
          invalidateAll();
          setShowNewFolderDialog(false);
        },
        onError: (err) => toast({ title: "Failed to create folder", description: err.message, variant: "destructive" }),
      },
    );
  };

  const handleCreateSmartFolder = (values: SmartFolderValues) => {
    createFolderMutation.mutate(
      {
        data: {
          name: values.name,
          color: values.color,
          icon: "🔍",
          sortOrder: "newest",
          isSmart: true,
          smartFilter: values.smartFilter as Record<string, unknown>,
          parentId: null,
        },
      },
      {
        onSuccess: () => {
          toast({ title: "Smart folder created" });
          invalidateAll();
          setShowSmartFolderDialog(false);
        },
        onError: (err) => toast({ title: "Failed to create", description: err.message, variant: "destructive" }),
      },
    );
  };

  const handleUpdateFolder = (values: FolderDialogValues) => {
    if (!editingFolder) return;
    updateFolderMutation.mutate(
      { id: editingFolder.id, data: values },
      {
        onSuccess: () => {
          toast({ title: "Folder updated" });
          invalidateAll();
          setEditingFolder(null);
        },
        onError: (err) => toast({ title: "Failed to update", description: err.message, variant: "destructive" }),
      },
    );
  };

  const handleDeleteFolder = () => {
    if (!deletingFolder) return;
    deleteFolderMutation.mutate(
      { id: deletingFolder.id },
      {
        onSuccess: () => {
          toast({ title: "Folder deleted" });
          invalidateAll();
          setDeletingFolder(null);
        },
        onError: (err) => toast({ title: "Failed to delete folder", description: err.message, variant: "destructive" }),
      },
    );
  };

  const handleMoveSong = (folderId: number | null) => {
    if (!movingSong) return;
    moveSongMutation.mutate(
      { id: movingSong.id, data: { folderId } },
      {
        onSuccess: () => {
          const folderName = folderId
            ? folders.find((f) => f.id === folderId)?.name ?? "folder"
            : "Unsorted";
          toast({ title: `Moved to ${folderName}` });
          announceRef.current?.(`Song moved to ${folderName}`);
          invalidateAll();
          setMovingSong(null);
        },
        onError: (err) => toast({ title: "Failed to move", description: err.message, variant: "destructive" }),
      },
    );
  };

  const handleMoveFolder = (newParentId: number | null) => {
    if (!movingFolder) return;
    updateFolderMutation.mutate(
      { id: movingFolder.id, data: { parentId: newParentId } },
      {
        onSuccess: () => {
          toast({ title: "Folder moved" });
          invalidateAll();
          setMovingFolder(null);
        },
        onError: (err) => toast({ title: "Failed to move folder", description: err.message, variant: "destructive" }),
      },
    );
  };

  const handleFolderExport = (folder: Folder) => {
    const url = getExportFolderUrl(folder.id);
    window.location.href = url;
  };

  const handleRestoreFromTrash = (id: number) => {
    restoreMutation.mutate(
      { type: "song", id },
      {
        onSuccess: () => {
          toast({ title: "Song restored" });
          invalidateAll();
        },
        onError: (err) => toast({ title: "Failed to restore", description: err.message, variant: "destructive" }),
      },
    );
  };

  const renderSong = useCallback(
    (song: SavedSong, _folderId: number | null) => (
      <SongCardFull
        key={song.id}
        song={song}
        onMoveRequest={setMovingSong}
        isSelected={selectedSongs.has(song.id)}
        onToggleSelect={handleToggleSelect}
        selectMode={selectMode}
        announceRef={announceRef}
      />
    ),
    [selectedSongs, handleToggleSelect, selectMode],
  );

  const trashSongs = trashData?.songs ?? [];
  const hasSongs = songs && songs.length > 0;

  return (
    <div className="flex flex-col h-full overflow-y-auto p-8 bg-background">
      <div
        ref={liveRef}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      />

      <div className="max-w-3xl mx-auto w-full space-y-6">
        {/* Page header */}
        <div className="flex items-center gap-3 flex-wrap">
          <FolderOpen className="w-6 h-6 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">My Songs</h1>
          <div className="ml-auto flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-8"
              onClick={() => setCollapseAll((n) => n + 1)}
              title="Collapse all folders"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-xs">Collapse</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-8"
              onClick={() => setExpandAll((n) => n + 1)}
              title="Expand all folders"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-xs">Expand</span>
            </Button>
            <Button
              variant={selectMode ? "default" : "outline"}
              size="sm"
              className="gap-2 h-8"
              onClick={() => setSelectMode((v) => !v)}
              title={selectMode ? "Exit select mode" : "Select mode"}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-xs">Select</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-8"
              onClick={() => setShowNewFolderDialog(true)}
              title="New folder"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-xs">New Folder</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-8"
              onClick={() => setShowSmartFolderDialog(true)}
              title="New smart folder"
            >
              <Filter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-xs">Smart Folder</span>
            </Button>
            <Button size="sm" className="gap-2" onClick={() => setShowNewForm((v) => !v)}>
              {showNewForm ? (
                <>
                  <X className="w-4 h-4" /> Cancel
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" /> New Song
                </>
              )}
            </Button>
          </div>
        </div>

        <p className="text-foreground text-sm -mt-3">Your saved songs and lyric drafts.</p>

        {showNewForm && <NewSongPanel onDone={() => setShowNewForm(false)} />}

        {hasSongs && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground pointer-events-none" />
                <Input
                  type="search"
                  placeholder="Search by title, lyrics, or style…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-9 text-sm"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 shrink-0"
                onClick={() => setSortOrder((o) => (o === "newest" ? "oldest" : "newest"))}
                aria-label={`Sort ${sortOrder === "newest" ? "oldest first" : "newest first"}`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span className="text-xs">{sortOrder === "newest" ? "Newest" : "Oldest"}</span>
              </Button>
            </div>

            {/* Date range filter row */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {DATE_RANGES.map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => setDateRange(id)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors border ${
                    filters.dateRange === id
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "border-border text-foreground/60 hover:border-foreground/30 hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Content filter row */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {CONTENT_FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => toggleContent(id)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors border ${
                    filters.content.includes(id)
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "border-border text-foreground/60 hover:border-foreground/30 hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
              {hasActiveFilters && (
                <button
                  onClick={clearFilters}
                  className="px-2.5 py-1 rounded-full text-xs font-medium transition-colors text-foreground/50 hover:text-foreground underline underline-offset-2 ml-1"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 text-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">Loading songs…</span>
          </div>
        ) : !hasSongs ? (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
            <FolderOpen className="w-8 h-8 text-foreground/40" />
            <p className="text-foreground text-sm">No songs saved yet.</p>
            <p className="text-foreground/60 text-xs max-w-xs">
              Use the &ldquo;Save Song&rdquo; button in Studio Session.
            </p>
          </div>
        ) : filteredSongs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
            <Search className="w-8 h-8 text-foreground/40" />
            <p className="text-foreground text-sm">
              {searchQuery ? `No songs match "${searchQuery}"` : "No songs match the current filters"}
            </p>
            <button
              className="text-xs text-primary underline underline-offset-2"
              onClick={() => { setSearchQuery(""); clearFilters(); }}
            >
              Clear search &amp; filters
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Favorites */}
            {starredSongs.length > 0 && (
              <CollapsibleSection
                title="Favorites"
                icon={<Star className="w-3.5 h-3.5 text-yellow-500 inline" />}
                badge={starredSongs.length}
              >
                <div className="space-y-2 pl-2">
                  {starredSongs.map((song) => renderSong(song, song.folderId))}
                </div>
              </CollapsibleSection>
            )}

            {/* Recently Opened */}
            {recentSongs.length > 0 && (
              <CollapsibleSection
                title="Recently Opened"
                icon={<Clock className="w-3.5 h-3.5 text-primary/70 inline" />}
                badge={recentSongs.length}
                defaultOpen={false}
              >
                <div className="space-y-2 pl-2">
                  {recentSongs.map((song) => renderSong(song, song.folderId))}
                </div>
              </CollapsibleSection>
            )}

            {/* Folder tree + root songs */}
            <CollapsibleSection
              title="All Songs"
              icon={<FolderOpen className="w-3.5 h-3.5 text-primary/70 inline" />}
            >
              <FolderTree
                folders={folders}
                songs={filteredSongs}
                renderSong={renderSong}
                onFolderEdit={setEditingFolder}
                onFolderDelete={setDeletingFolder}
                onFolderMove={setMovingFolder}
                onFolderExport={handleFolderExport}
                collapseAll={collapseAll}
                expandAll={expandAll}
                announceRef={announceRef}
                cutItemId={cutItem}
                onPaste={handlePaste}
              />
            </CollapsibleSection>
          </div>
        )}

        {/* Trash section */}
        {trashSongs.length > 0 && (
          <CollapsibleSection
            title="Trash"
            icon={<Trash2 className="w-3.5 h-3.5 text-destructive/70 inline" />}
            badge={trashSongs.length}
            defaultOpen={false}
          >
            <div className="space-y-2">
              <p className="text-xs text-foreground/50 pl-2">Items are auto-purged after 30 days.</p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() => emptyTrashMutation.mutate(undefined, { onSuccess: () => { toast({ title: "Old trash purged" }); invalidateAll(); } })}
                  disabled={emptyTrashMutation.isPending}
                >
                  <Trash2 className="w-3 h-3" /> Empty (30+ days)
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="sm" className="h-7 text-xs gap-1 text-destructive hover:text-destructive" disabled={purgeAllMutation.isPending}>
                      <Trash2 className="w-3 h-3" /> Purge All
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Permanently delete all trash?</AlertDialogTitle>
                      <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-destructive-foreground"
                        onClick={() => purgeAllMutation.mutate(undefined, { onSuccess: () => { toast({ title: "Trash emptied" }); invalidateAll(); } })}
                      >
                        Delete All
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
              {trashSongs.map((song) => {
                const previewTitle = song.songTitle.split("\n")[0] || "Untitled";
                return (
                  <div key={song.id} className="rounded-lg border border-border/50 bg-card/30 px-4 py-3 flex items-center gap-3">
                    <span className="text-sm text-foreground/60 truncate flex-1 italic">{previewTitle}</span>
                    {song.deletedAt && (
                      <span className="text-xs text-foreground/40 shrink-0">
                        {new Date(song.deletedAt).toLocaleDateString()}
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs gap-1 text-primary hover:text-primary shrink-0"
                      onClick={() => handleRestoreFromTrash(song.id)}
                      disabled={restoreMutation.isPending}
                    >
                      <RotateCcw className="w-3 h-3" /> Restore
                    </Button>
                  </div>
                );
              })}
            </div>
          </CollapsibleSection>
        )}
      </div>

      {/* Selection action bar */}
      {selectMode && selectedSongs.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-card border border-border shadow-xl rounded-xl px-4 py-3 flex items-center gap-3">
          <span className="text-sm font-medium text-foreground">{selectedSongs.size} selected</span>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5"
            onClick={() => {
              const id = [...selectedSongs][0]!;
              setMovingSong(songs.find((s) => s.id === id) ?? null);
            }}
          >
            Move
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-destructive hover:text-destructive"
            onClick={handleBulkDelete}
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8"
            onClick={() => { setSelectMode(false); setSelectedSongs(new Set()); }}
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Cut indicator bar */}
      {cutItem && (
        <div className="fixed bottom-6 right-6 z-50 bg-card border border-primary/30 shadow-lg rounded-xl px-4 py-2 flex items-center gap-2 text-sm">
          <Scissors className="w-4 h-4 text-primary/60" />
          <span className="text-foreground/70">1 item cut</span>
          <Button size="sm" variant="ghost" className="h-7 gap-1" onClick={() => handlePaste(activeFolderId)}>
            <ClipboardPaste className="w-3.5 h-3.5" /> Paste here
          </Button>
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setCutItem(null)}>
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Dialogs */}
      <FolderDialog
        open={showNewFolderDialog}
        onOpenChange={setShowNewFolderDialog}
        mode="create"
        onSave={handleCreateFolder}
        isSaving={createFolderMutation.isPending}
      />

      <SmartFolderDialog
        open={showSmartFolderDialog}
        onOpenChange={setShowSmartFolderDialog}
        onSave={handleCreateSmartFolder}
        isSaving={createFolderMutation.isPending}
      />

      {editingFolder && (
        <FolderDialog
          open={!!editingFolder}
          onOpenChange={(o) => !o && setEditingFolder(null)}
          mode="edit"
          initial={editingFolder}
          onSave={handleUpdateFolder}
          isSaving={updateFolderMutation.isPending}
        />
      )}

      <AlertDialog open={!!deletingFolder} onOpenChange={(o) => !o && setDeletingFolder(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder?</AlertDialogTitle>
            <AlertDialogDescription>
              This will delete &ldquo;{deletingFolder?.name}&rdquo; and move all songs in it to Trash.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteFolder}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {movingSong && (
        <MoveSongDialog
          open={!!movingSong}
          onOpenChange={(o) => !o && setMovingSong(null)}
          folders={folders}
          currentFolderId={movingSong.folderId}
          onMove={handleMoveSong}
          isSaving={moveSongMutation.isPending}
          title={`Move "${movingSong.songTitle.split("\n")[0] || "Untitled"}"`}
        />
      )}

      {movingFolder && (
        <MoveSongDialog
          open={!!movingFolder}
          onOpenChange={(o) => !o && setMovingFolder(null)}
          folders={folders.filter((f) => f.id !== movingFolder.id)}
          currentFolderId={movingFolder.parentId}
          onMove={handleMoveFolder}
          isSaving={updateFolderMutation.isPending}
          title={`Move folder "${movingFolder.name}"`}
        />
      )}
    </div>
  );
}
