import { useState } from "react";
import { GitBranch, ChevronDown, Plus, Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  useListBranches,
  useCreateBranch,
  useSwitchBranch,
  getListBranchesQueryKey,
  getListSnapshotsQueryKey,
  type SongBranch,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

interface BranchSelectorProps {
  songId: number;
  activeBranchId: number | null;
  currentLyrics: string;
  currentGenerationRecordId?: number | null;
  currentSnapshotId?: number | null;
  onBranchSwitch: (
    branch: SongBranch,
    latestLyrics: string,
    linkedRecordId: number | null,
    latestSnapshotId: number | null,
  ) => void;
}

export function BranchSelector({
  songId,
  activeBranchId,
  currentLyrics,
  currentGenerationRecordId = null,
  currentSnapshotId = null,
  onBranchSwitch,
}: BranchSelectorProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showNewBranchDialog, setShowNewBranchDialog] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");

  const { data: branches = [] } = useListBranches(songId, {
    query: { queryKey: getListBranchesQueryKey(songId), enabled: songId > 0 },
  });

  const activeBranch = branches.find((b) => b.id === activeBranchId);

  const createBranchMutation = useCreateBranch({
    mutation: {
      onSuccess: (data) => {
        queryClient.invalidateQueries({ queryKey: getListBranchesQueryKey(songId) });
        setShowNewBranchDialog(false);
        setNewBranchName("");
        onBranchSwitch(
          data.branch,
          data.snapshot.lyrics,
          data.snapshot.generationRecordId ?? null,
          data.snapshot.id,
        );
        toast({ title: `Created: ${data.branch.name}` });
      },
      onError: (err) => {
        toast({
          title: "Failed to create branch",
          description: err.message,
          variant: "destructive",
        });
      },
    },
  });

  const switchBranchMutation = useSwitchBranch({
    mutation: {
      onSuccess: (data) => {
        if (activeBranchId) {
          queryClient.invalidateQueries({ queryKey: getListSnapshotsQueryKey(activeBranchId) });
        }
        queryClient.invalidateQueries({ queryKey: getListBranchesQueryKey(songId) });
        onBranchSwitch(data.branch, data.latestLyrics, null, data.latestSnapshotId ?? null);
        toast({ title: `Switched to ${data.branch.name}` });
      },
      onError: (err) => {
        toast({
          title: "Failed to switch branch",
          description: err.message,
          variant: "destructive",
        });
      },
    },
  });

  const handleSwitch = (branch: SongBranch) => {
    if (branch.id === activeBranchId) return;
    if (!activeBranchId) return;
    switchBranchMutation.mutate({
      data: {
        branchId: branch.id,
        currentLyrics,
        currentBranchId: activeBranchId,
        currentGenerationRecordId: currentGenerationRecordId ?? null,
      },
    });
  };

  const handleCreateBranch = () => {
    if (!newBranchName.trim()) return;
    createBranchMutation.mutate({
      songId,
      data: {
        name: newBranchName.trim(),
        lyrics: currentLyrics,
        parentRecordId: currentGenerationRecordId ?? null,
        parentSnapshotId: currentSnapshotId ?? null,
        currentBranchId: activeBranchId ?? null,
      },
    });
  };

  const displayName = activeBranch?.name ?? "Main";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs h-8 !border-border max-w-[160px]"
            disabled={switchBranchMutation.isPending}
          >
            {switchBranchMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            ) : (
              <GitBranch className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">{displayName}</span>
            <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
            Branches
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {branches.map((branch) => (
            <DropdownMenuItem
              key={branch.id}
              onClick={() => handleSwitch(branch)}
              className="gap-2 text-xs cursor-pointer"
            >
              {branch.id === activeBranchId ? (
                <Check className="h-3.5 w-3.5 text-primary shrink-0" />
              ) : (
                <GitBranch className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              )}
              <span className="flex-1 truncate">{branch.name}</span>
              <span className="text-[10px] text-muted-foreground shrink-0">
                #{branch.snapshotCounter}
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              setNewBranchName("");
              setShowNewBranchDialog(true);
            }}
            className="gap-2 text-xs cursor-pointer text-primary"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            New Branch…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={showNewBranchDialog} onOpenChange={setShowNewBranchDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-primary" />
              Create New Branch
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            <p className="text-xs text-muted-foreground">
              A snapshot of the current lyrics will be taken as the first version of the new branch.
            </p>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Branch name</label>
              <input
                type="text"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder="e.g. Dark Version"
                className="w-full text-sm bg-background border border-border rounded px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary"
                onKeyDown={(e) => e.key === "Enter" && handleCreateBranch()}
                autoFocus
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button size="sm" variant="ghost" onClick={() => setShowNewBranchDialog(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!newBranchName.trim() || createBranchMutation.isPending}
                onClick={handleCreateBranch}
              >
                {createBranchMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                ) : null}
                Create
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
