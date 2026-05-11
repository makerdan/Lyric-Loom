import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download, RotateCcw, Check, Loader2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ExportPart {
  id: string;
  label: string;
  description: string;
}

type PartStatus = "idle" | "downloading" | "done" | "error";

interface ExportDownloadListProps {
  manifestUrl: string;
  partUrl: (partId: string) => string;
  filenamePrefix: string;
  emptyMessage?: string;
}

async function triggerDownload(url: string, filename: string): Promise<void> {
  const res = await fetch(url, { method: "GET", credentials: "include" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(objectUrl);
}

export function ExportDownloadList({
  manifestUrl,
  partUrl,
  filenamePrefix,
  emptyMessage = "No data to export yet.",
}: ExportDownloadListProps) {
  const [parts, setParts] = useState<ExportPart[] | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, PartStatus>>({});

  const setStatus = (id: string, status: PartStatus) =>
    setStatuses((prev) => ({ ...prev, [id]: status }));

  async function loadManifest() {
    setManifestLoading(true);
    setManifestError(null);
    try {
      const res = await fetch(manifestUrl, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { parts: ExportPart[] };
      setParts(data.parts);
      const initial: Record<string, PartStatus> = {};
      for (const p of data.parts) initial[p.id] = "idle";
      setStatuses(initial);
    } catch (err) {
      setManifestError(err instanceof Error ? err.message : "Failed to load manifest.");
    } finally {
      setManifestLoading(false);
    }
  }

  async function downloadPart(part: ExportPart) {
    setStatus(part.id, "downloading");
    try {
      const filename = `${filenamePrefix}-${part.id}.zip`;
      await triggerDownload(partUrl(part.id), filename);
      setStatus(part.id, "done");
    } catch {
      setStatus(part.id, "error");
    }
  }

  async function downloadAll(allParts: ExportPart[]) {
    for (const part of allParts) {
      if (statuses[part.id] === "downloading") continue;
      await downloadPart(part);
    }
  }

  if (!parts) {
    return (
      <div className="flex flex-col gap-3">
        {manifestError && (
          <p className="text-sm text-destructive flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {manifestError}
          </p>
        )}
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={loadManifest}
            disabled={manifestLoading}
            className="gap-2"
          >
            {manifestLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {manifestLoading ? "Preparing…" : "Prepare Download"}
          </Button>
        </div>
      </div>
    );
  }

  if (parts.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  }

  const allDone = parts.every((p) => statuses[p.id] === "done");
  const anyDownloading = parts.some((p) => statuses[p.id] === "downloading");

  return (
    <div className="flex flex-col gap-3">
      <ul className="space-y-2">
        {parts.map((part) => {
          const status = statuses[part.id] ?? "idle";
          return (
            <li
              key={part.id}
              className="flex items-start justify-between gap-3 rounded-md border border-border bg-background/60 px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium truncate">{part.label}</span>
                  {status === "done" && (
                    <Badge
                      variant="secondary"
                      className="text-xs gap-1 bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/20"
                    >
                      <Check className="w-3 h-3" />
                      Downloaded
                    </Badge>
                  )}
                  {status === "error" && (
                    <Badge variant="destructive" className="text-xs gap-1">
                      <AlertCircle className="w-3 h-3" />
                      Failed
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                  {part.description}
                </p>
              </div>
              <Button
                variant={status === "error" ? "destructive" : "outline"}
                size="sm"
                className={cn(
                  "shrink-0 gap-1.5 h-8 text-xs",
                  status === "done" && "text-green-600 dark:text-green-400 border-green-500/30",
                )}
                onClick={() => downloadPart(part)}
                disabled={status === "downloading"}
              >
                {status === "downloading" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : status === "done" ? (
                  <RotateCcw className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {status === "downloading"
                  ? "Downloading…"
                  : status === "done"
                    ? "Re-download"
                    : status === "error"
                      ? "Retry"
                      : "Download"}
              </Button>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center gap-2 pt-1">
        <Button
          variant="default"
          size="sm"
          className="gap-2"
          onClick={() => downloadAll(parts)}
          disabled={anyDownloading || allDone}
        >
          {anyDownloading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : allDone ? (
            <Check className="w-4 h-4" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          {anyDownloading ? "Downloading…" : allDone ? "All Downloaded" : "Download All"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-xs text-muted-foreground"
          onClick={() => {
            setParts(null);
            setStatuses({});
            setManifestError(null);
          }}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}
