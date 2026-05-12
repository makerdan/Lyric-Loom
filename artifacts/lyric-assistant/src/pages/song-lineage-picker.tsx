import { useMemo } from "react";
import { Link } from "wouter";
import { GitBranch, Music2, Lightbulb, Loader2 } from "lucide-react";
import { useListSongs, type SavedSongSummary } from "@workspace/api-client-react";

export default function SongLineagePickerPage() {
  const { data, isLoading } = useListSongs({ limit: 200 });

  const songs = useMemo<SavedSongSummary[]>(
    () => (data?.items ?? []) as SavedSongSummary[],
    [data],
  );

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-background">
      <div className="max-w-4xl mx-auto w-full p-6 sm:p-8 pb-[50vh] sm:pb-[50vh] space-y-6">
        <header className="flex items-center gap-3">
          <GitBranch className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Song Lineage</h1>
            <p className="text-sm text-muted-foreground">
              Pick a song to explore its branch and snapshot tree.
            </p>
          </div>
        </header>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading your songs…
          </div>
        ) : songs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            <p className="font-medium">No saved songs yet.</p>
            <p className="mt-1">
              Save a song from the Studio Session, then come back to see its lineage here.
            </p>
          </div>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {songs.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/song-lineage/${s.id}`}
                  className="flex items-center gap-3 rounded-lg border border-border bg-card/50 hover:bg-card transition-colors p-3 text-left"
                >
                  {s.isIdea ? (
                    <Lightbulb className="h-4 w-4 text-amber-500 dark:text-amber-400 shrink-0" />
                  ) : (
                    <Music2 className="h-4 w-4 text-muted-foreground shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{s.songTitle || "Untitled song"}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Created {new Date(s.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
