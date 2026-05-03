import { useState } from "react";
import { Link } from "wouter";
import { GitBranch, Trash2, Loader2, History, LogIn, Network } from "lucide-react";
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
import { useQueryClient } from "@tanstack/react-query";

interface BranchesModalProps {
  open: boolean;
  songId: number;
  songTitle: string;
  onClose: () => void;
  onSwitchToBranch?: (branchId: number) => void;
}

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
          className="flex items-center gap-2 px-3 py-2 rounded-md border border-border/50 bg-primary/5 hover:bg-primary/10 text-xs text-primary transition-colors"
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
              <div
                key={branch.id}
                className="flex items-center gap-3 p-3 rounded-lg border border-border/50 bg-card/50"
              >
                <GitBranch className="w-3.5 h-3.5 text-primary shrink-0" />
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
                <div className="flex items-center gap-1 shrink-0">
                  {onSwitchToBranch && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-primary"
                      title={`Open in Studio on "${branch.name}"`}
                      onClick={() => handleSwitch(branch)}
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
                          disabled={deletingId === branch.id}
                        >
                          {deletingId === branch.id ? (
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
                            All snapshots in this branch will be permanently deleted. This cannot be
                            undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleDelete(branch)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            Delete Branch
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
