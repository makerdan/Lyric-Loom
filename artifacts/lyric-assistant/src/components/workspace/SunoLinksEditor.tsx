import { useEffect, useRef, useState } from "react";
import { X, Plus } from "lucide-react";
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

  return (
    <div className="space-y-1.5">
      <label className="text-xs font-mono uppercase tracking-wider text-foreground">
        Suno {entries.length === 1 ? "Link" : "Links"}
      </label>
      <div className="space-y-2">
        {entries.map((entry, i) => {
          const trimmed = entry.url.trim();
          const hasError = trimmed.length > 0 && !isValidHttpUrl(trimmed);
          return (
            <div key={entry.id} className="space-y-0.5">
              <div className="flex items-center gap-1.5">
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
                <p className="text-xs text-destructive">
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
