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
import { Loader2, Filter } from "lucide-react";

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

export interface SmartFolderValues {
  name: string;
  color: string;
  icon: string;
  smartFilter: {
    keyword?: string;
    dateRange?: "all" | "today" | "week" | "month" | "year";
    hasLyrics?: boolean;
    hasKeywords?: boolean;
    hasStyle?: boolean;
    hasNotes?: boolean;
  };
}

export function SmartFolderDialog({
  open,
  onOpenChange,
  onSave,
  isSaving,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (values: SmartFolderValues) => void;
  isSaving: boolean;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#6366f1");
  const [keyword, setKeyword] = useState("");
  const [dateRange, setDateRange] = useState<SmartFolderValues["smartFilter"]["dateRange"]>("all");
  const [hasLyrics, setHasLyrics] = useState(false);
  const [hasKeywords, setHasKeywords] = useState(false);
  const [hasStyle, setHasStyle] = useState(false);
  const [hasNotes, setHasNotes] = useState(false);

  const handleSave = () => {
    if (!name.trim()) return;
    const sf: SmartFolderValues["smartFilter"] = {};
    if (keyword.trim()) sf.keyword = keyword.trim();
    if (dateRange && dateRange !== "all") sf.dateRange = dateRange;
    if (hasLyrics) sf.hasLyrics = true;
    if (hasKeywords) sf.hasKeywords = true;
    if (hasStyle) sf.hasStyle = true;
    if (hasNotes) sf.hasNotes = true;
    onSave({ name: name.trim(), color, icon: "🔍", smartFilter: sf });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-primary" />
            New Smart Folder
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Smart folder name…"
            autoFocus
          />

          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-foreground/70 mb-2">
              Color
            </p>
            <div className="flex flex-wrap gap-2">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${color === c ? "border-foreground scale-110" : "border-transparent"}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-foreground/70 mb-1">
              Keyword filter
            </p>
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="e.g. lo-fi, chorus, draft…"
              className="h-8 text-sm"
            />
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-foreground/70 mb-2">
              Date range
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "today", "week", "month", "year"] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setDateRange(r)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    dateRange === r
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "border-border text-foreground/60"
                  }`}
                >
                  {r === "all"
                    ? "All time"
                    : r === "today"
                      ? "Today"
                      : r === "week"
                        ? "This week"
                        : r === "month"
                          ? "This month"
                          : "This year"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-foreground/70 mb-2">
              Has content
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "hasLyrics", label: "Lyrics", val: hasLyrics, set: setHasLyrics },
                { id: "hasKeywords", label: "Keywords", val: hasKeywords, set: setHasKeywords },
                { id: "hasStyle", label: "Style", val: hasStyle, set: setHasStyle },
                { id: "hasNotes", label: "Notes", val: hasNotes, set: setHasNotes },
              ].map(({ id, label, val, set }) => (
                <button
                  key={id}
                  onClick={() => set(!val)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    val
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "border-border text-foreground/60"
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
            Create Smart Folder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
