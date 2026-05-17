import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";

const PALETTE = [
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#0ea5e9",
  "#64748b",
];

const ICON_OPTIONS = [
  "📁",
  "🎵",
  "🎸",
  "🥁",
  "🎹",
  "🎤",
  "🎧",
  "🎼",
  "⭐",
  "💡",
  "🔥",
  "✨",
  "🌙",
  "🌊",
];

export type FolderDialogMode = "create" | "edit";

export interface FolderDialogValues {
  name: string;
  color: string;
  icon: string;
  sortOrder: "name_asc" | "name_desc" | "newest" | "oldest";
  isSmart: boolean;
  smartFilter: Record<string, unknown> | null;
}

export function FolderDialog({
  open,
  onOpenChange,
  mode,
  initial,
  onSave,
  isSaving,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: FolderDialogMode;
  initial?: Partial<FolderDialogValues>;
  onSave: (values: FolderDialogValues) => void;
  isSaving: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? "#6366f1");
  const [icon, setIcon] = useState(initial?.icon ?? "📁");
  const [sortOrder, setSortOrder] = useState<FolderDialogValues["sortOrder"]>(
    initial?.sortOrder ?? "newest",
  );
  const [customIcon, setCustomIcon] = useState("");

  const handleSave = () => {
    if (!name.trim()) return;
    onSave({ name: name.trim(), color, icon, sortOrder, isSmart: false, smartFilter: null });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "New Folder" : "Edit Folder"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="flex items-center gap-3">
            <span className="text-2xl select-none">{icon}</span>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Folder name…"
              className="flex-1"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && !isSaving && name.trim() && handleSave()}
            />
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-foreground/70 mb-2">
              Color
            </p>
            <div className="flex flex-wrap gap-2">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    color === c ? "border-foreground scale-110" : "border-transparent"
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-foreground/70 mb-2">
              Icon
            </p>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {ICON_OPTIONS.map((ic) => (
                <button
                  key={ic}
                  onClick={() => {
                    setIcon(ic);
                    setCustomIcon("");
                  }}
                  className={`w-8 h-8 rounded text-lg flex items-center justify-center transition-colors ${
                    icon === ic ? "bg-primary/20 ring-1 ring-primary/40" : "hover:bg-accent"
                  }`}
                >
                  {ic}
                </button>
              ))}
            </div>
            <Input
              value={customIcon}
              onChange={(e) => {
                const val = e.target.value;
                setCustomIcon(val);
                if ([...val].length > 0) setIcon([...val][0]!);
              }}
              placeholder="Or type any emoji…"
              className="h-8 text-sm"
              maxLength={4}
            />
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-foreground/70 mb-2">
              Default Sort
            </p>
            <div className="flex gap-2 flex-wrap">
              {(
                [
                  { id: "newest", label: "Newest" },
                  { id: "oldest", label: "Oldest" },
                  { id: "name_asc", label: "A–Z" },
                  { id: "name_desc", label: "Z–A" },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => setSortOrder(id)}
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                    sortOrder === id
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "border-border text-foreground/60 hover:border-foreground/30"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button size="sm" onClick={handleSave} disabled={isSaving || !name.trim()}>
            {isSaving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
            {mode === "create" ? "Create" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
