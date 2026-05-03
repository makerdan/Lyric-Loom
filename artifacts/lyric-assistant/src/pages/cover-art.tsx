import { useEffect, useMemo, useRef, useState } from "react";
import {
  ImageIcon,
  Sparkles,
  Upload,
  Loader2,
  Trash2,
  Download,
  Wand2,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  listModels,
  listAssets,
  generateCover,
  uploadCover,
  deleteAsset,
  lyricToPrompt,
  type CoverArtModel,
  type CoverArtAsset,
} from "@/lib/cover-art-api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const ASPECT_RATIOS = [
  { id: "1:1", label: "Square (1:1)" },
  { id: "4:5", label: "Portrait (4:5)" },
  { id: "16:9", label: "Wide (16:9)" },
  { id: "9:16", label: "Story (9:16)" },
  { id: "3:2", label: "Landscape (3:2)" },
  { id: "2:3", label: "Portrait (2:3)" },
] as const;

const ACCEPT = "image/png,image/jpeg,image/webp";

export function CoverArtPage() {
  return (
    <div className="flex flex-col h-full overflow-y-auto bg-background">
      <div className="max-w-6xl mx-auto w-full p-6 sm:p-8 space-y-6">
        <header className="flex items-center gap-3">
          <ImageIcon className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Cover Art Studio</h1>
            <p className="text-sm text-muted-foreground">
              Upload, generate, and manage cover art for your songs.
            </p>
          </div>
        </header>

        <Tabs defaultValue="generate" className="w-full">
          <TabsList className="grid w-full max-w-md grid-cols-3">
            <TabsTrigger value="generate">Generate</TabsTrigger>
            <TabsTrigger value="edit">Edit</TabsTrigger>
            <TabsTrigger value="library">My Library</TabsTrigger>
          </TabsList>

          <TabsContent value="generate" className="mt-6">
            <GenerateTab />
          </TabsContent>
          <TabsContent value="edit" className="mt-6">
            <EditTab />
          </TabsContent>
          <TabsContent value="library" className="mt-6">
            <LibraryTab />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Generate                                                             */
/* ------------------------------------------------------------------ */

function GenerateTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [prompt, setPrompt] = useState("");
  const [modelId, setModelId] = useState<string>("flux-schnell");
  const [aspect, setAspect] = useState<string>("1:1");
  const [lyrics, setLyrics] = useState("");
  const [songTitle, setSongTitle] = useState("");
  const [keywords, setKeywords] = useState("");

  const { data: modelsData } = useQuery({
    queryKey: ["cover-art-models"],
    queryFn: listModels,
    staleTime: 5 * 60_000,
  });

  const allowedModels = useMemo(
    () => modelsData?.models.filter((m) => m.capabilities.includes("generate")) ?? [],
    [modelsData],
  );

  const generateMutation = useMutation({
    mutationFn: () => generateCover({ modelId, prompt: prompt.trim(), aspectRatio: aspect }),
    onSuccess: (asset) => {
      toast({ title: "Cover art generated", description: `Saved to your library.` });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
      // Soft-refresh nothing else; library tab will pick it up.
      void asset;
    },
    onError: (err: Error) => {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadCover(file),
    onSuccess: () => {
      toast({ title: "Upload complete" });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
    },
    onError: (err: Error) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const lyricsMutation = useMutation({
    mutationFn: () =>
      lyricToPrompt({
        songTitle: songTitle.trim() || undefined,
        styleKeywords: keywords.trim() || undefined,
        lyrics: lyrics.trim(),
      }),
    onSuccess: ({ prompt: p }) => setPrompt(p),
    onError: (err: Error) => {
      toast({ title: "Lyric → Prompt failed", description: err.message, variant: "destructive" });
    },
  });

  const selectedModel = allowedModels.find((m) => m.id === modelId);
  const modelLocked = selectedModel && !selectedModel.allowed;

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-4">
        <section className="rounded-lg border border-border bg-card/50 p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Prompt
          </h2>
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Moody album cover for a lo-fi hip-hop track, neon-lit alley, rainy night, cinematic…"
            className="min-h-[140px] text-sm font-mono"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Model</label>
              <Select value={modelId} onValueChange={setModelId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {allowedModels.map((m) => (
                    <SelectItem key={m.id} value={m.id} disabled={!m.allowed}>
                      <div className="flex flex-col">
                        <span>
                          {m.displayName}
                          {!m.allowed && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              · {m.minPlanTier}+
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] text-muted-foreground">{m.description}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Aspect ratio</label>
              <Select value={aspect} onValueChange={setAspect}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASPECT_RATIOS.map((r) => {
                    const supported =
                      !selectedModel || selectedModel.nativeAspectRatios.includes(r.id);
                    return (
                      <SelectItem key={r.id} value={r.id}>
                        {r.label}
                        {!supported && (
                          <span className="ml-2 text-xs text-muted-foreground">(approx)</span>
                        )}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              onClick={() => generateMutation.mutate()}
              disabled={
                generateMutation.isPending ||
                prompt.trim().length < 3 ||
                Boolean(modelLocked)
              }
            >
              {generateMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 mr-2" />
              )}
              Generate cover art
            </Button>
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadMutation.isPending}
            >
              {uploadMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Upload className="h-4 w-4 mr-2" />
              )}
              Upload an image
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadMutation.mutate(file);
                e.target.value = "";
              }}
            />
          </div>
          {modelLocked && (
            <p className="text-xs text-amber-500">
              {selectedModel?.displayName} requires the {selectedModel?.minPlanTier} plan.
            </p>
          )}
        </section>
      </div>

      <aside className="space-y-4">
        <section className="rounded-lg border border-border bg-card/50 p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-primary" /> Lyric → Prompt
          </h2>
          <p className="text-xs text-muted-foreground">
            Paste the song info below and we'll draft a visual prompt you can refine.
          </p>
          <Input
            placeholder="Song title (optional)"
            value={songTitle}
            onChange={(e) => setSongTitle(e.target.value)}
          />
          <Input
            placeholder="Style keywords (optional)"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
          />
          <Textarea
            placeholder="Paste lyrics or a key verse…"
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            className="min-h-[120px] text-xs font-mono"
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => lyricsMutation.mutate()}
            disabled={lyrics.trim().length < 10 || lyricsMutation.isPending}
            className="w-full"
          >
            {lyricsMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5 mr-2" />
            )}
            Build prompt from lyrics
          </Button>
        </section>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Edit (placeholder shell)                                             */
/* ------------------------------------------------------------------ */

function EditTab() {
  return (
    <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
      <p className="font-medium">Edit mode is in development.</p>
      <p className="mt-1">
        Coming soon: crop, rotate, filters, AI background swap, upscale, and style transfer.
      </p>
      <p className="mt-3">
        For now, generate or upload covers and attach them to a branch from the song's context
        menu.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Library                                                              */
/* ------------------------------------------------------------------ */

function LibraryTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["cover-art-assets"],
    queryFn: () => listAssets(),
    staleTime: 30_000,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteAsset(id),
    onSuccess: () => {
      toast({ title: "Cover art deleted" });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
    },
    onError: (err: Error) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading…
      </div>
    );
  }

  const items = data?.items ?? [];
  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
        Your cover art library is empty. Generate or upload your first cover from the Generate tab.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {items.map((a) => (
        <AssetCard
          key={a.id}
          asset={a}
          onDelete={() => deleteMutation.mutate(a.id)}
          deleting={deleteMutation.isPending && deleteMutation.variables === a.id}
        />
      ))}
    </div>
  );
}

function AssetCard({
  asset,
  onDelete,
  deleting,
}: {
  asset: CoverArtAsset;
  onDelete: () => void;
  deleting: boolean;
}) {
  const [imgError, setImgError] = useState(false);
  return (
    <div className="group rounded-lg border border-border bg-card/50 overflow-hidden">
      <div className="aspect-square w-full bg-muted relative">
        {imgError ? (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
            Image unavailable
          </div>
        ) : (
          <img
            src={asset.thumbUrl}
            alt={asset.prompt ?? "Cover art"}
            loading="lazy"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
      </div>
      <div className="p-2 space-y-1.5">
        <p className="text-[11px] text-muted-foreground line-clamp-2 min-h-[28px]">
          {asset.prompt ?? (asset.sourceType === "upload" ? "Uploaded image" : "Cover art")}
        </p>
        <div className="flex items-center justify-between text-[10px] text-muted-foreground">
          <span>{asset.modelId ?? asset.sourceType}</span>
          <div className="flex items-center gap-1">
            <a
              href={asset.url}
              download
              className="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
              title="Download"
            >
              <Download className="h-3 w-3" />
            </a>
            <button
              onClick={onDelete}
              disabled={deleting}
              className="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
              title="Delete"
            >
              {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* Re-export to keep nav happy */
export default CoverArtPage;

// Suppress unused-import warning for `Check` (kept for future Edit-tab work).
void Check;
