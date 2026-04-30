import { useRef, useEffect, useState } from "react";
import type { ConnectionMapGroup } from "@/lib/connection-map";
import { Network } from "lucide-react";

interface ConnectionMapViewProps {
  groups: ConnectionMapGroup[];
  rootLabel: string;
  onHighlightLine: (lineId: string | null) => void;
  onSelectLine: (lineId: string) => void;
  activeTypes?: Set<string>;
  onToggleType?: (type: string) => void;
  onResetTypes?: () => void;
}

function truncate(text: string, max = 32): string {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

/* ------------------------------------------------------------------ */
/* Desktop SVG Tree                                                     */
/* ------------------------------------------------------------------ */

interface NodePos {
  x: number;
  y: number;
}

function SvgTree({ groups, rootLabel, onHighlightLine, onSelectLine }: ConnectionMapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);

  useEffect(() => {
    if (!containerRef.current) return;
    const obs = new ResizeObserver((entries) => {
      setWidth(entries[0].contentRect.width);
    });
    obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  const ROOT_Y = 28;
  const ROOT_H = 36;
  const ROOT_W = Math.min(260, width * 0.45);

  const TYPE_ROW_Y = ROOT_Y + ROOT_H + 48;
  const TYPE_H = 28;
  const TYPE_W = 76;

  const LEAF_ROW_Y = TYPE_ROW_Y + TYPE_H + 44;
  const LEAF_H = 24;
  const LEAF_W = 130;
  const LEAF_GAP = 8;

  const groupCount = groups.length;
  const typeSpacing = width / groupCount;

  const typePositions: NodePos[] = groups.map((_, i) => ({
    x: typeSpacing * i + typeSpacing / 2,
    y: TYPE_ROW_Y,
  }));

  const leafColumns: {
    pos: NodePos;
    node: (typeof groups)[0]["nodes"][0];
    group: ConnectionMapGroup;
  }[][] = groups.map((group, gi) => {
    const tx = typePositions[gi].x;
    const count = group.nodes.length;
    if (count === 0) return [];
    const totalW = count * LEAF_W + (count - 1) * LEAF_GAP;
    const startX = tx - totalW / 2 + LEAF_W / 2;
    return group.nodes.map((node, ni) => ({
      pos: { x: startX + ni * (LEAF_W + LEAF_GAP), y: LEAF_ROW_Y },
      node,
      group,
    }));
  });

  const maxLeafY = LEAF_ROW_Y + LEAF_H;
  const svgHeight = maxLeafY + 32;

  const rootX = width / 2;

  return (
    <div ref={containerRef} className="w-full overflow-x-auto">
      <svg
        width={width}
        height={svgHeight}
        className="block"
        role="img"
        aria-label="Connection map tree"
      >
        {/* Root node */}
        <rect
          x={rootX - ROOT_W / 2}
          y={ROOT_Y - ROOT_H / 2}
          width={ROOT_W}
          height={ROOT_H}
          rx={8}
          className="fill-primary/20 stroke-primary/50"
          strokeWidth={1.5}
        />
        <text
          x={rootX}
          y={ROOT_Y + 1}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={12}
          fontWeight="600"
          className="fill-foreground"
        >
          {truncate(rootLabel, 38)}
        </text>

        {/* Lines: root → type nodes */}
        {typePositions.map((tp, i) => (
          <line
            key={`root-type-${i}`}
            x1={rootX}
            y1={ROOT_Y + ROOT_H / 2}
            x2={tp.x}
            y2={tp.y - TYPE_H / 2}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={1.5}
          />
        ))}

        {/* Type group nodes */}
        {groups.map((group, gi) => {
          const tp = typePositions[gi];
          return (
            <g key={group.type}>
              <rect
                x={tp.x - TYPE_W / 2}
                y={tp.y - TYPE_H / 2}
                width={TYPE_W}
                height={TYPE_H}
                rx={6}
                fill={`${group.color}22`}
                stroke={`${group.color}55`}
                strokeWidth={1.5}
              />
              <text
                x={tp.x}
                y={tp.y + 1}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={11}
                fontWeight="600"
                fill={group.color}
              >
                {group.label}
              </text>
              {group.nodes.length === 0 && (
                <text
                  x={tp.x}
                  y={tp.y + TYPE_H / 2 + 14}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={10}
                  fill="rgba(255,255,255,0.25)"
                >
                  None
                </text>
              )}
            </g>
          );
        })}

        {/* Lines: type nodes → leaf nodes — stroke-width proportional to strength */}
        {leafColumns.map((col, gi) =>
          col.map(({ pos, node, group }, li) => {
            const sw = 1 + (node.strength - 1) * 0.55;
            const opacity = Math.round((0.25 + (node.strength - 1) * 0.15) * 100) / 100;
            return (
              <line
                key={`type-leaf-${gi}-${li}`}
                x1={typePositions[gi].x}
                y1={typePositions[gi].y + TYPE_H / 2}
                x2={pos.x}
                y2={pos.y - LEAF_H / 2}
                stroke={group.color}
                strokeOpacity={opacity}
                strokeWidth={sw}
              />
            );
          }),
        )}

        {/* Leaf nodes — border/fill opacity reflects strength */}
        {leafColumns.map((col, gi) =>
          col.map(({ pos, node, group }, li) => {
            const fillOpacity = Math.round((0.08 + (node.strength - 1) * 0.06) * 100) / 100;
            const strokeOpacity = Math.round((0.25 + (node.strength - 1) * 0.15) * 100) / 100;
            const strokeWidth = 1 + (node.strength - 1) * 0.35;
            return (
              <g
                key={`leaf-${gi}-${li}`}
                tabIndex={0}
                role="button"
                aria-label={`${group.label}: ${node.detail} — ${node.sectionLabel} (strength ${node.strength}/5)`}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => onHighlightLine(node.lineId)}
                onMouseLeave={() => onHighlightLine(null)}
                onFocus={() => onHighlightLine(node.lineId)}
                onBlur={() => onHighlightLine(null)}
                onClick={() => onSelectLine(node.lineId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectLine(node.lineId);
                  }
                }}
              >
                <rect
                  x={pos.x - LEAF_W / 2}
                  y={pos.y - LEAF_H / 2}
                  width={LEAF_W}
                  height={LEAF_H}
                  rx={5}
                  fill={group.color}
                  fillOpacity={fillOpacity}
                  stroke={group.color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={strokeWidth}
                />
                <title>{`${node.sectionLabel}: ${node.detail} — strength ${node.strength}/5`}</title>
                <text
                  x={pos.x - LEAF_W / 2 + 6}
                  y={pos.y + 1}
                  dominantBaseline="middle"
                  fontSize={10}
                  fill="rgba(255,255,255,0.75)"
                >
                  {truncate(node.detail, 15)}
                </text>
                {/* Strength dots in the top-right corner of the leaf */}
                <text
                  x={pos.x + LEAF_W / 2 - 4}
                  y={pos.y + 1}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fontSize={8}
                  fill={group.color}
                  fillOpacity={0.85}
                >
                  {"•".repeat(Math.ceil(node.strength / 2))}
                </text>
              </g>
            );
          }),
        )}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile Grouped List                                                  */
/* ------------------------------------------------------------------ */

function MobileList({
  groups,
  onHighlightLine,
  onSelectLine,
}: Omit<ConnectionMapViewProps, "rootLabel">) {
  return (
    <div className="space-y-3">
      {groups.map((group) => (
        <div key={group.type}>
          <div
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold mb-1.5 border ${group.accentClass}`}
          >
            {group.label}
          </div>
          {group.nodes.length === 0 ? (
            <p className="text-xs text-muted-foreground/40 pl-2">None</p>
          ) : (
            <ul className="space-y-1 pl-2">
              {group.nodes.map((node, i) => (
                <li key={i}>
                  <button
                    className="w-full text-left text-xs px-2 py-1.5 rounded transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                    onMouseEnter={() => onHighlightLine(node.lineId)}
                    onMouseLeave={() => onHighlightLine(null)}
                    onFocus={() => onHighlightLine(node.lineId)}
                    onBlur={() => onHighlightLine(null)}
                    onClick={() => onSelectLine(node.lineId)}
                    title={`${node.sectionLabel}: ${node.detail} — strength ${node.strength}/5`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="text-muted-foreground truncate flex-1">{node.detail}</span>
                      <span
                        className="shrink-0 font-mono tracking-tighter"
                        style={{ color: group.color, opacity: 0.8, fontSize: 10 }}
                        aria-label={`strength ${node.strength} out of 5`}
                      >
                        {"•".repeat(Math.ceil(node.strength / 2))}
                      </span>
                    </span>
                    <span className="text-muted-foreground/50 text-[10px]">
                      {node.sectionLabel}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main Component                                                       */
/* ------------------------------------------------------------------ */

export function ConnectionMapView(props: ConnectionMapViewProps) {
  const totalConnections = props.groups.reduce((n, g) => n + g.nodes.length, 0);

  const [localActiveTypes, setLocalActiveTypes] = useState<Set<string>>(
    () => new Set(props.groups.map((g) => g.type)),
  );

  const activeTypes = props.activeTypes ?? localActiveTypes;

  const filteredGroups = props.groups.filter((g) => activeTypes.has(g.type));

  const toggleType = (type: string) => {
    if (props.onToggleType) {
      props.onToggleType(type);
    } else {
      setLocalActiveTypes((prev) => {
        const next = new Set(prev);
        if (next.has(type)) {
          next.delete(type);
        } else {
          next.add(type);
        }
        return next;
      });
    }
  };

  const allTypes = props.groups.map((g) => g.type);
  const hasInactiveType = allTypes.some((t) => !activeTypes.has(t));

  const resetTypes = () => {
    if (props.onResetTypes) {
      props.onResetTypes();
    } else {
      setLocalActiveTypes(new Set(allTypes));
    }
  };

  if (totalConnections === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center space-y-2">
        <Network className="w-8 h-8 text-muted-foreground/30" />
        <p className="text-sm text-muted-foreground">No connections found for this line.</p>
        <p className="text-xs text-muted-foreground/50">
          Try a line from a larger or more complex song.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Type filter toggles */}
      <div className="flex flex-wrap gap-1.5 mb-3 items-center">
        {props.groups.map((group) => {
          const active = activeTypes.has(group.type);
          return (
            <button
              key={group.type}
              onClick={() => toggleType(group.type)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border transition-opacity ${group.accentClass} ${active ? "opacity-100" : "opacity-30"}`}
              aria-pressed={active}
              title={active ? `Hide ${group.label} connections` : `Show ${group.label} connections`}
            >
              {group.label}
            </button>
          );
        })}
        {hasInactiveType && (
          <button
            onClick={resetTypes}
            className="ml-auto px-2 py-0.5 rounded text-[11px] font-medium border border-white/15 text-muted-foreground hover:text-foreground hover:border-white/30 transition-colors"
            title="Show all connection types"
          >
            Reset
          </button>
        )}
      </div>

      {filteredGroups.length === 0 || filteredGroups.every((g) => g.nodes.length === 0) ? (
        <p className="text-xs text-muted-foreground/50 py-4 text-center">
          No connections visible — toggle a type above to show results.
        </p>
      ) : (
        <>
          {/* Desktop: SVG tree */}
          <div className="hidden md:block">
            <SvgTree {...props} groups={filteredGroups} />
          </div>

          {/* Mobile: grouped list */}
          <div className="md:hidden">
            <MobileList
              groups={filteredGroups}
              onHighlightLine={props.onHighlightLine}
              onSelectLine={props.onSelectLine}
            />
          </div>
        </>
      )}

      {/* Strength legend */}
      <div className="flex items-center gap-3 mt-3 pt-2.5 border-t border-white/8">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">
          Strength
        </span>
        {(
          [
            { dots: "•", label: "Weaker" },
            { dots: "••", label: "Moderate" },
            { dots: "•••", label: "Strongest" },
          ] as const
        ).map(({ dots, label }) => (
          <span key={label} className="flex items-center gap-1">
            <span
              className="font-mono tracking-tighter leading-none text-muted-foreground"
              style={{ fontSize: 11 }}
              aria-hidden="true"
            >
              {dots}
            </span>
            <span className="text-[10px] text-muted-foreground/60">{label}</span>
          </span>
        ))}
      </div>
    </>
  );
}
