import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertCircle, CheckCircle2, Loader2, Upload, X } from "lucide-react";
import { useImportSongs } from "@workspace/api-client-react";
import type { ImportSongError } from "@workspace/api-client-react";

export interface ImportSongsDialogHandle {
  trigger: () => void;
  /** Load files directly (e.g. from a drag-and-drop) without opening the OS file picker. */
  loadFiles: (files: FileList | File[]) => void;
}

interface Props {
  onSuccess: (count: number) => void;
}

interface SongPreview {
  filename: string;
  title: string;
  snippet: string;
}

interface FileEntry {
  filename: string;
  content: string;
}

type Phase = "preview" | "importing" | "done";

function quickPreviewFile(
  filename: string,
  content: string,
): { songs: SongPreview[]; error?: string } {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  try {
    if (ext === "json") {
      const data: unknown = JSON.parse(content);
      const arr = Array.isArray(data) ? data : [data];
      return {
        songs: arr.map((o) => {
          const obj = (o ?? {}) as Record<string, unknown>;
          return {
            filename,
            title: String(obj["songTitle"] ?? obj["title"] ?? "").trim() || "Untitled",
            snippet: String(obj["lyrics"] ?? "")
              .slice(0, 80)
              .replace(/\s+/g, " ")
              .trim(),
          };
        }),
      };
    }
    if (ext === "md") {
      const titleLine = content.split("\n").find((l) => l.startsWith("# "));
      const title = titleLine ? titleLine.slice(2).trim() : "Untitled";
      const lyricsMatch = /^## Lyrics\s*\n([\s\S]*?)(?=\n## |$)/m.exec(content);
      const snippet = lyricsMatch ? lyricsMatch[1].trim().slice(0, 80) : "";
      return { songs: [{ filename, title, snippet }] };
    }
    const lines = content.split("\n");
    const sepIdx = lines.findIndex((l) => l.startsWith("─"));
    const title = (sepIdx >= 0 ? lines.slice(0, sepIdx) : [lines[0] ?? ""]).join("\n").trim();
    const lyricsHeaderIdx = lines.findIndex((l) => l === "LYRICS:");
    const snippet =
      lyricsHeaderIdx >= 0
        ? lines
            .slice(lyricsHeaderIdx + 1)
            .join(" ")
            .trim()
            .slice(0, 80)
        : "";
    return { songs: [{ filename, title: title || "Untitled", snippet }] };
  } catch {
    return { songs: [], error: `Could not preview "${filename}"` };
  }
}

export const ImportSongsDialog = forwardRef<ImportSongsDialogHandle, Props>(
  function ImportSongsDialog({ onSuccess }, ref) {
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [open, setOpen] = useState(false);
    const [phase, setPhase] = useState<Phase>("preview");
    const [previews, setPreviews] = useState<SongPreview[]>([]);
    const [files, setFiles] = useState<FileEntry[]>([]);
    const [previewErrors, setPreviewErrors] = useState<string[]>([]);
    const [importResult, setImportResult] = useState<{
      imported: number;
      errors: ImportSongError[];
    } | null>(null);

    const processFiles = useCallback(async (fileList: FileList | File[]) => {
      const MAX_SIZE = 5 * 1024 * 1024;
      const fileEntries: FileEntry[] = [];
      const allPreviews: SongPreview[] = [];
      const errors: string[] = [];

      for (const file of Array.from(fileList)) {
        if (file.size > MAX_SIZE) {
          errors.push(`"${file.name}": file too large (max 5 MB)`);
          continue;
        }
        try {
          const content = await file.text();
          fileEntries.push({ filename: file.name, content });
          const result = quickPreviewFile(file.name, content);
          if (result.error) errors.push(result.error);
          allPreviews.push(...result.songs);
        } catch {
          errors.push(`"${file.name}": could not read file`);
        }
      }

      if (fileEntries.length === 0 && errors.length === 0) return;

      setFiles(fileEntries);
      setPreviews(allPreviews);
      setPreviewErrors(errors);
      setPhase("preview");
      setOpen(true);
    }, []);

    useImperativeHandle(ref, () => ({
      trigger: () => fileInputRef.current?.click(),
      loadFiles: processFiles,
    }));

    const handleFileChange = useCallback(
      async (e: React.ChangeEvent<HTMLInputElement>) => {
        const fileList = e.target.files;
        if (!fileList || fileList.length === 0) return;
        e.target.value = "";
        await processFiles(fileList);
      },
      [processFiles],
    );

    const importMutation = useImportSongs({
      mutation: {
        onSuccess: (data) => {
          setImportResult({ imported: data.imported.length, errors: data.errors });
          setPhase("done");
          if (data.imported.length > 0) {
            onSuccess(data.imported.length);
          }
        },
        onError: () => {
          setImportResult({
            imported: 0,
            errors: [{ filename: "batch", error: "Network error — please try again" }],
          });
          setPhase("done");
        },
      },
    });

    const handleConfirmImport = () => {
      setPhase("importing");
      importMutation.mutate({ data: { files } });
    };

    const handleClose = () => {
      if (phase === "importing") return;
      setOpen(false);
      setPhase("preview");
      setPreviews([]);
      setFiles([]);
      setPreviewErrors([]);
      setImportResult(null);
      importMutation.reset();
    };

    const totalSongs = previews.length;

    return (
      <>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".txt,.md,.json"
          className="hidden"
          onChange={handleFileChange}
          aria-hidden="true"
        />

        <Dialog
          open={open}
          onOpenChange={(v) => {
            if (!v) handleClose();
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Upload className="w-4 h-4" />
                Import Songs
              </DialogTitle>
            </DialogHeader>

            {phase === "preview" && (
              <>
                <div className="space-y-3 py-1">
                  <p className="text-sm text-muted-foreground">
                    {totalSongs === 0
                      ? "No songs found to import."
                      : `${totalSongs} song${totalSongs !== 1 ? "s" : ""} ready to import:`}
                  </p>

                  {totalSongs > 0 && (
                    <div className="max-h-64 overflow-y-auto border rounded-md divide-y">
                      {previews.map((song, i) => (
                        <div key={i} className="px-3 py-2">
                          <p className="text-sm font-medium truncate">{song.title}</p>
                          {song.snippet && (
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {song.snippet}…
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {previewErrors.length > 0 && (
                    <div className="space-y-1">
                      {previewErrors.map((err, i) => (
                        <p key={i} className="text-xs text-destructive flex items-center gap-1.5">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          {err}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                <DialogFooter>
                  <Button variant="outline" size="sm" onClick={handleClose}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={handleConfirmImport} disabled={totalSongs === 0}>
                    <Upload className="w-3.5 h-3.5 mr-1.5" />
                    Import
                    {totalSongs > 0 ? ` ${totalSongs} song${totalSongs !== 1 ? "s" : ""}` : ""}
                  </Button>
                </DialogFooter>
              </>
            )}

            {phase === "importing" && (
              <div className="flex flex-col items-center py-8 gap-3">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">
                  Importing {totalSongs} song{totalSongs !== 1 ? "s" : ""}…
                </p>
              </div>
            )}

            {phase === "done" && importResult && (
              <>
                <div className="space-y-3 py-1">
                  {importResult.imported > 0 && (
                    <p className="flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {importResult.imported} song{importResult.imported !== 1 ? "s" : ""} imported
                      successfully.
                    </p>
                  )}

                  {importResult.errors.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-sm font-medium text-destructive">
                        {importResult.errors.length} file
                        {importResult.errors.length !== 1 ? "s" : ""} had errors:
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-1">
                        {importResult.errors.map((e, i) => (
                          <p key={i} className="text-xs text-muted-foreground flex gap-1.5">
                            <X className="w-3 h-3 shrink-0 text-destructive mt-px" />
                            <span>
                              <span className="font-medium">{e.filename}:</span> {e.error}
                            </span>
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  {importResult.imported === 0 && importResult.errors.length === 0 && (
                    <p className="text-sm text-muted-foreground">No songs were imported.</p>
                  )}
                </div>

                <DialogFooter>
                  <Button size="sm" onClick={handleClose}>
                    Done
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      </>
    );
  },
);
