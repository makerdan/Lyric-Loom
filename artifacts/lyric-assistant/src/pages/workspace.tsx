import { useState } from "react";
import { FolderOpen, Trash2, ChevronDown, ChevronRight, Loader2, Music2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  useListSongs,
  useDeleteSong,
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

function SongCard({ song }: { song: SavedSong }) {
  const [expanded, setExpanded] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const deleteMutation = useDeleteSong();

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
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 flex-1 min-w-0 text-left"
          aria-label={expanded ? "Collapse song" : "Expand song"}
        >
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          )}
          <Music2 className="w-4 h-4 text-primary shrink-0" />
          <span className="font-medium text-sm truncate">{previewTitle}</span>
        </button>
        <span className="text-xs text-muted-foreground shrink-0 hidden sm:block">{formattedDate}</span>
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

      {expanded && (
        <div className="border-t border-border px-4 py-4 space-y-4 text-sm">
          {song.songTitle && (
            <Field label="Song Title Options" value={song.songTitle} />
          )}
          {song.keywordStyles && (
            <Field label="Keyword Styles (Suno)" value={song.keywordStyles} />
          )}
          {song.styleDescription && (
            <Field label="Style Description (Prose)" value={song.styleDescription} />
          )}
          {song.lyrics && (
            <Field label="Lyrics" value={song.lyrics} />
          )}
          {song.notes && (
            <Field label="Notes" value={song.notes} />
          )}
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">{label}</p>
      <pre className="whitespace-pre-wrap font-mono text-xs text-foreground/90 bg-background/40 rounded p-2 border border-border/50">
        {value}
      </pre>
    </div>
  );
}

export function WorkspacePage() {
  const { data: songs, isLoading } = useListSongs();

  return (
    <div className="flex flex-col h-full overflow-y-auto p-8 bg-background">
      <div className="max-w-3xl mx-auto w-full space-y-6">
        <div className="flex items-center gap-3">
          <FolderOpen className="w-6 h-6 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">Workspace</h1>
        </div>
        <p className="text-muted-foreground text-sm">Your saved songs and lyric drafts.</p>

        {isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">Loading...</span>
          </div>
        ) : !songs || songs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
              <Music2 className="w-8 h-8 text-primary" />
            </div>
            <h2 className="text-xl font-semibold">No saved songs yet</h2>
            <p className="text-muted-foreground max-w-sm text-sm">
              Use the &ldquo;Save Song&rdquo; button in Studio Session to save your work here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {songs.map((song) => (
              <SongCard key={song.id} song={song} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
