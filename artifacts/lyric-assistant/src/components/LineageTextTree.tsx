import { useState } from "react";
import { ChevronDown, ChevronRight, GitBranch, Sparkles, Star } from "lucide-react";
import type { SongLineageNode } from "@workspace/api-client-react";

interface BranchLane {
  id: number;
  label: string;
  isMain: boolean;
  parentSnapshotId: number | null;
  createdAt: string;
  snapshots: SongLineageNode[];
}

interface LineageTextTreeProps {
  lanes: BranchLane[];
  currentSnapshotId: number | null;
  selectedId: number | null;
  onSelect: (snap: SongLineageNode) => void;
  onContextMenu?: (snap: SongLineageNode, x: number, y: number) => void;
}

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

export function LineageTextTree({
  lanes,
  currentSnapshotId,
  selectedId,
  onSelect,
  onContextMenu,
}: LineageTextTreeProps) {
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());

  function toggleLane(id: number) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  return (
    <div className="w-full h-full overflow-auto p-4 space-y-3">
      {lanes.map((lane) => {
        const isCollapsed = collapsed.has(lane.id);
        return (
          <div key={lane.id} className="rounded-lg border border-border bg-card/30 overflow-hidden">
            {/* Lane header */}
            <button
              className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-muted/40 transition-colors"
              onClick={() => toggleLane(lane.id)}
              aria-expanded={!isCollapsed}
            >
              <span className="text-muted-foreground shrink-0">
                {isCollapsed ? (
                  <ChevronRight className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
              <GitBranch className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="text-sm font-medium text-foreground truncate flex-1">
                {lane.label}
              </span>
              <span className="text-xs text-muted-foreground shrink-0">
                {lane.snapshots.length} snapshot{lane.snapshots.length !== 1 ? "s" : ""}
              </span>
              {lane.isMain && (
                <span className="px-1.5 rounded-full bg-primary/15 text-primary text-[10px] shrink-0">
                  main
                </span>
              )}
            </button>

            {/* Snapshot rows */}
            {!isCollapsed && (
              <div className="border-t border-border divide-y divide-border/50">
                {lane.snapshots.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-muted-foreground italic">
                    No snapshots in this branch.
                  </div>
                ) : (
                  lane.snapshots.map((snap) => {
                    const isCurrent = snap.id === currentSnapshotId;
                    const isSelected = snap.id === selectedId;
                    const badge = snapshotKindBadge(snap.label);
                    const displayNum =
                      snap.sequenceNumber != null
                        ? `#${snap.sequenceNumber}`
                        : snap.label.split(" — ")[0];
                    const subtitle = snap.label.split(" — ").slice(1).join(" — ") || snap.label;

                    return (
                      <button
                        key={snap.id}
                        className={[
                          "w-full flex items-start gap-3 px-4 py-2.5 text-left transition-colors",
                          isSelected
                            ? "bg-amber-500/10 border-l-2 border-amber-400"
                            : isCurrent
                              ? "bg-amber-500/5 border-l-2 border-amber-500/40"
                              : "hover:bg-muted/30 border-l-2 border-transparent",
                        ].join(" ")}
                        onClick={() => onSelect(snap)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          e.currentTarget.focus();
                          onContextMenu?.(snap, e.clientX, e.clientY);
                        }}
                        onKeyDown={(e) => {
                          const isContextMenuKey = e.key === "ContextMenu";
                          const isShiftF10 = e.shiftKey && e.key === "F10";
                          if (isContextMenuKey || isShiftF10) {
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            onContextMenu?.(snap, rect.left, rect.bottom);
                          }
                        }}
                        aria-label={`Snapshot ${snap.label}`}
                      >
                        <Sparkles
                          className={[
                            "w-3.5 h-3.5 mt-0.5 shrink-0",
                            isCurrent ? "text-amber-400" : "text-primary",
                          ].join(" ")}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-medium text-foreground">
                              {displayNum}
                            </span>
                            {badge && (
                              <span className={`px-1.5 rounded-sm text-[10px] ${badge.tone}`}>
                                {badge.text}
                              </span>
                            )}
                            {isCurrent && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                                <Star className="w-2.5 h-2.5 fill-current" />
                                Current
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground truncate mt-0.5">
                            {subtitle}
                          </div>
                        </div>
                        <div className="text-[11px] text-muted-foreground/70 shrink-0 mt-0.5">
                          {shortTime(snap.createdAt)}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
