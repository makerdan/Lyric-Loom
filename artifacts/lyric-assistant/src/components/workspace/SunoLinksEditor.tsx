import { useEffect, useRef, useState } from "react";
import { X, Plus, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

type UrlEntry = { id: string; url: string };

export function SunoLinksEditor({
  urls,
  onChange,
}: {
  urls: string[];
  onChange: (urls: string[]) => void;
}) {
  const [entries, setEntries] = useState<UrlEntry[]>(() =>
    urls.map((url) => ({ id: newId(), url })),
  );

  // When the parent resets `urls` externally (e.g. form clear after save),
  // re-derive entries with fresh stable IDs. We skip this sync when the change
  // originated from inside this component to avoid ID churn on every keystroke.
  const isInternalChange = useRef(false);
  useEffect(() => {
    if (isInternalChange.current) {
      isInternalChange.current = false;
      return;
    }
    setEntries(urls.map((url) => ({ id: newId(), url })));
  }, [urls]);

  const commit = (next: UrlEntry[]) => {
    isInternalChange.current = true;
    setEntries(next);
    onChange(next.map((e) => e.url));
  };

  const handleAdd = () => commit([...entries, { id: newId(), url: "" }]);
  const handleRemove = (id: string) => commit(entries.filter((e) => e.id !== id));
  const handleChange = (id: string, val: string) =>
    commit(entries.map((e) => (e.id === id ? { ...e, url: val } : e)));

  // Drag-to-reorder state. dragIndexRef is set only when the drag starts via
  // the handle, so accidental drags from the input or button don't reorder.
  const dragIndexRef = useRef<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const handleDragStart = (e: React.DragEvent, index: number) => {
    dragIndexRef.current = index;
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    if (dragIndexRef.current === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverIndex(index);
  };

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    const fromIndex = dragIndexRef.current;
    if (fromIndex === null || fromIndex === dropIndex) {
      dragIndexRef.current = null;
      setDragOverIndex(null);
      return;
    }
    const next = [...entries];
    const [moved] = next.splice(fromIndex, 1);
    // When dragging downward, the target index is 1 ahead of where the item
    // visually sits after removal, so we adjust to land in the expected slot.
    const insertAt = fromIndex < dropIndex ? dropIndex - 1 : dropIndex;
    next.splice(insertAt, 0, moved);
    dragIndexRef.current = null;
    setDragOverIndex(null);
    commit(next);
  };

  const handleDragEnd = () => {
    dragIndexRef.current = null;
    setDragOverIndex(null);
  };

  return (
    <div className="space-y-1.5">
      <label className="text-xs font-mono uppercase tracking-wider text-foreground">
        Suno {entries.length === 1 ? "Link" : "Links"}
      </label>
      <div className="space-y-2">
        {entries.map((entry, i) => {
          const trimmed = entry.url.trim();
          const hasError = trimmed.length > 0 && !isValidHttpUrl(trimmed);
          const isDragOver = dragOverIndex === i && dragIndexRef.current !== i;
          return (
            <div
              key={entry.id}
              className="space-y-0.5"
              onDragOver={(e) => handleDragOver(e, i)}
              onDrop={(e) => handleDrop(e, i)}
            >
              <div
                className={`flex items-center gap-1.5 rounded-md transition-colors ${
                  isDragOver ? "ring-1 ring-primary/50 bg-primary/5" : ""
                }`}
              >
                {/* Drag handle — draggable is scoped here so the input stays unaffected */}
                <span
                  draggable
                  onDragStart={(e) => handleDragStart(e, i)}
                  onDragEnd={handleDragEnd}
                  className="cursor-grab active:cursor-grabbing text-foreground/30 hover:text-foreground/60 shrink-0 px-0.5 touch-none select-none"
                  aria-label={`Drag to reorder Suno Link ${i + 1}`}
                  title="Drag to reorder"
                >
                  <GripVertical className="h-4 w-4" />
                </span>
                <Input
                  type="url"
                  value={entry.url}
                  onChange={(e) => handleChange(entry.id, e.target.value)}
                  placeholder="https://suno.com/song/…"
                  aria-label={`Suno Link ${i + 1}`}
                  aria-invalid={hasError || undefined}
                  className="font-mono text-sm bg-transparent border border-white/30 rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-white/50 flex-1"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-foreground/50 hover:text-destructive shrink-0"
                  onClick={() => handleRemove(entry.id)}
                  aria-label={`Remove Suno Link ${i + 1}`}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
              {hasError && (
                <p className="text-xs text-destructive pl-6">
                  Enter a valid http(s) URL or remove this row.
                </p>
              )}
            </div>
          );
        })}
        {entries.length < 20 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-primary/70 hover:text-primary px-1"
            onClick={handleAdd}
          >
            <Plus className="h-3 w-3 mr-1" />
            Add Suno Link
          </Button>
        )}
      </div>
    </div>
  );
}
