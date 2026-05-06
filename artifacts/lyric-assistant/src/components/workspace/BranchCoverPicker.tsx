import { ImageIcon, Loader2, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  listAssets,
  attachBranchCover,
  detachBranchCover,
  type CoverArtAsset,
} from "@/lib/cover-art-api";
import { useToast } from "@/hooks/use-toast";

interface BranchCoverPickerProps {
  open: boolean;
  branchId: number;
  branchName: string;
  existingCover: CoverArtAsset | null | undefined;
  onClose: () => void;
}

export function BranchCoverPicker({
  open,
  branchId,
  branchName,
  existingCover,
  onClose,
}: BranchCoverPickerProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["cover-art-assets"],
    queryFn: () => listAssets(),
    staleTime: 30_000,
    enabled: open,
  });

  const attachMutation = useMutation({
    mutationFn: (assetId: number) => attachBranchCover(branchId, assetId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branch-cover", branchId] });
      toast({ title: "Cover attached" });
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Failed to attach cover", description: err.message, variant: "destructive" });
    },
  });

  const removeMutation = useMutation({
    mutationFn: () => detachBranchCover(branchId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branch-cover", branchId] });
      toast({ title: "Cover removed" });
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Failed to remove cover", description: err.message, variant: "destructive" });
    },
  });

  const items = data?.items ?? [];
  const isBusy = attachMutation.isPending || removeMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-sm flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-primary" />
            {existingCover ? "Change cover" : "Set cover"} — {branchName}
          </DialogTitle>
        </DialogHeader>

        {existingCover && (
          <div className="flex items-center gap-3 p-3 rounded-lg border border-border bg-card/50">
            <img
              src={existingCover.thumbUrl}
              alt="Current cover"
              className="w-12 h-12 rounded object-cover shrink-0"
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium">Current cover</p>
              <p className="text-[11px] text-muted-foreground truncate">
                {existingCover.prompt ??
                  (existingCover.sourceType === "upload" ? "Uploaded" : "Generated")}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive shrink-0"
              disabled={isBusy}
              onClick={() => removeMutation.mutate()}
            >
              {removeMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
              ) : (
                <X className="h-3.5 w-3.5 mr-1.5" />
              )}
              Remove cover
            </Button>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading library…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            <p className="font-medium">Your library is empty.</p>
            <p className="mt-1">Generate or upload covers in the Cover Art Studio first.</p>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              {existingCover ? "Select a different image" : "Choose an image from your library"}.
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 max-h-[400px] overflow-y-auto pr-1">
              {items.map((asset) => (
                <button
                  key={asset.id}
                  onClick={() => attachMutation.mutate(asset.id)}
                  disabled={isBusy}
                  className={`group rounded-lg border overflow-hidden transition-colors text-left disabled:opacity-60 ${
                    existingCover?.id === asset.id
                      ? "border-primary bg-primary/10"
                      : "border-border bg-card/50 hover:border-primary"
                  }`}
                >
                  <div className="aspect-square w-full bg-muted relative">
                    <img
                      src={asset.thumbUrl}
                      alt={asset.prompt ?? "Cover art"}
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    {attachMutation.isPending && attachMutation.variables === asset.id && (
                      <div className="absolute inset-0 bg-background/60 flex items-center justify-center">
                        <Loader2 className="h-5 w-5 animate-spin" />
                      </div>
                    )}
                  </div>
                  <div className="p-1.5">
                    <p className="text-[10px] text-muted-foreground truncate">
                      {asset.prompt ?? (asset.sourceType === "upload" ? "Uploaded" : "Generated")}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
