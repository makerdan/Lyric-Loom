import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import {
  FolderOpen,
  Trash2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Music2,
  Pencil,
  Plus,
  X,
  Check,
  Clapperboard,
  Search,
  ArrowUpDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

import {
  useListSongs,
  useDeleteSong,
  useSaveSong,
  useUpdateSong,
  getListSongsQueryKey,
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

const STUDIO_LOAD_KEY = "lyric-loom-studio-load";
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
      <label className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
        {label}
      </label>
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
      <FormField
        label="Song Title Options"
        value={fields.songTitle}
        onChange={set("songTitle")}
        minHeight="min-h-[120px]"
        placeholder={"Title option 1\nTitle option 2\nTitle option 3…"}
      />
      <FormField
        label="Keyword Styles (Suno)"
        value={fields.keywordStyles}
        onChange={set("keywordStyles")}
        minHeight="min-h-[60px]"
        placeholder="lo-fi, hip-hop, chill, melancholic…"
      />
      <FormField
        label="Style Description (Prose)"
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
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" size="sm" onClick={onCancel} disabled={isSaving}>
          <X className="h-3.5 w-3.5 mr-1.5" />
          Cancel
        </Button>
        <Button size="sm" onClick={() => onSave(fields)} disabled={isSaving}>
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

function SongCard({ song }: { song: SavedSong }) {
  const [expanded, setExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showOverwriteDialog, setShowOverwriteDialog] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const deleteMutation = useDeleteSong();
  const updateMutation = useUpdateSong();
  const [, navigate] = useLocation();
  const prefs = useUserPreferences();

  const doOpenInStudio = () => {
    try {
      sessionStorage.setItem(
        STUDIO_LOAD_KEY,
        JSON.stringify({
          id: song.id,
          songTitle: song.songTitle,
          keywordStyles: song.keywordStyles,
          styleDescription: song.styleDescription,
          lyrics: song.lyrics,
          notes: song.notes,
        }),
      );
    } catch {}
    navigate("/studio");
  };

  const handleOpenInStudio = () => {
    if (prefs.autoSave && hasUnsavedStudioContent()) {
      setShowOverwriteDialog(true);
    } else {
      doOpenInStudio();
    }
  };

  const handleDelete = () => {
    deleteMutation.mutate(
      { id: song.id },
      {
        onSuccess: () => {
          toast({ title: "Song deleted" });
          queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
        },
        onError: (err) => {
          toast({ title: "Failed to delete", description: err.message, variant: "destructive" });
        },
      },
    );
  };

  const handleUpdate = (fields: SongFormFields) => {
    updateMutation.mutate(
      { id: song.id, data: fields },
      {
        onSuccess: () => {
          toast({ title: "Song updated" });
          queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
          setIsEditing(false);
          setExpanded(true);
        },
        onError: (err) => {
          toast({ title: "Failed to update", description: err.message, variant: "destructive" });
        },
      },
    );
  };

  const formattedDate = new Date(song.createdAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const previewTitle = song.songTitle.split("\n")[0] || "Untitled";

  return (
    <div className="rounded-lg border border-border bg-card/50 overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          onClick={() => {
            if (isEditing) return;
            setExpanded((v) => !v);
          }}
          className="flex items-center gap-2 flex-1 min-w-0 text-left"
          aria-label={expanded ? "Collapse song" : "Expand song"}
        >
          {expanded || isEditing ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          )}
          <Music2 className="w-4 h-4 text-primary shrink-0" />
          <span className="font-medium text-sm truncate">{previewTitle}</span>
        </button>

        <span className="text-xs text-muted-foreground shrink-0 hidden sm:block">
          {formattedDate}
        </span>

        {!isEditing && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-primary shrink-0"
              aria-label="Open in Studio Session"
              title="Open in Studio Session"
              onClick={handleOpenInStudio}
            >
              <Clapperboard className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0"
              aria-label="Edit song"
              onClick={() => {
                setIsEditing(true);
                setExpanded(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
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
              className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
              aria-label="Delete song"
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
              <AlertDialogTitle>Delete song?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete &ldquo;{previewTitle}&rdquo;. This action cannot be
                undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDelete}
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              >
                Delete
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
              }}
              onSave={handleUpdate}
              onCancel={() => {
                setIsEditing(false);
              }}
              isSaving={updateMutation.isPending}
            />
          ) : (
            <div className="space-y-4 text-sm">
              {song.songTitle && <ReadField label="Song Title Options" value={song.songTitle} />}
              {song.keywordStyles && (
                <ReadField label="Keyword Styles (Suno)" value={song.keywordStyles} />
              )}
              {song.styleDescription && (
                <ReadField label="Style Description (Prose)" value={song.styleDescription} />
              )}
              {song.lyrics && <ReadField label="Lyrics" value={song.lyrics} />}
              {song.notes && <ReadField label="Notes" value={song.notes} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ReadField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">{label}</p>
      <pre className="whitespace-pre-wrap font-mono text-xs text-foreground/90 bg-background/40 rounded p-2 border border-border/50">
        {value}
      </pre>
    </div>
  );
}

function NewSongPanel({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const saveMutation = useSaveSong();

  const handleSave = (fields: SongFormFields) => {
    saveMutation.mutate(
      { data: fields },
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
        <Plus className="w-4 h-4 text-primary" />
        New Song
      </h2>
      <SongEditorForm
        initial={EMPTY_FORM}
        onSave={handleSave}
        onCancel={onDone}
        isSaving={saveMutation.isPending}
      />
    </div>
  );
}

export function WorkspacePage() {
  const { data: songs, isLoading } = useListSongs();
  const [showNewForm, setShowNewForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");

  const filteredAndSortedSongs = useMemo(() => {
    if (!songs) return [];
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? songs.filter(
          (song) =>
            song.songTitle.toLowerCase().includes(query) ||
            song.lyrics.toLowerCase().includes(query) ||
            song.keywordStyles.toLowerCase().includes(query) ||
            song.styleDescription.toLowerCase().includes(query) ||
            song.notes.toLowerCase().includes(query),
        )
      : songs;
    return [...filtered].sort((a, b) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return sortOrder === "newest" ? -diff : diff;
    });
  }, [songs, searchQuery, sortOrder]);

  const hasSongs = songs && songs.length > 0;

  return (
    <div className="flex flex-col h-full overflow-y-auto p-8 bg-background">
      <div className="max-w-3xl mx-auto w-full space-y-6">
        <div className="flex items-center gap-3">
          <FolderOpen className="w-6 h-6 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">My Songs</h1>
          <div className="ml-auto">
            <Button size="sm" className="gap-2" onClick={() => setShowNewForm((v) => !v)}>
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
          </div>
        </div>

        <p className="text-muted-foreground text-sm -mt-3">Your saved songs and lyric drafts.</p>

        {showNewForm && <NewSongPanel onDone={() => setShowNewForm(false)} />}

        {hasSongs && (
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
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
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">Loading...</span>
          </div>
        ) : !hasSongs ? (
          !showNewForm && (
            <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
                <Music2 className="w-8 h-8 text-primary" />
              </div>
              <h2 className="text-xl font-semibold">No saved songs yet</h2>
              <p className="text-muted-foreground max-w-sm text-sm">
                Click &ldquo;New Song&rdquo; above to add one manually, or use the &ldquo;Save
                Song&rdquo; button in Studio Session.
              </p>
            </div>
          )
        ) : filteredAndSortedSongs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
            <Search className="w-8 h-8 text-muted-foreground/40" />
            <p className="text-muted-foreground text-sm">
              No songs match &ldquo;{searchQuery}&rdquo;
            </p>
            <button
              className="text-xs text-primary underline underline-offset-2"
              onClick={() => setSearchQuery("")}
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredAndSortedSongs.map((song) => (
              <SongCard key={song.id} song={song} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
