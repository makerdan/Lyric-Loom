import { useState } from "react";
import { useLocation } from "wouter";
import {
  ChevronDown,
  ChevronRight,
  Music2,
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ExternalLink } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  useDeleteSong,
  useUpdateSong,
  useDuplicateSong,
  useStarSong,
  useTouchSong,
  getListSongsQueryKey,
  getListStarredSongsQueryKey,
  getListRecentSongsQueryKey,
  getExportSongUrl,
  type SavedSong,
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
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import { ContextMenu, type ContextMenuEntry, type ContextMenuPosition } from "./ContextMenu";
import { BranchesModal } from "./BranchesModal";
import { LineageModal, LINEAGE_USE_PROMPT_KEY } from "@/components/lineage-modal";

const STUDIO_LOAD_KEY = "lyric-loom-studio-load";
const STUDIO_BRANCH_KEY = "lyric-loom-studio-branch";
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
  sunoUrl?: string | null;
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
  const sunoUrlValue = fields.sunoUrl ?? "";
  const sunoUrlTrimmed = sunoUrlValue.trim();
  const sunoUrlError = sunoUrlTrimmed.length > 0 && !isValidHttpUrl(sunoUrlTrimmed);
  const handleSave = () => {
    onSave({ ...fields, sunoUrl: sunoUrlTrimmed.length === 0 ? null : sunoUrlTrimmed });
  };
  return (
    <div className="space-y-4">
      <FormField
        label="Song Title Options"
        value={fields.songTitle}
        onChange={set("songTitle")}
        minHeight="min-h-[120px]"
        placeholder={"Title option 1\nTitle option 2\nTitle option 3…"}
      />
      <FormField
        label="Style (Keywords)"
        value={fields.keywordStyles}
        onChange={set("keywordStyles")}
        minHeight="min-h-[60px]"
        placeholder="lo-fi, hip-hop, chill, melancholic…"
      />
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
      />
      <FormField
        label="Notes"
        value={fields.notes}
        onChange={set("notes")}
        minHeight="min-h-[80px]"
        placeholder="Tempo ideas, references, remix notes…"
      />
      <div className="space-y-1.5">
        <label className="text-xs font-mono uppercase tracking-wider text-foreground">
          Suno Link
        </label>
        <Input
          type="url"
          value={sunoUrlValue}
          onChange={(e) => set("sunoUrl")(e.target.value)}
          placeholder="https://suno.com/song/…"
          aria-invalid={sunoUrlError || undefined}
          className="font-mono text-sm bg-transparent border border-white/30 rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-white/50"
        />
        {sunoUrlError && (
          <p className="text-xs text-destructive">
            Enter a valid http(s) URL or leave blank to clear.
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" size="sm" onClick={onCancel} disabled={isSaving}>
          <X className="h-3.5 w-3.5 mr-1.5" />
          Cancel
        </Button>
        <Button size="sm" onClick={handleSave} disabled={isSaving || sunoUrlError}>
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
      <pre className="whitespace-pre-wrap font-mono text-xs text-foreground bg-background/40 rounded p-2 border border-border/50">
        {value}
      </pre>
    </div>
  );
}

export function SongCardFull({
  song,
  onMoveRequest,
  isSelected,
  onToggleSelect,
  selectMode,
  announceRef,
}: {
  song: SavedSong;
  onMoveRequest: (song: SavedSong) => void;
  isSelected: boolean;
  onToggleSelect: (song: SavedSong, shift?: boolean) => void;
  selectMode: boolean;
  announceRef: React.RefObject<((msg: string) => void) | null>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showOverwriteDialog, setShowOverwriteDialog] = useState(false);
  const [branchesModalOpen, setBranchesModalOpen] = useState(false);
  const [lineageOpen, setLineageOpen] = useState(false);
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
  const starMutation = useStarSong<Error, { prevStarred: boolean; snapshot: SavedSong | null }>({
    mutation: {
      onMutate: async ({ id }) => {
        await cancelSongLists();
        const all = queryClient.getQueryData<SavedSong[]>(getListSongsQueryKey());
        const starred = queryClient.getQueryData<SavedSong[]>(getListStarredSongsQueryKey());
        const snapshot = all?.find((s) => s.id === id) ?? starred?.find((s) => s.id === id) ?? null;
        const prevStarred = snapshot?.isStarred ?? false;

        const toggle = (list?: SavedSong[]) =>
          list?.map((s) => (s.id === id ? { ...s, isStarred: !s.isStarred } : s));
        queryClient.setQueryData<SavedSong[]>(getListSongsQueryKey(), toggle);
        queryClient.setQueryData<SavedSong[]>(getListRecentSongsQueryKey(), toggle);
        queryClient.setQueryData<SavedSong[]>(getListStarredSongsQueryKey(), (list) => {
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
        const restore = (list?: SavedSong[]) =>
          list?.map((s) => (s.id === id ? { ...s, isStarred: prevStarred } : s));
        queryClient.setQueryData<SavedSong[]>(getListSongsQueryKey(), restore);
        queryClient.setQueryData<SavedSong[]>(getListRecentSongsQueryKey(), restore);
        queryClient.setQueryData<SavedSong[]>(getListStarredSongsQueryKey(), (list) => {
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

  // Delete: optimistically mark isDeleted on the active list and strip from
  // starred / recent lists. On error, restore the original cache snapshot for
  // the affected song only.
  const deleteMutation = useDeleteSong<
    Error,
    {
      prevSong: SavedSong | null;
      wasInStarred: boolean;
      starredIndex: number;
      recentSnapshot: SavedSong | null;
      recentIndex: number;
    }
  >({
    mutation: {
      onMutate: async ({ id }) => {
        await cancelSongLists();
        const all = queryClient.getQueryData<SavedSong[]>(getListSongsQueryKey());
        const starred = queryClient.getQueryData<SavedSong[]>(getListStarredSongsQueryKey());
        const recent = queryClient.getQueryData<SavedSong[]>(getListRecentSongsQueryKey());

        const prevSong = all?.find((s) => s.id === id) ?? null;
        const starredIndex = starred?.findIndex((s) => s.id === id) ?? -1;
        const wasInStarred = starredIndex >= 0;
        const recentIndex = recent?.findIndex((s) => s.id === id) ?? -1;
        const recentSnapshot = recentIndex >= 0 ? (recent?.[recentIndex] ?? null) : null;

        queryClient.setQueryData<SavedSong[]>(getListSongsQueryKey(), (list) =>
          list?.map((s) =>
            s.id === id
              ? {
                  ...s,
                  isDeleted: true,
                  deletedAt: new Date().toISOString(),
                  originalFolderId: s.folderId,
                }
              : s,
          ),
        );
        queryClient.setQueryData<SavedSong[]>(getListStarredSongsQueryKey(), (list) =>
          list?.filter((s) => s.id !== id),
        );
        queryClient.setQueryData<SavedSong[]>(getListRecentSongsQueryKey(), (list) =>
          list?.filter((s) => s.id !== id),
        );

        return { prevSong, wasInStarred, starredIndex, recentSnapshot, recentIndex };
      },
      onError: (err, { id }, context) => {
        if (context?.prevSong) {
          const restored = context.prevSong;
          queryClient.setQueryData<SavedSong[]>(getListSongsQueryKey(), (list) =>
            list?.map((s) => (s.id === id ? restored : s)),
          );
        }
        if (context?.wasInStarred && context.prevSong) {
          const toReinsert = context.prevSong;
          queryClient.setQueryData<SavedSong[]>(getListStarredSongsQueryKey(), (list) => {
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
          queryClient.setQueryData<SavedSong[]>(getListRecentSongsQueryKey(), (list) => {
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

  const studioPayload = {
    id: song.id,
    songTitle: song.songTitle,
    keywordStyles: song.keywordStyles,
    styleDescription: song.styleDescription,
    lyrics: song.lyrics,
    notes: song.notes,
    excludeStyles: song.excludeStyles ?? "",
  };

  const doOpenInStudio = () => {
    try {
      sessionStorage.setItem(STUDIO_LOAD_KEY, JSON.stringify(studioPayload));
      sessionStorage.removeItem(STUDIO_BRANCH_KEY);
    } catch {}
    touchMutation.mutate({ id: song.id });
    navigate("/studio");
  };

  const handleOpenInStudio = () => {
    if (prefs.autoSave && hasUnsavedStudioContent()) {
      setShowOverwriteDialog(true);
    } else {
      doOpenInStudio();
    }
  };

  const handleSwitchToBranch = (branchId: number) => {
    try {
      sessionStorage.setItem(STUDIO_LOAD_KEY, JSON.stringify(studioPayload));
      sessionStorage.setItem(STUDIO_BRANCH_KEY, String(branchId));
    } catch {}
    touchMutation.mutate({ id: song.id });
    navigate("/studio");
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
    // Announce based on the optimistic next state (current is being toggled).
    announceRef.current?.(
      song.isStarred
        ? `${previewTitle} removed from Favorites`
        : `${previewTitle} added to Favorites`,
    );
    starMutation.mutate({ id: song.id });
  };

  const handleExport = (format: "txt" | "md") => {
    const url = getExportSongUrl(song.id, { format });
    window.location.href = url;
  };

  const handleOpenInLyricLens = () => {
    try {
      sessionStorage.setItem(
        LENS_LOAD_KEY,
        JSON.stringify({
          id: song.id,
          songTitle: song.songTitle,
          keywordStyles: song.keywordStyles,
          styleDescription: song.styleDescription,
          lyrics: song.lyrics,
          notes: song.notes,
          excludeStyles: song.excludeStyles ?? "",
        }),
      );
    } catch {}
    navigate("/lyric-lens");
  };

  const handleOpenInRhymeSmith = () => {
    try {
      sessionStorage.setItem(
        RHYMESMITH_LOAD_KEY,
        JSON.stringify({
          id: song.id,
          songTitle: song.songTitle,
          keywordStyles: song.keywordStyles,
          styleDescription: song.styleDescription,
          lyrics: song.lyrics,
        }),
      );
    } catch {}
    navigate("/lyric-lens/rhymesmith");
  };

  const handleViewOverview = () => {
    try {
      sessionStorage.setItem(
        OVERVIEW_LOAD_KEY,
        JSON.stringify({
          id: song.id,
          lyrics: song.lyrics,
          songTitle: song.songTitle,
          keywordStyles: song.keywordStyles,
          styleDescription: song.styleDescription,
          notes: song.notes,
          excludeStyles: song.excludeStyles,
        }),
      );
    } catch {}
    navigate("/lyric-lens/overview");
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
    {
      label: "Edit",
      onClick: () => {
        setIsEditing(true);
        setExpanded(true);
      },
    },
    { label: song.isStarred ? "Remove from Favorites" : "Add to Favorites", onClick: handleStar },
    { label: "Duplicate", onClick: handleDuplicate },
    { label: "Move to Folder…", onClick: () => onMoveRequest(song) },
    { label: "View song lineage", onClick: () => setLineageOpen(true) },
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
          <Music2 className="w-4 h-4 text-primary shrink-0" />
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
        </button>

        {song.sunoUrl && !isEditing && (
          <a
            href={song.sunoUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 inline-flex items-center gap-1 text-xs text-primary hover:underline"
            title={`Open Suno link: ${song.sunoUrl}`}
            aria-label="Open Suno link in new tab"
          >
            <ExternalLink className="h-3 w-3" />
            <span className="hidden md:inline">Suno</span>
          </a>
        )}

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
          {isEditing ? (
            <SongEditorForm
              initial={{
                songTitle: song.songTitle,
                keywordStyles: song.keywordStyles,
                styleDescription: song.styleDescription,
                lyrics: song.lyrics,
                notes: song.notes,
                excludeStyles: song.excludeStyles ?? "",
                sunoUrl: song.sunoUrl ?? null,
              }}
              onSave={handleUpdate}
              onCancel={() => setIsEditing(false)}
              isSaving={updateMutation.isPending}
            />
          ) : (
            <div className="space-y-4 text-sm">
              {song.songTitle && <ReadField label="Song Title Options" value={song.songTitle} />}
              {song.keywordStyles && (
                <ReadField label="Style (Keywords)" value={song.keywordStyles} />
              )}
              {song.styleDescription && (
                <ReadField label="Style (Description)" value={song.styleDescription} />
              )}
              {song.lyrics && <ReadField label="Lyrics" value={song.lyrics} />}
              {song.notes && <ReadField label="Notes" value={song.notes} />}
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
    </div>
  );
}
