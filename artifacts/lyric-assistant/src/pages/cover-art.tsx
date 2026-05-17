import JSZip from "jszip";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ImageIcon,
  Sparkles,
  Upload,
  Loader2,
  Trash2,
  Download,
  Wand2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Layers,
  CheckCheck,
  ArrowLeft,
  FlipHorizontal,
  ChevronDown,
  ChevronsUpDown,
  Check,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  FolderPlus,
  FolderOpen,
  BookOpen,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useToast } from "@/hooks/use-toast";
import {
  listModels,
  listAssets,
  generateCover,
  uploadCover,
  deleteAsset,
  lyricToPrompt,
  editCover,
  saveClientEdit,
  overwriteClientEdit,
  listFolders,
  createFolder,
  deleteFolder,
  assignFolder,
  type CoverArtAsset,
  type CoverArtFolder,
  type AiEditOperation,
} from "@/lib/cover-art-api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListSongs, useGetSong, getGetSongQueryKey } from "@workspace/api-client-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";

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
  const [activeTab, setActiveTab] = useState("generate");
  const [editInitialAsset, setEditInitialAsset] = useState<CoverArtAsset | null>(null);
  // Lifted so Library card selection drives the floating preview in Edit
  const [libraryPreviewAsset, setLibraryPreviewAsset] = useState<CoverArtAsset | null>(null);

  function openInEditor(asset: CoverArtAsset) {
    setEditInitialAsset(asset);
    setActiveTab("edit");
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-background">
      <div className="max-w-6xl mx-auto w-full p-6 sm:p-8 pb-[50vh] sm:pb-[50vh] space-y-6">
        <header className="flex items-center gap-3">
          <ImageIcon className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              <span>Cover Art</span>{" "}
              <span className="text-muted-foreground font-medium">Studio</span>
            </h1>
            <p className="text-sm text-muted-foreground">
              Upload, generate, and manage cover art for your songs.
            </p>
          </div>
        </header>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full max-w-md grid-cols-3">
            <TabsTrigger value="generate">Generate</TabsTrigger>
            <TabsTrigger value="edit">Edit</TabsTrigger>
            <TabsTrigger value="library">My Library</TabsTrigger>
          </TabsList>

          <TabsContent value="generate" className="mt-6">
            <GenerateTab />
          </TabsContent>
          <TabsContent value="edit" className="mt-6">
            <EditTab
              initialAsset={editInitialAsset}
              onInitialAssetConsumed={() => setEditInitialAsset(null)}
              libraryPreviewAsset={libraryPreviewAsset}
            />
          </TabsContent>
          <TabsContent value="library" className="mt-6">
            <LibraryTab onEditAsset={openInEditor} onSelectForPreview={setLibraryPreviewAsset} />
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
  const [prompt, setPrompt] = useState("");
  const [modelId, setModelId] = useState<string>("flux-schnell");
  const [aspect, setAspect] = useState<string>("1:1");
  const [lyrics, setLyrics] = useState("");
  const [songTitle, setSongTitle] = useState("");
  const [keywords, setKeywords] = useState("");
  const [selectedSongId, setSelectedSongId] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const { data: songsData, isLoading: songsLoading } = useListSongs({ limit: 200, view: "active" });
  const songs = useMemo(() => songsData?.items ?? [], [songsData]);

  const { data: selectedSong, isFetching: songDetailFetching } = useGetSong(selectedSongId ?? 0, {
    query: {
      queryKey: getGetSongQueryKey(selectedSongId ?? 0),
      enabled: !!selectedSongId,
    },
  });

  useEffect(() => {
    if (!selectedSong) return;
    setSongTitle(selectedSong.songTitle ?? "");
    setKeywords(
      selectedSong.keywordStyles?.trim()
        ? selectedSong.keywordStyles
        : (selectedSong.styleDescription ?? ""),
    );
    setLyrics(selectedSong.lyrics ?? "");
  }, [selectedSong]);

  const { data: modelsData } = useQuery({
    queryKey: ["cover-art-models"],
    queryFn: listModels,
    staleTime: 5 * 60_000,
  });

  const allowedModels = useMemo(
    () => modelsData?.models.filter((m) => m.capabilities.includes("generate")) ?? [],
    [modelsData],
  );

  const selectedModel = allowedModels.find((m) => m.id === modelId);

  const displayRatios = useMemo(() => {
    if (!selectedModel) return ASPECT_RATIOS;
    return ASPECT_RATIOS.filter((r) => selectedModel.nativeAspectRatios.includes(r.id));
  }, [selectedModel]);

  useEffect(() => {
    if (selectedModel && displayRatios.length > 0) {
      const ids: string[] = displayRatios.map((r) => r.id);
      if (!ids.includes(aspect)) {
        setAspect(ids[0]!);
      }
    }
  }, [modelId, selectedModel, displayRatios, aspect]);

  const generateMutation = useMutation({
    mutationFn: () => generateCover({ modelId, prompt: prompt.trim(), aspectRatio: aspect }),
    onSuccess: (asset) => {
      toast({ title: "Cover art generated", description: `Saved to your library.` });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
      void asset;
    },
    onError: (err: Error) => {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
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
              <label className="text-xs font-medium text-foreground">Model:</label>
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
              <label className="text-xs font-medium text-foreground">Aspect ratio:</label>
              <Select value={aspect} onValueChange={setAspect}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {displayRatios.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              onClick={() => generateMutation.mutate()}
              disabled={
                generateMutation.isPending || prompt.trim().length < 3 || Boolean(modelLocked)
              }
            >
              {generateMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 mr-2" />
              )}
              Generate cover art
            </Button>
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

          <div className="space-y-1">
            <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5" /> Load from Song Library
            </label>
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={pickerOpen}
                  disabled={songsLoading && songs.length === 0}
                  className="w-full justify-between text-sm font-normal"
                >
                  <span className="truncate">
                    {songsLoading && songs.length === 0
                      ? "Loading library…"
                      : selectedSongId
                        ? songs.find((s) => s.id === selectedSongId)?.songTitle?.split("\n")[0] ||
                          "Untitled song"
                        : "None — fill in manually"}
                  </span>
                  {songDetailFetching && !!selectedSongId ? (
                    <Loader2 className="ml-2 h-4 w-4 shrink-0 animate-spin opacity-70" />
                  ) : (
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search songs…" />
                  <CommandList>
                    {songsLoading ? (
                      <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
                      </div>
                    ) : (
                      <>
                        <CommandEmpty>No songs found.</CommandEmpty>
                        <CommandGroup>
                          <CommandItem
                            value="__none__"
                            onSelect={() => {
                              setSelectedSongId(null);
                              setPickerOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                selectedSongId === null ? "opacity-100" : "opacity-0",
                              )}
                            />
                            None — fill in manually
                          </CommandItem>
                          {songs.map((song) => {
                            const title = song.songTitle?.split("\n")[0] || "Untitled song";
                            return (
                              <CommandItem
                                key={song.id}
                                value={title}
                                onSelect={() => {
                                  setSelectedSongId(song.id);
                                  setPickerOpen(false);
                                }}
                              >
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4",
                                    selectedSongId === song.id ? "opacity-100" : "opacity-0",
                                  )}
                                />
                                {title}
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      </>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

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
/* Edit tab — canvas-based basic edits + server-side AI edits          */
/* ------------------------------------------------------------------ */

type Rotation = 0 | 90 | 180 | 270;
type FilterPreset =
  | "none"
  | "grayscale"
  | "sepia"
  | "warm"
  | "cool"
  | "vivid"
  | "dramatic"
  | "fade"
  | "matte"
  | "chrome"
  | "noir"
  | "haze";

const FILTER_PRESETS: { id: FilterPreset; label: string; css: string }[] = [
  { id: "none", label: "Normal", css: "" },
  { id: "grayscale", label: "B&W", css: "grayscale(100%)" },
  { id: "sepia", label: "Sepia", css: "sepia(80%)" },
  { id: "warm", label: "Warm", css: "sepia(25%) saturate(160%) hue-rotate(-10deg)" },
  { id: "cool", label: "Cool", css: "hue-rotate(200deg) saturate(80%) brightness(105%)" },
  { id: "vivid", label: "Vivid", css: "saturate(200%) contrast(108%)" },
  { id: "dramatic", label: "Dramatic", css: "contrast(145%) brightness(88%) saturate(75%)" },
  { id: "fade", label: "Fade", css: "brightness(115%) saturate(70%) contrast(90%)" },
  {
    id: "matte",
    label: "Matte",
    css: "contrast(85%) brightness(108%) saturate(80%) sepia(10%)",
  },
  {
    id: "chrome",
    label: "Chrome",
    css: "contrast(120%) brightness(95%) saturate(130%) hue-rotate(-5deg)",
  },
  { id: "noir", label: "Noir", css: "grayscale(100%) contrast(130%) brightness(85%)" },
  {
    id: "haze",
    label: "Haze",
    css: "brightness(110%) saturate(60%) contrast(88%) sepia(15%)",
  },
];

const AI_OPERATIONS: {
  id: AiEditOperation;
  label: string;
  description: string;
  needsPrompt: boolean;
}[] = [
  {
    id: "bg-swap",
    label: "Background Swap",
    description: "Replace the background with an AI-generated scene.",
    needsPrompt: true,
  },
  {
    id: "upscale",
    label: "Upscale & Enhance",
    description: "Make the image sharper and higher resolution.",
    needsPrompt: false,
  },
  {
    id: "style-transfer",
    label: "Style Transfer",
    description: "Repaint in a new artistic style.",
    needsPrompt: true,
  },
];

function buildFilterCss(
  brightness: number,
  contrast: number,
  saturation: number,
  preset: FilterPreset,
  hue: number,
  blur: number,
  opacity: number,
  sharpness: number,
): string {
  const parts: string[] = [];
  if (brightness !== 100) parts.push(`brightness(${brightness}%)`);
  if (contrast !== 100) parts.push(`contrast(${contrast}%)`);
  if (saturation !== 100) parts.push(`saturate(${saturation}%)`);
  if (hue !== 0) parts.push(`hue-rotate(${hue}deg)`);
  if (blur > 0) parts.push(`blur(${blur}px)`);
  if (opacity !== 100) parts.push(`opacity(${opacity / 100})`);
  if (sharpness > 0) {
    const cBoost = sharpness * 0.3;
    const sBoost = sharpness * 0.1;
    parts.push(`contrast(${100 + cBoost}%) saturate(${100 + sBoost}%)`);
  }
  const presetCss = FILTER_PRESETS.find((f) => f.id === preset)?.css ?? "";
  if (presetCss) parts.push(presetCss);
  return parts.join(" ");
}

async function exportCanvasBlob(
  imageUrl: string,
  rotate: Rotation,
  brightness: number,
  contrast: number,
  saturation: number,
  preset: FilterPreset,
  cropRect: { x: number; y: number; w: number; h: number },
  hue: number,
  blur: number,
  opacity: number,
  sharpness: number,
  vignetteOpacity: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const srcX = (img.naturalWidth * cropRect.x) / 100;
      const srcY = (img.naturalHeight * cropRect.y) / 100;
      const srcW = (img.naturalWidth * cropRect.w) / 100;
      const srcH = (img.naturalHeight * cropRect.h) / 100;

      const swapped = rotate === 90 || rotate === 270;
      const canvasW = swapped ? srcH : srcW;
      const canvasH = swapped ? srcW : srcH;

      const canvas = document.createElement("canvas");
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext("2d")!;

      const filterCss = buildFilterCss(
        brightness,
        contrast,
        saturation,
        preset,
        hue,
        blur,
        opacity,
        sharpness,
      );
      if (filterCss) ctx.filter = filterCss;

      ctx.save();
      ctx.translate(canvasW / 2, canvasH / 2);
      ctx.rotate((rotate * Math.PI) / 180);
      ctx.drawImage(img, srcX, srcY, srcW, srcH, -srcW / 2, -srcH / 2, srcW, srcH);
      ctx.restore();

      if (vignetteOpacity > 0) {
        ctx.filter = "none";
        const gradient = ctx.createRadialGradient(
          canvasW / 2,
          canvasH / 2,
          Math.min(canvasW, canvasH) * 0.2,
          canvasW / 2,
          canvasH / 2,
          Math.max(canvasW, canvasH) * 0.7,
        );
        gradient.addColorStop(0, "rgba(0,0,0,0)");
        gradient.addColorStop(1, `rgba(0,0,0,${vignetteOpacity / 100})`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvasW, canvasH);
      }

      canvas.toBlob(
        (blob) => {
          if (!blob) return reject(new Error("Canvas export failed"));
          resolve({ blob, width: canvasW, height: canvasH });
        },
        "image/png",
        1.0,
      );
    };
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = imageUrl;
  });
}

type CropRect = { x: number; y: number; w: number; h: number };
type CropDragMode = "create" | "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const CROP_MIN = 5;

function clampNum(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

export function CropOverlay({
  cropRect,
  setCropRect,
  onConfirm,
  onCancel,
}: {
  cropRect: CropRect;
  setCropRect: (r: CropRect) => void;
  onConfirm?: () => void;
  onCancel?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{
    mode: CropDragMode;
    startX: number;
    startY: number;
    startRect: CropRect;
  } | null>(null);

  function toPercent(clientX: number, clientY: number) {
    const r = containerRef.current?.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) return { x: 0, y: 0 };
    return {
      x: clampNum(((clientX - r.left) / r.width) * 100, 0, 100),
      y: clampNum(((clientY - r.top) / r.height) * 100, 0, 100),
    };
  }

  useEffect(() => {
    if (!drag) return;
    const current = drag;

    function applyDrag(clientX: number, clientY: number) {
      const { x, y } = toPercent(clientX, clientY);
      const r = current.startRect;
      let next: CropRect = { ...r };

      if (current.mode === "create") {
        const nx = Math.min(current.startX, x);
        const ny = Math.min(current.startY, y);
        const nw = Math.max(CROP_MIN, Math.abs(x - current.startX));
        const nh = Math.max(CROP_MIN, Math.abs(y - current.startY));
        next = {
          x: clampNum(nx, 0, 100 - nw),
          y: clampNum(ny, 0, 100 - nh),
          w: nw,
          h: nh,
        };
      } else if (current.mode === "move") {
        next.x = clampNum(r.x + (x - current.startX), 0, 100 - r.w);
        next.y = clampNum(r.y + (y - current.startY), 0, 100 - r.h);
      } else {
        const dx = x - current.startX;
        const dy = y - current.startY;
        const m = current.mode;
        if (m.includes("w")) {
          const nx = clampNum(r.x + dx, 0, r.x + r.w - CROP_MIN);
          next.w = r.w + (r.x - nx);
          next.x = nx;
        } else if (m.includes("e")) {
          next.w = clampNum(r.w + dx, CROP_MIN, 100 - r.x);
        }
        if (m.includes("n")) {
          const ny = clampNum(r.y + dy, 0, r.y + r.h - CROP_MIN);
          next.h = r.h + (r.y - ny);
          next.y = ny;
        } else if (m.includes("s")) {
          next.h = clampNum(r.h + dy, CROP_MIN, 100 - r.y);
        }
      }
      setCropRect(next);
    }

    function onMove(e: PointerEvent) {
      applyDrag(e.clientX, e.clientY);
    }
    function onUp() {
      setDrag(null);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [drag, setCropRect]);

  function startCreate(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    const { x, y } = toPercent(e.clientX, e.clientY);
    const seed: CropRect = {
      x: clampNum(x, 0, 100 - CROP_MIN),
      y: clampNum(y, 0, 100 - CROP_MIN),
      w: CROP_MIN,
      h: CROP_MIN,
    };
    setCropRect(seed);
    setDrag({ mode: "create", startX: x, startY: y, startRect: seed });
  }

  function startMove(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    const { x, y } = toPercent(e.clientX, e.clientY);
    setDrag({ mode: "move", startX: x, startY: y, startRect: cropRect });
  }

  function makeStartResize(mode: CropDragMode) {
    return (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const { x, y } = toPercent(e.clientX, e.clientY);
      setDrag({ mode, startX: x, startY: y, startRect: cropRect });
    };
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel?.();
    } else if (e.key === "Enter") {
      e.preventDefault();
      onConfirm?.();
    }
  }

  const handleClass = "absolute w-3 h-3 bg-white border border-primary rounded-sm shadow";

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      style={{ cursor: "crosshair", touchAction: "none" }}
      onPointerDown={startCreate}
      onKeyDown={onKeyDown}
      tabIndex={0}
      role="application"
      aria-label="Drag to draw a crop region. Drag handles to resize. Press Escape to cancel, Enter to confirm."
      data-testid="crop-overlay"
    >
      <div
        className="absolute border-2 border-primary"
        style={{
          left: `${cropRect.x}%`,
          top: `${cropRect.y}%`,
          width: `${cropRect.w}%`,
          height: `${cropRect.h}%`,
          cursor: "move",
          boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)",
        }}
        onPointerDown={startMove}
        data-testid="crop-rect"
      >
        <div
          className={handleClass}
          style={{ left: -6, top: -6, cursor: "nwse-resize" }}
          onPointerDown={makeStartResize("nw")}
          data-testid="crop-handle-nw"
        />
        <div
          className={handleClass}
          style={{ right: -6, top: -6, cursor: "nesw-resize" }}
          onPointerDown={makeStartResize("ne")}
          data-testid="crop-handle-ne"
        />
        <div
          className={handleClass}
          style={{ left: -6, bottom: -6, cursor: "nesw-resize" }}
          onPointerDown={makeStartResize("sw")}
          data-testid="crop-handle-sw"
        />
        <div
          className={handleClass}
          style={{ right: -6, bottom: -6, cursor: "nwse-resize" }}
          onPointerDown={makeStartResize("se")}
          data-testid="crop-handle-se"
        />
        <div
          className={handleClass}
          style={{ left: "50%", top: -6, transform: "translateX(-50%)", cursor: "ns-resize" }}
          onPointerDown={makeStartResize("n")}
          data-testid="crop-handle-n"
        />
        <div
          className={handleClass}
          style={{ left: "50%", bottom: -6, transform: "translateX(-50%)", cursor: "ns-resize" }}
          onPointerDown={makeStartResize("s")}
          data-testid="crop-handle-s"
        />
        <div
          className={handleClass}
          style={{ left: -6, top: "50%", transform: "translateY(-50%)", cursor: "ew-resize" }}
          onPointerDown={makeStartResize("w")}
          data-testid="crop-handle-w"
        />
        <div
          className={handleClass}
          style={{ right: -6, top: "50%", transform: "translateY(-50%)", cursor: "ew-resize" }}
          onPointerDown={makeStartResize("e")}
          data-testid="crop-handle-e"
        />
      </div>
    </div>
  );
}

function EditTab({
  initialAsset,
  onInitialAssetConsumed,
  libraryPreviewAsset,
}: {
  initialAsset?: CoverArtAsset | null;
  onInitialAssetConsumed?: () => void;
  libraryPreviewAsset?: CoverArtAsset | null;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedAsset, setSelectedAsset] = useState<CoverArtAsset | null>(null);
  const [editSection, setEditSection] = useState<"basic" | "ai">("basic");

  // Basic edit state
  const [rotate, setRotate] = useState<Rotation>(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [preset, setPreset] = useState<FilterPreset>("none");
  const [cropRect, setCropRect] = useState({ x: 0, y: 0, w: 100, h: 100 });
  const [cropEnabled, setCropEnabled] = useState(false);

  // Extended sliders
  const [hue, setHue] = useState(0);
  const [blur, setBlur] = useState(0);
  const [opacity, setOpacity] = useState(100);
  const [sharpness, setSharpness] = useState(0);
  const [vignetteOpacity, setVignetteOpacity] = useState(0);

  // Preview state
  const [showOriginal, setShowOriginal] = useState(false);
  const [floatingPreview, setFloatingPreview] = useState(false);
  const [floatPos, setFloatPos] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });

  // AI edit state
  const [aiOp, setAiOp] = useState<AiEditOperation>("bg-swap");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiModelId, setAiModelId] = useState<string>("");

  useEffect(() => {
    if (initialAsset) {
      setSelectedAsset(initialAsset);
      onInitialAssetConsumed?.();
    }
  }, [initialAsset, onInitialAssetConsumed]);

  useEffect(() => {
    if (floatingPreview) {
      setFloatPos({
        x: Math.max(0, window.innerWidth - 360),
        y: Math.max(0, window.innerHeight - 400),
      });
    }
  }, [floatingPreview]);

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent) => {
      setFloatPos({
        x: Math.max(0, dragStartRef.current.px + (e.clientX - dragStartRef.current.mx)),
        y: Math.max(0, dragStartRef.current.py + (e.clientY - dragStartRef.current.my)),
      });
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isDragging]);

  const { data: modelsData } = useQuery({
    queryKey: ["cover-art-models"],
    queryFn: listModels,
    staleTime: 5 * 60_000,
  });

  const editableModels = useMemo(
    () =>
      (modelsData?.models ?? []).filter(
        (m) =>
          m.allowed &&
          (m.capabilities.includes("edit") ||
            m.capabilities.includes("bg-removal" as never) ||
            m.capabilities.includes("style-transfer") ||
            m.capabilities.includes("variations")),
      ),
    [modelsData],
  );

  const currentAiOp = AI_OPERATIONS.find((o) => o.id === aiOp)!;

  const hasBasicChanges =
    rotate !== 0 ||
    brightness !== 100 ||
    contrast !== 100 ||
    saturation !== 100 ||
    preset !== "none" ||
    cropEnabled ||
    hue !== 0 ||
    blur !== 0 ||
    opacity !== 100 ||
    sharpness !== 0 ||
    vignetteOpacity !== 0;

  const filterCss = buildFilterCss(
    brightness,
    contrast,
    saturation,
    preset,
    hue,
    blur,
    opacity,
    sharpness,
  );
  const rotateStyle = rotate !== 0 ? `rotate(${rotate}deg)` : undefined;

  function resetBasic() {
    setRotate(0);
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setPreset("none");
    setCropEnabled(false);
    setCropRect({ x: 0, y: 0, w: 100, h: 100 });
    setHue(0);
    setBlur(0);
    setOpacity(100);
    setSharpness(0);
    setVignetteOpacity(0);
  }

  function rotateCW() {
    setRotate((r) => ((r + 90) % 360) as Rotation);
  }
  function rotateCCW() {
    setRotate((r) => ((r + 270) % 360) as Rotation);
  }

  const saveBasicMutation = useMutation({
    mutationFn: async () => {
      const result = await exportCanvasBlob(
        selectedAsset!.url,
        rotate,
        brightness,
        contrast,
        saturation,
        preset,
        cropEnabled ? cropRect : { x: 0, y: 0, w: 100, h: 100 },
        hue,
        blur,
        opacity,
        sharpness,
        vignetteOpacity,
      );
      return saveClientEdit({
        blob: result.blob,
        parentAssetId: selectedAsset!.id,
        width: result.width,
        height: result.height,
      });
    },
    onSuccess: (asset) => {
      toast({ title: "Edit saved", description: "Saved to your library." });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
      void asset;
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const overwriteMutation = useMutation({
    mutationFn: async () => {
      const result = await exportCanvasBlob(
        selectedAsset!.url,
        rotate,
        brightness,
        contrast,
        saturation,
        preset,
        cropEnabled ? cropRect : { x: 0, y: 0, w: 100, h: 100 },
        hue,
        blur,
        opacity,
        sharpness,
        vignetteOpacity,
      );
      return overwriteClientEdit({
        blob: result.blob,
        assetId: selectedAsset!.id,
        width: result.width,
        height: result.height,
      });
    },
    onSuccess: (asset) => {
      toast({ title: "Image overwritten", description: "Original replaced in-place." });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
      setSelectedAsset(asset);
    },
    onError: (err: Error) => {
      toast({ title: "Overwrite failed", description: err.message, variant: "destructive" });
    },
  });

  const aiEditMutation = useMutation({
    mutationFn: () =>
      editCover({
        assetId: selectedAsset!.id,
        operation: aiOp,
        prompt: aiPrompt.trim(),
        modelId: aiModelId || undefined,
      }),
    onSuccess: () => {
      toast({ title: "AI edit complete", description: "Result saved to your library." });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
    },
    onError: (err: Error) => {
      toast({ title: "AI edit failed", description: err.message, variant: "destructive" });
    },
  });

  if (!selectedAsset) {
    return <EditAssetPicker onSelect={setSelectedAsset} />;
  }

  const isBusy =
    aiEditMutation.isPending || saveBasicMutation.isPending || overwriteMutation.isPending;

  const previewContent = (
    <div
      className="relative rounded-xl overflow-hidden border border-border bg-muted"
      style={{
        aspectRatio: floatingPreview ? undefined : "1/1",
        width: "100%",
        cursor: hasBasicChanges ? "zoom-out" : undefined,
      }}
      onPointerDown={() => hasBasicChanges && setShowOriginal(true)}
      onPointerUp={() => setShowOriginal(false)}
      onPointerLeave={() => setShowOriginal(false)}
      onPointerCancel={() => setShowOriginal(false)}
    >
      <img
        src={selectedAsset.url}
        alt="Editing"
        className="w-full h-full object-cover transition-all duration-200"
        style={
          showOriginal
            ? undefined
            : {
                filter: filterCss || undefined,
                transform: rotateStyle,
                ...(cropEnabled
                  ? {
                      clipPath: `inset(${cropRect.y}% ${100 - cropRect.x - cropRect.w}% ${100 - cropRect.y - cropRect.h}% ${cropRect.x}%)`,
                    }
                  : {}),
              }
        }
      />
      {vignetteOpacity > 0 && !showOriginal && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,${vignetteOpacity / 100}) 100%)`,
          }}
        />
      )}
      {cropEnabled && !showOriginal && (
        <CropOverlay
          cropRect={cropRect}
          setCropRect={(r) => setCropRect(r)}
          onCancel={() => {
            setCropEnabled(false);
            setCropRect({ x: 0, y: 0, w: 100, h: 100 });
          }}
          onConfirm={() => {
            if (hasBasicChanges && !saveBasicMutation.isPending) {
              saveBasicMutation.mutate();
            }
          }}
        />
      )}
      {isBusy && (
        <div className="absolute inset-0 bg-background/70 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      )}
    </div>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      {/* Preview column */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setSelectedAsset(null)}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            Change image
          </Button>
          <span className="text-xs text-muted-foreground truncate max-w-[200px]">
            {selectedAsset.prompt ??
              (selectedAsset.sourceType === "upload" ? "Uploaded image" : "Cover art")}
          </span>
          <div className="ml-auto">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setFloatingPreview((p) => !p)}
              title={floatingPreview ? "Dock preview" : "Pop out preview"}
            >
              {floatingPreview ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>

        {floatingPreview ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Preview is floating — drag the panel to reposition it.
          </div>
        ) : (
          <div style={{ maxWidth: 480, margin: "0 auto" }}>{previewContent}</div>
        )}

        <p className="text-[11px] text-center text-muted-foreground">
          {showOriginal
            ? "Showing original"
            : hasBasicChanges
              ? "Hold to compare original · changes apply when saved"
              : "Live preview — changes apply when saved"}
        </p>
      </div>

      {/* Controls */}
      <div className="space-y-4">
        <Tabs
          value={editSection}
          onValueChange={(v) => setEditSection(v as "basic" | "ai")}
          className="w-full"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="basic" className="gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Basic
            </TabsTrigger>
            <TabsTrigger value="ai" className="gap-1.5">
              <Wand2 className="h-3.5 w-3.5" /> AI Edits
            </TabsTrigger>
          </TabsList>

          {/* ---- Basic edits ---- */}
          <TabsContent value="basic" className="mt-4 space-y-4">
            {/* Rotate */}
            <section className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Rotate
              </h3>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={rotateCCW} className="flex-1 gap-1">
                  <RotateCcw className="h-3.5 w-3.5" /> Counter-Clockwise
                </Button>
                <span className="text-xs text-muted-foreground w-8 text-center">{rotate}°</span>
                <Button variant="outline" size="sm" onClick={rotateCW} className="flex-1 gap-1">
                  <RotateCw className="h-3.5 w-3.5" /> Clockwise
                </Button>
              </div>
            </section>

            {/* Adjustments */}
            <section className="rounded-lg border border-border bg-card/50 p-3 space-y-3">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Adjustments
              </h3>
              {(
                [
                  {
                    label: "Brightness",
                    value: brightness,
                    onChange: setBrightness,
                    min: 0,
                    max: 200,
                    unit: "%",
                  },
                  {
                    label: "Contrast",
                    value: contrast,
                    onChange: setContrast,
                    min: 0,
                    max: 200,
                    unit: "%",
                  },
                  {
                    label: "Saturation",
                    value: saturation,
                    onChange: setSaturation,
                    min: 0,
                    max: 200,
                    unit: "%",
                  },
                  { label: "Hue", value: hue, onChange: setHue, min: 0, max: 360, unit: "°" },
                  {
                    label: "Sharpness",
                    value: sharpness,
                    onChange: setSharpness,
                    min: 0,
                    max: 100,
                    unit: "",
                  },
                  { label: "Blur", value: blur, onChange: setBlur, min: 0, max: 20, unit: "px" },
                  {
                    label: "Opacity",
                    value: opacity,
                    onChange: setOpacity,
                    min: 0,
                    max: 100,
                    unit: "%",
                  },
                  {
                    label: "Vignette",
                    value: vignetteOpacity,
                    onChange: setVignetteOpacity,
                    min: 0,
                    max: 100,
                    unit: "%",
                  },
                ] satisfies {
                  label: string;
                  value: number;
                  onChange: (v: number) => void;
                  min: number;
                  max: number;
                  unit: string;
                }[]
              ).map(({ label, value, onChange, min, max, unit }) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between">
                    <label className="text-[11px] text-muted-foreground">{label}</label>
                    <span className="text-[11px] text-muted-foreground">
                      {value}
                      {unit}
                    </span>
                  </div>
                  <Slider
                    min={min}
                    max={max}
                    step={1}
                    value={[value]}
                    onValueChange={([v]) => onChange(v!)}
                    className="cursor-pointer"
                  />
                </div>
              ))}
            </section>

            {/* Filter presets */}
            <section className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Filter
              </h3>
              <div className="grid grid-cols-4 gap-1.5">
                {FILTER_PRESETS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setPreset(f.id)}
                    className={`relative rounded-md overflow-hidden border-2 transition-colors ${
                      preset === f.id ? "border-primary" : "border-transparent"
                    }`}
                  >
                    <div className="aspect-square w-full bg-muted relative">
                      <img
                        src={selectedAsset.thumbUrl}
                        alt={f.label}
                        className="absolute inset-0 w-full h-full object-cover"
                        style={{ filter: f.css || undefined }}
                      />
                    </div>
                    <span className="absolute bottom-0 inset-x-0 text-[9px] text-white text-center bg-black/50 py-0.5 leading-tight">
                      {f.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Crop */}
            <section className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
              <button
                className="flex items-center justify-between w-full"
                onClick={() => setCropEnabled((e) => !e)}
              >
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Crop{cropEnabled ? " (active)" : ""}
                </h3>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${cropEnabled ? "rotate-180" : ""}`}
                />
              </button>
              {cropEnabled && (
                <div className="space-y-2">
                  <p className="text-[11px] text-muted-foreground">
                    Drag on the preview to draw a crop region, or fine-tune below.
                  </p>
                  {[
                    { label: "Left offset %", key: "x" as const, min: 0, max: 95 },
                    { label: "Top offset %", key: "y" as const, min: 0, max: 95 },
                    { label: "Width %", key: "w" as const, min: CROP_MIN, max: 100 },
                    { label: "Height %", key: "h" as const, min: CROP_MIN, max: 100 },
                  ].map(({ label, key, min, max }) => (
                    <div key={key} className="space-y-0.5">
                      <div className="flex justify-between">
                        <label className="text-[11px] text-muted-foreground">{label}</label>
                        <span className="text-[11px] text-muted-foreground">{cropRect[key]}%</span>
                      </div>
                      <Slider
                        min={min}
                        max={max}
                        step={1}
                        value={[cropRect[key]]}
                        onValueChange={([v]) => setCropRect((prev) => ({ ...prev, [key]: v! }))}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Save / Overwrite / Reset */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  disabled={
                    !hasBasicChanges || saveBasicMutation.isPending || overwriteMutation.isPending
                  }
                  onClick={() => saveBasicMutation.mutate()}
                >
                  {saveBasicMutation.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <CheckCheck className="h-4 w-4 mr-2" />
                  )}
                  Save as New Image
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={
                    !hasBasicChanges || overwriteMutation.isPending || saveBasicMutation.isPending
                  }
                  onClick={() => overwriteMutation.mutate()}
                >
                  {overwriteMutation.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <FlipHorizontal className="h-4 w-4 mr-2" />
                  )}
                  Overwrite Existing Image
                </Button>
                <Button variant="outline" size="icon" onClick={resetBasic} title="Reset all">
                  <FlipHorizontal className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </TabsContent>

          {/* ---- AI edits ---- */}
          <TabsContent value="ai" className="mt-4 space-y-4">
            <section className="rounded-lg border border-border bg-card/50 p-3 space-y-3">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Operation
              </h3>
              <div className="space-y-1.5">
                {AI_OPERATIONS.map((op) => (
                  <button
                    key={op.id}
                    onClick={() => setAiOp(op.id)}
                    className={`w-full text-left rounded-lg border px-3 py-2 transition-colors ${
                      aiOp === op.id
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-muted-foreground/50"
                    }`}
                  >
                    <div className="text-sm font-medium">{op.label}</div>
                    <div className="text-[11px] text-muted-foreground">{op.description}</div>
                  </button>
                ))}
              </div>
            </section>

            {currentAiOp.needsPrompt && (
              <section className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {aiOp === "bg-swap" ? "New background description" : "Style description"}
                </label>
                <Textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder={
                    aiOp === "bg-swap"
                      ? "Cosmic nebula, deep purple and gold, soft bokeh…"
                      : "Oil painting, impressionist, vibrant brushstrokes…"
                  }
                  className="min-h-[80px] text-sm font-mono"
                />
              </section>
            )}

            {editableModels.length > 0 && (
              <section className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Model (optional)
                </label>
                <Select
                  value={aiModelId || "__auto"}
                  onValueChange={(v) => setAiModelId(v === "__auto" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__auto">Auto-select best model</SelectItem>
                    {editableModels.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        <div className="flex flex-col">
                          <span>{m.displayName}</span>
                          <span className="text-[11px] text-muted-foreground">{m.description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </section>
            )}

            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-[11px] text-amber-600 dark:text-amber-400">
              AI edits consume cover art generation credits from your plan quota.
            </div>

            <Button
              className="w-full"
              disabled={
                aiEditMutation.isPending || (currentAiOp.needsPrompt && aiPrompt.trim().length < 3)
              }
              onClick={() => aiEditMutation.mutate()}
            >
              {aiEditMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Layers className="h-4 w-4 mr-2" />
              )}
              Apply AI edit
            </Button>
          </TabsContent>
        </Tabs>
      </div>

      {/* Floating preview overlay — shows libraryPreviewAsset when selected from Library, else the edit asset */}
      {floatingPreview && (selectedAsset || libraryPreviewAsset) && (
        <div
          className="fixed z-50 rounded-xl border border-border bg-background shadow-2xl overflow-hidden"
          style={{ left: floatPos.x, top: floatPos.y, width: 320 }}
        >
          <div
            className="flex items-center justify-between px-3 py-2 bg-card border-b border-border cursor-move select-none"
            onMouseDown={(e) => {
              dragStartRef.current = {
                mx: e.clientX,
                my: e.clientY,
                px: floatPos.x,
                py: floatPos.y,
              };
              setIsDragging(true);
            }}
          >
            <span className="text-xs text-muted-foreground font-medium">
              {libraryPreviewAsset && libraryPreviewAsset !== selectedAsset
                ? "Library Preview"
                : "Live Preview"}
            </span>
            <button
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setFloatingPreview(false)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {libraryPreviewAsset && libraryPreviewAsset !== selectedAsset ? (
            <div className="relative aspect-square w-full bg-muted overflow-hidden">
              <img
                src={libraryPreviewAsset.url}
                alt={libraryPreviewAsset.prompt ?? "Library preview"}
                className="absolute inset-0 w-full h-full object-cover"
              />
            </div>
          ) : (
            previewContent
          )}
        </div>
      )}
    </div>
  );
}

/* Asset picker for the Edit tab */
function EditAssetPicker({ onSelect }: { onSelect: (a: CoverArtAsset) => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ["cover-art-assets"],
    queryFn: () => listAssets(),
    staleTime: 30_000,
  });

  const items = data?.items ?? [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading your library…
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
        <p className="font-medium">No images to edit yet.</p>
        <p className="mt-1">Generate or upload covers from the Library tab first.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <ImageIcon className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Choose an image from your library to edit.</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {items.map((asset) => (
          <button
            key={asset.id}
            onClick={() => onSelect(asset)}
            className="group rounded-lg border border-border bg-card/50 overflow-hidden hover:border-primary transition-colors text-left"
          >
            <div className="aspect-square w-full bg-muted relative">
              <img
                src={asset.thumbUrl}
                alt={asset.prompt ?? "Cover art"}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
            </div>
            <div className="p-2">
              <p className="text-[11px] text-muted-foreground line-clamp-1">
                {asset.prompt ?? (asset.sourceType === "upload" ? "Uploaded" : "Generated")}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Library                                                              */
/* ------------------------------------------------------------------ */

function LibraryTab({
  onEditAsset,
  onSelectForPreview,
}: {
  onEditAsset: (a: CoverArtAsset) => void;
  onSelectForPreview: (a: CoverArtAsset | null) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeFolderId, setActiveFolderId] = useState<number | null>(null);
  const [showUnfoldered, setShowUnfoldered] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);

  const { data: foldersData } = useQuery({
    queryKey: ["cover-art-folders"],
    queryFn: listFolders,
    staleTime: 60_000,
  });

  const { data, isLoading } = useQuery({
    queryKey: ["cover-art-assets", activeFolderId, showUnfoldered],
    queryFn: () =>
      listAssets({
        folderId: activeFolderId ?? undefined,
        unfoldered: showUnfoldered || undefined,
      }),
    staleTime: 30_000,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteAsset(id),
    onSuccess: () => {
      toast({ title: "Cover art deleted" });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteMutation.variables as number);
        return next;
      });
    },
    onError: (err: Error) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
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

  const createFolderMutation = useMutation({
    mutationFn: (name: string) => createFolder(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cover-art-folders"] });
      setNewFolderName("");
      setShowNewFolderInput(false);
    },
    onError: (err: Error) => {
      toast({ title: "Folder creation failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteFolderMutation = useMutation({
    mutationFn: (id: number) => deleteFolder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cover-art-folders"] });
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
      if (activeFolderId === deleteFolderMutation.variables) {
        setActiveFolderId(null);
        setShowUnfoldered(false);
      }
    },
    onError: (err: Error) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const assignFolderMutation = useMutation({
    mutationFn: ({ assetId, folderId }: { assetId: number; folderId: number | null }) =>
      assignFolder(assetId, folderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cover-art-assets"] });
      // Invalidate folder list so counts stay accurate after assign/unassign
      queryClient.invalidateQueries({ queryKey: ["cover-art-folders"] });
    },
    onError: (err: Error) => {
      toast({ title: "Move failed", description: err.message, variant: "destructive" });
    },
  });

  const folders = foldersData?.folders ?? [];

  function toggleSelect(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        // If this was the only selected item, clear preview
        if (next.size === 0) onSelectForPreview(null);
      } else {
        next.add(id);
        // Update the floating preview to reflect the newly selected image
        const asset = (data?.items ?? []).find((a) => a.id === id);
        if (asset) onSelectForPreview(asset);
      }
      return next;
    });
  }

  const [exporting, setExporting] = useState(false);

  async function exportAssets(assets: (typeof items)[number][]) {
    if (assets.length === 0) {
      toast({ title: "Nothing to export" });
      return;
    }
    if (assets.length === 1) {
      const a = document.createElement("a");
      a.href = assets[0]!.url;
      a.download = `cover-art-${assets[0]!.id}.png`;
      a.click();
      return;
    }
    setExporting(true);
    try {
      const zip = new JSZip();
      await Promise.all(
        assets.map(async (asset) => {
          const resp = await fetch(asset.url, { credentials: "include" });
          if (!resp.ok) throw new Error(`Failed to fetch ${asset.url}`);
          const buf = await resp.arrayBuffer();
          const ext = asset.mimeType === "image/jpeg" ? "jpg" : "png";
          zip.file(`cover-art-${asset.id}.${ext}`, buf);
        }),
      );
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cover-art-export-${Date.now()}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast({ title: `Exported ${assets.length} images as ZIP` });
    } catch (err) {
      toast({
        title: "Export failed",
        description: (err as Error).message,
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  }

  async function exportSelected() {
    const toExport =
      selectedIds.size > 0 ? (data?.items ?? []).filter((a) => selectedIds.has(a.id)) : items;
    await exportAssets(toExport);
  }

  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploadMutation.isPending}
        >
          {uploadMutation.isPending ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Upload className="h-4 w-4 mr-2" />
          )}
          Import Image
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

        <Button variant="outline" size="sm" onClick={exportSelected} disabled={exporting}>
          {exporting ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Download className="h-4 w-4 mr-2" />
          )}
          {selectedIds.size > 0 ? `Export ${selectedIds.size} selected` : "Export all"}
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setShowNewFolderInput((v) => !v);
            setNewFolderName("");
          }}
        >
          <FolderPlus className="h-4 w-4 mr-2" />
          New folder
        </Button>

        {selectedIds.size > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelectedIds(new Set())}
            className="text-muted-foreground"
          >
            <X className="h-3.5 w-3.5 mr-1" /> Clear selection
          </Button>
        )}
      </div>

      {/* New folder input */}
      {showNewFolderInput && (
        <div className="flex items-center gap-2 max-w-xs">
          <Input
            placeholder="Folder name"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newFolderName.trim()) {
                createFolderMutation.mutate(newFolderName.trim());
              } else if (e.key === "Escape") {
                setShowNewFolderInput(false);
              }
            }}
            autoFocus
            className="h-8 text-sm"
          />
          <Button
            size="sm"
            disabled={!newFolderName.trim() || createFolderMutation.isPending}
            onClick={() => createFolderMutation.mutate(newFolderName.trim())}
          >
            {createFolderMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              "Create"
            )}
          </Button>
        </div>
      )}

      {/* Folder filter row — also serves as drag-drop targets */}
      {folders.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => {
              setActiveFolderId(null);
              setShowUnfoldered(false);
            }}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
              activeFolderId === null && !showUnfoldered
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:border-muted-foreground/50"
            }`}
          >
            All
          </button>
          {folders.map((f) => (
            <div key={f.id} className="flex items-center gap-0.5">
              <button
                onClick={() => {
                  setActiveFolderId(f.id);
                  setShowUnfoldered(false);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.currentTarget.classList.add("ring-2", "ring-primary");
                }}
                onDragLeave={(e) => {
                  e.currentTarget.classList.remove("ring-2", "ring-primary");
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.currentTarget.classList.remove("ring-2", "ring-primary");
                  const assetId = Number(e.dataTransfer.getData("text/plain"));
                  if (assetId) assignFolderMutation.mutate({ assetId, folderId: f.id });
                }}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors flex items-center gap-1 ${
                  activeFolderId === f.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:border-muted-foreground/50"
                }`}
              >
                <FolderOpen className="h-3 w-3" />
                {f.name}
                <span className="ml-0.5 opacity-60">({f.count})</span>
              </button>
              <button
                onClick={() => {
                  if (confirm(`Delete folder "${f.name}"? Images will not be deleted.`)) {
                    deleteFolderMutation.mutate(f.id);
                  }
                }}
                className="text-muted-foreground hover:text-destructive p-0.5 rounded"
                title="Delete folder"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          <button
            onClick={() => {
              setActiveFolderId(null);
              setShowUnfoldered(true);
            }}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
              showUnfoldered
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:border-muted-foreground/50"
            }`}
          >
            Unfiled
          </button>
        </div>
      )}

      {/* Grid */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading…
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          {activeFolderId !== null
            ? "No images in this folder yet. Use the action menu on an image to move it here."
            : showUnfoldered
              ? "All images are in folders."
              : "Your cover art library is empty. Upload or generate your first cover above."}
        </div>
      ) : (
        <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-7 gap-2 [grid-auto-rows:minmax(0,1fr)] grid-flow-dense">
          {items.map((a) => (
            <AssetCard
              key={a.id}
              asset={a}
              selected={selectedIds.has(a.id)}
              onToggleSelect={() => toggleSelect(a.id)}
              onDelete={() => deleteMutation.mutate(a.id)}
              onEdit={() => onEditAsset(a)}
              onExport={() => exportAssets([a])}
              onMoveToFolder={(folderId) =>
                assignFolderMutation.mutate({ assetId: a.id, folderId })
              }
              folders={folders}
              deleting={deleteMutation.isPending && deleteMutation.variables === a.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AssetCard({
  asset,
  selected,
  onToggleSelect,
  onDelete,
  onEdit,
  onExport,
  onMoveToFolder,
  folders,
  deleting,
}: {
  asset: CoverArtAsset;
  selected: boolean;
  onToggleSelect: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onExport: () => void;
  onMoveToFolder: (folderId: number | null) => void;
  folders: CoverArtFolder[];
  deleting: boolean;
}) {
  const [imgError, setImgError] = useState(false);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData("text/plain", String(asset.id));
            e.dataTransfer.effectAllowed = "move";
          }}
          className={`group rounded-lg border bg-card/50 overflow-hidden cursor-pointer transition-all ${
            selected
              ? "border-primary ring-2 ring-primary/30 col-span-2 row-span-2"
              : "border-border hover:border-muted-foreground/40"
          }`}
          onClick={onToggleSelect}
        >
          <div className="aspect-square w-full bg-muted relative">
            {imgError ? (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                Unavailable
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
          <div className="p-1.5 space-y-1">
            <p className="text-[10px] text-muted-foreground line-clamp-1">
              {asset.prompt ?? (asset.sourceType === "upload" ? "Uploaded" : "Generated")}
            </p>
            <div className="flex items-center justify-between">
              <a
                href={asset.url}
                download
                className="inline-flex items-center justify-center h-5 w-5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                title="Download"
                onClick={(e) => e.stopPropagation()}
              >
                <Download className="h-5 w-5" />
              </a>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="inline-flex items-center justify-center h-5 w-5 rounded hover:bg-muted text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                    title="More options"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <a href={asset.url} download={`cover-art-${asset.id}.png`}>
                      Download
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onExport}>Export</DropdownMenuItem>
                  {folders.length > 0 && (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>Move to folder</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {folders.map((f) => (
                          <DropdownMenuItem key={f.id} onClick={() => onMoveToFolder(f.id)}>
                            <FolderOpen className="h-3.5 w-3.5 mr-2" />
                            {f.name}
                          </DropdownMenuItem>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => onMoveToFolder(null)}>
                          Remove from folder
                        </DropdownMenuItem>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={onDelete}
                    disabled={deleting}
                  >
                    {deleting ? <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> : null}
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                disabled={deleting}
                className="inline-flex items-center justify-center h-5 w-5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                title="Delete"
              >
                {deleting ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Trash2 className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent onClick={(e) => e.stopPropagation()}>
        <ContextMenuItem onClick={onEdit}>Edit</ContextMenuItem>
        <ContextMenuItem asChild>
          <a href={asset.url} download={`cover-art-${asset.id}.png`}>
            Download
          </a>
        </ContextMenuItem>
        <ContextMenuItem onClick={onExport}>Export</ContextMenuItem>
        {folders.length > 0 && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>Move to folder</ContextMenuSubTrigger>
            <ContextMenuSubContent>
              {folders.map((f) => (
                <ContextMenuItem key={f.id} onClick={() => onMoveToFolder(f.id)}>
                  <FolderOpen className="h-3.5 w-3.5 mr-2" />
                  {f.name}
                </ContextMenuItem>
              ))}
              <ContextMenuSeparator />
              <ContextMenuItem onClick={() => onMoveToFolder(null)}>
                Remove from folder
              </ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem
          className="text-destructive focus:text-destructive"
          onClick={onDelete}
          disabled={deleting}
        >
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/* Re-export to keep nav happy */
export default CoverArtPage;
