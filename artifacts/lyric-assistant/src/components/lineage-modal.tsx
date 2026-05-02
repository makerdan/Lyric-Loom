import { useEffect, useMemo, useState } from "react";
import { Loader2, GitBranch, Music, Camera, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  getSongLineage,
  type SongLineage,
  type SongLineageNode,
} from "@workspace/api-client-react";
import { GenerationDetailsModal } from "./generation-details-modal";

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
  for (const n of nodes) {
    if (n.kind === "branch" && songNode) {
      edges.push({ source: `song:${songNode.id}`, target: `branch:${n.id}` });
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
  const [data, setData] = useState<SongLineage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRecordId, setSelectedRecordId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || songId == null) {
      setData(null);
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

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <GitBranch className="w-4 h-4 text-primary" />
              Song lineage — {songTitle}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Every AI generation, branch, and snapshot recorded for this song. Click any generation
              node (orange) to see its full prompt and settings.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <div className="text-sm text-destructive py-4">{error}</div>
          ) : !data || data.nodes.length <= 1 ? (
            <div className="py-10 text-sm text-muted-foreground text-center">
              No lineage recorded for this song.
              <div className="text-xs mt-1 opacity-70">
                Generations made before lineage tracking are not shown.
              </div>
            </div>
          ) : (
            <div className="space-y-2">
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
                  {positioned.map((n) => (
                    <g
                      key={n.key}
                      transform={`translate(${n.x},${n.y})`}
                      style={{ cursor: n.kind === "record" ? "pointer" : "default" }}
                      onClick={() => {
                        if (n.kind === "record") setSelectedRecordId(n.id);
                      }}
                    >
                      <circle
                        r={NODE_R}
                        fill={KIND_FILL[n.kind]}
                        stroke="white"
                        strokeOpacity={0.4}
                        strokeWidth={1.5}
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
                    </g>
                  ))}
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
                  label="Generation (clickable)"
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <GenerationDetailsModal
        open={selectedRecordId != null}
        onClose={() => setSelectedRecordId(null)}
        source={selectedRecordId != null ? { kind: "record", id: selectedRecordId } : null}
        title="Generation details"
        onUsePrompt={onUsePrompt}
      />
    </>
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
