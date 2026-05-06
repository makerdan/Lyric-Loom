import { useState } from "react";
import { Link } from "wouter";
import { GitBranch, Trash2, Loader2, History, LogIn, Network, ImageIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  useListBranches,
  useDeleteBranch,
  getListBranchesQueryKey,
  type SongBranch,
} from "@workspace/api-client-react";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { getBranchCover, type CoverArtAsset } from "@/lib/cover-art-api";
import { BranchCoverPicker } from "./BranchCoverPicker";

interface BranchesModalProps {
  open: boolean;
  songId: number;
  songTitle: string;
  onClose: () => void;
  onSwitchToBranch?: (branchId: number) => void;
}

/* ------------------------------------------------------------------ */
/* Per-branch row — fetches its own cover and exposes set/remove UI    */
/* ------------------------------------------------------------------ */

function BranchCoverRow({
  branch,
  modalOpen,
  onSwitch,
  onDelete,
  isDeleting,
  showSwitch,
}: {
  branch: SongBranch;
  modalOpen: boolean;
  onSwitch?: () => void;
  onDelete: () => void;
  isDeleting: boolean;
  showSwitch: boolean;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const { data: cover, isLoading: coverLoading } = useQuery<CoverArtAsset | null>({
    queryKey: ["branch-cover", branch.id],
    queryFn: () => getBranchCover(branch.id),
    staleTime: 60_000,
    enabled: modalOpen,
  });

  return (
    <div className="flex items-center gap-3 p-3 rounded-lg border border-border bg-card/50">
      {/* Cover thumbnail / set-cover button */}
      <button
        onClick={() => setPickerOpen(true)}
        title={cover ? "Change cover…" : "Set cover…"}
        className="shrink-0 w-9 h-9 rounded overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {coverLoading ? (
          <div className="w-9 h-9 bg-muted flex items-center justify-center rounded">
            <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />
          </div>
        ) : cover ? (
          <img src={cover.thumbUrl} alt="Branch cover" className="w-9 h-9 object-cover rounded" />
        ) : (
          <div className="w-9 h-9 rounded border border-dashed border-border/60 bg-muted/40 flex items-center justify-center text-muted-foreground hover:border-primary hover:text-primary transition-colors">
            <ImageIcon className="w-3.5 h-3.5" />
          </div>
        )}
      </button>

      {/* Branch info */}
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium truncate">{branch.name}</div>
        <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
          <History className="w-3 h-3 shrink-0" />
          <span>
            {branch.snapshotCount} snapshot{branch.snapshotCount !== 1 ? "s" : ""}
          </span>
          {branch.isMain && (
            <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-medium">
              main
            </span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {showSwitch && onSwitch && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-primary"
            title={`Open in Studio on "${branch.name}"`}
            onClick={onSwitch}
          >
            <LogIn className="w-3.5 h-3.5" />
          </Button>
        )}
        {!branch.isMain && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {branch.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  All snapshots in this branch will be permanently deleted. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={onDelete}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Delete Branch
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <BranchCoverPicker
        open={pickerOpen}
        branchId={branch.id}
        branchName={branch.name}
        existingCover={cover}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal                                                                */
/* ------------------------------------------------------------------ */

export function BranchesModal({
  open,
  songId,
  songTitle,
  onClose,
  onSwitchToBranch,
}: BranchesModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const { data: branches = [], isLoading } = useListBranches(songId, {
    query: { queryKey: getListBranchesQueryKey(songId), enabled: open && songId > 0 },
  });

  const deleteBranchMutation = useDeleteBranch({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListBranchesQueryKey(songId) });
        setDeletingId(null);
        toast({ title: "Branch deleted" });
      },
      onError: (err) => {
        setDeletingId(null);
        toast({
          title: "Failed to delete branch",
          description: err.message,
          variant: "destructive",
        });
      },
    },
  });

  const handleDelete = (branch: SongBranch) => {
    setDeletingId(branch.id);
    deleteBranchMutation.mutate({ branchId: branch.id });
  };

  const handleSwitch = (branch: SongBranch) => {
    onClose();
    onSwitchToBranch?.(branch.id);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-primary" />
            Branches — {songTitle.split("\n")[0]}
          </DialogTitle>
        </DialogHeader>

        <Link
          href={`/song-lineage/${songId}`}
          onClick={onClose}
          className="flex items-center gap-2 px-3 py-2 rounded-md border border-border bg-primary/5 hover:bg-primary/10 text-xs text-primary transition-colors"
        >
          <Network className="w-3.5 h-3.5" />
          <span className="font-medium">View full Song Lineage tree</span>
          <span className="ml-auto text-muted-foreground">→</span>
        </Link>

        <div className="space-y-2 max-h-80 overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            </div>
          ) : branches.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              No branches yet. Open this song in Studio Session to create one.
            </div>
          ) : (
            branches.map((branch) => (
              <BranchCoverRow
                key={branch.id}
                branch={branch}
                modalOpen={open}
                onSwitch={onSwitchToBranch ? () => handleSwitch(branch) : undefined}
                onDelete={() => handleDelete(branch)}
                isDeleting={deletingId === branch.id}
                showSwitch={!!onSwitchToBranch}
              />
            ))
          )}
        </div>

        <p className="text-[11px] text-muted-foreground">
          Click a branch thumbnail to set or change its cover art.
        </p>
      </DialogContent>
    </Dialog>
  );
}
