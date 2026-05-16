import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Link, useParams, useLocation } from "wouter";
import {
  ArrowLeft,
  Camera,
  ChevronRight,
  GitBranch,
  GitMerge,
  LayoutList,
  Loader2,
  Maximize2,
  Minus,
  Music2,
  Network,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  getSong,
  getSongLineage,
  getSnapshot,
  useGetSettings,
  useGetSong,
  useUpdateSong,
  useUpdateSettings,
  getGetSongQueryKey,
  getGetSettingsQueryKey,
  getListSongsQueryKey,
  getListStarredSongsQueryKey,
  getListRecentSongsQueryKey,
  getListSnapshotsQueryKey,
  type SongLineage,
  type SongLineageNode,
} from "@workspace/api-client-react";
import { LineageTextTree } from "@/components/LineageTextTree";
import { MergeSongDialog } from "@/components/workspace/MergeSongDialog";
import { ContextMenu, type ContextMenuEntry } from "@/components/workspace/ContextMenu";
import { useQueryClient } from "@tanstack/react-query";
import { setStudioLoadPayload } from "@/lib/studio-handoff";

interface BranchLane {
  id: number;
  label: string;
  isMain: boolean;
  parentSnapshotId: number | null;
  createdAt: string;
  snapshots: SongLineageNode[];
}

const NODE_W = 132;
const NODE_H = 56;
const NODE_GAP_X = 24;
const LANE_GAP_Y = 28;
const LANE_PAD_X = 32;
const LANE_PAD_Y = 18;

const SCALE_MIN = 0.1;
const SCALE_MAX = 5;

function shortTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function snapshotKindBadge(label: string): { text: string; tone: string } | null {
  const lower = label.toLowerCase();
  if (lower.includes("initial version"))
    return { text: "Initial", tone: "bg-emerald-500/15 text-emerald-300" };
  if (lower.includes("before switching"))
    return { text: "Auto", tone: "bg-amber-500/15 text-amber-300" };
  if (lower.includes("manual save point"))
    return { text: "Manual", tone: "bg-sky-500/15 text-sky-300" };
  return null;
}

interface CanvasHandle {
  fit: () => void;
  reset: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
}

export default function SongLineagePage() {
  const params = useParams<{ songId: string }>();
  const songId = Number(params.songId);
  const validId = Number.isFinite(songId) && songId > 0;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  const [lineage, setLineage] = useState<SongLineage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedSnapshot, setSelectedSnapshot] = useState<SongLineageNode | null>(null);
  const [selectedLyrics, setSelectedLyrics] = useState<string | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);

  const [textTreeCtxMenu, setTextTreeCtxMenu] = useState<{
    x: number;
    y: number;
    snap: SongLineageNode;
  } | null>(null);

  const canvasRef = useRef<CanvasHandle | null>(null);

  const { data: settingsData } = useGetSettings();
  const savedViewMode = (settingsData?.lineageViewMode ?? "snapshot") as "snapshot" | "hierarchy";
  const [viewMode, setViewMode] = useState<"snapshot" | "hierarchy">("snapshot");
  const [viewModeInitialised, setViewModeInitialised] = useState(false);

  useEffect(() => {
    if (!viewModeInitialised && settingsData) {
      setViewMode(savedViewMode);
      setViewModeInitialised(true);
    }
  }, [settingsData, savedViewMode, viewModeInitialised]);

  const updateSettingsMutation = useUpdateSettings();
  const persistViewModeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleViewModeToggle = useCallback(() => {
    const next: "snapshot" | "hierarchy" = viewMode === "snapshot" ? "hierarchy" : "snapshot";
    setViewMode(next);
    if (persistViewModeTimer.current != null) {
      clearTimeout(persistViewModeTimer.current);
    }
    persistViewModeTimer.current = setTimeout(() => {
      persistViewModeTimer.current = null;
      updateSettingsMutation.mutate(
        { data: { lineageViewMode: next } },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
          },
        },
      );
    }, 600);
  }, [viewMode, updateSettingsMutation, queryClient]);

  useEffect(() => {
    return () => {
      if (persistViewModeTimer.current != null) {
        clearTimeout(persistViewModeTimer.current);
      }
    };
  }, []);

  const { data: song } = useGetSong(songId, {
    query: { queryKey: getGetSongQueryKey(songId), enabled: validId },
  });

  const updateSongMutation = useUpdateSong();

  useEffect(() => {
    if (!validId) {
      setLoading(false);
      setError("Invalid song id");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getSongLineage(songId)
      .then((d) => {
        if (!cancelled) setLineage(d as SongLineage);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load lineage");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [songId, validId, reloadKey]);

  // Build per-branch lanes ordered by createdAt (main first, then by created).
  const lanes = useMemo<BranchLane[]>(() => {
    if (!lineage) return [];
    const branchNodes = lineage.nodes.filter((n) => n.kind === "branch");
    const snapshotNodes = lineage.nodes.filter((n) => n.kind === "snapshot");
    const byBranch = new Map<number, SongLineageNode[]>();
    for (const s of snapshotNodes) {
      if (s.branchId == null) continue;
      const list = byBranch.get(s.branchId) ?? [];
      list.push(s);
      byBranch.set(s.branchId, list);
    }
    for (const list of byBranch.values()) {
      list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
    const result: BranchLane[] = branchNodes.map((b) => ({
      id: b.id,
      label: b.label,
      isMain: b.isMain ?? false,
      parentSnapshotId: b.parentSnapshotId ?? null,
      createdAt: b.createdAt,
      snapshots: byBranch.get(b.id) ?? [],
    }));
    result.sort((a, b) => {
      if (a.isMain && !b.isMain) return -1;
      if (!a.isMain && b.isMain) return 1;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
    return result;
  }, [lineage]);

  // Position lookup: snapshotId -> {laneIdx, slotIdx}
  const snapshotPosition = useMemo(() => {
    const map = new Map<number, { laneIdx: number; slotIdx: number }>();
    lanes.forEach((lane, laneIdx) => {
      lane.snapshots.forEach((s, slotIdx) => {
        map.set(s.id, { laneIdx, slotIdx });
      });
    });
    return map;
  }, [lanes]);

  const maxSlots = lanes.reduce((m, l) => Math.max(m, l.snapshots.length), 0);
  const svgWidth =
    LANE_PAD_X * 2 + Math.max(1, maxSlots) * NODE_W + Math.max(0, maxSlots - 1) * NODE_GAP_X;
  const svgHeight =
    LANE_PAD_Y * 2 + lanes.length * NODE_H + Math.max(0, lanes.length - 1) * LANE_GAP_Y;

  const currentSnapshotId = lineage?.currentSnapshotId ?? null;
  const activeBranchId = currentSnapshotId
    ? snapshotPosition.get(currentSnapshotId)?.laneIdx !== undefined
      ? lanes[snapshotPosition.get(currentSnapshotId)!.laneIdx]!.id
      : null
    : null;

  function laneY(laneIdx: number): number {
    return LANE_PAD_Y + laneIdx * (NODE_H + LANE_GAP_Y);
  }
  function slotX(slotIdx: number): number {
    return LANE_PAD_X + slotIdx * (NODE_W + NODE_GAP_X);
  }

  async function handleSelect(snap: SongLineageNode) {
    setSelectedSnapshot(snap);
    setSelectedLyrics(null);
    setSnapshotLoading(true);
    try {
      const data = await getSnapshot(snap.id);
      setSelectedLyrics(data.lyrics);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load snapshot";
      toast({ title: "Failed to load snapshot", description: msg, variant: "destructive" });
    } finally {
      setSnapshotLoading(false);
    }
  }

  async function handleRestore() {
    if (!selectedSnapshot || selectedLyrics == null) return;
    setRestoring(true);
    try {
      // Re-fetch the snapshot lyrics (single source of truth) and refetch
      // the song to avoid overwriting unrelated fields with stale cached values.
      const [restored, fresh] = await Promise.all([
        getSnapshot(selectedSnapshot.id),
        getSong(songId),
      ]);
      await updateSongMutation.mutateAsync({
        id: songId,
        data: {
          songTitle: fresh.songTitle,
          keywordStyles: fresh.keywordStyles,
          styleDescription: fresh.styleDescription,
          notes: fresh.notes,
          excludeStyles: fresh.excludeStyles,
          folderId: fresh.folderId,
          sunoUrls: fresh.sunoUrls ?? [],
          lyrics: restored.lyrics,
        },
      });
      toast({ title: `Restored: ${selectedSnapshot.label}` });
      // Refresh caches that reflect lyrics / branch state.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetSongQueryKey(songId) }),
        queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListStarredSongsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListRecentSongsQueryKey() }),
      ]);
      if (selectedSnapshot.branchId != null) {
        queryClient.invalidateQueries({
          queryKey: getListSnapshotsQueryKey(selectedSnapshot.branchId),
        });
      }
      setReloadKey((k) => k + 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to restore snapshot";
      toast({ title: "Failed to restore", description: msg, variant: "destructive" });
    } finally {
      setRestoring(false);
    }
  }

  async function handleContextMenuOpenInStudio(snap: SongLineageNode) {
    if (!song) return;
    try {
      const data = await getSnapshot(snap.id);
      setStudioLoadPayload({
        id: song.id,
        songTitle: song.songTitle ?? "",
        keywordStyles: song.keywordStyles ?? "",
        styleDescription: song.styleDescription ?? "",
        lyrics: data.lyrics,
        notes: song.notes ?? "",
        excludeStyles: song.excludeStyles ?? "",
      });
    } catch {
      setStudioLoadPayload({
        id: song.id,
        songTitle: song.songTitle ?? "",
        keywordStyles: song.keywordStyles ?? "",
        styleDescription: song.styleDescription ?? "",
        lyrics: song.lyrics ?? "",
        notes: song.notes ?? "",
        excludeStyles: song.excludeStyles ?? "",
      });
    }
    navigate("/studio");
  }

  async function handleContextMenuRestore(snap: SongLineageNode) {
    if (snap.id === currentSnapshotId) return;
    setRestoring(true);
    try {
      const [restored, fresh] = await Promise.all([getSnapshot(snap.id), getSong(songId)]);
      await updateSongMutation.mutateAsync({
        id: songId,
        data: {
          songTitle: fresh.songTitle,
          keywordStyles: fresh.keywordStyles,
          styleDescription: fresh.styleDescription,
          notes: fresh.notes,
          excludeStyles: fresh.excludeStyles,
          folderId: fresh.folderId,
          sunoUrls: fresh.sunoUrls ?? [],
          lyrics: restored.lyrics,
        },
      });
      toast({ title: `Restored: ${snap.label}` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetSongQueryKey(songId) }),
        queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListStarredSongsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListRecentSongsQueryKey() }),
      ]);
      if (snap.branchId != null) {
        queryClient.invalidateQueries({ queryKey: getListSnapshotsQueryKey(snap.branchId) });
      }
      setReloadKey((k) => k + 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to restore snapshot";
      toast({ title: "Failed to restore", description: msg, variant: "destructive" });
    } finally {
      setRestoring(false);
    }
  }

  /* ---------- Render ---------- */

  const songTitle = song?.songTitle?.split("\n")[0]?.trim() || "Untitled";
  const hasAnySnapshots = lanes.some((l) => l.snapshots.length > 0);

  return (
    <>
      <div className="flex flex-col h-full min-h-0">
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
            <Link href="/workspace" aria-label="Back to Song Library">
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </Button>
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="w-4 h-4 text-primary shrink-0" />
            <h1 className="text-sm font-semibold truncate">Song Lineage</h1>
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="text-sm text-muted-foreground truncate">{songTitle}</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {hasAnySnapshots && (
              <>
                {viewMode === "snapshot" && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1.5"
                      onClick={() => canvasRef.current?.fit()}
                      title="Fit tree to screen"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Fit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1.5"
                      onClick={() => canvasRef.current?.reset()}
                      title="Reset zoom to 100%"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 p-0"
                      onClick={() => canvasRef.current?.zoomOut()}
                      title="Zoom out"
                      aria-label="Zoom out"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 p-0"
                      onClick={() => canvasRef.current?.zoomIn()}
                      title="Zoom in"
                      aria-label="Zoom in"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </Button>
                  </>
                )}
                <Button
                  variant={viewMode === "snapshot" ? "outline" : "secondary"}
                  size="sm"
                  className="h-8 w-8 p-0"
                  onClick={handleViewModeToggle}
                  title={
                    viewMode === "snapshot" ? "Switch to text hierarchy" : "Switch to snapshot tree"
                  }
                  aria-label={
                    viewMode === "snapshot" ? "Switch to text hierarchy" : "Switch to snapshot tree"
                  }
                >
                  {viewMode === "snapshot" ? (
                    <LayoutList className="w-3.5 h-3.5" />
                  ) : (
                    <Network className="w-3.5 h-3.5" />
                  )}
                </Button>
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              onClick={() => setMergeDialogOpen(true)}
              title="Merge this song into another song"
            >
              <GitMerge className="w-3.5 h-3.5" />
              Merge into…
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              onClick={() => {
                if (song) {
                  setStudioLoadPayload({
                    id: song.id,
                    songTitle: song.songTitle ?? "",
                    keywordStyles: song.keywordStyles ?? "",
                    styleDescription: song.styleDescription ?? "",
                    lyrics:
                      selectedSnapshot != null && selectedLyrics != null
                        ? selectedLyrics
                        : (song.lyrics ?? ""),
                    notes: song.notes ?? "",
                    excludeStyles: song.excludeStyles ?? "",
                  });
                }
                navigate("/studio");
              }}
            >
              <Music2 className="w-3.5 h-3.5" />
              Open in Studio
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 min-w-0 overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : error ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive m-4">
                {error}
              </div>
            ) : !lineage || lanes.length === 0 ? (
              <EmptyState reason="no-branches" />
            ) : !hasAnySnapshots ? (
              <EmptyState reason="no-snapshots" />
            ) : viewMode === "hierarchy" ? (
              <LineageTextTree
                lanes={lanes}
                currentSnapshotId={currentSnapshotId}
                selectedId={selectedSnapshot?.id ?? null}
                onSelect={handleSelect}
                onContextMenu={(snap, x, y) => setTextTreeCtxMenu({ x, y, snap })}
              />
            ) : (
              <LineageCanvas
                ref={canvasRef}
                songId={songId}
                lanes={lanes}
                snapshotPosition={snapshotPosition}
                activeBranchId={activeBranchId}
                currentSnapshotId={currentSnapshotId}
                selectedId={selectedSnapshot?.id ?? null}
                onSelect={handleSelect}
                onMerge={() => setMergeDialogOpen(true)}
                onOpenInStudio={handleContextMenuOpenInStudio}
                onRestore={handleContextMenuRestore}
                svgWidth={svgWidth}
                svgHeight={svgHeight}
                slotX={slotX}
                laneY={laneY}
              />
            )}
          </div>

          {/* Side panel */}
          {selectedSnapshot && (
            <aside className="w-[360px] shrink-0 border-l border-border bg-card/30 flex flex-col">
              <div className="flex items-center gap-2 px-4 py-3 border-b border-border shrink-0">
                <Camera className="w-4 h-4 text-primary shrink-0" />
                <span className="text-sm font-semibold flex-1 truncate">Snapshot</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => {
                    setSelectedSnapshot(null);
                    setSelectedLyrics(null);
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
              <div className="px-4 py-3 border-b border-border space-y-1 shrink-0">
                <div className="text-sm font-medium leading-snug break-words">
                  {selectedSnapshot.label}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {shortTime(selectedSnapshot.createdAt)}
                </div>
                {selectedSnapshot.branchId != null &&
                  (() => {
                    const lane = lanes.find((l) => l.id === selectedSnapshot.branchId);
                    return lane ? (
                      <div className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                        <GitBranch className="w-3 h-3" />
                        <span className="truncate">{lane.label}</span>
                        {lane.isMain && (
                          <span className="ml-1 px-1.5 rounded-full bg-primary/15 text-primary text-[10px]">
                            main
                          </span>
                        )}
                      </div>
                    ) : null;
                  })()}
                {currentSnapshotId === selectedSnapshot.id && (
                  <div className="inline-flex items-center gap-1 text-[10px] text-amber-300 mt-1">
                    <Star className="w-3 h-3 fill-current" />
                    Current version
                  </div>
                )}
              </div>
              <div className="flex-1 overflow-auto px-4 py-3">
                {snapshotLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                  </div>
                ) : selectedLyrics == null ? (
                  <div className="text-xs text-muted-foreground italic">No lyrics available.</div>
                ) : (
                  <pre className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-foreground">
                    {selectedLyrics || "(empty)"}
                  </pre>
                )}
              </div>
              <div className="border-t border-border p-3 shrink-0 flex gap-2">
                <Button
                  size="sm"
                  className="flex-1 h-8 text-xs gap-1.5"
                  disabled={
                    restoring ||
                    snapshotLoading ||
                    selectedLyrics == null ||
                    currentSnapshotId === selectedSnapshot.id
                  }
                  onClick={handleRestore}
                >
                  {restoring ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3 h-3" />
                  )}
                  {currentSnapshotId === selectedSnapshot.id ? "Already current" : "Restore"}
                </Button>
              </div>
            </aside>
          )}
        </div>
      </div>
      <MergeSongDialog
        songId={songId}
        songTitle={songTitle}
        open={mergeDialogOpen}
        onOpenChange={setMergeDialogOpen}
      />
      {textTreeCtxMenu && (
        <ContextMenu
          position={{ x: textTreeCtxMenu.x, y: textTreeCtxMenu.y }}
          items={[
            {
              label: "Select",
              icon: <Camera className="w-4 h-4" />,
              onClick: () => handleSelect(textTreeCtxMenu.snap),
            },
            {
              label: "Open in Studio",
              icon: <Music2 className="w-4 h-4" />,
              onClick: () => handleContextMenuOpenInStudio(textTreeCtxMenu.snap),
            },
            {
              label: "Restore this snapshot",
              icon: <RotateCcw className="w-4 h-4" />,
              onClick: () => handleContextMenuRestore(textTreeCtxMenu.snap),
              disabled: textTreeCtxMenu.snap.id === currentSnapshotId,
            },
            { separator: true },
            {
              label: "Merge into another song\u2026",
              icon: <GitMerge className="w-4 h-4" />,
              onClick: () => setMergeDialogOpen(true),
            },
          ]}
          onClose={() => setTextTreeCtxMenu(null)}
        />
      )}
    </>
  );
}

/* ---------- Canvas ---------- */

interface LineageCanvasProps {
  songId: number;
  lanes: BranchLane[];
  snapshotPosition: Map<number, { laneIdx: number; slotIdx: number }>;
  activeBranchId: number | null;
  currentSnapshotId: number | null;
  selectedId: number | null;
  onSelect: (snap: SongLineageNode) => void;
  onMerge: () => void;
  onOpenInStudio: (snap: SongLineageNode) => void;
  onRestore: (snap: SongLineageNode) => void;
  svgWidth: number;
  svgHeight: number;
  slotX: (n: number) => number;
  laneY: (n: number) => number;
}

interface XformState {
  scale: number;
  tx: number;
  ty: number;
}

const XFORM_STORAGE_KEY = (songId: number) => `lineage-xform-${songId}`;

function readStoredXform(songId: number): XformState {
  try {
    const raw = sessionStorage.getItem(XFORM_STORAGE_KEY(songId));
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (
        parsed !== null &&
        typeof parsed === "object" &&
        typeof (parsed as XformState).scale === "number" &&
        typeof (parsed as XformState).tx === "number" &&
        typeof (parsed as XformState).ty === "number" &&
        Number.isFinite((parsed as XformState).scale) &&
        Number.isFinite((parsed as XformState).tx) &&
        Number.isFinite((parsed as XformState).ty)
      ) {
        return parsed as XformState;
      }
    }
  } catch {
    // sessionStorage unavailable (private browsing, quota exceeded) — fall through
  }
  return { scale: 1, tx: 0, ty: 0 };
}

const LineageCanvas = forwardRef<CanvasHandle, LineageCanvasProps>(function LineageCanvas(
  {
    songId,
    lanes,
    snapshotPosition,
    activeBranchId,
    currentSnapshotId,
    selectedId,
    onSelect,
    onMerge,
    onOpenInStudio,
    onRestore,
    svgWidth,
    svgHeight,
    slotX,
    laneY,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // React state holds only the *committed* transform — used by Fit/Reset math
  // and by the zoom-level indicator. During gestures we mutate the DOM directly
  // via writeXform so very large trees don't trigger a React re-render per frame.
  // The lazy initializer restores the last stored position for this song.
  const [xform, setXform] = useState<XformState>(() => readStoredXform(songId));
  const xformRef = useRef(xform);

  const [nodeCtxMenu, setNodeCtxMenu] = useState<{
    x: number;
    y: number;
    snap: SongLineageNode;
  } | null>(null);

  const nodeCtxMenuItems: ContextMenuEntry[] = nodeCtxMenu
    ? [
        {
          label: "Select",
          icon: <Camera className="w-4 h-4" />,
          onClick: () => onSelect(nodeCtxMenu.snap),
        },
        {
          label: "Open in Studio",
          icon: <Music2 className="w-4 h-4" />,
          onClick: () => onOpenInStudio(nodeCtxMenu.snap),
        },
        {
          label: "Restore this snapshot",
          icon: <RotateCcw className="w-4 h-4" />,
          onClick: () => onRestore(nodeCtxMenu.snap),
          disabled: nodeCtxMenu.snap.id === currentSnapshotId,
        },
        { separator: true },
        {
          label: "Merge into another song\u2026",
          icon: <GitMerge className="w-4 h-4" />,
          onClick: () => onMerge(),
        },
      ]
    : [];

  // writeXform updates the ref + the DOM transform without touching React state.
  const writeXform = useCallback((next: XformState) => {
    xformRef.current = next;
    const el = contentRef.current;
    if (el) {
      el.style.transform = `translate(${next.tx}px, ${next.ty}px) scale(${next.scale})`;
    }
  }, []);

  const commitTimer = useRef<number | null>(null);
  const commitXform = useCallback(() => {
    if (commitTimer.current != null) {
      window.clearTimeout(commitTimer.current);
      commitTimer.current = null;
    }
    setXform(xformRef.current);
  }, []);

  // Debounced commit for continuous gestures (wheel zoom, pinch) that don't
  // have a clear "end" event. The committed value lags slightly but Fit/Reset
  // and the zoom indicator settle to the right value once the gesture stops.
  const scheduleCommit = useCallback(() => {
    if (commitTimer.current != null) window.clearTimeout(commitTimer.current);
    commitTimer.current = window.setTimeout(() => {
      commitTimer.current = null;
      setXform(xformRef.current);
    }, 150);
  }, []);

  const applyXform = useCallback(
    (next: XformState) => {
      writeXform(next);
      setXform(next);
    },
    [writeXform],
  );

  // Sync DOM with the initial / committed transform on mount and after any
  // committed change (Fit/Reset). Gesture-driven writes already updated the DOM.
  useLayoutEffect(() => {
    writeXform(xformRef.current);
  }, [writeXform]);

  // Persist every committed transform to sessionStorage so it survives navigation.
  useEffect(() => {
    try {
      sessionStorage.setItem(XFORM_STORAGE_KEY(songId), JSON.stringify(xform));
    } catch {
      // sessionStorage unavailable — ignore
    }
  }, [songId, xform]);

  useEffect(() => {
    return () => {
      if (commitTimer.current != null) window.clearTimeout(commitTimer.current);
    };
  }, []);

  // Track drag state imperatively (avoids stale closure in event handlers).
  const drag = useRef<{ sx: number; sy: number; stx: number; sty: number } | null>(null);
  const hasDragged = useRef(false);
  const lastPinchDist = useRef<number | null>(null);

  /* ---- Imperative handle for Fit / Reset ---- */
  const ZOOM_STEP = 1.06;

  useImperativeHandle(
    ref,
    () => ({
      fit() {
        const el = containerRef.current;
        if (!el) return;
        const cw = el.clientWidth;
        const ch = el.clientHeight;
        // Add a little padding inside the fit.
        const pad = 24;
        const scale = Math.min((cw - pad * 2) / svgWidth, (ch - pad * 2) / svgHeight, 1);
        const tx = (cw - svgWidth * scale) / 2;
        const ty = (ch - svgHeight * scale) / 2;
        applyXform({ scale, tx, ty });
      },
      reset() {
        applyXform({ scale: 1, tx: 0, ty: 0 });
      },
      zoomIn() {
        const el = containerRef.current;
        if (!el) return;
        const cx = el.clientWidth / 2;
        const cy = el.clientHeight / 2;
        const { scale, tx, ty } = xformRef.current;
        const newScale = Math.min(scale * ZOOM_STEP, SCALE_MAX);
        const ratio = newScale / scale;
        applyXform({ scale: newScale, tx: cx - (cx - tx) * ratio, ty: cy - (cy - ty) * ratio });
      },
      zoomOut() {
        const el = containerRef.current;
        if (!el) return;
        const cx = el.clientWidth / 2;
        const cy = el.clientHeight / 2;
        const { scale, tx, ty } = xformRef.current;
        const newScale = Math.max(scale / ZOOM_STEP, SCALE_MIN);
        const ratio = newScale / scale;
        applyXform({ scale: newScale, tx: cx - (cx - tx) * ratio, ty: cy - (cy - ty) * ratio });
      },
    }),
    [applyXform, svgWidth, svgHeight, xformRef],
  );

  /* ---- Non-passive wheel + touch listeners ---- */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    function zoomAround(cx: number, cy: number, factor: number) {
      const { scale, tx, ty } = xformRef.current;
      const newScale = Math.min(Math.max(scale * factor, SCALE_MIN), SCALE_MAX);
      const ratio = newScale / scale;
      writeXform({
        scale: newScale,
        tx: cx - (cx - tx) * ratio,
        ty: cy - (cy - ty) * ratio,
      });
      scheduleCommit();
    }

    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.06 : 1 / 1.06;
      const rect = containerRef.current!.getBoundingClientRect();
      zoomAround(e.clientX - rect.left, e.clientY - rect.top, factor);
    }

    function onTouchMove(e: TouchEvent) {
      if (e.touches.length === 2) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        if (lastPinchDist.current != null && dist > 0) {
          const rawFactor = dist / lastPinchDist.current;
          // Dampen pinch by interpolating halfway toward 1 (halves sensitivity)
          const factor = 1 + (rawFactor - 1) * 0.5;
          const rect = containerRef.current!.getBoundingClientRect();
          const cx = (t0.clientX + t1.clientX) / 2 - rect.left;
          const cy = (t0.clientY + t1.clientY) / 2 - rect.top;
          zoomAround(cx, cy, factor);
        }
        lastPinchDist.current = dist;
      }
    }

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchmove", onTouchMove);
    };
  }, [writeXform, scheduleCommit]);

  /* ---- Pointer drag handlers (React events are fine for these) ---- */
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    drag.current = {
      sx: e.clientX,
      sy: e.clientY,
      stx: xformRef.current.tx,
      sty: xformRef.current.ty,
    };
    hasDragged.current = false;
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.sx;
    const dy = e.clientY - drag.current.sy;
    if (!hasDragged.current && Math.hypot(dx, dy) > 4) hasDragged.current = true;
    if (hasDragged.current) {
      // Imperative DOM write — does NOT trigger a React re-render. The committed
      // value is snapped on pointer-up so Fit/Reset math stays accurate.
      writeXform({
        ...xformRef.current,
        tx: drag.current.stx + dx,
        ty: drag.current.sty + dy,
      });
    }
  }

  function onPointerUp() {
    const wasDragging = drag.current != null && hasDragged.current;
    drag.current = null;
    if (wasDragging) {
      // Snap React state to the final position from the gesture.
      commitXform();
    }
    // Reset hasDragged after click event fires so node onClick can check it.
    setTimeout(() => {
      hasDragged.current = false;
    }, 0);
  }

  function onTouchStart(e: React.TouchEvent) {
    if (e.touches.length === 2) {
      lastPinchDist.current = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
    } else {
      lastPinchDist.current = null;
    }
  }

  function onTouchEnd() {
    if (lastPinchDist.current != null) {
      // Pinch ended — commit the latest gesture-driven transform to React state.
      commitXform();
    }
    lastPinchDist.current = null;
  }

  const cursorClass = drag.current && hasDragged.current ? "cursor-grabbing" : "cursor-grab";

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden select-none ${cursorClass}`}
      style={{ touchAction: "none" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Zoom level indicator */}
      {xform.scale !== 1 && (
        <div className="absolute bottom-3 left-3 z-10 text-[10px] text-muted-foreground bg-background/80 border border-border rounded px-2 py-0.5 pointer-events-none select-none">
          {Math.round(xform.scale * 100)}%
        </div>
      )}

      {/* Node context menu */}
      {nodeCtxMenu && (
        <ContextMenu
          position={{ x: nodeCtxMenu.x, y: nodeCtxMenu.y }}
          items={nodeCtxMenuItems}
          onClose={() => setNodeCtxMenu(null)}
        />
      )}

      <div
        ref={contentRef}
        style={{
          transformOrigin: "0 0",
          willChange: "transform",
        }}
      >
        <svg
          width={svgWidth}
          height={svgHeight}
          role="img"
          aria-label="Branch and snapshot tree"
          className="block"
        >
          {/* Lane backgrounds */}
          {lanes.map((lane, idx) => {
            const y = laneY(idx);
            const isActive = lane.id === activeBranchId;
            return (
              <g key={`lane-${lane.id}`}>
                <rect
                  x={0}
                  y={y - 8}
                  width={svgWidth}
                  height={NODE_H + 16}
                  fill={isActive ? "rgba(124, 92, 255, 0.06)" : "transparent"}
                  stroke={isActive ? "rgba(124, 92, 255, 0.35)" : "rgba(255,255,255,0.05)"}
                  strokeWidth={1}
                  rx={6}
                />
                {/* Lane connector line */}
                <line
                  x1={LANE_PAD_X}
                  y1={y + NODE_H / 2}
                  x2={svgWidth - LANE_PAD_X}
                  y2={y + NODE_H / 2}
                  stroke="currentColor"
                  strokeOpacity={0.12}
                  strokeDasharray={lane.isMain ? "0" : "4 4"}
                />
                {/* Lane label */}
                <foreignObject x={4} y={y - 18} width={Math.min(280, svgWidth)} height={20}>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground select-none">
                    <GitBranch className="w-3 h-3 shrink-0" />
                    <span className="truncate font-medium text-foreground/80">{lane.label}</span>
                    {lane.isMain && (
                      <span className="px-1.5 rounded-full bg-primary/15 text-primary text-[9px]">
                        main
                      </span>
                    )}
                    {isActive && (
                      <span className="px-1.5 rounded-full bg-amber-500/15 text-amber-300 text-[9px]">
                        active
                      </span>
                    )}
                  </div>
                </foreignObject>
              </g>
            );
          })}

          {/* Branch -> parent connectors */}
          {lanes.map((lane, idx) => {
            if (lane.isMain || lane.parentSnapshotId == null) return null;
            const pos = snapshotPosition.get(lane.parentSnapshotId);
            if (pos == null) return null;
            const parentX = slotX(pos.slotIdx) + NODE_W / 2;
            const parentY = laneY(pos.laneIdx) + NODE_H / 2;
            if (lane.snapshots.length === 0) return null;
            const childX = slotX(0) + NODE_W / 2;
            const childY = laneY(idx) + NODE_H / 2;
            // Draw an L-shaped connector from parent to first snapshot.
            const midX = Math.min(parentX, childX);
            const path = `M ${parentX} ${parentY} L ${midX} ${parentY} L ${midX} ${childY} L ${childX} ${childY}`;
            return (
              <path
                key={`conn-${lane.id}`}
                d={path}
                fill="none"
                stroke="rgba(124, 92, 255, 0.55)"
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />
            );
          })}

          {/* Snapshot nodes */}
          {lanes.map((lane, laneIdx) =>
            lane.snapshots.map((snap, slotIdx) => {
              const x = slotX(slotIdx);
              const y = laneY(laneIdx);
              const isCurrent = snap.id === currentSnapshotId;
              const isSelected = snap.id === selectedId;
              const badge = snapshotKindBadge(snap.label);
              return (
                <g
                  key={`snap-${snap.id}`}
                  transform={`translate(${x},${y})`}
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    if (hasDragged.current) return;
                    onSelect(snap);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setNodeCtxMenu({ x: e.clientX, y: e.clientY, snap });
                  }}
                  role="button"
                  aria-label={`Snapshot ${snap.label}`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={NODE_W}
                    height={NODE_H}
                    rx={8}
                    fill={isCurrent ? "rgba(245, 158, 11, 0.15)" : "rgba(124, 92, 255, 0.12)"}
                    stroke={
                      isSelected
                        ? "#fbbf24"
                        : isCurrent
                          ? "rgba(245, 158, 11, 0.7)"
                          : "rgba(124, 92, 255, 0.55)"
                    }
                    strokeWidth={isSelected ? 2 : 1.25}
                  />
                  <foreignObject x={6} y={4} width={NODE_W - 12} height={NODE_H - 8}>
                    <div className="flex flex-col h-full gap-0.5 text-[11px] leading-tight overflow-hidden">
                      <div className="flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-primary shrink-0" />
                        <span className="font-medium truncate text-foreground">
                          {snap.sequenceNumber != null
                            ? `#${snap.sequenceNumber}`
                            : snap.label.split(" — ")[0]}
                        </span>
                        {badge && (
                          <span className={`ml-auto px-1 rounded-sm text-[9px] ${badge.tone}`}>
                            {badge.text}
                          </span>
                        )}
                      </div>
                      <div className="text-muted-foreground truncate text-[10px]">
                        {snap.label.split(" — ").slice(1).join(" — ") || snap.label}
                      </div>
                      <div className="text-muted-foreground/80 text-[10px] mt-auto">
                        {shortTime(snap.createdAt)}
                      </div>
                    </div>
                  </foreignObject>
                  {isCurrent && <circle cx={NODE_W - 6} cy={6} r={4} fill="#fbbf24" />}
                </g>
              );
            }),
          )}
        </svg>
      </div>
    </div>
  );
});

function EmptyState({ reason }: { reason: "no-branches" | "no-snapshots" }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center text-sm text-muted-foreground">
      <GitBranch className="w-8 h-8 mb-3 opacity-40" />
      {reason === "no-branches" ? (
        <>
          <p className="font-medium text-foreground">No lineage yet</p>
          <p className="mt-1 text-xs">
            Open this song in Studio Session to create branches and snapshots.
          </p>
        </>
      ) : (
        <>
          <p className="font-medium text-foreground">No snapshots yet</p>
          <p className="mt-1 text-xs">
            Snapshots are created automatically as you generate or edit lyrics.
          </p>
        </>
      )}
    </div>
  );
}
