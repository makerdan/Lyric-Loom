import { useMemo, useRef, useState, useCallback, useEffect } from "react";
import type { ParsedLyrics, LyricLine, LyricSection, SectionType } from "@/lib/lyric-parser";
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
}

export function SongMapGraph({
  parsed,
  selectedLineId,
  highlightedLineId,
  onNodeHover,
  onNodeLeave,
  onNodeClick,
  onDeselect,
}: SongMapGraphProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [clickedId, setClickedId] = useState<string | null>(null);
  const recentClickRef = useRef(false);

  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    text: string;
    section: string;
  } | null>(null);

  useEffect(() => {
    if (selectedLineId === null) {
      setClickedId(null);
    }
  }, [selectedLineId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (selectedLineId || clickedId)) {
        setClickedId(null);
        setHoveredId(null);
        setTooltip(null);
        onDeselect?.();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedLineId, clickedId, onDeselect]);

  const { nodes, edges } = useMemo(() => {
    const simNodes: SimNode[] = [];
    const edgeSet = new Set<string>();
    const simEdges: SimEdge[] = [];

    for (const section of parsed.sections) {
      for (const line of section.lines) {
        const angle = Math.random() * Math.PI * 2;
        const radius = (Math.random() * 0.5 + 0.2) * (Math.min(SIM_W, SIM_H) / 2 - PADDING);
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
  }, [parsed]);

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
      onNodeClick(node.line, node.section);
      setTimeout(() => {
        recentClickRef.current = false;
      }, 150);
    },
    [onNodeClick],
  );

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

  return (
    <div className="relative w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIM_W} ${SIM_H}`}
        className="w-full"
        style={{ maxHeight: "500px" }}
        aria-label="Song connection map"
        role="img"
        onClick={() => {
          if (selectedLineId || clickedId) {
            setClickedId(null);
            setHoveredId(null);
            setTooltip(null);
            onDeselect?.();
          }
        }}
      >
        {/* Edges */}
        <g>
          {edges.map((edge, i) => {
            const src = nodeMap.get(edge.sourceId);
            const tgt = nodeMap.get(edge.targetId);
            if (!src || !tgt) return null;
            const isActive = activeId === edge.sourceId || activeId === edge.targetId;
            const isSelected = selectedLineId === edge.sourceId || selectedLineId === edge.targetId;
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
                transform={`translate(${node.x},${node.y})`}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => handleMouseEnter(node)}
                onMouseLeave={handleMouseLeave}
                onClick={(e) => {
                  e.stopPropagation();
                  handleClick(node);
                }}
                role="button"
                aria-label={`${node.sectionLabel}: ${node.text}`}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleClick(node);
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
      </svg>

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
    </div>
  );
}
