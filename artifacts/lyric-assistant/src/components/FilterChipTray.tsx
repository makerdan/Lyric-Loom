import { X } from "lucide-react";

/* ── Filter chips ────────────────────────────────────────────────────────── */

export const FILTER_CHIPS = [
  { token: "is:idea", label: "Ideas" },
  { token: "is:song", label: "Songs" },
  { token: "is:starred", label: "Starred" },
  { token: "is:unfinished", label: "Unfinished" },
  { token: "last:7d", label: "Last 7 days" },
] as const;

export function hasFilterToken(query: string, token: string): boolean {
  return query.split(/\s+/).includes(token);
}

export function toggleFilterToken(query: string, token: string): string {
  const parts = query.split(/\s+/).filter(Boolean);
  if (parts.includes(token)) {
    return parts.filter((p) => p !== token).join(" ");
  }
  return [...parts, token].join(" ");
}

/* ── Component ───────────────────────────────────────────────────────────── */

interface FilterChipTrayProps {
  query: string;
  onQueryChange: (updater: (prev: string) => string) => void;
  className?: string;
}

export function FilterChipTray({ query, onQueryChange, className }: FilterChipTrayProps) {
  return (
    <div className={["flex flex-wrap gap-1.5", className].filter(Boolean).join(" ")}>
      {FILTER_CHIPS.map(({ token, label }) => {
        const active = hasFilterToken(query, token);
        return (
          <button
            key={token}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onQueryChange((q) => toggleFilterToken(q, token));
            }}
            className={[
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-transparent bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
            ].join(" ")}
          >
            {label}
            {active && <X className="h-3 w-3 shrink-0" />}
          </button>
        );
      })}
    </div>
  );
}
