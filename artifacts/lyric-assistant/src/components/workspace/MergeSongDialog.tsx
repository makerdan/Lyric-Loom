import { useState, useMemo, useEffect } from "react";
import { useLocation } from "wouter";
import { Search, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  useMergeSong,
  useListSongs,
  getListSongsQueryKey,
  getListStarredSongsQueryKey,
  getListRecentSongsQueryKey,
  type SavedSongSummary,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useDebounce } from "@/hooks/use-debounce";

interface MergeSongDialogProps {
  songId: number;
  songTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function MergeSongDialog({
  songId,
  songTitle,
  open,
  onOpenChange,
  onSuccess,
}: MergeSongDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const mergeMutation = useMergeSong();

  const [mergeSearch, setMergeSearch] = useState("");
  const [mergeTarget, setMergeTarget] = useState<SavedSongSummary | null>(null);
  const [mergeStep, setMergeStep] = useState<"pick" | "confirm">("pick");

  useEffect(() => {
    if (open) {
      setMergeSearch("");
      setMergeTarget(null);
      setMergeStep("pick");
    }
  }, [open]);

  const debouncedMergeSearch = useDebounce(mergeSearch, 300);
  const mergePickerParams = debouncedMergeSearch.trim()
    ? { q: debouncedMergeSearch.trim(), limit: 200 }
    : { limit: 200 };
  const { data: mergePickerData } = useListSongs(mergePickerParams, {
    query: { queryKey: getListSongsQueryKey(mergePickerParams), enabled: open },
  });
  const mergeCandidates = useMemo(
    () => (mergePickerData?.items ?? []).filter((s) => s.id !== songId && !s.isDeleted),
    [mergePickerData, songId],
  );

  function handleOpenChange(next: boolean) {
    if (!next && !mergeMutation.isPending) onOpenChange(false);
  }

  function handleConfirm() {
    if (!mergeTarget) return;
    mergeMutation.mutate(
      { id: songId, targetId: mergeTarget.id },
      {
        onSuccess: ({ targetSongId }) => {
          const targetTitle = mergeTarget.songTitle.split("\n")[0] || "Untitled";
          toast({ title: `Merged into "${targetTitle}"` });
          onOpenChange(false);
          queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getListStarredSongsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getListRecentSongsQueryKey() });
          onSuccess?.();
          navigate(`/song-lineage/${targetSongId}`);
        },
        onError: (err) => {
          toast({ title: "Merge failed", description: err.message, variant: "destructive" });
          onOpenChange(false);
        },
      },
    );
  }

  const previewTitle = songTitle;
  const targetTitle = mergeTarget?.songTitle.split("\n")[0] || "";

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent className="max-w-md">
        {mergeStep === "pick" ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Merge into another song</AlertDialogTitle>
              <AlertDialogDescription>
                Choose the song to merge &ldquo;{previewTitle}&rdquo; into. Its history will be
                imported as a new branch and this song will be deleted.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <Input
                  autoFocus
                  className="pl-8 h-8 text-sm"
                  placeholder="Search songs…"
                  value={mergeSearch}
                  onChange={(e) => setMergeSearch(e.target.value)}
                />
              </div>
              <div className="max-h-52 overflow-y-auto space-y-0.5 rounded-md border border-border">
                {mergeCandidates.map((s) => {
                  const title = s.songTitle.split("\n")[0] || "Untitled";
                  const isChosen = mergeTarget?.id === s.id;
                  return (
                    <button
                      key={s.id}
                      onClick={() => setMergeTarget(s)}
                      className={`w-full text-left px-3 py-2 text-sm rounded transition-colors ${
                        isChosen ? "bg-primary/15 text-primary" : "hover:bg-muted/60"
                      }`}
                    >
                      {title}
                    </button>
                  );
                })}
                {mergeCandidates.length === 0 && (
                  <p className="px-3 py-4 text-sm text-muted-foreground text-center">
                    {mergeSearch.trim() ? "No matching songs" : "No other songs in your library"}
                  </p>
                )}
              </div>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <Button size="sm" disabled={!mergeTarget} onClick={() => setMergeStep("confirm")}>
                Next
              </Button>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirm merge</AlertDialogTitle>
              <AlertDialogDescription>
                &ldquo;{previewTitle}&rdquo; will be merged into &ldquo;{targetTitle}&rdquo; as a
                new branch, then permanently deleted. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                onClick={() => setMergeStep("pick")}
                disabled={mergeMutation.isPending}
              >
                Back
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={handleConfirm}
                disabled={mergeMutation.isPending}
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              >
                {mergeMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                ) : null}
                Merge and delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
