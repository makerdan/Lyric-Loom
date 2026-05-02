import { useEffect, useMemo, useState } from "react";
import { Loader2, GitBranch, Music, Camera, Sparkles, X, Copy, Wand2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  getSongLineage,
  type SongLineage,
  type SongLineageNode,
  type GenerationRecord,
} from "@workspace/api-client-react";
import { fetchGenerationRecord } from "./generation-details-modal";

export const LINEAGE_USE_PROMPT_KEY = "lyric-loom-pending-prompt";

const NODE_R = 14;
const SIM_W = 720;
const SIM_H = 460;

const KIND_FILL: Record<SongLineageNode["kind"], string> = {
  song: "#10b981",
  branch: "#3b82f6",
  snapshot: "#8b5cf6",
  record: "#f59e0b",
};

function strHash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967296) % 1;
}

function shortTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface SimNode extends SongLineageNode {
  key: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface SimEdge {
  source: string;
  target: string;
}

function buildEdges(nodes: SongLineageNode[]): SimEdge[] {
  const edges: SimEdge[] = [];
  const songNode = nodes.find((n) => n.kind === "song");
  const snapshotIds = new Set(
    nodes.filter((n) => n.kind === "snapshot").map((n) => `snapshot:${n.id}`),
  );
  for (const n of nodes) {
    if (n.kind === "branch") {
      // Prefer the explicit fork-point snapshot recorded on the branch row
      // (Task #377). Fall back to attaching the branch to the song node only
      // when no parent snapshot is known (Main branch or un-backfillable
      // legacy rows).
      if (n.parentSnapshotId != null && snapshotIds.has(`snapshot:${n.parentSnapshotId}`)) {
        edges.push({ source: `snapshot:${n.parentSnapshotId}`, target: `branch:${n.id}` });
      } else if (songNode) {
        edges.push({ source: `song:${songNode.id}`, target: `branch:${n.id}` });
      }
    } else if (n.kind === "snapshot" && n.branchId != null) {
      edges.push({ source: `branch:${n.branchId}`, target: `snapshot:${n.id}` });
    } else if (n.kind === "record") {
      if (n.parentRecordId != null) {
        edges.push({ source: `record:${n.parentRecordId}`, target: `record:${n.id}` });
      } else if (n.branchId != null) {
        edges.push({ source: `branch:${n.branchId}`, target: `record:${n.id}` });
      } else if (songNode) {
        edges.push({ source: `song:${songNode.id}`, target: `record:${n.id}` });
      }
      if (n.snapshotId != null) {
        edges.push({ source: `record:${n.id}`, target: `snapshot:${n.snapshotId}` });
      }
    }
  }
  return edges;
}

function runSim(nodes: SimNode[], edges: SimEdge[]): void {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const ITER = 220;
  const REPEL = 1800;
  const LINK = 90;
  const LINK_K = 0.05;
  const CENTER_K = 0.015;
  const DAMP = 0.85;
  for (let it = 0; it < ITER; it++) {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]!;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist2 = dx * dx + dy * dy;
        if (dist2 < 0.01) {
          dx = (Math.random() - 0.5) * 0.5;
          dy = (Math.random() - 0.5) * 0.5;
          dist2 = dx * dx + dy * dy + 0.01;
        }
        const dist = Math.sqrt(dist2);
        const f = REPEL / dist2;
        const fx = (dx / dist) * f;
        const fy = (dy / dist) * f;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }
    for (const e of edges) {
      const s = byKey.get(e.source);
      const t = byKey.get(e.target);
      if (!s || !t) continue;
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const diff = dist - LINK;
      const fx = (dx / dist) * diff * LINK_K;
      const fy = (dy / dist) * diff * LINK_K;
      s.vx += fx;
      s.vy += fy;
      t.vx -= fx;
      t.vy -= fy;
    }
    for (const n of nodes) {
      n.vx += (SIM_W / 2 - n.x) * CENTER_K;
      n.vy += (SIM_H / 2 - n.y) * CENTER_K;
      n.vx *= DAMP;
      n.vy *= DAMP;
      n.x += n.vx;
      n.y += n.vy;
      n.x = Math.max(NODE_R + 4, Math.min(SIM_W - NODE_R - 4, n.x));
      n.y = Math.max(NODE_R + 4, Math.min(SIM_H - NODE_R - 4, n.y));
    }
  }
}

export function LineageModal({
  open,
  onClose,
  songId,
  songTitle,
  onUsePrompt,
}: {
  open: boolean;
  onClose: () => void;
  songId: number | null;
  songTitle: string;
  onUsePrompt?: (prompt: string) => void;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<SongLineage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<GenerationRecord | null>(null);
  const [recordLoading, setRecordLoading] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || songId == null) {
      setData(null);
      setSelectedNodeKey(null);
      setSelectedRecord(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getSongLineage(songId)
      .then((d) => {
        if (!cancelled) setData(d as SongLineage);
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
  }, [open, songId]);

  const simNodes = useMemo<SimNode[]>(() => {
    if (!data) return [];
    return data.nodes.map((n) => {
      const key = `${n.kind}:${n.id}`;
      const seed = strHash01(key);
      const angle = seed * Math.PI * 2;
      const r = 60 + seed * 140;
      return {
        ...n,
        key,
        x: SIM_W / 2 + Math.cos(angle) * r,
        y: SIM_H / 2 + Math.sin(angle) * r,
        vx: 0,
        vy: 0,
      };
    });
  }, [data]);

  const simEdges = useMemo<SimEdge[]>(() => (data ? buildEdges(data.nodes) : []), [data]);

  const positioned = useMemo(() => {
    if (simNodes.length === 0) return [];
    const copy = simNodes.map((n) => ({ ...n }));
    runSim(copy, simEdges);
    return copy;
  }, [simNodes, simEdges]);

  const byKey = useMemo(() => new Map(positioned.map((n) => [n.key, n])), [positioned]);

  const selectedNode = selectedNodeKey ? (byKey.get(selectedNodeKey) ?? null) : null;
  const selectedRecordId = selectedNode && selectedNode.kind === "record" ? selectedNode.id : null;

  useEffect(() => {
    if (selectedRecordId == null) {
      setSelectedRecord(null);
      setRecordError(null);
      return;
    }
    let cancelled = false;
    setRecordLoading(true);
    setRecordError(null);
    fetchGenerationRecord({ kind: "record", id: selectedRecordId })
      .then((r) => {
        if (!cancelled) setSelectedRecord(r);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setRecordError(err instanceof Error ? err.message : "Failed to load record");
      })
      .finally(() => {
        if (!cancelled) setRecordLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRecordId]);

  const handleCopy = () => {
    if (!selectedRecord) return;
    navigator.clipboard
      .writeText(selectedRecord.prompt)
      .then(() => toast({ title: "Prompt copied" }))
      .catch(() => toast({ title: "Failed to copy prompt", variant: "destructive" }));
  };

  const handleUse = () => {
    if (!selectedRecord || !onUsePrompt) return;
    onUsePrompt(selectedRecord.prompt);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <GitBranch className="w-4 h-4 text-primary" />
            Song lineage — {songTitle}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Every AI generation, branch, and snapshot recorded for this song. Click any node to see
            details. Click a generation node (orange) to view its full prompt and use it.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="text-sm text-destructive py-4">{error}</div>
        ) : !data || data.records.length === 0 ? (
          <div className="py-10 text-sm text-muted-foreground text-center">
            No lineage recorded for this song.
            <div className="text-xs mt-1 opacity-70">
              Generations made before lineage tracking are not shown.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-3">
            <div className="space-y-2 min-w-0">
              <div className="rounded-md border border-border bg-card/30 overflow-hidden">
                <svg
                  viewBox={`0 0 ${SIM_W} ${SIM_H}`}
                  className="w-full h-auto block"
                  role="img"
                  aria-label="Song lineage graph"
                >
                  {simEdges.map((e, i) => {
                    const s = byKey.get(e.source);
                    const t = byKey.get(e.target);
                    if (!s || !t) return null;
                    return (
                      <line
                        key={i}
                        x1={s.x}
                        y1={s.y}
                        x2={t.x}
                        y2={t.y}
                        stroke="currentColor"
                        strokeOpacity={0.25}
                        strokeWidth={1.5}
                      />
                    );
                  })}
                  {positioned.map((n) => {
                    const isSelected = selectedNodeKey === n.key;
                    return (
                      <g
                        key={n.key}
                        transform={`translate(${n.x},${n.y})`}
                        style={{ cursor: "pointer" }}
                        onClick={() => setSelectedNodeKey(n.key)}
                      >
                        <circle
                          r={NODE_R}
                          fill={KIND_FILL[n.kind]}
                          stroke={isSelected ? "#fbbf24" : "white"}
                          strokeOpacity={isSelected ? 1 : 0.4}
                          strokeWidth={isSelected ? 3 : 1.5}
                        />
                        <text
                          x={0}
                          y={NODE_R + 12}
                          textAnchor="middle"
                          className="fill-foreground"
                          style={{ fontSize: 9, pointerEvents: "none" }}
                        >
                          {n.label.length > 24 ? `${n.label.slice(0, 22)}…` : n.label}
                        </text>
                        {n.createdAt && (
                          <text
                            x={0}
                            y={NODE_R + 22}
                            textAnchor="middle"
                            className="fill-muted-foreground"
                            style={{ fontSize: 8, pointerEvents: "none" }}
                          >
                            {shortTime(n.createdAt)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="flex flex-wrap gap-3 text-[10px] text-muted-foreground px-1">
                <Legend color={KIND_FILL.song} icon={<Music className="w-3 h-3" />} label="Song" />
                <Legend
                  color={KIND_FILL.branch}
                  icon={<GitBranch className="w-3 h-3" />}
                  label="Branch"
                />
                <Legend
                  color={KIND_FILL.snapshot}
                  icon={<Camera className="w-3 h-3" />}
                  label="Snapshot"
                />
                <Legend
                  color={KIND_FILL.record}
                  icon={<Sparkles className="w-3 h-3" />}
                  label="Generation"
                />
              </div>
            </div>

            <aside className="rounded-md border border-border bg-card/30 p-3 overflow-y-auto max-h-[460px] text-xs">
              {!selectedNode ? (
                <div className="text-muted-foreground italic">
                  Select a node to see its details here.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {selectedNode.kind}
                      </div>
                      <div className="font-medium leading-snug break-words">
                        {selectedNode.label}
                      </div>
                      {selectedNode.createdAt && (
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          {new Date(selectedNode.createdAt).toLocaleString()}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedNodeKey(null)}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Close detail panel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {selectedNode.kind !== "record" ? (
                    <div className="text-muted-foreground text-[11px]">
                      No prompt details for this node type.
                    </div>
                  ) : recordLoading ? (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Loading prompt…
                    </div>
                  ) : recordError ? (
                    <div className="text-destructive">{recordError}</div>
                  ) : !selectedRecord ? (
                    <div className="text-muted-foreground">No record details available.</div>
                  ) : (
                    <div className="space-y-2">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                          Prompt
                        </div>
                        <pre className="whitespace-pre-wrap font-mono text-[11px] bg-muted/40 rounded p-2 max-h-40 overflow-y-auto">
                          {selectedRecord.prompt}
                        </pre>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1"
                          onClick={handleCopy}
                        >
                          <Copy className="w-3 h-3" />
                          Copy prompt
                        </Button>
                        {onUsePrompt && (
                          <Button size="sm" className="h-7 text-xs gap-1" onClick={handleUse}>
                            <Wand2 className="w-3 h-3" />
                            Use as starting point
                          </Button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <DetailField label="Model" value={selectedRecord.model} />
                        <DetailField
                          label="Created"
                          value={new Date(selectedRecord.createdAt).toLocaleString()}
                        />
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                          Settings
                        </div>
                        <pre className="text-[10px] font-mono bg-muted/40 rounded p-2 overflow-x-auto max-h-24">
                          {JSON.stringify(selectedRecord.settings, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                          Retrieved terms ({selectedRecord.retrievedTerms.length})
                        </div>
                        <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                          {selectedRecord.retrievedTerms.map((t) => (
                            <span
                              key={t.id}
                              className="text-[10px] bg-muted/60 border border-border rounded px-1 py-0.5"
                            >
                              {t.keyword}
                            </span>
                          ))}
                          {selectedRecord.retrievedTerms.length === 0 && (
                            <span className="text-muted-foreground">None</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                          Response
                        </div>
                        <pre className="text-[10px] font-mono bg-muted/40 rounded p-2 overflow-auto max-h-48 whitespace-pre-wrap break-words">
                          {JSON.stringify(selectedRecord.response, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Legend({ color, icon, label }: { color: string; icon: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span
        className="inline-block w-2.5 h-2.5 rounded-full"
        style={{ background: color }}
        aria-hidden
      />
      {icon}
      {label}
    </span>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="text-[11px] font-mono mt-0.5 break-all">{value}</div>
    </div>
  );
}
