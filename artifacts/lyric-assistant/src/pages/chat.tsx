import React, { useState, useRef, useEffect, useCallback } from "react";
import { useAnnouncer } from "@/hooks/use-announcer";
import { useCyclingPhrase } from "@/hooks/use-cycling-phrase";
import { LOADING_PHRASES } from "@/lib/loading-phrases";
import { useLocation } from "wouter";
import { useAuth } from "@clerk/react";
import { streamChatMessage, ChatStreamError, type StreamedChatResponse } from "@/lib/stream-chat";
import { ModelSelector } from "@/components/model-selector";
import { getModelDisplayName } from "@/lib/static-model-data";
import { triggerPaywall } from "@/contexts/PaywallContext";
import type { QuotaErrorBody } from "@/lib/billing-client";
import { BYOK_PROVIDER_INFO } from "@/lib/billing-client";
import {
  useSendChatMessage,
  useSaveSong,
  useUpdateSong,
  useUpdateSettings,
  getListSongsQueryKey,
  useEnsureMainBranch,
  useListBranches,
  createSnapshot,
  listSnapshots,
  getListBranchesQueryKey,
  getSnapshotGenerationRecord,
  getSongLineage,
  getStudioAutosave,
  putStudioAutosave,
  deleteStudioAutosave,
  type SongBranch,
} from "@workspace/api-client-react";
import type {
  ChatMessage,
  ChatRequestModel,
  ChatAttachment,
  DebugTerm,
} from "@workspace/api-client-react";
import {
  Send,
  Loader2,
  Copy,
  Check,
  Sparkles,
  X,
  ChevronDown,
  ChevronRight,
  Bug,
  Save,
  BookmarkPlus,
  Plus,
  Lightbulb,
  Paperclip,
  FileText,
  ExternalLink,
  Camera,
  ImageIcon,
  FolderOpen,
  Info,
  History,
  Square,
  Wand2,
  RotateCcw,
  Key,
  ScanText,
  Zap,
} from "lucide-react";
import {
  ContextMenu,
  type ContextMenuEntry,
  type ContextMenuPosition,
} from "@/components/workspace/ContextMenu";
import {
  GenerationDetailsModal,
  fetchGenerationRecord,
} from "@/components/generation-details-modal";
import { LINEAGE_USE_PROMPT_KEY } from "@/components/lineage-modal";
import { EmojiSymbolPicker } from "@/components/EmojiSymbolPicker";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import { useQueryClient } from "@tanstack/react-query";
import { parseLyrics, type SectionType } from "@/lib/lyric-parser";
import { determineMissingSection } from "@/lib/suggest-section";
import { VersionHistoryPanel } from "@/components/version-history-panel";
import { BranchSelector } from "@/components/branch-selector";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useEditHistory } from "@/hooks/use-edit-history";
import { useRateLimit } from "@/contexts/RateLimitContext";
import { countSyllables } from "@workspace/syllables";
import {
  STUDIO_BRANCH_KEY,
  consumeStudioLoadPayload,
  peekStudioLoadPayload,
} from "@/lib/studio-handoff";

type Interaction = {
  id: string;
  prompt: string;
  model: string;
  status: "loading" | "complete" | "error";
  responseSnapshot?: OutputFields;
  /** Backup model the server actually used when the requested model failed.
   *  When set (and not dismissed), an inline notice is shown on the assistant
   *  message explaining the swap. */
  fallbackModel?: string;
  fallbackNoticeDismissed?: boolean;
  /** Set when the request failed because the user picked a model that
   *  requires their own API key and none is on file. The chat renders a
   *  styled card with deep links to fix it instead of the generic error
   *  bubble. */
  byokError?: ByokErrorInfo;
  /** Plain-text conversational answer when the message was classified as a
   *  question. Streams in progressively during loading; finalised on done. */
  answerText?: string;
};

type ByokErrorInfo = {
  provider: string;
  providerLabel: string;
  model: string;
  settingsUrl: string;
  message: string;
};

type OutputFields = {
  songTitle: string;
  keywordStyles: string;
  lyrics: string;
  styleDescription: string;
  excludeStyles: string;
};

type OutputToggles = {
  songTitle: boolean;
  keywordStyles: boolean;
  lyrics: boolean;
  styleDescription: boolean;
  excludeStyles: boolean;
};

type AttachmentFile = {
  id: string;
  file: File;
  previewUrl?: string;
  wasCompressed?: boolean;
};

const VISION_MODELS_FRONTEND = new Set([
  "gpt-4o",
  "gpt-4o-mini",
  "gpt-4.1",
  "gpt-4.1-mini",
  "gpt-4.1-nano",
  "o3",
  "o4-mini",
]);

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "text/plain",
  "text/markdown",
]);

async function compressImage(file: File, maxBytes: number): Promise<File | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const origW = img.naturalWidth;
      const origH = img.naturalHeight;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }

      const tryBlob = (w: number, h: number, quality: number): Promise<Blob | null> =>
        new Promise((res) => {
          canvas.width = w;
          canvas.height = h;
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((b) => res(b), "image/jpeg", quality);
        });

      const baseName = file.name.replace(/\.[^.]+$/, "") + ".jpg";

      (async () => {
        const attempts: Array<{ scale: number; quality: number }> = [
          { scale: 1, quality: 0.85 },
          { scale: 1, quality: 0.7 },
          { scale: 1, quality: 0.5 },
          { scale: 0.8, quality: 0.7 },
          { scale: 0.6, quality: 0.6 },
          { scale: 0.5, quality: 0.5 },
          { scale: 0.4, quality: 0.4 },
        ];
        for (const { scale, quality } of attempts) {
          const w = Math.max(1, Math.round(origW * scale));
          const h = Math.max(1, Math.round(origH * scale));
          const blob = await tryBlob(w, h, quality);
          if (blob && blob.size <= maxBytes) {
            resolve(new File([blob], baseName, { type: "image/jpeg" }));
            return;
          }
        }
        resolve(null);
      })();
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

const DEFAULT_MODEL = "kimi-k2.5";

const SHARED_AUTO_SAVE_KEY = "lyric-loom-autosave";
const LENS_LOAD_KEY = "lyric-loom-lens-load";
const STUDIO_SYNC_CHANNEL = "lyric-loom-studio-sync";

// Each Studio tab gets a unique autosave key scoped to the browser tab via a
// UUID persisted in sessionStorage (which is isolated per tab). This prevents
// tabs editing different songs from clobbering each other through the shared
// localStorage key.
function getTabAutoSaveKey(): string {
  try {
    let tabId = sessionStorage.getItem("lyric-loom-tab-id");
    if (!tabId) {
      tabId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem("lyric-loom-tab-id", tabId);
    }
    return `lyric-loom-autosave-${tabId}`;
  } catch {
    return SHARED_AUTO_SAVE_KEY;
  }
}

export const AUTO_SAVE_KEY = getTabAutoSaveKey();

// Maximum number of messages (user + assistant pairs) included in the history
// sent to the AI.  10 turns × 2 messages = 20.  Must stay in sync with
// MAX_HISTORY_MESSAGES in artifacts/api-server/src/routes/chat.ts.
export const MAX_HISTORY_MESSAGES = 20;

// Maximum number of completed interactions persisted to localStorage / server
// on each autosave write.  Only affects the saved snapshot — in-memory state
// is never trimmed so the user can keep scrolling through their session history.
export const MAX_STORED_INTERACTIONS = 50;

// One-time migration: if the tab-scoped key is empty and the shared legacy key
// has data (e.g., written by Variant Forge as a "new tab" fallback, or left
// over from before this change), adopt the shared data and clear the shared key
// so subsequent tabs start fresh (or receive fresh Variant-Forge data).
(function migrateSharedAutoSave() {
  try {
    if (localStorage.getItem(AUTO_SAVE_KEY)) return;
    const shared = localStorage.getItem(SHARED_AUTO_SAVE_KEY);
    if (!shared) return;
    localStorage.setItem(AUTO_SAVE_KEY, shared);
    localStorage.removeItem(SHARED_AUTO_SAVE_KEY);
  } catch {}
})();
const peekStudioLoad = peekStudioLoadPayload;

function getWordSyllableCount(text: string): { words: number; syllables: number } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const syllables = words.reduce((sum, w) => sum + countSyllables(w), 0);
  return { words: words.length, syllables };
}

function insertAtCursor(
  ref: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>,
  char: string,
  onChange: (val: string) => void,
) {
  const el = ref.current;
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const newVal = el.value.slice(0, start) + char + el.value.slice(end);
  onChange(newVal);
  requestAnimationFrame(() => {
    el.selectionStart = start + char.length;
    el.selectionEnd = start + char.length;
    el.focus();
  });
}

function LineNumberedTextarea({
  value,
  onChange,
  className,
  spellCheck,
  testId,
  textareaRef,
}: {
  value: string;
  onChange: (val: string) => void;
  className?: string;
  spellCheck?: boolean;
  testId?: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const lines = value.split("\n");
  const lineCount = Math.max(lines.length, 1);

  return (
    <div className="relative flex">
      <div
        className="select-none text-right pr-3 pt-0 text-xs font-mono text-muted-foreground/40 shrink-0 leading-[1.5rem] pt-[1px]"
        style={{ width: "2.5rem" }}
        aria-hidden
      >
        {Array.from({ length: lineCount }, (_, i) => (
          <div key={i} className="leading-[1.5rem]">
            {i + 1}
          </div>
        ))}
      </div>
      <Textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`font-mono text-sm resize-y bg-transparent border border-border rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-border leading-6 flex-1 ${className ?? ""}`}
        spellCheck={spellCheck}
        data-testid={testId}
      />
    </div>
  );
}

function OutputBox({
  label,
  value,
  autoUpdate,
  onToggleAutoUpdate,
  onChange,
  onClear,
  testId,
  minHeight,
  showLineNumbers,
  spellCheck,
  showWordCount,
  hideLive,
  textareaClassName,
  disabled,
  maxChars,
  textareaRef,
  onOverLimitCopy,
  undoAvailable,
  onUndo,
}: {
  label: string;
  value: string;
  autoUpdate: boolean;
  onToggleAutoUpdate: (val: boolean) => void;
  onChange: (val: string) => void;
  onClear: () => void;
  testId: string;
  minHeight?: string;
  showLineNumbers?: boolean;
  spellCheck?: boolean;
  showWordCount?: boolean;
  hideLive?: boolean;
  textareaClassName?: string;
  disabled?: boolean;
  maxChars?: number;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  onOverLimitCopy?: () => void;
  undoAvailable?: boolean;
  onUndo?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const { words, syllables } = getWordSyllableCount(value);

  const { announce, liveRegionProps } = useAnnouncer();
  const prevValueRef = useRef(value);

  useEffect(() => {
    if (value === prevValueRef.current) return;
    prevValueRef.current = value;
    announce(value ? `${label} updated` : `${label} cleared`);
  }, [value, label, announce]);

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    if (maxChars !== undefined && value.length > maxChars) {
      if (onOverLimitCopy) {
        onOverLimitCopy();
      } else {
        toast({
          title: `Copied — Suno will truncate at ${maxChars.toLocaleString()} characters`,
          variant: "destructive",
        });
      }
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card/50 p-4">
      <div className="flex items-center gap-2 min-w-0 border-b border-border pb-2">
        {/* Left: field label */}
        <label className="text-xs uppercase tracking-wider text-foreground font-bold min-w-0 truncate flex-1">
          {label}
        </label>

        {/* Right: all controls in one row */}
        <div className="flex items-center gap-1 shrink-0">
          {!hideLive && (
            <>
              <span className="text-xs text-foreground">Change</span>
              <Switch
                checked={autoUpdate}
                onCheckedChange={onToggleAutoUpdate}
                aria-label={`Auto-update ${label}`}
                data-testid={`toggle-${testId}`}
              />
            </>
          )}
          {textareaRef && (
            <EmojiSymbolPicker
              onInsert={(char) => insertAtCursor(textareaRef, char, onChange)}
              disabled={disabled}
            />
          )}
          {undoAvailable && onUndo && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-foreground"
                  onClick={onUndo}
                  aria-label="Undo change"
                  data-testid={`btn-undo-${testId}`}
                  disabled={disabled}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">Undo Change</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-foreground hover:text-foreground"
                onClick={onClear}
                aria-label="Clear"
                data-testid={`btn-clear-${testId}`}
                disabled={disabled}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">Clear</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                className="h-6 gap-1 px-2 text-xs font-medium shrink-0"
                onClick={handleCopy}
                aria-label="Copy"
                data-testid={`btn-copy-${testId}`}
                disabled={disabled}
              >
                <span className="relative flex items-center h-3.5 w-3.5">
                  <Copy
                    className={`h-3.5 w-3.5 absolute inset-0 transition-all duration-200 ${copied ? "opacity-0 scale-75" : "opacity-100 scale-100"}`}
                  />
                  <Check
                    className={`h-3.5 w-3.5 absolute inset-0 transition-all duration-200 text-primary ${copied ? "opacity-100 scale-100" : "opacity-0 scale-75"}`}
                  />
                </span>
                {copied ? "Copied!" : "Copy"}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">Copy {label}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {showLineNumbers ? (
        <LineNumberedTextarea
          value={value}
          onChange={onChange}
          className={`${minHeight ?? "min-h-[80px]"} ${textareaClassName ?? ""}`}
          spellCheck={spellCheck}
          testId={`input-${testId}`}
          textareaRef={textareaRef}
        />
      ) : (
        <Textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`font-mono text-sm resize-y bg-transparent border border-border rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-border ${minHeight ?? "min-h-[80px]"} ${textareaClassName ?? ""}`}
          spellCheck={spellCheck}
          data-testid={`input-${testId}`}
        />
      )}

      {showWordCount && value.trim() && (
        <div className="text-xs font-mono text-muted-foreground/50 mt-1 text-right">
          {words} {words === 1 ? "word" : "words"} · {syllables}{" "}
          {syllables === 1 ? "syllable" : "syllables"}
        </div>
      )}
      {maxChars !== undefined && (
        <div
          className={`text-xs font-mono mt-1 text-right ${value.length > maxChars ? "text-red-500" : "text-muted-foreground/50"}`}
        >
          {value.length.toLocaleString()} / {maxChars.toLocaleString()} chars
        </div>
      )}
      <div {...liveRegionProps} data-testid={`live-region-${testId}`} />
    </div>
  );
}

const TIER_COLORS: Record<number, string> = {
  1: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  2: "bg-purple-500/10 text-purple-400 border-purple-500/20",
  3: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  4: "bg-orange-500/10 text-orange-400 border-orange-500/20",
};

const ELEMENT_TYPE_COLORS: Record<string, string> = {
  mood: "bg-pink-500/10 text-pink-400 border-pink-500/20",
  production: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
  "vocal elements": "bg-violet-500/10 text-violet-400 border-violet-500/20",
  genre: "bg-amber-500/10 text-amber-400 border-amber-500/20",
  instrument: "bg-teal-500/10 text-teal-400 border-teal-500/20",
  tempo: "bg-rose-500/10 text-rose-400 border-rose-500/20",
  structure: "bg-indigo-500/10 text-indigo-400 border-indigo-500/20",
};

function elementTypeColor(elementType: string | null): string {
  if (!elementType) return "bg-muted/30 text-muted-foreground border-border";
  return (
    ELEMENT_TYPE_COLORS[elementType.toLowerCase()] ??
    "bg-muted/30 text-muted-foreground border-border"
  );
}

function DebugTermsPanel({
  debugTerms,
  keywordStyles,
  open,
  onToggle,
  onAppendKeyword,
  onRemoveKeyword,
  onRefactorStyle,
  hasGenerated,
}: {
  debugTerms: DebugTerm[];
  keywordStyles: string;
  open: boolean;
  onToggle: () => void;
  onAppendKeyword: (keyword: string) => void;
  onRemoveKeyword: (keyword: string) => void;
  onRefactorStyle?: () => Promise<void>;
  hasGenerated: boolean;
}) {
  const [justAdded, setJustAdded] = useState<Set<number>>(new Set());
  const [justRemoved, setJustRemoved] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<"all" | "matched" | "unmatched">("all");
  const [groupByType, setGroupByType] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [isRefactoring, setIsRefactoring] = useState(false);

  useEffect(() => {
    if (!open) {
      setFilter("all");
      setGroupByType(false);
      setCategoryFilter(null);
    }
  }, [open]);

  const usedSet = new Set(
    keywordStyles
      .split(",")
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean),
  );
  const usedCount = debugTerms.filter((t) => usedSet.has(t.keyword.toLowerCase())).length;
  const unusedCount = debugTerms.length - usedCount;
  const filterCounts: Record<"all" | "matched" | "unmatched", number> = {
    all: debugTerms.length,
    matched: usedCount,
    unmatched: unusedCount,
  };

  const handleAppend = (term: DebugTerm) => {
    onAppendKeyword(term.keyword);
    setJustAdded((prev) => {
      const next = new Set(prev);
      next.add(term.id);
      return next;
    });
    setTimeout(() => {
      setJustAdded((prev) => {
        const next = new Set(prev);
        next.delete(term.id);
        return next;
      });
    }, 1200);
  };

  const handleRemove = (term: DebugTerm) => {
    setJustRemoved((prev) => {
      const next = new Set(prev);
      next.add(term.id);
      return next;
    });
    setTimeout(() => {
      onRemoveKeyword(term.keyword);
      setJustRemoved((prev) => {
        const next = new Set(prev);
        next.delete(term.id);
        return next;
      });
    }, 300);
  };

  return (
    <div className="mt-3 rounded-lg border border-border bg-background/30 overflow-hidden">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onToggle}
            aria-label="Toggle debug terms panel"
            className="w-full flex items-center gap-2 px-3 sm:px-4 py-2.5 text-left hover:bg-white/5 transition-colors min-w-0"
          >
            {open ? (
              <ChevronDown className="w-3.5 h-3.5 text-foreground shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-foreground shrink-0" />
            )}
            <Bug className="w-3.5 h-3.5 text-foreground shrink-0" />
            <span className="text-[11px] font-mono uppercase tracking-wider text-foreground truncate min-w-0">
              <span className="hidden sm:inline">Debug — Terms context</span>
              <span className="sm:hidden">Debug terms</span>
            </span>
            <span className="ml-auto text-[11px] font-mono text-foreground shrink-0 whitespace-nowrap">
              {usedCount}/{debugTerms.length} matched
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">
          {open ? "Hide" : "Show"} terms injected into AI context
        </TooltipContent>
      </Tooltip>

      {open && (
        <div className="border-t border-border px-3 sm:px-4 py-3 space-y-3">
          {debugTerms.length === 0 ? (
            <p className="text-[11px] font-mono text-foreground/50 italic">
              {hasGenerated
                ? "No Knowledge Base terms matched this prompt."
                : "Terms from your Knowledge Base will appear here after generation."}
            </p>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1 flex-wrap">
                {(["all", "matched", "unmatched"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider border transition-colors ${
                      filter === f
                        ? "bg-foreground/10 border-foreground/20 text-foreground"
                        : filterCounts[f] === 0
                          ? "border-transparent text-foreground/20 cursor-default"
                          : "border-transparent text-foreground/50 hover:text-foreground/80"
                    }`}
                  >
                    {f}{" "}
                    <span className={filter === f ? "opacity-60" : "opacity-50"}>
                      {filterCounts[f]}
                    </span>
                  </button>
                ))}
                <div className="ml-auto">
                  <button
                    type="button"
                    onClick={() => setGroupByType((v) => !v)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider border transition-colors ${
                      groupByType
                        ? "bg-foreground/10 border-foreground/20 text-foreground"
                        : "border-transparent text-foreground/50 hover:text-foreground/80"
                    }`}
                  >
                    Group
                  </button>
                </div>
              </div>
              {(() => {
                const categories = [
                  ...new Set(debugTerms.map((t) => t.elementType ?? "Other")),
                ].sort();
                if (categories.length < 2) return null;
                return (
                  <div className="flex items-center gap-1 flex-wrap">
                    {categoryFilter && (
                      <button
                        type="button"
                        onClick={() => setCategoryFilter(null)}
                        className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider border border-transparent text-foreground/50 hover:text-foreground/80 transition-colors"
                      >
                        All
                      </button>
                    )}
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat === categoryFilter ? null : cat)}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase tracking-wider border transition-colors ${
                          cat === categoryFilter
                            ? elementTypeColor(cat === "Other" ? null : cat) +
                              " ring-1 ring-current/30"
                            : "border-transparent text-foreground/40 hover:text-foreground/70 hover:border-border"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
          {(() => {
            const visible = debugTerms.filter((term) => {
              if (filter === "matched" && !usedSet.has(term.keyword.toLowerCase())) return false;
              if (filter === "unmatched" && usedSet.has(term.keyword.toLowerCase())) return false;
              if (categoryFilter && (term.elementType ?? "Other") !== categoryFilter) return false;
              return true;
            });

            const renderChip = (term: DebugTerm) => {
              const used = usedSet.has(term.keyword.toLowerCase());
              const added = justAdded.has(term.id);
              const removing = justRemoved.has(term.id);
              if (used) {
                return (
                  <button
                    key={term.id}
                    type="button"
                    onClick={() => handleRemove(term)}
                    title={`Click to remove from Keyword Styles${term.category ? ` · ${term.category}` : ""}${term.elementType ? ` · ${term.elementType}` : ""}${term.tier != null ? ` · T${term.tier}` : ""}`}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border cursor-pointer transition-all ${
                      removing
                        ? "bg-destructive/10 border-destructive/30 text-destructive/70 opacity-50"
                        : "bg-primary/10 border-primary/30 text-primary hover:bg-destructive/10 hover:border-destructive/30 hover:text-destructive"
                    }`}
                  >
                    {removing ? (
                      <X className="w-2.5 h-2.5 shrink-0" />
                    ) : (
                      <Check className="w-2.5 h-2.5 shrink-0" />
                    )}
                    <span>{term.keyword}</span>
                    {term.elementType && !groupByType && (
                      <span
                        className={`px-1 rounded text-[9px] border ml-0.5 ${elementTypeColor(term.elementType)}`}
                      >
                        {term.elementType}
                      </span>
                    )}
                    {term.tier != null && (
                      <span
                        className={`px-1 rounded text-[9px] border ml-0.5 ${TIER_COLORS[term.tier] ?? "text-muted-foreground border-border"}`}
                      >
                        T{term.tier}
                      </span>
                    )}
                  </button>
                );
              }
              return (
                <button
                  key={term.id}
                  type="button"
                  onClick={() => handleAppend(term)}
                  title={`Click to add to Keyword Styles${term.category ? ` · ${term.category}` : ""}${term.elementType ? ` · ${term.elementType}` : ""}${term.tier != null ? ` · T${term.tier}` : ""}`}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border transition-all cursor-pointer ${
                    added
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400 ring-1 ring-emerald-500/30"
                      : "bg-background/40 border-border text-foreground/60 hover:border-foreground/30 hover:text-foreground hover:bg-foreground/5"
                  }`}
                >
                  {added ? (
                    <Check className="w-2.5 h-2.5 shrink-0" />
                  ) : (
                    <Plus className="w-2.5 h-2.5 shrink-0 opacity-0 group-hover:opacity-100" />
                  )}
                  <span>{term.keyword}</span>
                  {term.elementType && !groupByType && (
                    <span
                      className={`px-1 rounded text-[9px] border ml-0.5 ${elementTypeColor(term.elementType)}`}
                    >
                      {term.elementType}
                    </span>
                  )}
                  {term.tier != null && (
                    <span
                      className={`px-1 rounded text-[9px] border ml-0.5 ${TIER_COLORS[term.tier] ?? "text-muted-foreground border-border"}`}
                    >
                      T{term.tier}
                    </span>
                  )}
                </button>
              );
            };

            if (!groupByType) {
              return <div className="flex flex-wrap gap-1.5">{visible.map(renderChip)}</div>;
            }

            const groups = new Map<string, DebugTerm[]>();
            for (const term of visible) {
              const key = term.elementType ?? "Other";
              if (!groups.has(key)) groups.set(key, []);
              groups.get(key)!.push(term);
            }

            return (
              <div className="space-y-3">
                {[...groups.entries()].map(([groupName, terms]) => (
                  <div key={groupName}>
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCategoryFilter(groupName === categoryFilter ? null : groupName)
                        }
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase tracking-wider border transition-colors ${elementTypeColor(groupName === "Other" ? null : groupName)} ${groupName === categoryFilter ? "ring-1 ring-current/30" : "hover:opacity-80"}`}
                      >
                        {groupName}
                      </button>
                      <span className="text-[9px] font-mono text-foreground/30">
                        {terms.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">{terms.map(renderChip)}</div>
                  </div>
                ))}
              </div>
            );
          })()}

          {usedCount > 0 && onRefactorStyle && (
            <div className="pt-1 border-t border-border">
              <button
                type="button"
                data-testid="btn-refactor-style"
                disabled={isRefactoring}
                onClick={async () => {
                  setIsRefactoring(true);
                  try {
                    await onRefactorStyle();
                  } finally {
                    setIsRefactoring(false);
                  }
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono border border-primary/30 text-primary/70 hover:text-primary hover:border-primary/50 hover:bg-primary/5 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isRefactoring ? (
                  <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3 shrink-0" />
                )}
                {isRefactoring ? "Refactoring…" : "Refactor Style Description"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ChatLoadingBubble() {
  const { phrase, visible } = useCyclingPhrase(LOADING_PHRASES, 2500, true);
  return (
    <div className="flex justify-start">
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="bg-card border border-border px-5 py-4 rounded-2xl rounded-tl-sm flex items-center gap-3 text-muted-foreground text-sm"
      >
        <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden="true" />
        <span
          className={`transition-opacity duration-200 ${visible ? "opacity-100" : "opacity-0"}`}
        >
          {phrase}
        </span>
      </div>
    </div>
  );
}

type TitleEntry = { id: string; value: string };

function newTitleId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

function toTitleEntries(strs: string[]): TitleEntry[] {
  return strs.map((value) => ({ id: newTitleId(), value }));
}

function TitleOptionsBox({
  titleOptions,
  selectedId,
  autoUpdate,
  onToggleAutoUpdate,
  onSelect,
  onEdit,
  onClear,
  disabled,
  undoAvailable,
  onUndo,
}: {
  titleOptions: TitleEntry[];
  selectedId: string | null;
  autoUpdate: boolean;
  onToggleAutoUpdate: (val: boolean) => void;
  onSelect: (id: string, title: string) => void;
  onEdit: (id: string, value: string) => void;
  onClear: () => void;
  disabled?: boolean;
  undoAvailable?: boolean;
  onUndo?: () => void;
}) {
  const inputRefsMap = useRef<Map<string, HTMLInputElement | null>>(new Map());
  const lastFocusedId = useRef<string | null>(null);
  const [copiedTitleId, setCopiedTitleId] = useState<string | null>(null);

  const titleLiveRegionRef = useRef<HTMLDivElement | null>(null);
  const prevTitleOptionsKeyRef = useRef(titleOptions.map((e) => e.value).join("\x00"));
  const prevSelectedIdRef = useRef(selectedId);

  useEffect(() => {
    const prevKey = prevTitleOptionsKeyRef.current;
    const nextKey = titleOptions.map((e) => e.value).join("\x00");
    const prevSel = prevSelectedIdRef.current;
    prevTitleOptionsKeyRef.current = nextKey;
    prevSelectedIdRef.current = selectedId;
    if (!titleLiveRegionRef.current) return;
    if (titleOptions.length > 0 && nextKey !== prevKey) {
      titleLiveRegionRef.current.textContent = `Song title options updated, ${titleOptions.length} options available`;
    } else if (selectedId !== null && selectedId !== prevSel) {
      const selected = titleOptions.find((e) => e.id === selectedId);
      titleLiveRegionRef.current.textContent = `Selected title: ${selected?.value ?? ""}`;
    }
  }, [titleOptions, selectedId]);

  const handlePickerInsert = (char: string) => {
    const id = lastFocusedId.current;
    const el = id !== null ? (inputRefsMap.current.get(id) ?? null) : null;
    if (el !== null && id !== null) {
      insertAtCursor({ current: el } as React.RefObject<HTMLInputElement>, char, (val) =>
        onEdit(id, val),
      );
    }
  };

  const handleCopyTitle = (e: React.MouseEvent, id: string, title: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(title);
    setCopiedTitleId(id);
    setTimeout(() => setCopiedTitleId(null), 2000);
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card/50 p-4">
      <div className="flex items-center justify-between gap-2 min-w-0 border-b border-border pb-2">
        <label className="text-xs uppercase tracking-wider text-foreground font-bold min-w-0 truncate">
          Song Title Options:
        </label>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs text-muted-foreground">Change</span>
          <Switch
            checked={autoUpdate}
            onCheckedChange={onToggleAutoUpdate}
            aria-label="Auto-update Song Title Options"
            data-testid="toggle-title"
          />
          {titleOptions.length > 0 && (
            <EmojiSymbolPicker onInsert={handlePickerInsert} disabled={disabled} />
          )}
          {undoAvailable && onUndo && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-foreground"
                  onClick={onUndo}
                  aria-label="Undo change"
                  data-testid="btn-undo-title"
                  disabled={disabled}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">Undo Change</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-foreground hover:text-foreground"
                onClick={onClear}
                aria-label="Clear"
                data-testid="btn-clear-title"
                disabled={disabled}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">Clear titles</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {titleOptions.length === 0 ? (
        <p className="text-[12px] font-mono text-foreground/50 italic py-2 px-1">
          Titles will appear here after the first generation.
        </p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {titleOptions.map((entry, i) => (
            <div
              key={entry.id}
              onClick={() => onSelect(entry.id, entry.value)}
              className={`flex items-center gap-2 rounded-md px-2 py-1.5 cursor-pointer transition-colors group ${
                selectedId === entry.id
                  ? "bg-primary/10 border border-primary/30"
                  : "border border-transparent hover:bg-muted/50"
              }`}
            >
              <div
                className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
                  selectedId === entry.id
                    ? "bg-primary"
                    : "bg-foreground/20 group-hover:bg-foreground/40"
                }`}
              />
              <input
                ref={(el) => {
                  inputRefsMap.current.set(entry.id, el);
                }}
                type="text"
                value={entry.value}
                onChange={(e) => {
                  e.stopPropagation();
                  onEdit(entry.id, e.target.value);
                }}
                onClick={(e) => e.stopPropagation()}
                onFocus={() => {
                  lastFocusedId.current = entry.id;
                  onSelect(entry.id, entry.value);
                }}
                className={`flex-1 bg-transparent text-sm font-mono border-none outline-none focus:outline-none min-w-0 ${
                  selectedId === entry.id ? "text-foreground" : "text-foreground/70"
                }`}
                data-testid={`title-option-${i}`}
              />
              {selectedId === entry.id && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 shrink-0 text-foreground hover:text-foreground"
                      onClick={(e) => handleCopyTitle(e, entry.id, entry.value)}
                      aria-label="Copy title"
                      data-testid={`btn-copy-title-${i}`}
                      disabled={disabled}
                    >
                      <span className="relative flex items-center h-3.5 w-3.5">
                        <Copy
                          className={`h-3.5 w-3.5 absolute inset-0 transition-all duration-200 ${copiedTitleId === entry.id ? "opacity-0 scale-75" : "opacity-100 scale-100"}`}
                        />
                        <Check
                          className={`h-3.5 w-3.5 absolute inset-0 transition-all duration-200 text-primary ${copiedTitleId === entry.id ? "opacity-100 scale-100" : "opacity-0 scale-75"}`}
                        />
                      </span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">Copy title</TooltipContent>
                </Tooltip>
              )}
            </div>
          ))}
        </div>
      )}
      <div ref={titleLiveRegionRef} aria-live="polite" aria-atomic="true" className="sr-only" />
    </div>
  );
}

const LYRICS_CHAR_LIMIT = 5000;
const LYRICS_OVER_LIMIT_DESCRIPTION =
  "Your lyrics exceed the limit. They may be truncated or rejected when pasted into Suno.";

const SUNO_TITLE_LIMIT = 80;
const SUNO_STYLE_LIMIT = 1000;
const SUNO_STYLE_DESCRIPTION_LIMIT = 1000;

function SunoFieldRow({
  label,
  value,
  limitNote,
  overLimit,
  overLimitMessage,
  sourceLength,
}: {
  label: string;
  value: string;
  limitNote?: string;
  overLimit?: boolean;
  overLimitMessage?: string;
  sourceLength?: number;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const displayLength = sourceLength ?? value.length;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs uppercase tracking-wider text-foreground font-bold">{label}</span>
        <div className="flex items-center gap-1.5">
          {limitNote && (
            <span
              className={`text-[10px] font-mono ${overLimit ? "text-red-400" : "text-muted-foreground/60"}`}
            >
              {displayLength.toLocaleString()} / {limitNote}
            </span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-foreground hover:text-foreground"
                onClick={handleCopy}
                aria-label={`Copy ${label}`}
              >
                <span className="relative flex items-center h-3.5 w-3.5">
                  <Copy
                    className={`h-3.5 w-3.5 absolute inset-0 transition-all duration-200 ${copied ? "opacity-0 scale-75" : "opacity-100 scale-100"}`}
                  />
                  <Check
                    className={`h-3.5 w-3.5 absolute inset-0 transition-all duration-200 text-primary ${copied ? "opacity-100 scale-100" : "opacity-0 scale-75"}`}
                  />
                </span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">Copy {label}</TooltipContent>
          </Tooltip>
        </div>
      </div>
      {overLimit && (
        <p className="text-[11px] text-red-400 font-mono">
          {overLimitMessage ?? `Exceeds Suno's limit — content may be truncated or rejected.`}
        </p>
      )}
      <div
        className={`rounded-md border px-3 py-2 text-sm font-mono whitespace-pre-wrap break-words select-text bg-background/40 ${overLimit ? "border-red-500/40" : "border-border"}`}
      >
        {value || <span className="text-muted-foreground/40 italic">—</span>}
      </div>
    </div>
  );
}

type SunoMode = "create" | "remix" | "cover";
type VocalGender = "male" | "female";

const SUNO_MODE_LABELS: Record<SunoMode, string> = {
  create: "Create",
  remix: "Remix",
  cover: "Cover",
};

const SUNO_SETTINGS_LS_KEY = "lyric-loom-suno-settings";

function readSunoSettings(): Partial<{
  mode: SunoMode;
  vocalGender: VocalGender | null;
  weirdness: number;
  styleInfluence: number;
  audioInfluence: number;
}> {
  try {
    const raw = localStorage.getItem(SUNO_SETTINGS_LS_KEY);
    return raw ? (JSON.parse(raw) as ReturnType<typeof readSunoSettings>) : {};
  } catch {
    return {};
  }
}

function SunoSliderRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-foreground">{label}</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="h-3.5 w-3.5 text-muted-foreground/60 cursor-default" />
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-56 text-center text-xs">
              {hint}
            </TooltipContent>
          </Tooltip>
        </div>
        <div className="flex items-center gap-1">
          <input
            type="number"
            min={0}
            max={100}
            value={value}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              if (!isNaN(n)) onChange(Math.min(100, Math.max(0, n)));
            }}
            className="w-12 rounded border border-border bg-background/60 px-1.5 py-0.5 text-right text-xs font-mono focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <span className="text-xs text-muted-foreground">%</span>
        </div>
      </div>
      <Slider min={0} max={100} step={1} value={[value]} onValueChange={([v]) => onChange(v)} />
    </div>
  );
}

function SendToSunoModal({
  open,
  onClose,
  title,
  keywordStyles,
  styleDescription,
  lyrics,
  lyricsCharLimit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  keywordStyles: string;
  styleDescription: string;
  lyrics: string;
  lyricsCharLimit: number;
}) {
  const [mode, setMode] = useState<SunoMode>(() => readSunoSettings().mode ?? "create");
  const [vocalGender, setVocalGender] = useState<VocalGender | null>(
    () => readSunoSettings().vocalGender ?? null,
  );
  const [weirdness, setWeirdness] = useState(() => readSunoSettings().weirdness ?? 20);
  const [styleInfluence, setStyleInfluence] = useState(
    () => readSunoSettings().styleInfluence ?? 80,
  );
  const [audioInfluence, setAudioInfluence] = useState(
    () => readSunoSettings().audioInfluence ?? 50,
  );
  const prevMode = useRef<SunoMode>(mode);

  useEffect(() => {
    if (mode === "cover" && prevMode.current !== "cover") {
      setWeirdness(50);
      setStyleInfluence(50);
      setAudioInfluence(25);
    } else if (mode !== "cover" && prevMode.current === "cover") {
      setWeirdness(20);
      setStyleInfluence(80);
    }
    prevMode.current = mode;
  }, [mode]);

  useEffect(() => {
    localStorage.setItem(
      SUNO_SETTINGS_LS_KEY,
      JSON.stringify({ mode, vocalGender, weirdness, styleInfluence, audioInfluence }),
    );
  }, [mode, vocalGender, weirdness, styleInfluence, audioInfluence]);

  const sunoTitle = title.slice(0, SUNO_TITLE_LIMIT);
  const sunoStyle = keywordStyles.slice(0, SUNO_STYLE_LIMIT);
  const sunoStyleDescription = styleDescription.slice(0, SUNO_STYLE_DESCRIPTION_LIMIT);
  const titleOverLimit = title.length > SUNO_TITLE_LIMIT;
  const styleOverLimit = keywordStyles.length > SUNO_STYLE_LIMIT;
  const styleDescriptionOverLimit = styleDescription.length > SUNO_STYLE_DESCRIPTION_LIMIT;
  const lyricsOverLimit = lyrics.length > lyricsCharLimit;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border shrink-0 pr-12">
          <DialogTitle className="text-base font-semibold flex items-center gap-2">
            <ExternalLink className="w-4 h-4 text-primary" />
            Send to Suno
          </DialogTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Copy each field below, then paste into{" "}
            <a
              href="https://suno.com/create"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground transition-colors"
            >
              suno.com/create
            </a>
            .
          </p>
        </DialogHeader>

        {/* Mode selector */}
        <div className="px-6 pt-5 pb-0">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60 font-semibold mb-2">
            Mode
          </p>
          <Tabs value={mode} onValueChange={(v) => setMode(v as SunoMode)} className="w-full">
            <TabsList className="w-full">
              {(["create", "remix", "cover"] as SunoMode[]).map((m) => (
                <TabsTrigger key={m} value={m} className="flex-1 text-xs">
                  {SUNO_MODE_LABELS[m]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          {mode === "cover" && (
            <p className="mt-2 text-[11px] text-muted-foreground/70 leading-snug">
              Slider defaults are set to recommended values for changing lyrics while keeping the
              same melody.
            </p>
          )}
        </div>

        {/* Song fields */}
        <div className="px-6 py-5 flex flex-col gap-5">
          <SunoFieldRow
            label="Song Title"
            value={sunoTitle}
            limitNote={`${SUNO_TITLE_LIMIT} chars`}
            overLimit={titleOverLimit}
            sourceLength={title.length}
            overLimitMessage={`Suno caps song titles at ${SUNO_TITLE_LIMIT} characters — the copied text is already trimmed to fit.`}
          />

          <SunoFieldRow
            label="Style (Description)"
            value={sunoStyleDescription}
            limitNote={`${SUNO_STYLE_DESCRIPTION_LIMIT} chars`}
            overLimit={styleDescriptionOverLimit}
            sourceLength={styleDescription.length}
            overLimitMessage={`Suno caps style descriptions at ${SUNO_STYLE_DESCRIPTION_LIMIT} characters — the copied text is already trimmed to fit.`}
          />

          <SunoFieldRow
            label="Style (Keywords)"
            value={sunoStyle}
            limitNote={`${SUNO_STYLE_LIMIT} chars`}
            overLimit={styleOverLimit}
            sourceLength={keywordStyles.length}
            overLimitMessage={`Suno caps style at ${SUNO_STYLE_LIMIT} characters — the copied text is already trimmed to fit.`}
          />

          <SunoFieldRow
            label="Lyrics"
            value={lyrics}
            limitNote={`${lyricsCharLimit.toLocaleString()} chars`}
            overLimit={lyricsOverLimit}
            overLimitMessage={LYRICS_OVER_LIMIT_DESCRIPTION}
          />
        </div>

        {/* Optional settings */}
        <div className="px-6 pb-5 border-t border-border pt-5 flex flex-col gap-5">
          <p className="text-sm font-semibold text-foreground underline">
            More Options - Settings: (suggested)
          </p>

          {/* Vocal Gender */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-foreground">Vocal Gender</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Info className="h-3.5 w-3.5 text-muted-foreground/60 cursor-default" />
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-56 text-center text-xs">
                  Influences but does not guarantee the voice type Suno uses.
                </TooltipContent>
              </Tooltip>
            </div>
            <RadioGroup
              value={vocalGender ?? ""}
              onValueChange={(v) => setVocalGender((v as VocalGender) || null)}
              className="flex gap-3"
            >
              {(["male", "female"] as VocalGender[]).map((g) => (
                <label key={g} className="flex items-center gap-2 cursor-pointer select-none">
                  <RadioGroupItem value={g} id={`gender-${g}`} />
                  <span className="text-xs capitalize text-foreground">{g}</span>
                </label>
              ))}
            </RadioGroup>
            {vocalGender === null && (
              <p className="text-[11px] text-muted-foreground/50">No preference selected.</p>
            )}
          </div>

          {/* Weirdness */}
          <SunoSliderRow
            label="Weirdness"
            hint="Controls how experimental and unconventional the generated music sounds."
            value={weirdness}
            onChange={setWeirdness}
          />

          {/* Style Influence */}
          <SunoSliderRow
            label="Style Influence"
            hint="Controls how closely Suno follows your style prompt when generating music."
            value={styleInfluence}
            onChange={setStyleInfluence}
          />

          {/* Audio Influence — Cover only */}
          {mode === "cover" && (
            <SunoSliderRow
              label="Audio Influence"
              hint="How much the original audio influences the cover. Higher values stay closer to the source."
              value={audioInfluence}
              onChange={setAudioInfluence}
            />
          )}
        </div>

        <div className="px-6 pb-6 shrink-0">
          <Button
            className="w-full gap-2"
            onClick={() => window.open("https://suno.com/create", "_blank", "noopener,noreferrer")}
          >
            <ExternalLink className="h-4 w-4" />
            Open Suno
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ChatPage() {
  const prefs = useUserPreferences();
  const [, navigate] = useLocation();
  const [input, setInput] = useState(() => {
    try {
      const pending = sessionStorage.getItem(LINEAGE_USE_PROMPT_KEY);
      if (pending) {
        sessionStorage.removeItem(LINEAGE_USE_PROMPT_KEY);
        return pending;
      }
    } catch {}
    if (prefs.autoSave && !peekStudioLoad()) {
      try {
        const saved = localStorage.getItem(AUTO_SAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { input?: unknown };
          if (typeof parsed.input === "string") return parsed.input;
        }
      } catch {}
    }
    return "";
  });
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<ChatRequestModel>(() => {
    if (prefs.autoSave && !peekStudioLoad()) {
      try {
        const saved = localStorage.getItem(AUTO_SAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { selectedModel?: unknown };
          if (typeof parsed.selectedModel === "string") {
            return parsed.selectedModel as ChatRequestModel;
          }
        }
      } catch {}
    }
    return DEFAULT_MODEL as ChatRequestModel;
  });
  const [interactions, setInteractions] = useState<Interaction[]>(() => {
    if (peekStudioLoad()) return [];
    if (prefs.autoSave) {
      try {
        const saved = localStorage.getItem(AUTO_SAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { interactions?: Interaction[] };
          return (parsed.interactions ?? []).map((ix) =>
            ix.status === "loading" ? { ...ix, status: "error" as const } : ix,
          );
        }
      } catch {}
    }
    return [];
  });
  // Tracks whether any auto-save localStorage parse failed during state initialisation.
  // Checked in the mount useEffect to fire a toast after hooks are fully set up.
  const autoSaveErrorRef = useRef(false);
  const [outputs, setOutputs] = useState<OutputFields>(() => {
    const loaded = peekStudioLoad();
    if (loaded) {
      const firstTitle = loaded.songTitle.split("\n").filter(Boolean)[0] ?? loaded.songTitle;
      return {
        songTitle: firstTitle,
        keywordStyles: loaded.keywordStyles,
        lyrics: loaded.lyrics,
        styleDescription: loaded.styleDescription,
        excludeStyles: loaded.excludeStyles ?? "",
      };
    }
    if (prefs.autoSave) {
      try {
        const saved = localStorage.getItem(AUTO_SAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { outputs?: OutputFields };
          const raw = parsed.outputs ?? (parsed as OutputFields);
          const firstTitle =
            (raw.songTitle ?? "").split("\n").filter(Boolean)[0] ?? raw.songTitle ?? "";
          return { ...raw, songTitle: firstTitle, excludeStyles: raw.excludeStyles ?? "" };
        }
      } catch {
        autoSaveErrorRef.current = true;
      }
    }
    return {
      songTitle: "",
      keywordStyles: "",
      lyrics: "",
      styleDescription: "",
      excludeStyles: "",
    };
  });
  const [notes, setNotes] = useState<string>(() => {
    const loaded = peekStudioLoad();
    if (loaded) return loaded.notes;
    if (prefs.autoSave) {
      try {
        const saved = localStorage.getItem(AUTO_SAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { notes?: string };
          return parsed.notes ?? "";
        }
      } catch {
        autoSaveErrorRef.current = true;
      }
    }
    return "";
  });
  // Studio dirty tracking: snapshot of the editable surface (outputs + notes)
  // captured at mount and reset whenever the user saves the song or starts a
  // fresh draft. Wired into NavigationGuardContext via useUnsavedChangesGuard
  // so sidebar nav and tab close prompt before discarding edits.
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    JSON.stringify({ outputs, notes }),
  );
  const currentSnapshot = JSON.stringify({ outputs, notes });
  const studioDirty = currentSnapshot !== savedSnapshot;
  // flushAutosaveRef is populated below; the closure here only reads
  // `.current` at navigation time, by which point the ref is initialized.
  const flushAutosaveRef = useRef<(() => void) | null>(null);
  const studioBeforeNavigate = useCallback(() => {
    flushAutosaveRef.current?.();
  }, []);
  // With autosave on we suppress only the in-app sidebar/palette dialog —
  // pending edits are flushed silently on navigation (see flushAutosave
  // below). The `beforeunload` listener keeps firing from the real
  // `studioDirty` flag so closing the tab / hitting refresh still warns
  // before unsynced edits are dropped. Without autosave the dialog fires
  // as before, but now reads "Studio Session" instead of the stale
  // hard-coded "Settings" label.
  useUnsavedChangesGuard(studioDirty, "Studio Session", {
    onBeforeNavigate: studioBeforeNavigate,
    suppressInAppGuard: prefs.autoSave,
  });
  const markStudioSaved = useCallback(
    (nextOutputs: OutputFields = outputs, nextNotes: string = notes) => {
      setSavedSnapshot(JSON.stringify({ outputs: nextOutputs, notes: nextNotes }));
    },
    [outputs, notes],
  );
  // Refs mirror notes / markStudioSaved for use inside long-lived effects
  // (e.g. the BroadcastChannel subscription) that must not resubscribe on
  // every keystroke. Plain closures would either go stale or force the
  // channel to be torn down on each render.
  const notesRef = useRef(notes);
  const markStudioSavedRef = useRef(markStudioSaved);
  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);
  useEffect(() => {
    markStudioSavedRef.current = markStudioSaved;
  }, [markStudioSaved]);

  const [titleOptions, setTitleOptions] = useState<TitleEntry[]>(() => {
    const loaded = peekStudioLoad();
    if (loaded) return toTitleEntries(loaded.songTitle.split("\n").filter(Boolean));
    if (prefs.autoSave) {
      try {
        const saved = localStorage.getItem(AUTO_SAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { outputs?: OutputFields };
          const raw = parsed.outputs ?? (parsed as OutputFields);
          return toTitleEntries((raw.songTitle ?? "").split("\n").filter(Boolean));
        }
      } catch {
        autoSaveErrorRef.current = true;
      }
    }
    return [];
  });
  const [selectedTitleId, setSelectedTitleId] = useState<string | null>(null);

  const [toggles, setToggles] = useState<OutputToggles>({
    songTitle: true,
    keywordStyles: true,
    lyrics: true,
    styleDescription: true,
    excludeStyles: true,
  });
  const [loadedSongId] = useState<number | null>(() => peekStudioLoad()?.id ?? null);
  // Captured synchronously during render (before any effects fire) so the
  // restore-on-mount effect can still detect a library load even after the
  // consume effect has cleared the sessionStorage payload.
  const hadLibraryLoadRef = useRef(peekStudioLoad() !== null);
  const [debugTerms, setDebugTerms] = useState<DebugTerm[]>(() => {
    if (peekStudioLoad()) return [];
    if (prefs.autoSave) {
      try {
        const saved = localStorage.getItem(AUTO_SAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { debugTerms?: DebugTerm[] };
          return parsed.debugTerms ?? [];
        }
      } catch {}
    }
    return [];
  });
  const [debugPanelOpen, setDebugPanelOpen] = useState(() => {
    if (peekStudioLoad()) return false;
    if (prefs.autoSave) {
      try {
        const saved = localStorage.getItem(AUTO_SAVE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { debugPanelOpen?: boolean };
          return parsed.debugPanelOpen ?? false;
        }
      } catch {}
    }
    return false;
  });
  const [lastAutoSave, setLastAutoSave] = useState<Date | null>(null);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [showNewChatConfirm, setShowNewChatConfirm] = useState(false);
  const [pendingModelChange, setPendingModelChange] = useState<string | null>(null);
  const [sunoModalOpen, setSunoModalOpen] = useState(false);
  const [activeBranchId, setActiveBranchId] = useState<number | null>(null);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  // Per-session cliché filter override. null = use saved setting; boolean = session override.
  const [sessionFilterCliches, setSessionFilterCliches] = useState<boolean | null>(null);
  const [quickAnswer, setQuickAnswer] = useState(false);

  // Snapshot of each output field captured just before an AI stream begins,
  // enabling single-level "Undo Change" per box. null = no pending undo.
  type PreChangeSnapshot = { [K in keyof OutputFields]: string | null };
  const [preChangeSnapshot, setPreChangeSnapshot] = useState<PreChangeSnapshot>({
    songTitle: null,
    keywordStyles: null,
    lyrics: null,
    styleDescription: null,
    excludeStyles: null,
  });
  // Ref so doSend (inside submitPrompt's closure) always reads the latest outputs.
  const outputsRef = useRef(outputs);
  useEffect(() => {
    outputsRef.current = outputs;
  }, [outputs]);

  const { data: branchList = [] } = useListBranches(loadedSongId ?? 0, {
    query: { queryKey: getListBranchesQueryKey(loadedSongId ?? 0), enabled: loadedSongId != null },
  });
  const activeBranchName = branchList.find((b) => b.id === activeBranchId)?.name ?? "Main";

  const scrollRef = useRef<HTMLDivElement>(null);
  const lyricsRef = useRef<HTMLDivElement>(null);
  const branchIdRef = useRef<number | null>(null);
  const lyricsValueRef = useRef<string>("");
  const isMobile = useIsMobile();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);
  const togglesRef = useRef<OutputToggles>(toggles);
  const hasScrolledRef = useRef(false);
  const keywordsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const styleDescTextareaRef = useRef<HTMLTextAreaElement>(null);
  const lyricsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const warnedSongsRef = useRef<Set<string>>(new Set());
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const rateLimit = useRateLimit();

  useEffect(() => {
    if (autoSaveErrorRef.current) {
      toast({
        title: "Session restore failed",
        description:
          "Your saved session could not be restored (data may be corrupted). Starting with blank fields.",
        variant: "destructive",
      });
    }
    const payload = consumeStudioLoadPayload();
    if (payload) {
      try {
        const previewTitle = payload.songTitle.split("\n")[0] || "Song";
        toast({
          title: "Loaded from Song Library",
          description: `"${previewTitle}" is ready to edit in Studio.`,
        });
      } catch {}
    }
    // `toast` and `autoSaveErrorRef` are stable references that never change identity;
    // listing them would cause no extra runs but the exhaustive-deps rule flags them anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for lyrics pushed from Variant Forge in another tab via BroadcastChannel.
  // Same-tab navigation is handled by the localStorage fallback in handleSendToStudio.
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(STUDIO_SYNC_CHANNEL);
      ch.onmessage = (e: MessageEvent<{ lyrics?: string; targetTabId?: string }>) => {
        // If the sender scoped this message to a specific Studio tab, ignore it
        // when this tab is not the intended target. This prevents a "Send to
        // Studio" action in one tab from clobbering another open Studio tab.
        const myTabId = (() => {
          try {
            return sessionStorage.getItem("lyric-loom-tab-id");
          } catch {
            return null;
          }
        })();
        if (e.data.targetTabId && myTabId && e.data.targetTabId !== myTabId) return;
        if (typeof e.data?.lyrics === "string") {
          const incoming = e.data.lyrics;
          setOutputs((prev) => {
            const next = { ...prev, lyrics: incoming };
            // External load (e.g. Send to Studio from another tab) — reset
            // the dirty baseline so the user is not prompted for a load.
            // Use refs so this effect can stay mounted-once without
            // resubscribing the BroadcastChannel on every notes/save change.
            markStudioSavedRef.current(next, notesRef.current);
            return next;
          });
        }
      };
    } catch {}
    return () => {
      try {
        ch?.close();
      } catch {}
    };
  }, []);

  useEffect(() => {
    togglesRef.current = toggles;
  }, [toggles]);

  const sendMessageMutation = useSendChatMessage();
  const saveSongMutation = useSaveSong();
  const { getToken } = useAuth();
  const [isStreaming, setIsStreaming] = useState(false);
  const streamAbortRef = useRef<AbortController | null>(null);
  const isGenerating = isStreaming || sendMessageMutation.isPending;
  // Stable ref always pointing to the latest submitPrompt closure — used by
  // the model-change restart path to call submitPrompt after React has
  // committed the isStreaming=false state update.
  const submitPromptRef = useRef<
    | ((override?: { promptText: string; model: string; quickAnswer?: boolean }) => Promise<void>)
    | null
  >(null);

  useEffect(() => {
    return () => {
      try {
        streamAbortRef.current?.abort();
      } catch {}
    };
  }, []);

  const cancelStreaming = useCallback(() => {
    try {
      streamAbortRef.current?.abort();
    } catch {}
    streamAbortRef.current = null;
    setIsStreaming(false);
  }, []);

  // Stable client-generated ID for the unsaved draft session. Generation
  // records produced under this id will be linked back to the song the moment
  // it is first saved (see saveSongMutation below).
  const draftSessionIdRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  // ID of the most recent generation_record returned by /chat — used to link
  // snapshots and the saved song's initial snapshot back to the right record.
  const [latestGenerationRecordId, setLatestGenerationRecordId] = useState<number | null>(null);
  const latestGenerationRecordIdRef = useRef<number | null>(null);
  // Tracks the snapshot that represents the current lyrics on this branch.
  // Stores { id, lyrics } so the derived snapshotId auto-nullifies whenever
  // the user edits lyrics away from what the snapshot captured — preventing
  // stale parentSnapshotId from being sent on branch creation.
  // Set when: "Before AI rewrite" snapshot is created or user restores from
  // a specific snapshot (onRestore). Cleared on branch switch/load.
  const [latestActiveSnapshot, setLatestActiveSnapshot] = useState<{
    id: number;
    lyrics: string;
  } | null>(null);
  // Derived: null if current lyrics have diverged from the snapshot's lyrics.
  const latestActiveSnapshotId =
    latestActiveSnapshot?.lyrics === outputs.lyrics ? (latestActiveSnapshot?.id ?? null) : null;
  useEffect(() => {
    latestGenerationRecordIdRef.current = latestGenerationRecordId;
  }, [latestGenerationRecordId]);

  const [lyricsContextMenu, setLyricsContextMenu] = useState<{
    position: ContextMenuPosition;
    items: ContextMenuEntry[];
  } | null>(null);
  const [genDetailsRecordId, setGenDetailsRecordId] = useState<number | null>(null);
  const updateSongMutation = useUpdateSong();
  const updateSettingsMutation = useUpdateSettings();

  const hydrateLatestRecordForBranch = (bid: number) => {
    if (loadedSongId == null) {
      setLatestGenerationRecordId(null);
      return;
    }
    getSongLineage(loadedSongId)
      .then((lineage) => {
        const recordsOnBranch = lineage.nodes
          .filter((n) => n.kind === "record" && n.branchId === bid && n.createdAt)
          .sort((a, b) => (a.createdAt! < b.createdAt! ? 1 : -1));
        const latest = recordsOnBranch[0];
        setLatestGenerationRecordId(latest ? latest.id : null);
      })
      .catch(() => setLatestGenerationRecordId(null));
  };

  const ensureMainBranchMutation = useEnsureMainBranch({
    mutation: {
      onSuccess: (branch) => {
        try {
          const stored = sessionStorage.getItem(STUDIO_BRANCH_KEY);
          if (stored) {
            sessionStorage.removeItem(STUDIO_BRANCH_KEY);
            const requested = parseInt(stored, 10);
            if (!isNaN(requested) && requested !== branch.id) {
              setActiveBranchId(requested);
              setLatestGenerationRecordId(null);
              setLatestActiveSnapshot(null);
              listSnapshots(requested)
                .then((snaps) => {
                  const latest = snaps[0];
                  if (latest) {
                    setOutputs((prev) => {
                      const next = { ...prev, lyrics: latest.lyrics };
                      markStudioSaved(next, notes);
                      return next;
                    });
                    setLatestActiveSnapshot({ id: latest.id, lyrics: latest.lyrics });
                  }
                })
                .catch(() => {});
              hydrateLatestRecordForBranch(requested);
              return;
            }
          }
        } catch {}
        setActiveBranchId(branch.id);
        setLatestGenerationRecordId(null);
        setLatestActiveSnapshot(null);
        hydrateLatestRecordForBranch(branch.id);
      },
    },
  });

  const modelInitializedRef = useRef(false);

  useEffect(() => {
    if (!modelInitializedRef.current && prefs.defaultModel) {
      modelInitializedRef.current = true;
      setSelectedModel(prefs.defaultModel as ChatRequestModel);
    }
  }, [prefs.defaultModel]);

  // Initialise the per-session cliché filter from the saved setting (once prefs load).
  const filterClichesInitializedRef = useRef(false);
  useEffect(() => {
    if (!filterClichesInitializedRef.current && prefs.filterCliches !== undefined) {
      filterClichesInitializedRef.current = true;
      setSessionFilterCliches(prefs.filterCliches);
    }
  }, [prefs.filterCliches]);

  // Initialise the quick-answer toggle from the saved setting (once prefs load).
  const quickAnswerInitializedRef = useRef(false);
  useEffect(() => {
    if (!quickAnswerInitializedRef.current && prefs.quickAnswer !== undefined) {
      quickAnswerInitializedRef.current = true;
      setQuickAnswer(prefs.quickAnswer);
    }
  }, [prefs.quickAnswer]);

  useEffect(() => {
    if (loadedSongId != null) {
      ensureMainBranchMutation.mutate({ songId: loadedSongId });
    }
    // Only run once when loadedSongId is resolved — ensureMainBranchMutation is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedSongId]);

  useEffect(() => {
    branchIdRef.current = activeBranchId;
  }, [activeBranchId]);

  useEffect(() => {
    lyricsValueRef.current = outputs.lyrics;
  }, [outputs.lyrics]);

  useEffect(() => {
    return () => {
      const bid = branchIdRef.current;
      const lyr = lyricsValueRef.current;
      const recId = latestGenerationRecordIdRef.current;
      if (bid != null && lyr.trim()) {
        createSnapshot(bid, {
          lyrics: lyr,
          label: "Auto-save on exit",
          generationRecordId: recId,
        }).catch(() => {});
      }
    };
    // Intentionally empty deps — runs only on unmount
  }, []);

  // ------------------------------------------------------------------
  // Server-side Studio autosave
  //
  // The Studio draft is persisted to the user's account so it survives
  // across devices and browser-storage clears.  localStorage is kept as a
  // fast-restore cache and as an offline fallback when the server is
  // unreachable.  Layout:
  //
  //   • Initial state: synchronous restore from localStorage (above).
  //   • On mount: fetch the server copy and apply it if it is newer
  //     than the local copy (timestamp comparison).
  //   • Every change: debounced ~2.5s write to PUT /api/autosave/studio.
  //     On success the localStorage fallback is cleared (server is
  //     canonical); on failure we keep the localStorage copy so an
  //     offline session is not lost.
  //   • On save-as-song: DELETE the server copy and clear localStorage.
  // ------------------------------------------------------------------

  // Monotonic revision counter — every autosave write gets a higher rev,
  // and the local fallback is cleared only when the *latest* in-flight PUT
  // succeeds.  This prevents an older request that succeeds after a newer
  // one failed from wiping the offline-fallback for unsynced edits.
  const autoSaveRevRef = useRef(0);
  const lastAckedRevRef = useRef(0);
  // Hydration gate: PUTs are blocked until restore-on-mount has completed
  // (or has been definitively skipped).  Without this, the debounced
  // writer can fire ~2.5s after mount with default/empty state and
  // overwrite a real server draft before it finishes loading.
  const [hydrated, setHydrated] = useState(false);

  const doAutoSave = useCallback(() => {
    const rev = ++autoSaveRevRef.current;
    // Trim the stored snapshot to the most-recent MAX_STORED_INTERACTIONS so
    // very long sessions don't bloat the serialised payload.  The live
    // component state is intentionally left untouched so the user can keep
    // scrolling through their full session history.
    const storedInteractions = interactions.slice(-MAX_STORED_INTERACTIONS);
    const payload = {
      outputs,
      notes,
      interactions: storedInteractions,
      debugTerms,
      debugPanelOpen,
      input,
      selectedModel,
      savedAt: Date.now(),
      rev,
    };
    let payloadStr: string;
    try {
      payloadStr = JSON.stringify(payload);
    } catch {
      return;
    }
    // Always write to localStorage first as an offline-safe fallback.
    try {
      localStorage.setItem(AUTO_SAVE_KEY, payloadStr);
    } catch {}
    setLastAutoSave(new Date());
    // Then push to the server.  Only clear the local fallback when this
    // ack is for the most-recent revision AND no later edit has bumped
    // the revision counter past it.
    putStudioAutosave({ payload })
      .then(() => {
        if (rev < lastAckedRevRef.current) return;
        lastAckedRevRef.current = rev;
        if (rev !== autoSaveRevRef.current) return;
        try {
          localStorage.removeItem(AUTO_SAVE_KEY);
        } catch {}
      })
      .catch(() => {
        /* keep localStorage fallback for the next retry */
      });
  }, [outputs, notes, interactions, debugTerms, debugPanelOpen, input, selectedModel]);

  // Update the ref synchronously during render (not in an effect) so that
  // flush-on-unmount always calls the latest doAutoSave closure — including
  // immediately after setInteractions([]) triggers a re-render.  A useEffect
  // would run post-paint, leaving a window where a fast navigation could flush
  // stale Q&A turns from a cleared session.
  const doAutoSaveRef = useRef(doAutoSave);
  doAutoSaveRef.current = doAutoSave;

  // Debounced autosave: schedule a write ~2.5s after the most recent edit.
  // Gated on `hydrated` so we never PUT the initial default state before
  // restore-on-mount has had a chance to populate it from the server. The
  // pending timeout is held in a ref so flushAutosave can cancel + run it
  // synchronously on navigation intent.
  const autosaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!prefs.autoSave) return;
    if (!hydrated) return;
    if (autosaveTimeoutRef.current) clearTimeout(autosaveTimeoutRef.current);
    autosaveTimeoutRef.current = setTimeout(() => {
      autosaveTimeoutRef.current = null;
      doAutoSaveRef.current?.();
    }, 2500);
    return () => {
      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
        autosaveTimeoutRef.current = null;
      }
    };
  }, [
    hydrated,
    prefs.autoSave,
    outputs,
    notes,
    interactions,
    debugTerms,
    debugPanelOpen,
    input,
    selectedModel,
  ]);

  // Flush any pending debounced autosave immediately. Called from the
  // NavigationGuard before-navigate hook (sidebar / palette nav) and on
  // unmount (back button, route change) so server + localStorage are up to
  // date before the route changes.
  const flushAutosave = useCallback(() => {
    if (!prefs.autoSave) return;
    if (autosaveTimeoutRef.current) {
      clearTimeout(autosaveTimeoutRef.current);
      autosaveTimeoutRef.current = null;
      doAutoSaveRef.current?.();
    }
  }, [prefs.autoSave]);
  useEffect(() => {
    flushAutosaveRef.current = flushAutosave;
  }, [flushAutosave]);
  useEffect(() => {
    return () => {
      flushAutosaveRef.current?.();
    };
  }, []);

  // Reconnect retry: when the browser comes back online, flush any
  // unsynced local fallback to the server without waiting for a new edit.
  useEffect(() => {
    if (!prefs.autoSave) return;
    const onOnline = () => {
      try {
        const raw = localStorage.getItem(AUTO_SAVE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        putStudioAutosave({ payload: parsed })
          .then(() => {
            try {
              localStorage.removeItem(AUTO_SAVE_KEY);
            } catch {}
          })
          .catch(() => {
            /* still offline / server unhappy — keep fallback */
          });
      } catch {
        /* unparseable fallback — leave it for restore logic to handle */
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [prefs.autoSave]);

  // Restore-on-mount: fetch the server copy and merge with newer local.
  // Runs once per session, but waits for `prefs.autoSave` to become true
  // (settings load asynchronously, so the first render may see false).
  const didRestoreRef = useRef(false);
  useEffect(() => {
    if (didRestoreRef.current) return;
    if (hadLibraryLoadRef.current) {
      // A Song-Library load takes precedence; nothing to restore.
      didRestoreRef.current = true;
      setHydrated(true);
      return;
    }
    // Always attempt the restore fetch on mount, regardless of the
    // current `prefs.autoSave` value: settings load asynchronously and
    // may flip from the default `false` to `true` after mount.  Without
    // this, a late-arriving "autoSave enabled" preference could let the
    // debounced PUT fire and overwrite a real server draft before any
    // GET has been attempted.  PUTs remain gated separately by
    // `prefs.autoSave && hydrated`, so users who actually have autosave
    // disabled never write to the server.
    didRestoreRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        const server = await getStudioAutosave();
        if (cancelled) return;
        let localSavedAt = 0;
        let localPayload: unknown = null;
        try {
          const raw = localStorage.getItem(AUTO_SAVE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as { savedAt?: unknown };
            localPayload = parsed;
            localSavedAt = typeof parsed?.savedAt === "number" ? parsed.savedAt : 0;
          }
        } catch {}
        const serverUpdatedAt = server.updatedAt ? Date.parse(server.updatedAt) : 0;

        if (server.payload && serverUpdatedAt >= localSavedAt) {
          // Server copy wins — apply it to the in-memory state.
          const p = server.payload as {
            outputs?: OutputFields;
            notes?: string;
            interactions?: Interaction[];
            debugTerms?: DebugTerm[];
            debugPanelOpen?: boolean;
            input?: string;
            selectedModel?: ChatRequestModel;
          };
          if (p.outputs) {
            const rawTitle = p.outputs.songTitle ?? "";
            const firstTitle = rawTitle.split("\n").filter(Boolean)[0] ?? rawTitle;
            setOutputs({
              ...p.outputs,
              songTitle: firstTitle,
              excludeStyles: p.outputs.excludeStyles ?? "",
            });
            setTitleOptions(toTitleEntries(rawTitle.split("\n").filter(Boolean)));
          }
          if (typeof p.notes === "string") setNotes(p.notes);
          if (Array.isArray(p.interactions)) {
            setInteractions(
              p.interactions.map((ix) =>
                ix.status === "loading" ? { ...ix, status: "error" as const } : ix,
              ),
            );
          }
          if (Array.isArray(p.debugTerms)) setDebugTerms(p.debugTerms);
          if (typeof p.debugPanelOpen === "boolean") setDebugPanelOpen(p.debugPanelOpen);
          if (typeof p.input === "string") setInput(p.input);
          if (typeof p.selectedModel === "string") setSelectedModel(p.selectedModel);
          if (serverUpdatedAt > 0) setLastAutoSave(new Date(serverUpdatedAt));
          // Server is authoritative now — drop the stale local copy.
          try {
            localStorage.removeItem(AUTO_SAVE_KEY);
          } catch {}
        } else if (localPayload && localSavedAt > serverUpdatedAt) {
          // Local copy is newer than the server (or the server has none).
          // Apply it to in-memory Studio state immediately so the editor
          // reflects the user's last edits, then sync up to the server.
          const p = localPayload as {
            outputs?: OutputFields;
            notes?: string;
            interactions?: Interaction[];
            debugTerms?: DebugTerm[];
            debugPanelOpen?: boolean;
            input?: string;
            selectedModel?: ChatRequestModel;
          };
          if (p.outputs) {
            const rawTitle = p.outputs.songTitle ?? "";
            const firstTitle = rawTitle.split("\n").filter(Boolean)[0] ?? rawTitle;
            setOutputs({
              ...p.outputs,
              songTitle: firstTitle,
              excludeStyles: p.outputs.excludeStyles ?? "",
            });
            setTitleOptions(toTitleEntries(rawTitle.split("\n").filter(Boolean)));
          }
          if (typeof p.notes === "string") setNotes(p.notes);
          if (Array.isArray(p.interactions)) {
            setInteractions(
              p.interactions.map((ix) =>
                ix.status === "loading" ? { ...ix, status: "error" as const } : ix,
              ),
            );
          }
          if (Array.isArray(p.debugTerms)) setDebugTerms(p.debugTerms);
          if (typeof p.debugPanelOpen === "boolean") setDebugPanelOpen(p.debugPanelOpen);
          if (typeof p.input === "string") setInput(p.input);
          if (typeof p.selectedModel === "string") setSelectedModel(p.selectedModel);
          if (localSavedAt > 0) setLastAutoSave(new Date(localSavedAt));
          // Best-effort sync to server; keep local fallback on failure.
          try {
            await putStudioAutosave({ payload: localPayload as Record<string, unknown> });
            try {
              localStorage.removeItem(AUTO_SAVE_KEY);
            } catch {}
          } catch {
            /* keep local fallback */
          }
        }
      } catch {
        /* offline / unauthenticated — local fallback already applied */
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.currentTarget.value = "";
    if (files.length === 0) return;

    const supportsVision = VISION_MODELS_FRONTEND.has(selectedModel ?? "");
    const errors: string[] = [];
    const valid: AttachmentFile[] = [];

    for (const file of files) {
      if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(file.type)) {
        errors.push(
          `"${file.name}" is not supported. Attach images (JPG, PNG, WEBP, GIF) or text files (TXT, MD).`,
        );
        continue;
      }
      const isImage = file.type.startsWith("image/");
      if (isImage && !supportsVision) {
        errors.push(
          `The current model does not support image attachments. Switch to gpt-4o, gpt-4o-mini, gpt-4-turbo, o1, or o4-mini to attach images.`,
        );
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        if (isImage) {
          const compressed = await compressImage(file, MAX_ATTACHMENT_BYTES);
          if (compressed) {
            const previewUrl = URL.createObjectURL(compressed);
            valid.push({
              id: `${Date.now()}-${compressed.name}`,
              file: compressed,
              previewUrl,
              wasCompressed: true,
            });
          } else {
            errors.push(
              `"${file.name}" is too large and could not be compressed to under 5 MB. Try a smaller image.`,
            );
          }
        } else {
          errors.push(`"${file.name}" exceeds the 5 MB limit.`);
        }
        continue;
      }
      const previewUrl = isImage ? URL.createObjectURL(file) : undefined;
      valid.push({ id: `${Date.now()}-${file.name}`, file, previewUrl });
    }

    if (errors.length > 0) setAttachmentError(errors[0]);
    else setAttachmentError(null);

    if (valid.length > 0) setAttachments((prev) => [...prev, ...valid]);
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => {
      const removed = prev.find((a) => a.id === id);
      if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
    setAttachmentError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    return submitPrompt();
  };

  // Core submit pipeline factored out so both the form's onSubmit/Enter path
  // and the Cmd/Ctrl+Enter shortcut share one codepath (no synthetic events).
  // `override` lets the Retry button on a failed interaction re-run the
  // exact same prompt + model without disturbing whatever the user has
  // since typed into the input box.
  const submitPrompt = async (override?: {
    promptText: string;
    model: string;
    quickAnswer?: boolean;
  }) => {
    const promptText = override?.promptText ?? input.trim();
    const modelToUse = override?.model ?? selectedModel;
    if (!promptText || isGenerating) return;
    // Hard-gate at the submit source so the Enter-key path also respects
    // the rate-limit countdown — the disabled button alone is not enough.
    if (rateLimit.isLimited) {
      toast({
        title: "Rate limited",
        description: `Too many AI requests — retry in ${rateLimit.remaining}s.`,
        variant: "destructive",
      });
      return;
    }

    setShowNewChatConfirm(false);

    const newInteraction: Interaction = {
      id: Date.now().toString(),
      prompt: promptText,
      model: modelToUse,
      status: "loading",
    };

    setInteractions((prev) => [...prev, newInteraction]);
    if (!override) setInput("");
    setAttachmentError(null);

    const capturedAttachments = attachments;

    const history: ChatMessage[] = interactions
      .filter((ix) => ix.status === "complete" && (ix.responseSnapshot || ix.answerText))
      .flatMap((ix) => {
        if (!ix.responseSnapshot && ix.answerText) {
          return [
            { role: "user" as const, content: ix.prompt },
            { role: "assistant" as const, content: ix.answerText },
          ];
        }
        const snap = ix.responseSnapshot!;
        return [
          { role: "user" as const, content: ix.prompt },
          {
            role: "assistant" as const,
            content: `Title: ${snap.songTitle}\n\nLyrics: ${snap.lyrics}\n\nKeywords: ${snap.keywordStyles}\n\nStyle: ${snap.styleDescription}`,
          },
        ];
      })
      // Keep only the most recent turns so we never exceed the model's context
      // window.  Slicing from the end preserves full turn pairs (user+assistant)
      // because flatMap always emits an even number of messages.
      .slice(-MAX_HISTORY_MESSAGES);

    let encodedAttachments: ChatAttachment[];
    try {
      encodedAttachments = await Promise.all(
        capturedAttachments.map(
          (a) =>
            new Promise<ChatAttachment>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = reader.result as string;
                const base64 = dataUrl.split(",")[1] ?? "";
                resolve({ name: a.file.name, mimeType: a.file.type, dataBase64: base64 });
              };
              reader.onerror = reject;
              reader.readAsDataURL(a.file);
            }),
        ),
      );
    } catch {
      setInteractions((prev) =>
        prev.map((ix) => (ix.id === newInteraction.id ? { ...ix, status: "error" } : ix)),
      );
      toast({
        title: "Failed to read attachment",
        description: "One or more files could not be read. Please try again.",
        variant: "destructive",
      });
      return;
    }

    const doSend = async () => {
      const controller = new AbortController();
      streamAbortRef.current = controller;
      setIsStreaming(true);

      const liveToggles = togglesRef.current;
      // Capture the values that exist just before this stream modifies them.
      // We don't commit to state yet — we only update per-field snapshots in
      // onDone, and only for fields the AI actually changed. This means:
      // - Error/abort → existing undo targets remain untouched (no spurious buttons)
      // - A field not updated by this run → its previous undo target is preserved
      // - A field updated by this run → snapshot is refreshed to the pre-run value
      const streamStartSnapshot = {
        songTitle: outputsRef.current.songTitle,
        keywordStyles: outputsRef.current.keywordStyles,
        lyrics: outputsRef.current.lyrics,
        styleDescription: outputsRef.current.styleDescription,
        excludeStyles: outputsRef.current.excludeStyles,
      };
      let scrolled = false;
      const triggerScroll = () => {
        if (scrolled || hasScrolledRef.current) return;
        scrolled = true;
        hasScrolledRef.current = true;
        setTimeout(() => {
          lyricsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 80);
      };

      try {
        await streamChatMessage(
          {
            message: newInteraction.prompt,
            history,
            model: modelToUse,
            tone: Array.isArray(prefs.defaultTone)
              ? prefs.defaultTone.filter((t) => t !== "none").join(",") || undefined
              : (prefs.defaultTone ?? undefined),
            genre: Array.isArray(prefs.defaultGenre)
              ? prefs.defaultGenre.filter((g) => g !== "none").join(",") || undefined
              : (prefs.defaultGenre ?? undefined),
            language: prefs.language ?? undefined,
            filterCliches: sessionFilterCliches !== null ? sessionFilterCliches : undefined,
            attachments: encodedAttachments.length > 0 ? encodedAttachments : undefined,
            draftSessionId: draftSessionIdRef.current,
            songId: loadedSongId ?? null,
            branchId: branchIdRef.current ?? null,
            parentRecordId: latestGenerationRecordIdRef.current ?? null,
            // Compute effective quickAnswer:
            //   override.quickAnswer !== undefined → explicit (Apply button uses false)
            //   quickAnswer state true             → force fast answer
            //   otherwise undefined               → server classifies intent
            quickAnswer:
              override?.quickAnswer !== undefined
                ? override.quickAnswer
                : quickAnswer
                  ? true
                  : undefined,
          },
          {
            onDelta: (delta) => {
              // Answer-mode delta: accumulate plain text in the interaction;
              // skip all song-field updates for this streaming response.
              if (delta.answerText !== undefined) {
                setInteractions((prev) =>
                  prev.map((ix) =>
                    ix.id === newInteraction.id ? { ...ix, answerText: delta.answerText } : ix,
                  ),
                );
                return;
              }
              setOutputs((prev) => {
                const next = { ...prev };
                if (liveToggles.songTitle && typeof delta.songTitle === "string") {
                  next.songTitle = delta.songTitle;
                }
                if (liveToggles.keywordStyles && typeof delta.keywordStyles === "string") {
                  next.keywordStyles = delta.keywordStyles;
                }
                if (liveToggles.lyrics && typeof delta.lyrics === "string") {
                  next.lyrics = delta.lyrics;
                }
                if (liveToggles.styleDescription && typeof delta.styleDescription === "string") {
                  next.styleDescription = delta.styleDescription;
                }
                if (liveToggles.excludeStyles && typeof delta.excludeStyles === "string") {
                  next.excludeStyles = delta.excludeStyles;
                }
                return next;
              });
              if (
                liveToggles.lyrics &&
                typeof delta.lyrics === "string" &&
                delta.lyrics.length > 0
              ) {
                triggerScroll();
              }
            },
            onDone: (response: StreamedChatResponse) => {
              setAttachments((prev) => {
                const captured = new Set(capturedAttachments.map((a) => a.id));
                prev.forEach((a) => {
                  if (captured.has(a.id) && a.previewUrl) URL.revokeObjectURL(a.previewUrl);
                });
                return prev.filter((a) => !captured.has(a.id));
              });

              // Answer mode: mark complete with the answer text, skip all
              // field updates — the song fields are unchanged.
              if (response.responseType === "answer") {
                setInteractions((prev) =>
                  prev.map((ix) =>
                    ix.id === newInteraction.id
                      ? {
                          ...ix,
                          status: "complete",
                          answerText: response.answerText ?? ix.answerText,
                        }
                      : ix,
                  ),
                );
                try {
                  doAutoSaveRef.current?.();
                } catch {}
                return;
              }
              const allTitlesArr = [
                response.songTitle,
                ...(response.alternativeTitles ?? []),
              ].filter(Boolean);
              const primaryTitle = allTitlesArr[0] ?? "";
              const snapshot: OutputFields = {
                songTitle: primaryTitle,
                keywordStyles: response.keywordStyles,
                lyrics: response.lyrics,
                styleDescription: response.styleDescription,
                excludeStyles: response.excludeStyles ?? "",
              };
              setInteractions((prev) =>
                prev.map((ix) =>
                  ix.id === newInteraction.id
                    ? {
                        ...ix,
                        status: "complete",
                        responseSnapshot: snapshot,
                        fallbackModel: response.fallbackModel,
                      }
                    : ix,
                ),
              );
              if (liveToggles.songTitle) {
                const newTitleEntries = toTitleEntries(allTitlesArr);
                setTitleOptions(newTitleEntries);
                setSelectedTitleId(newTitleEntries[0]?.id ?? null);
              }
              setOutputs((prev) => ({
                songTitle: liveToggles.songTitle ? primaryTitle : prev.songTitle,
                keywordStyles: liveToggles.keywordStyles
                  ? response.keywordStyles
                  : prev.keywordStyles,
                lyrics: liveToggles.lyrics ? response.lyrics : prev.lyrics,
                styleDescription: liveToggles.styleDescription
                  ? response.styleDescription
                  : prev.styleDescription,
                excludeStyles: liveToggles.excludeStyles
                  ? (response.excludeStyles ?? "")
                  : prev.excludeStyles,
              }));
              // For each live-toggle-enabled field that the AI actually changed,
              // record the pre-stream value so the user can undo it. We use a
              // functional updater so unrelated fields keep their existing undo
              // targets (a field not touched by this run is left alone).
              setPreChangeSnapshot((prev) => ({
                ...prev,
                ...(liveToggles.songTitle && primaryTitle !== streamStartSnapshot.songTitle
                  ? { songTitle: streamStartSnapshot.songTitle }
                  : {}),
                ...(liveToggles.keywordStyles &&
                response.keywordStyles !== streamStartSnapshot.keywordStyles
                  ? { keywordStyles: streamStartSnapshot.keywordStyles }
                  : {}),
                ...(liveToggles.lyrics && response.lyrics !== streamStartSnapshot.lyrics
                  ? { lyrics: streamStartSnapshot.lyrics }
                  : {}),
                ...(liveToggles.styleDescription &&
                response.styleDescription !== streamStartSnapshot.styleDescription
                  ? { styleDescription: streamStartSnapshot.styleDescription }
                  : {}),
                ...(liveToggles.excludeStyles &&
                (response.excludeStyles ?? "") !== streamStartSnapshot.excludeStyles
                  ? { excludeStyles: streamStartSnapshot.excludeStyles }
                  : {}),
              }));
              const incoming = response.debugTerms ?? [];
              setDebugTerms(incoming);
              setDebugPanelOpen(incoming.length > 0);
              if (response.generationRecordId != null) {
                setLatestGenerationRecordId(response.generationRecordId);
              }
              triggerScroll();
              // Trigger auto-save once the final result lands.
              try {
                doAutoSaveRef.current?.();
              } catch {}
            },
            onError: (message) => {
              setInteractions((prev) =>
                prev.map((ix) => (ix.id === newInteraction.id ? { ...ix, status: "error" } : ix)),
              );
              toast({
                title: "Error generating song",
                description: message || "An unexpected error occurred",
                variant: "destructive",
              });
            },
            onRateLimitInfo: (rem, lim) => {
              rateLimit.updateFromHeaders(rem, lim);
            },
            // Note: 429s thrown from streamChatMessage land in the outer catch,
            // not here — see RateLimitedError branch below.
          },
          {
            signal: controller.signal,
            getAuthToken: async () => {
              try {
                return await getToken();
              } catch {
                return null;
              }
            },
          },
        );
      } catch (err) {
        if (controller.signal.aborted) {
          // User cancelled — leave any partial output in place, mark interaction errored.
          setInteractions((prev) =>
            prev.map((ix) => (ix.id === newInteraction.id ? { ...ix, status: "error" } : ix)),
          );
        } else {
          setInteractions((prev) =>
            prev.map((ix) => (ix.id === newInteraction.id ? { ...ix, status: "error" } : ix)),
          );
          const rate = rateLimit.tripFromError(err);
          if (rate) {
            toast({
              title: "Rate limited",
              description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
              variant: "destructive",
            });
          } else if (
            err instanceof ChatStreamError &&
            err.status === 402 &&
            err.body &&
            typeof err.body === "object" &&
            "code" in (err.body as Record<string, unknown>)
          ) {
            triggerPaywall(err.body as QuotaErrorBody);
          } else if (
            err instanceof ChatStreamError &&
            err.status === 400 &&
            err.body &&
            typeof err.body === "object" &&
            (err.body as Record<string, unknown>).code === "byok_required"
          ) {
            // BYOK error: store structured info on the failed interaction so the
            // chat surface can render an actionable card (deep-link + switch to
            // default) instead of a generic toast.
            const body = err.body as {
              error?: string;
              provider?: string;
              model?: string;
              settingsUrl?: string;
            };
            const provider = String(body.provider ?? "");
            const providerLabel =
              BYOK_PROVIDER_INFO.find((p) => p.id === provider)?.label || provider || "this model";
            const settingsUrl = body.settingsUrl || `/settings#byok-${provider}`;
            setInteractions((prev) =>
              prev.map((ix) =>
                ix.id === newInteraction.id
                  ? {
                      ...ix,
                      byokError: {
                        provider,
                        providerLabel,
                        model: String(body.model ?? newInteraction.model),
                        settingsUrl,
                        message: String(body.error ?? "API key required"),
                      },
                    }
                  : ix,
              ),
            );
          } else {
            toast({
              title: "Error generating song",
              description: err instanceof Error ? err.message : "An unexpected error occurred",
              variant: "destructive",
            });
          }
        }
      } finally {
        if (streamAbortRef.current === controller) {
          streamAbortRef.current = null;
        }
        setIsStreaming(false);
        // AI has written new lyrics; the derived latestActiveSnapshotId
        // auto-nullifies once outputs.lyrics diverges from the snapshot's
        // lyrics, so no explicit clear is needed. Clear anyway for safety.
        setLatestActiveSnapshot(null);
      }
    };

    if (activeBranchId != null && outputs.lyrics.trim()) {
      createSnapshot(activeBranchId, {
        lyrics: outputs.lyrics,
        label: "Before AI rewrite",
        generationRecordId: latestGenerationRecordId,
      })
        .then((snap) => {
          setLatestActiveSnapshot({ id: snap.id, lyrics: outputs.lyrics });
        })
        .catch(() => {
          setLatestActiveSnapshot(null);
        })
        .finally(doSend);
    } else {
      doSend();
    }
  };
  // Keep the ref in sync with the latest submitPrompt on every render so the
  // model-change restart handler can call the version that sees the freshly
  // committed isStreaming=false state.
  submitPromptRef.current = submitPrompt;

  const setToggle = (field: keyof OutputToggles, val: boolean) => {
    setToggles((prev) => ({ ...prev, [field]: val }));
  };

  const setOutput = (field: keyof OutputFields, val: string) => {
    setOutputs((prev) => ({ ...prev, [field]: val }));
  };

  const clearOutput = (field: keyof OutputFields) => {
    setOutputs((prev) => ({ ...prev, [field]: "" }));
  };

  const showLyricsLimitWarning = useCallback(() => {
    const key = loadedSongId != null ? `song-${loadedSongId}` : "unsaved";
    if (!warnedSongsRef.current.has(key)) {
      warnedSongsRef.current.add(key);
      toast({
        title: "Heads up — Suno caps lyrics at 5,000 characters",
        description: LYRICS_OVER_LIMIT_DESCRIPTION,
        variant: "destructive",
      });
    }
  }, [loadedSongId, toast]);

  const handleCopySong = () => {
    const allEmpty =
      !outputs.songTitle &&
      !outputs.keywordStyles &&
      !outputs.styleDescription &&
      !outputs.lyrics &&
      !notes;
    if (allEmpty) {
      toast({ title: "Nothing to copy yet — generate a song first" });
      return;
    }
    const parts: string[] = [];
    const labels: string[] = [];
    if (outputs.songTitle) {
      parts.push(`Song Title:\n${outputs.songTitle}`);
      labels.push("Song Title");
    }
    if (outputs.keywordStyles) {
      parts.push(`Keyword Styles (Suno):\n${outputs.keywordStyles}`);
      labels.push("Keywords");
    }
    if (outputs.styleDescription) {
      parts.push(`Style Description (Prose):\n${outputs.styleDescription}`);
      labels.push("Style");
    }
    if (outputs.lyrics) {
      parts.push(`Lyrics:\n${outputs.lyrics}`);
      labels.push("Lyrics");
    }
    if (notes) {
      parts.push(`Notes:\n${notes}`);
      labels.push("Notes");
    }
    if (prefs.showExcludeStyles && outputs.excludeStyles) {
      parts.push(`Exclude Styles:\n${outputs.excludeStyles}`);
      labels.push("Exclude Styles");
    }
    navigator.clipboard.writeText(parts.join("\n\n"));
    toast({ title: `Copied: ${labels.join(" · ")}` });
    setCopiedFeedback(true);
    setTimeout(() => setCopiedFeedback(false), 2000);
    if (outputs.lyrics.length > LYRICS_CHAR_LIMIT) {
      showLyricsLimitWarning();
    }
  };

  const handleSaveSong = () => {
    const allEmpty =
      !outputs.songTitle &&
      !outputs.keywordStyles &&
      !outputs.styleDescription &&
      !outputs.lyrics &&
      !notes;
    if (allEmpty) {
      toast({ title: "Nothing to save yet — generate a song first" });
      return;
    }
    const songData = {
      songTitle: outputs.songTitle,
      lyrics: outputs.lyrics,
      keywordStyles: outputs.keywordStyles,
      styleDescription: outputs.styleDescription,
      notes,
      ...(prefs.showExcludeStyles ? { excludeStyles: outputs.excludeStyles } : {}),
      draftSessionId: draftSessionIdRef.current,
      generationRecordId: latestGenerationRecordId,
    };

    if (loadedSongId != null) {
      updateSongMutation.mutate(
        { id: loadedSongId, data: songData },
        {
          onSuccess: () => {
            toast({ title: "Song updated in Workspace" });
            queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
            localStorage.removeItem(AUTO_SAVE_KEY);
            void deleteStudioAutosave().catch(() => {});
            setSavedFeedback(true);
            setTimeout(() => setSavedFeedback(false), 2000);
            markStudioSaved();
          },
          onError: (err) => {
            toast({
              title: "Failed to update song",
              description: err.message,
              variant: "destructive",
            });
          },
        },
      );
    } else {
      saveSongMutation.mutate(
        { data: songData },
        {
          onSuccess: () => {
            toast({ title: "Song saved to Song Library" });
            queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
            localStorage.removeItem(AUTO_SAVE_KEY);
            void deleteStudioAutosave().catch(() => {});
            setSavedFeedback(true);
            setTimeout(() => setSavedFeedback(false), 2000);
            markStudioSaved();
          },
          onError: (err) => {
            toast({
              title: "Failed to save song",
              description: err.message,
              variant: "destructive",
            });
          },
        },
      );
    }
  };

  // ─── Lyrics undo/redo + Studio shortcuts ───────────────────────────
  // Coalesced edit history for the lyrics textarea so Cmd/Ctrl+Z rolls back
  // bursts of typing as a single step (the history is capped at 100 states).
  const setLyricsValue = useCallback(
    (next: string) => setOutputs((prev) => ({ ...prev, lyrics: next })),
    [],
  );
  const lyricsHistory = useEditHistory(outputs.lyrics, setLyricsValue);

  // Undo/redo only target the lyrics textarea — when focus is elsewhere
  // (prompt box, style fields, an unrelated form), we let the browser's
  // native undo run instead of hijacking it.
  const isLyricsFocused = () =>
    !!lyricsTextareaRef.current && document.activeElement === lyricsTextareaRef.current;

  // Save / generate shortcuts are global on the Studio page so they fire
  // from any composer field (prompt, lyrics, style, notes, title…). We
  // bow out only when focus is inside an overlay surface that floats on
  // top of Studio (command palette, dialogs, popovers, comboboxes) so
  // those overlays' own keystrokes — and the user's typing in their
  // search boxes — keep working.
  const isUnrelatedInputFocused = () => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) return false;
    return !!el.closest(
      '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="combobox"], [data-radix-popper-content-wrapper], [data-cmdk-root]',
    );
  };

  useKeyboardShortcuts([
    {
      actionId: "studio.save",
      handler: () => {
        if (isUnrelatedInputFocused()) return false;
        if (saveSongMutation.isPending || updateSongMutation.isPending || isGenerating) {
          return false;
        }
        handleSaveSong();
        return true;
      },
    },
    {
      actionId: "studio.generate",
      handler: () => {
        if (isUnrelatedInputFocused()) return false;
        if (!input.trim() || isGenerating) return false;
        void submitPrompt();
        return true;
      },
    },
    {
      actionId: "studio.undo",
      handler: () => {
        if (!isLyricsFocused()) return false;
        return lyricsHistory.undo();
      },
    },
    {
      actionId: "studio.redo",
      handler: () => {
        if (!isLyricsFocused()) return false;
        return lyricsHistory.redo();
      },
    },
  ]);

  const handleSendToLyricLens = () => {
    if (!outputs.lyrics.trim()) {
      toast({ title: "Generate some lyrics first before sending to Lyric Lens" });
      return;
    }
    try {
      sessionStorage.setItem(
        LENS_LOAD_KEY,
        JSON.stringify({
          id: loadedSongId,
          songTitle: outputs.songTitle,
          lyrics: outputs.lyrics,
          keywordStyles: outputs.keywordStyles,
          styleDescription: outputs.styleDescription,
          excludeStyles: outputs.excludeStyles,
        }),
      );
    } catch {}
    navigate("/lyric-lens");
  };

  const handleClearAll = () => {
    const emptyOutputs: OutputFields = {
      keywordStyles: "",
      styleDescription: "",
      lyrics: "",
      songTitle: "",
      excludeStyles: "",
    };
    setOutputs(emptyOutputs);
    setTitleOptions([]);
    setSelectedTitleId(null);
    setNotes("");
    // Treat an explicit clear as the new "saved" baseline so the user isn't
    // re-prompted just for emptying the editor.
    markStudioSaved(emptyOutputs, "");
    // Also reset chat state so the session returns to a true blank slate.
    setInteractions([]);
    setDebugTerms([]);
    setDebugPanelOpen(false);
    hasScrolledRef.current = false;
    setShowNewChatConfirm(false);
    // Cancel any pending debounced autosave and immediately remove the
    // localStorage fallback so stale Q&A turns cannot be restored on the
    // next page load before the debounce fires.
    if (autosaveTimeoutRef.current) {
      clearTimeout(autosaveTimeoutRef.current);
      autosaveTimeoutRef.current = null;
    }
    try {
      localStorage.removeItem(AUTO_SAVE_KEY);
    } catch {}
    // Also immediately delete the server-side autosave so a page reload within
    // the debounce window doesn't fetch the old (pre-clear) server copy and
    // restore it on top of the now-empty local state.
    if (prefs.autoSave) {
      void deleteStudioAutosave().catch(() => {});
    }
  };

  const handleNewChat = () => {
    if (interactions.length > 0) {
      setShowNewChatConfirm(true);
      return;
    }
    doNewChat();
  };

  const doNewChat = () => {
    if (isGenerating) return;
    setInteractions([]);
    setDebugTerms([]);
    setDebugPanelOpen(false);
    setTitleOptions([]);
    setSelectedTitleId(null);
    hasScrolledRef.current = false;
    setShowNewChatConfirm(false);
    // Cancel any pending debounced autosave and immediately write the cleared
    // state to localStorage.  We always write — not just when a local entry
    // exists — so that a page reload within the 2.5 s window doesn't find an
    // empty localStorage, treat the server copy as newer (savedAt=0 < any real
    // updatedAt), and restore stale Q&A turns.
    if (autosaveTimeoutRef.current) {
      clearTimeout(autosaveTimeoutRef.current);
      autosaveTimeoutRef.current = null;
    }
    const savedAt = Date.now();
    const clearedPayload = {
      outputs,
      notes,
      interactions: [],
      debugTerms: [],
      debugPanelOpen: false,
      input,
      selectedModel,
      savedAt,
    };
    try {
      localStorage.setItem(AUTO_SAVE_KEY, JSON.stringify(clearedPayload));
    } catch {}
    // Also immediately push the cleared state to the server so the server copy
    // is purged before the debounce would have fired.  Without this, if the
    // previous autosave succeeded and cleared localStorage, a reload within the
    // debounce window fetches the server copy (still carrying old Q&A) and
    // finds it newer than the now-empty localStorage, restoring the stale turns.
    if (prefs.autoSave) {
      void putStudioAutosave({ payload: clearedPayload }).catch(() => {});
    }
  };

  return (
    <TooltipProvider>
      <div className="flex flex-col h-full relative">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[300px] bg-primary/5 rounded-full blur-[120px] pointer-events-none" />

        <header className="h-16 flex items-center px-8 border-b border-border backdrop-blur-md sticky top-0 z-10 shrink-0 bg-background/80">
          <h1 className="text-xl font-semibold flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            Studio Session
          </h1>
          {loadedSongId != null && activeBranchId != null && (
            <div className="ml-4">
              <BranchSelector
                songId={loadedSongId}
                activeBranchId={activeBranchId}
                currentLyrics={outputs.lyrics}
                currentGenerationRecordId={latestGenerationRecordId}
                currentSnapshotId={latestActiveSnapshotId}
                onBranchSwitch={(
                  branch: SongBranch,
                  latestLyrics: string,
                  linkedRecordId: number | null,
                  snapshotId: number | null,
                ) => {
                  setLatestActiveSnapshot(
                    snapshotId != null ? { id: snapshotId, lyrics: latestLyrics } : null,
                  );
                  setActiveBranchId(branch.id);
                  const nextOutputs = { ...outputs, lyrics: latestLyrics };
                  setOutputs(nextOutputs);
                  // Branch switch is a load, not an edit — reset the dirty
                  // baseline so we don't immediately prompt the user.
                  markStudioSaved(nextOutputs, notes);
                  setLatestGenerationRecordId(linkedRecordId);
                  queryClient.invalidateQueries({
                    queryKey: getListBranchesQueryKey(loadedSongId),
                  });
                  if (linkedRecordId == null) {
                    void hydrateLatestRecordForBranch(branch.id);
                  }
                }}
              />
            </div>
          )}
          <div className="ml-auto flex items-center gap-3">
            {prefs.autoSave && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Save className="w-3.5 h-3.5" />
                {lastAutoSave ? (
                  <span>Saved {lastAutoSave.toLocaleTimeString()}</span>
                ) : (
                  <span>Auto-save on</span>
                )}
              </div>
            )}
            <ModelSelector
              value={selectedModel}
              onValueChange={(v) => {
                if (isStreaming && v !== selectedModel) {
                  setPendingModelChange(v);
                  return;
                }
                setSelectedModel(v as ChatRequestModel);
                updateSettingsMutation.mutate({ data: { defaultModel: v } });
              }}
              triggerClassName="h-8 text-xs w-[140px] !border-border font-mono"
            />
            {showNewChatConfirm ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">
                  Start a new chat? History will be cleared.
                </span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={doNewChat}
                      className="text-xs h-7 px-2"
                      disabled={isGenerating}
                    >
                      Confirm
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Clear history and start fresh</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowNewChatConfirm(false)}
                      className="text-xs h-7 px-2"
                      disabled={isGenerating}
                    >
                      Cancel
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Keep current chat</TooltipContent>
                </Tooltip>
              </div>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleNewChat}
                    className="gap-1.5 text-xs h-8 !border-border"
                    disabled={isGenerating}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Chat
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Start a new conversation</TooltipContent>
              </Tooltip>
            )}
            {loadedSongId != null && activeBranchId != null && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant={showVersionHistory ? "default" : "outline"}
                    size="sm"
                    onClick={() => setShowVersionHistory((v) => !v)}
                    className="gap-1.5 text-xs h-8 !border-border"
                  >
                    <History className="h-3.5 w-3.5" />
                    History
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {showVersionHistory ? "Hide version history" : "Show version history"}
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </header>

        {/* Main content area + version history panel side-by-side */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div ref={scrollRef} className="flex-1 overflow-y-auto pb-[50vh]">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 md:px-8">
              {/* Chat history */}
              <div
                className="py-6 space-y-6 rounded-xl border-2 border-white/10 px-4 mt-4"
                aria-live="polite"
                aria-relevant="additions"
                aria-label="Chat history"
              >
                {interactions.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-[30vh] text-center space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in duration-500">
                    <div className="w-36 h-36 rounded-2xl overflow-hidden">
                      <img
                        src="/studio-hero.png"
                        alt="Studio"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <h2 className="text-2xl font-bold tracking-tight">
                      What are we writing today?
                    </h2>
                    <p className="text-muted-foreground max-w-md">
                      Describe the vibe, genre, or lyrical theme. The AI will generate a complete
                      Suno-ready package.
                    </p>
                  </div>
                ) : (
                  <>
                    {interactions.length > MAX_STORED_INTERACTIONS && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/40 border border-border/50 rounded-lg px-3 py-2 mb-2">
                        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span>
                          Showing last {MAX_STORED_INTERACTIONS} turns — older turns aren&apos;t
                          saved
                        </span>
                      </div>
                    )}
                    {interactions.map((interaction) => (
                      <div
                        key={interaction.id}
                        className="space-y-3 motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:fade-in duration-300"
                      >
                        <div className="flex justify-end">
                          <div className="bg-primary text-primary-foreground px-5 py-3 rounded-2xl rounded-tr-sm max-w-[80%] text-sm leading-relaxed shadow-lg shadow-primary/20">
                            {interaction.prompt}
                          </div>
                        </div>

                        {interaction.status === "complete" && (
                          <div className="flex justify-end">
                            <span className="text-[10px] font-mono text-muted-foreground/60 bg-muted/30 border border-border rounded-full px-2 py-0.5">
                              {getModelDisplayName(interaction.model)}
                            </span>
                          </div>
                        )}

                        {interaction.status === "complete" &&
                          interaction.fallbackModel &&
                          !interaction.fallbackNoticeDismissed && (
                            <div className="flex justify-start">
                              <div
                                role="status"
                                aria-live="polite"
                                className="bg-muted/40 border border-border text-muted-foreground px-3 py-2 rounded-lg text-xs flex items-start gap-2 max-w-[80%]"
                                data-testid={`fallback-notice-${interaction.id}`}
                              >
                                <Info
                                  className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary"
                                  aria-hidden="true"
                                />
                                <span className="flex-1">
                                  We had to use{" "}
                                  <span className="font-mono text-foreground">
                                    {getModelDisplayName(interaction.fallbackModel!)}
                                  </span>{" "}
                                  because{" "}
                                  <span className="font-mono text-foreground">
                                    {getModelDisplayName(interaction.model)}
                                  </span>{" "}
                                  wasn't responding.
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInteractions((prev) =>
                                      prev.map((ix) =>
                                        ix.id === interaction.id
                                          ? { ...ix, fallbackNoticeDismissed: true }
                                          : ix,
                                      ),
                                    )
                                  }
                                  aria-label="Dismiss fallback model notice"
                                  className="shrink-0 text-muted-foreground/60 hover:text-foreground transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}

                        {interaction.status === "loading" && !interaction.answerText && (
                          <ChatLoadingBubble />
                        )}

                        {/* Answer mode: streaming or complete plain-text response */}
                        {interaction.answerText && (
                          <div className="flex justify-start">
                            <div className="bg-card border border-border px-5 py-4 rounded-2xl rounded-tl-sm text-sm max-w-[85%] space-y-3">
                              <p className="whitespace-pre-wrap leading-relaxed text-foreground">
                                {interaction.answerText}
                              </p>
                              {interaction.status === "complete" && interaction.answerText && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="gap-1.5"
                                  disabled={isGenerating || rateLimit.isLimited}
                                  onClick={() => {
                                    void submitPrompt({
                                      promptText: interaction.answerText!,
                                      model: selectedModel,
                                      quickAnswer: false,
                                    });
                                  }}
                                  data-testid={`apply-to-lyrics-${interaction.id}`}
                                >
                                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  Apply to lyrics below
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        {interaction.status === "error" && interaction.byokError && (
                          <div className="flex justify-start">
                            <div
                              role="alert"
                              aria-atomic="true"
                              className="bg-card border border-amber-500/40 px-5 py-4 rounded-2xl rounded-tl-sm text-sm max-w-[80%] space-y-3"
                              data-testid={`byok-error-card-${interaction.id}`}
                            >
                              <div className="flex items-start gap-3">
                                <div className="shrink-0 w-8 h-8 rounded-full bg-amber-500/15 text-amber-400 flex items-center justify-center">
                                  <Key className="w-4 h-4" aria-hidden="true" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="font-semibold text-foreground">
                                    {interaction.byokError.providerLabel} API key required
                                  </div>
                                  <p className="text-muted-foreground text-xs mt-1">
                                    <span className="font-mono">{interaction.byokError.model}</span>{" "}
                                    needs your own {interaction.byokError.providerLabel} key. Add a
                                    key in Settings, or switch to the default model to keep going.
                                  </p>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-2 pl-11">
                                <Button
                                  size="sm"
                                  onClick={() => navigate(interaction.byokError!.settingsUrl)}
                                  className="gap-1.5"
                                  data-testid={`byok-add-key-${interaction.id}`}
                                >
                                  <Key className="w-3.5 h-3.5" aria-hidden="true" />
                                  Add your key
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={
                                    isGenerating ||
                                    rateLimit.isLimited ||
                                    interaction.model === DEFAULT_MODEL
                                  }
                                  onClick={() => {
                                    if (isGenerating || rateLimit.isLimited) return;
                                    setInteractions((prev) =>
                                      prev.filter((ix) => ix.id !== interaction.id),
                                    );
                                    setSelectedModel(DEFAULT_MODEL as ChatRequestModel);
                                    void submitPrompt({
                                      promptText: interaction.prompt,
                                      model: DEFAULT_MODEL,
                                    });
                                  }}
                                  className="gap-1.5"
                                  data-testid={`byok-switch-default-${interaction.id}`}
                                >
                                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                  Switch to default model
                                </Button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInteractions((prev) =>
                                      prev.filter((ix) => ix.id !== interaction.id),
                                    )
                                  }
                                  aria-label="Dismiss"
                                  className="ml-auto text-muted-foreground/60 hover:text-foreground transition-colors text-xs px-2"
                                >
                                  Dismiss
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {interaction.status === "error" && !interaction.byokError && (
                          <div className="flex justify-start">
                            <div
                              role="alert"
                              aria-atomic="true"
                              className="bg-destructive/10 border border-destructive/20 text-destructive px-5 py-4 rounded-2xl rounded-tl-sm text-sm flex items-start gap-3"
                            >
                              <span className="flex-1">
                                Failed to generate response. Please try again.
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  // Re-check guards synchronously: state may have flipped
                                  // between render and click (rate limit kicking in, another
                                  // generation starting). Removing the failed bubble before
                                  // confirming submitPrompt will accept it would silently
                                  // drop the user's message.
                                  if (isGenerating || rateLimit.isLimited) return;
                                  setInteractions((prev) =>
                                    prev.filter((ix) => ix.id !== interaction.id),
                                  );
                                  // Attachments aren't snapshotted on the Interaction (File
                                  // objects don't survive the localStorage persist round-trip).
                                  // The error path leaves `attachments` state intact, so a
                                  // prompt retry will replay whatever attachments are still
                                  // in the input strip — matches what the user sees.
                                  void submitPrompt({
                                    promptText: interaction.prompt,
                                    model: interaction.model,
                                  });
                                }}
                                disabled={isGenerating || rateLimit.isLimited}
                                aria-label="Retry generating response"
                                className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-destructive border border-destructive/30 hover:bg-destructive/10 disabled:opacity-50 disabled:cursor-not-allowed rounded-md px-2 py-1 transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                Retry
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setInteractions((prev) =>
                                    prev.filter((ix) => ix.id !== interaction.id),
                                  )
                                }
                                aria-label="Dismiss error"
                                className="shrink-0 text-destructive/50 hover:text-destructive transition-colors mt-0.5"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </>
                )}
              </div>

              {/* Chat input */}
              <div className="border-t border-border pt-4 pb-2">
                <form onSubmit={handleSubmit} className="relative">
                  {/* Attachment preview strip */}
                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2 px-1">
                      {attachments.map((a) => (
                        <div
                          key={a.id}
                          className="relative flex items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-2 py-1 text-xs text-foreground max-w-[160px]"
                        >
                          {a.previewUrl ? (
                            <div className="relative flex-shrink-0">
                              <img
                                src={a.previewUrl}
                                alt={a.file.name}
                                className="h-10 w-10 rounded object-cover"
                              />
                              {a.wasCompressed && (
                                <span className="absolute -bottom-1 -right-1 rounded bg-primary px-0.5 text-[9px] font-semibold leading-tight text-primary-foreground">
                                  compressed
                                </span>
                              )}
                            </div>
                          ) : (
                            <FileText className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                          )}
                          <span className="truncate">{a.file.name}</span>
                          <button
                            type="button"
                            onClick={() => removeAttachment(a.id)}
                            className="ml-0.5 flex-shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                            aria-label={`Remove ${a.file.name}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <Textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Describe the vibe, genre, or theme..."
                    className="min-h-[180px] max-h-[600px] w-full rounded-xl pr-28 py-4 bg-card border-2 border-border shadow-sm focus-visible:ring-primary text-base"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
                        e.preventDefault();
                        void handleSubmit(e);
                      }
                    }}
                    data-testid="input-prompt"
                  />

                  {/* Hidden file inputs */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept="image/jpeg,image/png,image/webp,image/gif,text/plain,text/markdown"
                    multiple
                    onChange={handleFileSelect}
                    aria-label="Attach files"
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    className="hidden"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileSelect}
                    aria-label="Take a photo"
                  />
                  <input
                    ref={libraryInputRef}
                    type="file"
                    className="hidden"
                    accept="image/*"
                    multiple
                    onChange={handleFileSelect}
                    aria-label="Photo library"
                  />

                  {/* Paperclip button — dropdown on mobile, direct picker on desktop */}
                  {isMobile ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={isGenerating}
                          className="absolute right-14 bottom-2 h-10 w-10 rounded-lg"
                          aria-label="Attach file"
                        >
                          <Paperclip className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" side="top" className="w-44">
                        <DropdownMenuItem onClick={() => cameraInputRef.current?.click()}>
                          <Camera className="h-4 w-4 mr-2 flex-shrink-0" />
                          Take a photo
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => libraryInputRef.current?.click()}>
                          <ImageIcon className="h-4 w-4 mr-2 flex-shrink-0" />
                          Photo library
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                          <FolderOpen className="h-4 w-4 mr-2 flex-shrink-0" />
                          Browse files
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={isGenerating}
                          className="absolute right-14 bottom-2 h-10 w-10 rounded-lg"
                          aria-label="Attach file"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Paperclip className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="left">Attach image or text file</TooltipContent>
                    </Tooltip>
                  )}

                  {/* Send / Stop button */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type={isStreaming ? "button" : "submit"}
                        size="icon"
                        disabled={
                          isStreaming ? false : !input.trim() || isGenerating || rateLimit.isLimited
                        }
                        onClick={isStreaming ? cancelStreaming : undefined}
                        className="absolute right-2 bottom-2 h-10 w-10 rounded-lg shadow-md"
                        aria-label={
                          isStreaming
                            ? "Stop generating"
                            : rateLimit.isLimited
                              ? `Rate limited — retry in ${rateLimit.remaining}s`
                              : "Send message"
                        }
                        data-testid={isStreaming ? "button-stop" : "button-send"}
                      >
                        {isStreaming ? (
                          <Square className="h-3.5 w-3.5 fill-current" />
                        ) : isGenerating ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="left">
                      {isStreaming
                        ? "Stop generating"
                        : rateLimit.isLimited
                          ? `Rate limited — retry in ${rateLimit.remaining}s`
                          : "Send (Enter)"}
                    </TooltipContent>
                  </Tooltip>
                </form>

                {/* Quota indicator — appears once usage crosses ~70% of the window cap */}
                {!rateLimit.isLimited &&
                  rateLimit.remainingRequests !== undefined &&
                  rateLimit.requestLimit !== undefined &&
                  rateLimit.remainingRequests <= rateLimit.requestLimit * 0.3 && (
                    <div className="mt-1 flex items-center gap-1.5 px-1">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
                      <p className="text-xs text-amber-400/90">
                        {rateLimit.remainingRequests} AI request
                        {rateLimit.remainingRequests !== 1 ? "s" : ""} left this minute
                      </p>
                    </div>
                  )}

                {/* Attachment error */}
                {attachmentError && (
                  <div className="mt-1.5 flex items-center gap-1 px-1">
                    <p className="text-xs text-destructive flex-1">{attachmentError}</p>
                    <button
                      type="button"
                      onClick={() => setAttachmentError(null)}
                      aria-label="Dismiss error"
                      className="shrink-0 text-destructive/50 hover:text-destructive transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between mt-2 mb-1">
                  <div className="flex items-center gap-1">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 text-xs text-muted-foreground/70 hover:text-foreground h-7 px-2"
                          disabled={isGenerating}
                          onClick={() => {
                            const currentLyrics = outputs.lyrics.trim();
                            if (!currentLyrics) {
                              toast({
                                title: "No lyrics yet",
                                description: "Generate some lyrics first, then use Fill a gap.",
                              });
                              return;
                            }
                            const parsed = parseLyrics(currentLyrics);
                            const sectionCounts = new Map<SectionType, number>();
                            for (const s of parsed.sections) {
                              sectionCounts.set(s.type, (sectionCounts.get(s.type) ?? 0) + 1);
                            }
                            const missing = determineMissingSection(
                              sectionCounts,
                              outputs.keywordStyles,
                            );
                            if (!missing) {
                              toast({ title: "Your song structure looks complete!" });
                              return;
                            }
                            const prompt = `Write a [${missing.label}] section that fits the existing song. ${missing.reason} Return it using the standard [${missing.label}] bracket header format.`;
                            setInput(prompt);
                          }}
                        >
                          <Lightbulb className="h-3.5 w-3.5" />
                          Fill a gap
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs max-w-[220px]">
                        Pre-fills the prompt with a suggestion for the highest-priority missing
                        section
                      </TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          data-testid="toggle-filter-cliches"
                          aria-pressed={sessionFilterCliches ?? prefs.filterCliches ?? true}
                          className={`gap-1.5 text-xs h-7 px-2 ${
                            (sessionFilterCliches ?? prefs.filterCliches ?? true)
                              ? "text-primary hover:text-primary/80"
                              : "text-muted-foreground/50 hover:text-foreground line-through"
                          }`}
                          onClick={() =>
                            setSessionFilterCliches(
                              (prev) => !(prev ?? prefs.filterCliches ?? true),
                            )
                          }
                        >
                          <Wand2 className="h-3.5 w-3.5" />
                          Filter clichés
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs max-w-[240px]">
                        {(sessionFilterCliches ?? prefs.filterCliches ?? true)
                          ? "Cliché filter on — AI will refine overused phrases after generating. Click to skip for this session."
                          : "Cliché filter off for this session. Click to re-enable."}
                      </TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          data-testid="toggle-quick-answer"
                          aria-pressed={quickAnswer}
                          className={`gap-1.5 text-xs h-7 px-2 ${
                            quickAnswer
                              ? "text-primary hover:text-primary/80"
                              : "text-muted-foreground/50 hover:text-foreground"
                          }`}
                          onClick={() => {
                            const next = !quickAnswer;
                            setQuickAnswer(next);
                            updateSettingsMutation.mutate({ data: { quickAnswer: next } });
                          }}
                        >
                          <Zap className="h-3.5 w-3.5" />
                          Quick answer
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs max-w-[260px]">
                        {quickAnswer
                          ? "Quick answer on — next message goes to the fast model for a plain conversational reply. Click to turn off."
                          : "Quick answer off — questions are auto-detected and routed to the fast model. Turn on to force it."}
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <span className="text-xs text-muted-foreground font-mono">
                    Enter to generate • Shift+Enter for new line
                  </span>
                </div>
              </div>

              {/* Second Clear All shortcut — below chat input */}
              <div className="flex justify-start pt-2 pb-1">
                <AlertDialog>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="outline"
                          className="gap-2 !border-border"
                          disabled={isGenerating}
                        >
                          <X className="h-4 w-4" />
                          Clear All Song & Chat Text
                        </Button>
                      </AlertDialogTrigger>
                    </TooltipTrigger>
                    <TooltipContent side="top">
                      Clear all output fields and chat history
                    </TooltipContent>
                  </Tooltip>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Clear all output?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will clear Keyword Styles, Style Description, Lyrics, Song Title, Notes
                        {prefs.showExcludeStyles ? ", and Exclude Styles" : ""}, and your chat
                        history. This cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={handleClearAll}>
                        Clear All Song & Chat Text
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>

              {/* Persistent output boxes — single column */}
              <div className="pt-8 pb-32 md:pb-40">
                <div className="flex flex-col gap-3">
                  {/* Keyword Styles */}
                  <OutputBox
                    label="Style (Keywords):"
                    value={outputs.keywordStyles}
                    autoUpdate={toggles.keywordStyles}
                    onToggleAutoUpdate={(val) => setToggle("keywordStyles", val)}
                    onChange={(val) => setOutput("keywordStyles", val)}
                    onClear={() => clearOutput("keywordStyles")}
                    testId="keywords"
                    minHeight="min-h-[104px]"
                    spellCheck={prefs.spellcheck}
                    showWordCount={prefs.showWordCount}
                    disabled={isGenerating}
                    maxChars={1000}
                    textareaRef={keywordsTextareaRef}
                    undoAvailable={!isGenerating && preChangeSnapshot.keywordStyles !== null}
                    onUndo={() => {
                      const prev = preChangeSnapshot.keywordStyles;
                      if (prev !== null) {
                        setOutput("keywordStyles", prev);
                        setPreChangeSnapshot((s) => ({ ...s, keywordStyles: null }));
                      }
                    }}
                  />

                  {/* Style Description */}
                  <OutputBox
                    label="Style (Description):"
                    value={outputs.styleDescription}
                    autoUpdate={toggles.styleDescription}
                    onToggleAutoUpdate={(val) => setToggle("styleDescription", val)}
                    onChange={(val) => setOutput("styleDescription", val)}
                    onClear={() => clearOutput("styleDescription")}
                    testId="description"
                    minHeight="min-h-[128px]"
                    spellCheck={prefs.spellcheck}
                    showWordCount={prefs.showWordCount}
                    disabled={isGenerating}
                    maxChars={1000}
                    textareaRef={styleDescTextareaRef}
                    undoAvailable={!isGenerating && preChangeSnapshot.styleDescription !== null}
                    onUndo={() => {
                      const prev = preChangeSnapshot.styleDescription;
                      if (prev !== null) {
                        setOutput("styleDescription", prev);
                        setPreChangeSnapshot((s) => ({ ...s, styleDescription: null }));
                      }
                    }}
                  />

                  {/* Lyrics — 4× default height */}
                  <div
                    ref={lyricsRef}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      const recId = latestGenerationRecordId;
                      if (recId == null) {
                        setLyricsContextMenu({
                          position: { x: e.clientX, y: e.clientY },
                          items: [
                            {
                              label: "No generation history yet — generate lyrics to record one",
                              onClick: () => {},
                              disabled: true,
                            },
                          ],
                        });
                        return;
                      }
                      setLyricsContextMenu({
                        position: { x: e.clientX, y: e.clientY },
                        items: [
                          {
                            label: "Show prompt that produced these lyrics…",
                            onClick: () => setGenDetailsRecordId(recId),
                          },
                          {
                            label: "Copy prompt",
                            onClick: async () => {
                              try {
                                const rec = await fetchGenerationRecord({
                                  kind: "record",
                                  id: recId,
                                });
                                if (!rec) {
                                  toast({ title: "No prompt recorded" });
                                  return;
                                }
                                await navigator.clipboard.writeText(rec.prompt);
                                toast({ title: "Prompt copied" });
                              } catch {
                                toast({
                                  title: "Failed to copy prompt",
                                  variant: "destructive",
                                });
                              }
                            },
                          },
                          {
                            label: "Use as starting point",
                            onClick: async () => {
                              try {
                                const rec = await fetchGenerationRecord({
                                  kind: "record",
                                  id: recId,
                                });
                                if (!rec) {
                                  toast({ title: "No prompt recorded" });
                                  return;
                                }
                                setInput(rec.prompt);
                              } catch {
                                toast({
                                  title: "Failed to load prompt",
                                  variant: "destructive",
                                });
                              }
                            },
                          },
                        ],
                      });
                    }}
                  >
                    <OutputBox
                      label="Lyrics:"
                      value={outputs.lyrics}
                      autoUpdate={toggles.lyrics}
                      onToggleAutoUpdate={(val) => setToggle("lyrics", val)}
                      onChange={(val) => setOutput("lyrics", val)}
                      onClear={() => clearOutput("lyrics")}
                      testId="lyrics"
                      minHeight="min-h-[480px]"
                      showLineNumbers={prefs.lineNumbers}
                      spellCheck={prefs.spellcheck}
                      showWordCount={prefs.showWordCount}
                      textareaClassName="pb-16 md:pb-24"
                      disabled={isGenerating}
                      textareaRef={lyricsTextareaRef}
                      maxChars={LYRICS_CHAR_LIMIT}
                      onOverLimitCopy={showLyricsLimitWarning}
                      undoAvailable={!isGenerating && preChangeSnapshot.lyrics !== null}
                      onUndo={() => {
                        const prev = preChangeSnapshot.lyrics;
                        if (prev !== null) {
                          setOutput("lyrics", prev);
                          setPreChangeSnapshot((s) => ({ ...s, lyrics: null }));
                        }
                      }}
                    />
                  </div>

                  {/* Song Title Options — selectable/editable list */}
                  <TitleOptionsBox
                    titleOptions={titleOptions}
                    selectedId={selectedTitleId}
                    autoUpdate={toggles.songTitle}
                    onToggleAutoUpdate={(val) => setToggle("songTitle", val)}
                    onSelect={(id, title) => {
                      setSelectedTitleId(id);
                      setOutput("songTitle", title);
                      setToggle("songTitle", false);
                    }}
                    onEdit={(id, value) => {
                      setTitleOptions((prev) =>
                        prev.map((e) => (e.id === id ? { ...e, value } : e)),
                      );
                      if (selectedTitleId === id) {
                        setOutput("songTitle", value);
                      }
                    }}
                    onClear={() => {
                      setTitleOptions([]);
                      setSelectedTitleId(null);
                      clearOutput("songTitle");
                    }}
                    disabled={isGenerating}
                    undoAvailable={!isGenerating && preChangeSnapshot.songTitle !== null}
                    onUndo={() => {
                      const prev = preChangeSnapshot.songTitle;
                      if (prev !== null) {
                        setOutput("songTitle", prev);
                        const undoEntries = toTitleEntries(prev ? [prev] : []);
                        setTitleOptions(undoEntries);
                        setSelectedTitleId(undoEntries[0]?.id ?? null);
                        setPreChangeSnapshot((s) => ({ ...s, songTitle: null }));
                      }
                    }}
                  />

                  {/* Notes — manual, no live toggle */}
                  <OutputBox
                    label="Notes:"
                    value={notes}
                    autoUpdate={false}
                    onToggleAutoUpdate={() => {}}
                    onChange={(val) => setNotes(val)}
                    onClear={() => setNotes("")}
                    testId="notes"
                    minHeight="min-h-[100px]"
                    spellCheck={prefs.spellcheck}
                    hideLive
                    disabled={isGenerating}
                  />

                  {prefs.showExcludeStyles && (
                    <OutputBox
                      label="Exclude Styles:"
                      value={outputs.excludeStyles}
                      autoUpdate={toggles.excludeStyles}
                      onToggleAutoUpdate={() =>
                        setToggles((prev) => ({ ...prev, excludeStyles: !prev.excludeStyles }))
                      }
                      onChange={(val) => setOutputs((prev) => ({ ...prev, excludeStyles: val }))}
                      onClear={() => setOutputs((prev) => ({ ...prev, excludeStyles: "" }))}
                      testId="excludeStyles"
                      maxChars={1000}
                      spellCheck={false}
                      disabled={isGenerating}
                      undoAvailable={!isGenerating && preChangeSnapshot.excludeStyles !== null}
                      onUndo={() => {
                        const prev = preChangeSnapshot.excludeStyles;
                        if (prev !== null) {
                          setOutputs((o) => ({ ...o, excludeStyles: prev }));
                          setPreChangeSnapshot((s) => ({ ...s, excludeStyles: null }));
                        }
                      }}
                    />
                  )}

                  {/* Action buttons */}
                  <div className="flex justify-between items-center pt-2">
                    <AlertDialog>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="outline"
                              className="gap-2 !border-border"
                              disabled={isGenerating}
                            >
                              <X className="h-4 w-4" />
                              Clear All Song & Chat Text
                            </Button>
                          </AlertDialogTrigger>
                        </TooltipTrigger>
                        <TooltipContent side="top">
                          Clear all output fields and chat history
                        </TooltipContent>
                      </Tooltip>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Clear all output?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will clear Keyword Styles, Style Description, Lyrics, Song Title,
                            Notes{prefs.showExcludeStyles ? ", and Exclude Styles" : ""}, and your
                            chat history. This cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={handleClearAll}>
                            Clear All Song & Chat Text
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>

                    <div className="flex gap-2 flex-wrap">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            className="gap-2 !border-border"
                            onClick={handleSendToLyricLens}
                            disabled={isGenerating}
                          >
                            <ScanText className="h-4 w-4" />
                            Lyric Lens
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">Analyze lyrics in Lyric Lens</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            className="gap-2 !border-border"
                            onClick={() => setSunoModalOpen(true)}
                            disabled={isGenerating}
                          >
                            <ExternalLink className="h-4 w-4" />
                            Send to Suno
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">Prepare fields for Suno</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            className="gap-2 !border-border"
                            onClick={handleCopySong}
                            disabled={isGenerating}
                          >
                            <span className="relative flex items-center h-4 w-4">
                              <Copy
                                className={`h-4 w-4 absolute inset-0 transition-all duration-200 ${copiedFeedback ? "opacity-0 scale-75" : "opacity-100 scale-100"}`}
                              />
                              <Check
                                className={`h-4 w-4 absolute inset-0 transition-all duration-200 ${copiedFeedback ? "opacity-100 scale-100" : "opacity-0 scale-75"}`}
                              />
                            </span>
                            Copy Song
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">Copy all fields to clipboard</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            className="gap-2"
                            onClick={handleSaveSong}
                            disabled={
                              saveSongMutation.isPending ||
                              updateSongMutation.isPending ||
                              isGenerating
                            }
                          >
                            <span className="relative flex items-center h-4 w-4">
                              {saveSongMutation.isPending || updateSongMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <>
                                  <BookmarkPlus
                                    className={`h-4 w-4 absolute inset-0 transition-all duration-200 ${savedFeedback ? "opacity-0 scale-75" : "opacity-100 scale-100"}`}
                                  />
                                  <Check
                                    className={`h-4 w-4 absolute inset-0 transition-all duration-200 ${savedFeedback ? "opacity-100 scale-100" : "opacity-0 scale-75"}`}
                                  />
                                </>
                              )}
                            </span>
                            Save Song
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">Save to Song Library</TooltipContent>
                      </Tooltip>
                    </div>
                  </div>
                </div>

                {/* Debug panel — terms injected into AI context */}
                <DebugTermsPanel
                  debugTerms={debugTerms}
                  keywordStyles={outputs.keywordStyles}
                  open={debugPanelOpen}
                  hasGenerated={interactions.some((i) => i.status === "complete")}
                  onToggle={() => setDebugPanelOpen((o) => !o)}
                  onAppendKeyword={(kw) =>
                    setOutputs((prev) => ({
                      ...prev,
                      keywordStyles: prev.keywordStyles ? `${prev.keywordStyles}, ${kw}` : kw,
                    }))
                  }
                  onRemoveKeyword={(kw) =>
                    setOutputs((prev) => ({
                      ...prev,
                      keywordStyles: prev.keywordStyles
                        .split(",")
                        .map((k) => k.trim())
                        .filter((k) => k.toLowerCase() !== kw.toLowerCase())
                        .join(", "),
                    }))
                  }
                  onRefactorStyle={async () => {
                    const current = outputs.keywordStyles;
                    if (!current.trim()) return;
                    const headers: Record<string, string> = {
                      "Content-Type": "application/json",
                    };
                    try {
                      const token = await getToken();
                      if (token) headers["Authorization"] = `Bearer ${token}`;
                    } catch {}
                    try {
                      const res = await fetch("/api/style/refactor", {
                        method: "POST",
                        headers,
                        credentials: "include",
                        body: JSON.stringify({ keywordStyles: current }),
                      });
                      if (!res.ok) throw new Error("Refactor failed");
                      const data = (await res.json()) as { keywordStyles: string };
                      if (data.keywordStyles) {
                        setOutputs((prev) => ({ ...prev, keywordStyles: data.keywordStyles }));
                      }
                    } catch {
                      toast({
                        title: "Failed to refactor style",
                        description: "Something went wrong — please try again.",
                        variant: "destructive",
                      });
                    }
                  }}
                />
              </div>
            </div>
          </div>
          {showVersionHistory && activeBranchId != null && loadedSongId != null && (
            <VersionHistoryPanel
              branchId={activeBranchId}
              songId={loadedSongId}
              branchName={activeBranchName}
              currentLyrics={outputs.lyrics}
              currentGenerationRecordId={latestGenerationRecordId}
              onRestore={(lyrics, snapshotId) => {
                setOutputs((prev) => ({ ...prev, lyrics }));
                setLatestActiveSnapshot({ id: snapshotId, lyrics });
                getSnapshotGenerationRecord(snapshotId)
                  .then((rec) => {
                    setLatestGenerationRecordId(rec ? rec.id : null);
                  })
                  .catch(() => setLatestGenerationRecordId(null));
              }}
              onUsePrompt={(prompt) => setInput(prompt)}
              onClose={() => setShowVersionHistory(false)}
            />
          )}
        </div>
      </div>

      <SendToSunoModal
        open={sunoModalOpen}
        onClose={() => setSunoModalOpen(false)}
        title={outputs.songTitle}
        keywordStyles={outputs.keywordStyles}
        styleDescription={outputs.styleDescription}
        lyrics={outputs.lyrics}
        lyricsCharLimit={LYRICS_CHAR_LIMIT}
      />
      {lyricsContextMenu && (
        <ContextMenu
          position={lyricsContextMenu.position}
          items={lyricsContextMenu.items}
          onClose={() => setLyricsContextMenu(null)}
        />
      )}
      <GenerationDetailsModal
        open={genDetailsRecordId != null}
        onClose={() => setGenDetailsRecordId(null)}
        source={genDetailsRecordId != null ? { kind: "record", id: genDetailsRecordId } : null}
        title="Prompt that produced these lyrics"
      />
      <AlertDialog
        open={pendingModelChange !== null}
        onOpenChange={(open) => {
          if (!open) setPendingModelChange(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Generation in progress</AlertDialogTitle>
            <AlertDialogDescription>
              A response is being generated with{" "}
              <span className="font-mono font-medium text-foreground">
                {getModelDisplayName(selectedModel)}
              </span>
              . Switch to{" "}
              <span className="font-mono font-medium text-foreground">
                {pendingModelChange ? getModelDisplayName(pendingModelChange) : ""}
              </span>{" "}
              and restart generation with your last message, or keep the current response running
              and use the new model for future messages.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                if (!pendingModelChange) return;
                setSelectedModel(pendingModelChange as ChatRequestModel);
                updateSettingsMutation.mutate({ data: { defaultModel: pendingModelChange } });
                setPendingModelChange(null);
              }}
            >
              Keep running
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!pendingModelChange) return;
                const lastLoading = [...interactions]
                  .reverse()
                  .find((ix) => ix.status === "loading");
                const newModel = pendingModelChange;
                streamAbortRef.current?.abort();
                streamAbortRef.current = null;
                setIsStreaming(false);
                if (lastLoading) {
                  setInteractions((prev) => prev.filter((ix) => ix.id !== lastLoading.id));
                }
                setSelectedModel(newModel as ChatRequestModel);
                updateSettingsMutation.mutate({ data: { defaultModel: newModel } });
                setPendingModelChange(null);
                if (lastLoading) {
                  const prompt = lastLoading.prompt;
                  setTimeout(() => {
                    void submitPromptRef.current?.({ promptText: prompt, model: newModel });
                  }, 0);
                }
              }}
            >
              Switch model &amp; restart
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TooltipProvider>
  );
}

export default ChatPage;
