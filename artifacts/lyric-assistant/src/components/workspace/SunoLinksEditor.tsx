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

export function SunoLinksEditor({
  urls,
  onChange,
}: {
  urls: string[];
  onChange: (urls: string[]) => void;
}) {
  const handleAdd = () => onChange([...urls, ""]);
  const handleRemove = (i: number) => onChange(urls.filter((_, idx) => idx !== i));
  const handleChange = (i: number, val: string) =>
    onChange(urls.map((u, idx) => (idx === i ? val : u)));

  return (
    <div className="space-y-1.5">
      <label className="text-xs font-mono uppercase tracking-wider text-foreground">
        Suno {urls.length === 1 ? "Link" : "Links"}
      </label>
      <div className="space-y-2">
        {urls.map((url, i) => {
          const trimmed = url.trim();
          const hasError = trimmed.length > 0 && !isValidHttpUrl(trimmed);
          return (
            <div key={i} className="space-y-0.5">
              <div className="flex items-center gap-1.5">
                <Input
                  type="url"
                  value={url}
                  onChange={(e) => handleChange(i, e.target.value)}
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
                  onClick={() => handleRemove(i)}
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
        {urls.length < 20 && (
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
