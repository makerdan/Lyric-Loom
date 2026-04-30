import type { FiveDResult } from "./deconstructor";

export type ConnectionType = "rhyme" | "echo" | "motif" | "theme" | "structure";

export interface ConnectionMapNode {
  lineId: string;
  sectionLabel: string;
  detail: string;
  /** Connection strength 1 (weakest) – 5 (strongest) */
  strength: number;
}

export interface ConnectionMapGroup {
  type: ConnectionType;
  label: string;
  color: string;
  accentClass: string;
  nodes: ConnectionMapNode[];
}

const TYPE_META: Record<ConnectionType, { label: string; color: string; accentClass: string }> = {
  rhyme: {
    label: "Rhyme",
    color: "#a78bfa",
    accentClass: "text-violet-400 border-violet-400/40 bg-violet-400/10",
  },
  echo: {
    label: "Echo",
    color: "#60a5fa",
    accentClass: "text-blue-400 border-blue-400/40 bg-blue-400/10",
  },
  motif: {
    label: "Motif",
    color: "#fb7185",
    accentClass: "text-rose-400 border-rose-400/40 bg-rose-400/10",
  },
  theme: {
    label: "Theme",
    color: "#fbbf24",
    accentClass: "text-amber-400 border-amber-400/40 bg-amber-400/10",
  },
  structure: {
    label: "Structure",
    color: "#34d399",
    accentClass: "text-emerald-400 border-emerald-400/40 bg-emerald-400/10",
  },
};

const DISPLAY_ORDER: ConnectionType[] = ["rhyme", "echo", "motif", "theme", "structure"];

export function buildConnectionMap(result: FiveDResult): ConnectionMapGroup[] {
  const grouped = new Map<ConnectionType, ConnectionMapNode[]>();
  for (const type of DISPLAY_ORDER) {
    grouped.set(type, []);
  }

  const seen = new Set<string>();
  for (const conn of result.connectionMap) {
    const key = `${conn.type}:${conn.lineId}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const type = conn.type as ConnectionType;
    if (!grouped.has(type)) continue;
    grouped.get(type)!.push({
      lineId: conn.lineId,
      sectionLabel: conn.sectionLabel,
      detail: conn.detail,
      strength: conn.strength,
    });
  }

  return DISPLAY_ORDER.map((type) => ({
    type,
    label: TYPE_META[type].label,
    color: TYPE_META[type].color,
    accentClass: TYPE_META[type].accentClass,
    nodes: grouped.get(type) ?? [],
  }));
}
