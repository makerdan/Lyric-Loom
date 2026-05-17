import { useMemo, useRef, useState, useCallback, useEffect } from "react";
import { List, Merge, RotateCcw, Shuffle, X, ZoomIn, ZoomOut } from "lucide-react";
import type { ParsedLyrics, LyricLine, LyricSection, SectionType } from "@/lib/lyric-parser";
import { MergeSongDialog } from "@/components/workspace/MergeSongDialog";
import { buildConnectionsAll } from "@/lib/deconstructor";

/* ------------------------------------------------------------------ */
/* Constants                                                            */
/* ------------------------------------------------------------------ */

const SECTION_NODE_FILL: Record<SectionType, string> = {
  verse: "#3b82f6",
  chorus: "#8b5cf6",
  prechorus: "#f59e0b",
  bridge: "#f43f5e",
  outro: "#64748b",
  intro: "#10b981",
  hook: "#ec4899",
  other: "#71717a",
};

const EDGE_STROKE: Record<string, string> = {
  rhyme: "#8b5cf6",
  echo: "#60a5fa",
  theme: "#fbbf24",
  structure: "#34d399",
};

const EDGE_LABEL: Record<string, string> = {
  rhyme: "Rhyme",
  echo: "Echo",
  theme: "Theme",
  structure: "Structure",
};

const NODE_R = 9;
const SIM_W = 800;
const SIM_H = 520;
const PADDING = 40;

const MIN_SCALE = 0.3;
const MAX_SCALE = 4;
const DRAG_THRESHOLD = 4;

const SONG_MAP_HINT_KEY = "lyric-loom-song-map-node-hint-dismissed";

/* ------------------------------------------------------------------ */
/* Deterministic hash helper                                           */
/* ------------------------------------------------------------------ */

/**
 * Maps any string to a float in [0, 1) using FNV-1a 32-bit.
 * Same input always produces the same output — no Math.random().
 */
function strHash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // >>> 0 converts to unsigned 32-bit; divide by 2^32 for [0, 1)
  return ((h >>> 0) / 4294967296) % 1;
}

/* ------------------------------------------------------------------ */
/* Force simulation (pure JS, no external deps)                        */
/* ------------------------------------------------------------------ */

interface SimNode {
  lineId: string;
  sectionType: SectionType;
  sectionLabel: string;
  text: string;
  line: LyricLine;
  section: LyricSection;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface SimEdge {
  sourceId: string;
  targetId: string;
  type: string;
}

function runSimulation(nodes: SimNode[], edges: SimEdge[]): void {
  const ITERS = 250;
  const REPULSION = 1200;
  const ATTRACTION = 0.04;
  const GRAVITY = 0.015;
  const DAMPING = 0.82;
  const cx = SIM_W / 2;
  const cy = SIM_H / 2;
  const minX = PADDING + NODE_R;
  const maxX = SIM_W - PADDING - NODE_R;
  const minY = PADDING + NODE_R;
  const maxY = SIM_H - PADDING - NODE_R;

  const nodeMap = new Map<string, SimNode>(nodes.map((n) => [n.lineId, n]));

  for (let iter = 0; iter < ITERS; iter++) {
    for (const n of nodes) {
      n.vx = 0;
      n.vy = 0;
    }

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = b.x - a.x || 0.01;
        const dy = b.y - a.y || 0.01;
        const distSq = dx * dx + dy * dy;
        const dist = Math.sqrt(distSq) || 0.01;
        const force = REPULSION / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    for (const edge of edges) {
      const a = nodeMap.get(edge.sourceId);
      const b = nodeMap.get(edge.targetId);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const force = ATTRACTION * dist;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    for (const n of nodes) {
      n.vx += (cx - n.x) * GRAVITY;
      n.vy += (cy - n.y) * GRAVITY;
      n.x = Math.max(minX, Math.min(maxX, n.x + n.vx * DAMPING));
      n.y = Math.max(minY, Math.min(maxY, n.y + n.vy * DAMPING));
    }
  }
}

/* ------------------------------------------------------------------ */
/* Component                                                            */
/* ------------------------------------------------------------------ */

interface SongMapGraphProps {
  parsed: ParsedLyrics;
  selectedLineId: string | null;
  highlightedLineId: string | null;
  onNodeHover: (lineId: string, line: LyricLine, section: LyricSection) => void;
  onNodeLeave: () => void;
  onNodeClick: (line: LyricLine, section: LyricSection) => void;
  onDeselect?: () => void;
  /** Restore a previously saved view transform when the component remounts. */
  initialTransform?: ViewTransform;
  /** Called whenever the view transform changes (pan or zoom). */
  onTransformChange?: (t: ViewTransform) => void;
  /** When provided, enables "Merge into another song…" on node right-click. */
  songId?: number | null;
  songTitle?: string;
}

export interface ViewTransform {
  x: number;
  y: number;
  scale: number;
}

export const DEFAULT_TRANSFORM: ViewTransform = { x: 0, y: 0, scale: 1 };

export function SongMapGraph({
  parsed,
  selectedLineId,
  highlightedLineId,
  onNodeHover,
  onNodeLeave,
  onNodeClick,
  onDeselect,
  initialTransform,
  onTransformChange,
  songId,
  songTitle,
}: SongMapGraphProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [showList, setShowList] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [clickedId, setClickedId] = useState<string | null>(null);
  const recentClickRef = useRef(false);

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);

  const [hintDismissed, setHintDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SONG_MAP_HINT_KEY) === "1";
    } catch {
      return true;
    }
  });

  const dismissHint = useCallback(() => {
    setHintDismissed(true);
    try {
      localStorage.setItem(SONG_MAP_HINT_KEY, "1");
    } catch {}
  }, []);

  const [layoutSeed, setLayoutSeed] = useState(0);

  // initialTransform is intentionally only read on first mount (lazy initializer).
  // The component owns the state, and notifies the parent via onTransformChange so
  // the parent can persist the value across remounts without causing per-frame re-renders.
  const [transform, setTransformInternal] = useState<ViewTransform>(
    () => initialTransform ?? DEFAULT_TRANSFORM,
  );

  const onTransformChangeRef = useRef(onTransformChange);
  onTransformChangeRef.current = onTransformChange;

  const setTransform = useCallback(
    (update: ViewTransform | ((prev: ViewTransform) => ViewTransform)) => {
      setTransformInternal((prev) => {
        const next = typeof update === "function" ? update(prev) : update;
        onTransformChangeRef.current?.(next);
        return next;
      });
    },
    [],
  );

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    type: "pan" | "pinch";
    startTransform: ViewTransform;
    panPointerId: number;
    panStartX: number;
    panStartY: number;
    panMoved: boolean;
    panFromNode: boolean;
    pinchDist0: number;
    pinchFocalSimX: number;
    pinchFocalSimY: number;
  } | null>(null);
  const lastGestureMovedRef = useRef(false);
  const lastGestureMovedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    text: string;
    section: string;
  } | null>(null);

  useEffect(() => {
    setClickedId(selectedLineId);
  }, [selectedLineId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (selectedLineId || clickedId) {
          setClickedId(null);
          setHoveredId(null);
          setTooltip(null);
          onDeselect?.();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedLineId, clickedId, onDeselect, contextMenu]);

  useEffect(() => {
    if (!contextMenu) return;
    const handleClickOutside = () => setContextMenu(null);
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, [contextMenu]);

  const { nodes, edges } = useMemo(() => {
    const simNodes: SimNode[] = [];
    const edgeSet = new Set<string>();
    const simEdges: SimEdge[] = [];

    for (const section of parsed.sections) {
      for (const line of section.lines) {
        const seed = `${line.id}|${layoutSeed}`;
        const angle = strHash01(seed) * Math.PI * 2;
        const radius =
          (strHash01(seed + "~r") * 0.5 + 0.2) * (Math.min(SIM_W, SIM_H) / 2 - PADDING);
        simNodes.push({
          lineId: line.id,
          sectionType: section.type,
          sectionLabel: section.label,
          text: line.text,
          line,
          section,
          x: SIM_W / 2 + Math.cos(angle) * radius,
          y: SIM_H / 2 + Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
        });
      }
    }

    for (const section of parsed.sections) {
      for (const line of section.lines) {
        const connections = buildConnectionsAll(line, section, parsed);
        for (const conn of connections) {
          const key =
            line.id < conn.lineId
              ? `${line.id}|${conn.lineId}|${conn.type}`
              : `${conn.lineId}|${line.id}|${conn.type}`;
          if (!edgeSet.has(key)) {
            edgeSet.add(key);
            simEdges.push({
              sourceId: line.id,
              targetId: conn.lineId,
              type: conn.type,
            });
          }
        }
      }
    }

    runSimulation(simNodes, simEdges);

    return { nodes: simNodes, edges: simEdges };
  }, [parsed, layoutSeed]);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.lineId, n])), [nodes]);

  const handleMouseEnter = useCallback(
    (node: SimNode) => {
      setHoveredId(node.lineId);
      setTooltip({
        x: node.x,
        y: node.y,
        text: node.text,
        section: node.sectionLabel,
      });
      onNodeHover(node.lineId, node.line, node.section);
    },
    [onNodeHover],
  );

  const handleMouseLeave = useCallback(() => {
    if (recentClickRef.current) return;
    setHoveredId(null);
    setTooltip(null);
    onNodeLeave();
  }, [onNodeLeave]);

  const handleClick = useCallback(
    (node: SimNode) => {
      recentClickRef.current = true;
      setClickedId(node.lineId);
      // Touch devices don't fire mouseenter, so surface the tooltip on tap too.
      setTooltip({
        x: node.x,
        y: node.y,
        text: node.text,
        section: node.sectionLabel,
      });
      onNodeClick(node.line, node.section);
      setTimeout(() => {
        recentClickRef.current = false;
      }, 150);
    },
    [onNodeClick],
  );

  /* ---- Helpers ---- */

  const clientToSvg = useCallback((clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * SIM_W,
      y: ((clientY - rect.top) / rect.height) * SIM_H,
    };
  }, []);

  const applyZoom = useCallback(
    (
      prev: ViewTransform,
      focalSvgX: number,
      focalSvgY: number,
      scaleFactor: number,
    ): ViewTransform => {
      const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * scaleFactor));
      const ratio = newScale / prev.scale;
      return {
        x: focalSvgX - (focalSvgX - prev.x) * ratio,
        y: focalSvgY - (focalSvgY - prev.y) * ratio,
        scale: newScale,
      };
    },
    [],
  );

  /* ---- Pan/zoom handlers ---- */

  /**
   * Wheel zoom — registered via useEffect with { passive: false } so that
   * e.preventDefault() actually works (React synthetic onWheel may be passive
   * in some React / browser combinations, which lets the page scroll fight
   * with map zoom).
   */
  const handleWheelNative = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      const focal = clientToSvg(e.clientX, e.clientY);
      const delta = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setTransform((prev) => applyZoom(prev, focal.x, focal.y, delta));
    },
    [clientToSvg, applyZoom, setTransform],
  );

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.addEventListener("wheel", handleWheelNative, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheelNative);
  }, [handleWheelNative]);

  const startPinch = useCallback(
    (pointers: Map<number, { x: number; y: number }>, currentTransform: ViewTransform) => {
      const pts = [...pointers.values()];
      const svgA = clientToSvg(pts[0].x, pts[0].y);
      const svgB = clientToSvg(pts[1].x, pts[1].y);
      const midSvgX = (svgA.x + svgB.x) / 2;
      const midSvgY = (svgA.y + svgB.y) / 2;
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const focalSimX = (midSvgX - currentTransform.x) / currentTransform.scale;
      const focalSimY = (midSvgY - currentTransform.y) / currentTransform.scale;
      gestureRef.current = {
        type: "pinch",
        startTransform: currentTransform,
        panPointerId: -1,
        panStartX: 0,
        panStartY: 0,
        panMoved: false,
        panFromNode: false,
        pinchDist0: dist,
        pinchFocalSimX: focalSimX,
        pinchFocalSimY: focalSimY,
      };
    },
    [clientToSvg],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      setTransform((currentTransform) => {
        if (pointersRef.current.size === 2) {
          startPinch(pointersRef.current, currentTransform);
        } else if (pointersRef.current.size === 1) {
          const target = e.target as Element;
          gestureRef.current = {
            type: "pan",
            startTransform: currentTransform,
            panPointerId: e.pointerId,
            panStartX: e.clientX,
            panStartY: e.clientY,
            panMoved: false,
            panFromNode: !!target.closest("[data-node]"),
            pinchDist0: 0,
            pinchFocalSimX: 0,
            pinchFocalSimY: 0,
          };
        }
        return currentTransform;
      });
    },
    [startPinch, setTransform],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const gesture = gestureRef.current;
      if (!gesture) return;
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();

      if (gesture.type === "pan" && gesture.panPointerId === e.pointerId) {
        const scaleRatio = SIM_W / rect.width;
        const dx = (e.clientX - gesture.panStartX) * scaleRatio;
        const dy = (e.clientY - gesture.panStartY) * scaleRatio;
        if (!gesture.panMoved && Math.abs(dx) + Math.abs(dy) > DRAG_THRESHOLD) {
          gesture.panMoved = true;
        }
        if (gesture.panMoved && !gesture.panFromNode) {
          setTransform({
            ...gesture.startTransform,
            x: gesture.startTransform.x + dx,
            y: gesture.startTransform.y + dy,
          });
        }
      } else if (gesture.type === "pinch" && pointersRef.current.size === 2) {
        const pts = [...pointersRef.current.values()];
        const svgA = clientToSvg(pts[0].x, pts[0].y);
        const svgB = clientToSvg(pts[1].x, pts[1].y);
        const midSvgX = (svgA.x + svgB.x) / 2;
        const midSvgY = (svgA.y + svgB.y) / 2;
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const scaleFactor = dist / gesture.pinchDist0;
        const newScale = Math.max(
          MIN_SCALE,
          Math.min(MAX_SCALE, gesture.startTransform.scale * scaleFactor),
        );
        setTransform({
          x: midSvgX - newScale * gesture.pinchFocalSimX,
          y: midSvgY - newScale * gesture.pinchFocalSimY,
          scale: newScale,
        });
      }
    },
    [clientToSvg, setTransform],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const gesture = gestureRef.current;
      const wasPanDrag = gesture?.type === "pan" && gesture.panMoved;
      const wasPinch = gesture?.type === "pinch";

      if (wasPanDrag || wasPinch) {
        lastGestureMovedRef.current = true;
        if (lastGestureMovedTimerRef.current !== null) {
          clearTimeout(lastGestureMovedTimerRef.current);
        }
        lastGestureMovedTimerRef.current = setTimeout(() => {
          lastGestureMovedRef.current = false;
          lastGestureMovedTimerRef.current = null;
        }, 200);
      }

      pointersRef.current.delete(e.pointerId);
      (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);

      if (pointersRef.current.size < 2) {
        gestureRef.current = null;
      }

      if (!wasPanDrag && !wasPinch && (selectedLineId || clickedId)) {
        const target = e.target as Element;
        if (!target.closest("[data-node]")) {
          setClickedId(null);
          setHoveredId(null);
          setTooltip(null);
          onDeselect?.();
        }
      }
    },
    [selectedLineId, clickedId, onDeselect],
  );

  const resetView = useCallback(() => {
    setTransform(DEFAULT_TRANSFORM);
  }, [setTransform]);

  const reLayout = useCallback(() => {
    setLayoutSeed((s) => s + 1);
    setTransform(DEFAULT_TRANSFORM);
  }, [setTransform]);

  const ZOOM_STEP = 1.2;

  const zoomIn = useCallback(() => {
    setTransform((prev) => applyZoom(prev, SIM_W / 2, SIM_H / 2, ZOOM_STEP));
  }, [applyZoom, setTransform]);

  const zoomOut = useCallback(() => {
    setTransform((prev) => applyZoom(prev, SIM_W / 2, SIM_H / 2, 1 / ZOOM_STEP));
  }, [applyZoom, setTransform]);

  const sectionTypes = useMemo(() => {
    const types = new Set<SectionType>();
    for (const s of parsed.sections) types.add(s.type);
    return [...types];
  }, [parsed]);

  const activeId = hoveredId ?? (selectedLineId ? clickedId : null);

  const activeEdgeLineIds = useMemo(() => {
    if (!activeId) return new Set<string>();
    const connected = new Set<string>();
    for (const e of edges) {
      if (e.sourceId === activeId) connected.add(e.targetId);
      else if (e.targetId === activeId) connected.add(e.sourceId);
    }
    return connected;
  }, [activeId, edges]);

  const transformStr = `translate(${transform.x}, ${transform.y}) scale(${transform.scale})`;
  const isDragging =
    (gestureRef.current?.type === "pan" && gestureRef.current.panMoved) ||
    gestureRef.current?.type === "pinch";

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      style={{ touchAction: "none", userSelect: "none" }}
    >
      {/* Toolbar */}
      <div className="flex items-center justify-end gap-1.5 mb-2 flex-wrap">
        <button
          onClick={() => setShowList((v) => !v)}
          title={showList ? "Show graph view" : "Show accessible list view"}
          aria-pressed={showList}
          className={`flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
            showList
              ? "border-primary/50 bg-primary/10 text-primary"
              : "border-border bg-card/60 text-muted-foreground hover:text-foreground hover:bg-white/5"
          }`}
        >
          <List className="w-3 h-3" />
          {showList ? "Graph" : "List"}
        </button>
        <button
          onClick={reLayout}
          title="Re-layout — shuffle node positions"
          aria-label="Re-layout"
          className="flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded border border-border bg-card/60 text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Shuffle className="w-3 h-3" />
          <span className="hidden sm:inline">Re-layout</span>
        </button>
        <button
          onClick={resetView}
          title="Fit to view — reset pan and zoom"
          aria-label="Fit to view"
          className="flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded border border-border bg-card/60 text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden sm:inline">Fit</span>
        </button>
        <button
          onClick={zoomOut}
          title="Zoom out"
          aria-label="Zoom out"
          disabled={transform.scale <= MIN_SCALE}
          className="flex items-center justify-center w-6 h-6 rounded border border-border bg-card/60 text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40 disabled:pointer-events-none"
        >
          <ZoomOut className="w-3 h-3" />
        </button>
        <button
          onClick={zoomIn}
          title="Zoom in"
          aria-label="Zoom in"
          disabled={transform.scale >= MAX_SCALE}
          className="flex items-center justify-center w-6 h-6 rounded border border-border bg-card/60 text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40 disabled:pointer-events-none"
        >
          <ZoomIn className="w-3 h-3" />
        </button>
      </div>

      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIM_W} ${SIM_H}`}
          className="w-full"
          style={{
            maxHeight: "500px",
            cursor: isDragging ? "grabbing" : "grab",
            touchAction: "none",
          }}
          aria-label="Song connection map"
          role="img"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onMouseLeave={() => {
            setHoveredId(null);
            setTooltip(null);
            onNodeLeave();
          }}
        >
          <g transform={transformStr}>
            {/* Edges */}
            <g>
              {edges.map((edge, i) => {
                const src = nodeMap.get(edge.sourceId);
                const tgt = nodeMap.get(edge.targetId);
                if (!src || !tgt) return null;
                const isActive = activeId === edge.sourceId || activeId === edge.targetId;
                const isSelected =
                  selectedLineId === edge.sourceId || selectedLineId === edge.targetId;
                const opacity = activeId
                  ? isActive
                    ? 0.85
                    : 0.18
                  : selectedLineId
                    ? isSelected
                      ? 0.7
                      : 0.2
                    : 0.25;
                return (
                  <line
                    key={i}
                    x1={src.x}
                    y1={src.y}
                    x2={tgt.x}
                    y2={tgt.y}
                    stroke={EDGE_STROKE[edge.type] ?? "#888"}
                    strokeWidth={isActive ? 2.5 : 1.5}
                    strokeOpacity={opacity}
                    strokeLinecap="round"
                  />
                );
              })}
            </g>

            {/* Nodes */}
            <g>
              {nodes.map((node) => {
                const isHovered = hoveredId === node.lineId;
                const isClicked = clickedId === node.lineId;
                const isSelected = selectedLineId === node.lineId;
                const isHighlighted = highlightedLineId === node.lineId;
                const isConnected = activeEdgeLineIds.has(node.lineId);
                const color = SECTION_NODE_FILL[node.sectionType] ?? "#888";
                const isActiveNode = isHovered || (!hoveredId && isClicked);
                const dimmed = activeId && !isActiveNode && !isConnected;
                return (
                  <g
                    key={node.lineId}
                    data-node="true"
                    transform={`translate(${node.x},${node.y})`}
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => handleMouseEnter(node)}
                    onMouseLeave={handleMouseLeave}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!lastGestureMovedRef.current) {
                        handleClick(node);
                      }
                    }}
                    onContextMenu={(e) => {
                      if (!songId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      dismissHint();
                      const container = containerRef.current;
                      if (!container) return;
                      const rect = container.getBoundingClientRect();
                      setContextMenu({ x: e.clientX - rect.left, y: e.clientY - rect.top });
                    }}
                    role="button"
                    aria-label={`${node.sectionLabel}: ${node.text}`}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        dismissHint();
                        handleClick(node);
                      }
                      if (e.key === "ContextMenu" && songId) {
                        e.preventDefault();
                        dismissHint();
                        setContextMenu({ x: 0, y: 0 });
                      }
                    }}
                    onFocus={() => handleMouseEnter(node)}
                    onBlur={handleMouseLeave}
                  >
                    {/* Outer ring for selected/highlighted */}
                    {(isSelected || isHighlighted) && (
                      <circle
                        r={NODE_R + 5}
                        fill="none"
                        stroke={isSelected ? color : "#fbbf24"}
                        strokeWidth={2}
                        strokeOpacity={0.7}
                      />
                    )}
                    <circle
                      r={NODE_R}
                      fill={color}
                      fillOpacity={dimmed ? 0.2 : isActiveNode ? 1 : isConnected ? 0.9 : 0.75}
                      stroke={isActiveNode || isSelected ? "#fff" : color}
                      strokeWidth={isActiveNode || isSelected ? 2 : 1}
                      style={{ transition: "fill-opacity 0.15s, r 0.1s" }}
                    />
                  </g>
                );
              })}
            </g>

            {/* Tooltip */}
            {tooltip &&
              (() => {
                const maxW = 220;
                const padX = 10;
                const padY = 6;
                const lineH = 14;
                const words = tooltip.text.split(" ");
                const lines: string[] = [];
                let cur = "";
                for (const w of words) {
                  const test = cur ? `${cur} ${w}` : w;
                  if (test.length > 28 && cur) {
                    lines.push(cur);
                    cur = w;
                  } else {
                    cur = test;
                  }
                }
                if (cur) lines.push(cur);
                const bh = padY * 2 + lineH * (lines.length + 1) + 4;
                const bw = Math.min(maxW, Math.max(140, tooltip.text.length * 5.5));
                let tx = tooltip.x + 14;
                let ty = tooltip.y - bh / 2;
                if (tx + bw > SIM_W - 10) tx = tooltip.x - bw - 14;
                if (ty < 4) ty = 4;
                if (ty + bh > SIM_H - 4) ty = SIM_H - bh - 4;
                return (
                  <g pointerEvents="none">
                    <rect
                      x={tx}
                      y={ty}
                      width={bw}
                      height={bh}
                      rx={6}
                      fill="#1e1e2e"
                      stroke="#3f3f5f"
                      strokeWidth={1}
                      opacity={0.97}
                    />
                    <text
                      x={tx + padX}
                      y={ty + padY + lineH - 2}
                      fontSize={10}
                      fontWeight="600"
                      fill="#a5b4fc"
                    >
                      {tooltip.section}
                    </text>
                    {lines.map((l, i) => (
                      <text
                        key={i}
                        x={tx + padX}
                        y={ty + padY + lineH * (i + 2)}
                        fontSize={10}
                        fill="#e2e8f0"
                      >
                        {l}
                      </text>
                    ))}
                  </g>
                );
              })()}
          </g>
        </svg>

        {/* Right-click discoverability hint */}
        {songId != null && !hintDismissed && (
          <div
            className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full border border-border bg-card/90 px-3 py-1.5 text-[11px] text-muted-foreground shadow-sm backdrop-blur-sm"
            role="status"
            data-testid="song-map-hint"
          >
            <span>Right-click a node (or long-press on touch) for options</span>
            <button
              onClick={dismissHint}
              aria-label="Dismiss hint"
              className="ml-0.5 rounded-full p-0.5 hover:bg-muted hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Accessible list view */}
      {showList && (
        <div className="mt-3 rounded-md border border-border bg-card/40 overflow-auto max-h-72">
          {edges.length === 0 ? (
            <p className="text-xs text-muted-foreground px-3 py-2">No connections found.</p>
          ) : (
            <table className="w-full text-xs border-collapse" aria-label="Song connections list">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-3 py-1.5 text-muted-foreground font-semibold uppercase tracking-wide">
                    From
                  </th>
                  <th className="text-left px-3 py-1.5 text-muted-foreground font-semibold uppercase tracking-wide">
                    To
                  </th>
                  <th className="text-left px-3 py-1.5 text-muted-foreground font-semibold uppercase tracking-wide">
                    Type
                  </th>
                </tr>
              </thead>
              <tbody>
                {edges.map((edge, i) => {
                  const src = nodeMap.get(edge.sourceId);
                  const tgt = nodeMap.get(edge.targetId);
                  if (!src || !tgt) return null;
                  return (
                    <tr
                      key={i}
                      className="border-b border-border last:border-0 hover:bg-white/5 transition-colors"
                    >
                      <td className="px-3 py-1.5 max-w-[200px]">
                        <span className="text-muted-foreground mr-1">{src.sectionLabel}:</span>
                        <span className="truncate">{src.text}</span>
                      </td>
                      <td className="px-3 py-1.5 max-w-[200px]">
                        <span className="text-muted-foreground mr-1">{tgt.sectionLabel}:</span>
                        <span className="truncate">{tgt.text}</span>
                      </td>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-1.5"
                          style={{ backgroundColor: EDGE_STROKE[edge.type] ?? "#888" }}
                          aria-hidden="true"
                        />
                        {EDGE_LABEL[edge.type] ?? edge.type}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3 px-1">
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 items-center">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Sections
          </span>
          {sectionTypes.map((type) => (
            <span key={type} className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: SECTION_NODE_FILL[type] }}
              />
              {type.charAt(0).toUpperCase() + type.slice(1)}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 items-center">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Links
          </span>
          {Object.entries(EDGE_LABEL).map(([type, label]) => (
            <span key={type} className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <span
                className="inline-block h-0.5 w-4 rounded"
                style={{ backgroundColor: EDGE_STROKE[type] }}
              />
              {label}
            </span>
          ))}
        </div>
      </div>

      {/* Node right-click context menu */}
      {contextMenu && songId != null && (
        <div
          className="absolute z-50 min-w-[180px] rounded-md border border-border bg-popover shadow-md py-1"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted/60 transition-colors"
            onClick={() => {
              setContextMenu(null);
              setMergeOpen(true);
            }}
          >
            <Merge className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
            Merge into another song…
          </button>
        </div>
      )}

      {/* Merge dialog */}
      {songId != null && (
        <MergeSongDialog
          songId={songId}
          songTitle={songTitle ?? ""}
          open={mergeOpen}
          onOpenChange={setMergeOpen}
        />
      )}
    </div>
  );
}
