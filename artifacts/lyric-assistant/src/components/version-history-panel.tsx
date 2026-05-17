import { useState } from "react";
import { Link } from "wouter";
import {
  History,
  RotateCcw,
  Plus,
  Loader2,
  X,
  GitBranch,
  ChevronRight,
  Network,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  useListSnapshots,
  useCreateSnapshot,
  getSnapshot,
  useCreateBranch,
  getListSnapshotsQueryKey,
  getListBranchesQueryKey,
  type SongSnapshot,
} from "@workspace/api-client-react";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  ContextMenu,
  type ContextMenuEntry,
  type ContextMenuPosition,
} from "@/components/workspace/ContextMenu";
import {
  GenerationDetailsModal,
  fetchGenerationRecord,
} from "@/components/generation-details-modal";

function relativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

interface VersionHistoryPanelProps {
  branchId: number | null;
  songId: number | null;
  branchName?: string;
  currentLyrics: string;
  currentGenerationRecordId?: number | null;
  onRestore: (lyrics: string, restoredFromSnapshotId: number) => void;
  onUsePrompt?: (prompt: string) => void;
  onClose: () => void;
}

export function VersionHistoryPanel({
  branchId,
  songId,
  branchName = "Main",
  currentLyrics,
  currentGenerationRecordId = null,
  onRestore,
  onUsePrompt,
  onClose,
}: VersionHistoryPanelProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [saveLabelInput, setSaveLabelInput] = useState("");
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [branchFromSnapshot, setBranchFromSnapshot] = useState<SongSnapshot | null>(null);
  const [snapshotContextMenu, setSnapshotContextMenu] = useState<{
    position: ContextMenuPosition;
    items: ContextMenuEntry[];
  } | null>(null);
  const [detailsSnapshotId, setDetailsSnapshotId] = useState<number | null>(null);

  const { data: snapshots = [], isLoading } = useListSnapshots(branchId ?? 0, {
    query: { queryKey: getListSnapshotsQueryKey(branchId ?? 0), enabled: branchId != null },
  });

  const createSnapshotMutation = useCreateSnapshot({
    mutation: {
      onSuccess: () => {
        setShowSaveForm(false);
        setSaveLabelInput("");
        if (branchId) {
          queryClient.invalidateQueries({ queryKey: getListSnapshotsQueryKey(branchId) });
        }
        toast({ title: "Save point created" });
      },
      onError: (err) => {
        toast({
          title: "Failed to create save point",
          description: err.message,
          variant: "destructive",
        });
      },
    },
  });

  const restoreSnapshotMutation = useMutation({
    mutationFn: ({ snapshotId }: { snapshotId: number }) => getSnapshot(snapshotId),
    onSuccess: (data) => {
      onRestore(data.lyrics, data.snapshot.id);
      if (branchId) {
        queryClient.invalidateQueries({ queryKey: getListSnapshotsQueryKey(branchId) });
      }
      toast({ title: `Restored: ${data.snapshot.label}` });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to restore", description: err.message, variant: "destructive" });
    },
  });

  const createBranchMutation = useCreateBranch({
    mutation: {
      onSuccess: (data) => {
        setBranchFromSnapshot(null);
        setNewBranchName("");
        if (songId) {
          queryClient.invalidateQueries({ queryKey: getListBranchesQueryKey(songId) });
        }
        toast({ title: `Branch created: ${data.branch.name}` });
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

  const handleSavePoint = () => {
    if (!branchId) return;
    const label = saveLabelInput.trim() || undefined;
    createSnapshotMutation.mutate({
      branchId,
      data: {
        lyrics: currentLyrics,
        label,
        generationRecordId: currentGenerationRecordId ?? null,
      },
    });
  };

  const handleRestore = (snapshot: SongSnapshot) => {
    restoreSnapshotMutation.mutate({ snapshotId: snapshot.id });
  };

  const handleCreateBranchFromSnapshot = () => {
    if (!songId || !newBranchName.trim() || !branchFromSnapshot) return;
    createBranchMutation.mutate({
      songId,
      data: {
        name: newBranchName.trim(),
        lyrics: branchFromSnapshot.lyrics,
        parentRecordId: branchFromSnapshot.generationRecordId ?? null,
        parentSnapshotId: branchFromSnapshot.id,
      },
    });
  };

  return (
    <div className="flex flex-col h-full w-[320px] shrink-0 border-l border-border bg-card/30">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border shrink-0">
        <History className="w-4 h-4 text-primary shrink-0" />
        <span className="text-sm font-semibold flex-1 truncate">Version History</span>
        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0" onClick={onClose}>
          <X className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* Branch name */}
      <div className="flex items-center gap-1.5 px-4 py-2 border-b border-border shrink-0 bg-primary/5">
        <GitBranch className="w-3.5 h-3.5 text-primary shrink-0" />
        <span className="text-xs font-semibold text-primary truncate flex-1">{branchName}</span>
        {songId ? (
          <Link
            href={`/song-lineage/${songId}`}
            className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-primary/80 hover:text-primary"
            title="View full Song Lineage tree"
          >
            <Network className="w-3 h-3" />
            Lineage
          </Link>
        ) : null}
      </div>

      {/* Snapshots */}
      <div className="flex-1 overflow-y-auto py-2 pb-[50vh]">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          </div>
        ) : snapshots.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-muted-foreground">
            No snapshots yet. Create one to preserve this version.
          </div>
        ) : (
          <div className="space-y-1 px-2">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                tabIndex={0}
                className="rounded-md border border-border bg-background/50 p-3 space-y-2"
                onContextMenu={(e) => {
                  e.preventDefault();
                  (e.currentTarget as HTMLElement).focus();
                  const sid = snap.id;
                  if (snap.generationRecordId == null) {
                    setSnapshotContextMenu({
                      position: { x: e.clientX, y: e.clientY },
                      items: [
                        {
                          label: "No prompt recorded for this version",
                          onClick: () => {},
                          disabled: true,
                        },
                      ],
                    });
                    return;
                  }
                  const items: ContextMenuEntry[] = [
                    {
                      label: "Show prompt that produced this version…",
                      onClick: () => setDetailsSnapshotId(sid),
                    },
                    {
                      label: "Copy prompt",
                      onClick: async () => {
                        try {
                          const rec = await fetchGenerationRecord({
                            kind: "snapshot",
                            id: sid,
                          });
                          if (!rec) {
                            toast({ title: "No prompt recorded for this version" });
                            return;
                          }
                          await navigator.clipboard.writeText(rec.prompt);
                          toast({ title: "Prompt copied" });
                        } catch {
                          toast({
                            title: "Failed to copy prompt",
                            variant: "destructive",
                          });
                        }
                      },
                    },
                  ];
                  if (onUsePrompt) {
                    items.push({
                      label: "Use as starting point",
                      onClick: async () => {
                        try {
                          const rec = await fetchGenerationRecord({
                            kind: "snapshot",
                            id: sid,
                          });
                          if (!rec) {
                            toast({ title: "No prompt recorded for this version" });
                            return;
                          }
                          onUsePrompt(rec.prompt);
                        } catch {
                          toast({
                            title: "Failed to load prompt",
                            variant: "destructive",
                          });
                        }
                      },
                    });
                  }
                  setSnapshotContextMenu({
                    position: { x: e.clientX, y: e.clientY },
                    items,
                  });
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-medium leading-snug text-foreground flex-1">
                    {snap.label}
                  </span>
                  <span className="text-[10px] text-muted-foreground shrink-0 mt-0.5">
                    {relativeTime(snap.createdAt)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 text-[11px] px-2 gap-1"
                    disabled={restoreSnapshotMutation.isPending}
                    onClick={() => handleRestore(snap)}
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 text-[11px] px-2 gap-1 text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setBranchFromSnapshot(snap);
                      setNewBranchName("");
                    }}
                  >
                    <GitBranch className="w-3 h-3" />
                    Branch
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Save point form */}
      <div className="border-t border-border p-3 space-y-2 shrink-0">
        {showSaveForm ? (
          <div className="space-y-2">
            <input
              type="text"
              value={saveLabelInput}
              onChange={(e) => setSaveLabelInput(e.target.value)}
              placeholder="Label (optional)"
              className="w-full text-xs bg-background/50 border border-border rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSavePoint();
                if (e.key === "Escape") setShowSaveForm(false);
              }}
              autoFocus
            />
            <div className="flex gap-1.5">
              <Button
                size="sm"
                className="flex-1 h-7 text-xs"
                disabled={createSnapshotMutation.isPending || !branchId}
                onClick={handleSavePoint}
              >
                {createSnapshotMutation.isPending ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  "Save"
                )}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs px-2"
                onClick={() => setShowSaveForm(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="w-full h-7 text-xs gap-1.5"
            disabled={!branchId || !currentLyrics.trim()}
            onClick={() => setShowSaveForm(true)}
          >
            <Plus className="w-3 h-3" />+ Save Point
          </Button>
        )}
      </div>

      {/* Create Branch dialog */}
      <Dialog
        open={branchFromSnapshot != null}
        onOpenChange={(open) => !open && setBranchFromSnapshot(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-primary" />
              Create Branch from Snapshot
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            <div className="text-xs text-muted-foreground">{branchFromSnapshot?.label}</div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Branch name</label>
              <input
                type="text"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder="e.g. Dark Version"
                className="w-full text-sm bg-background border border-border rounded px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary"
                onKeyDown={(e) => e.key === "Enter" && handleCreateBranchFromSnapshot()}
                autoFocus
              />
              <p className="text-[10px] text-muted-foreground">
                Will be displayed as <ChevronRight className="inline w-2.5 h-2.5" /> Branch #
                {(songId ?? 0) > 0 ? "N" : "?"} — {newBranchName || "…"}
              </p>
            </div>
            <div className="flex gap-2 justify-end">
              <Button size="sm" variant="ghost" onClick={() => setBranchFromSnapshot(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!newBranchName.trim() || createBranchMutation.isPending}
                onClick={handleCreateBranchFromSnapshot}
              >
                {createBranchMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                ) : null}
                Create Branch
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {snapshotContextMenu && (
        <ContextMenu
          position={snapshotContextMenu.position}
          items={snapshotContextMenu.items}
          onClose={() => setSnapshotContextMenu(null)}
        />
      )}
      <GenerationDetailsModal
        open={detailsSnapshotId != null}
        onClose={() => setDetailsSnapshotId(null)}
        source={detailsSnapshotId != null ? { kind: "snapshot", id: detailsSnapshotId } : null}
        title="Prompt that produced this version"
        onUsePrompt={onUsePrompt}
      />
    </div>
  );
}
