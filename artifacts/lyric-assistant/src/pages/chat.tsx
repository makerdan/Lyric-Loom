import React, { useState, useRef, useEffect } from "react";
import { useSendChatMessage } from "@workspace/api-client-react";
import type { ChatMessage, ChatResponse, DebugTerm } from "@workspace/api-client-react";
import {
  Send,
  Loader2,
  Copy,
  Check,
  Sparkles,
  Music,
  X,
  ChevronDown,
  ChevronRight,
  Bug,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";

type Interaction = {
  id: string;
  prompt: string;
  status: "loading" | "complete" | "error";
  responseSnapshot?: OutputFields;
};

type OutputFields = {
  songTitle: string;
  keywordStyles: string;
  lyrics: string;
  styleDescription: string;
};

type OutputToggles = {
  songTitle: boolean;
  keywordStyles: boolean;
  lyrics: boolean;
  styleDescription: boolean;
};

function OutputBox({
  label,
  value,
  autoUpdate,
  onToggleAutoUpdate,
  onChange,
  onClear,
  testId,
  minHeight,
}: {
  label: string;
  value: string;
  autoUpdate: boolean;
  onToggleAutoUpdate: (val: boolean) => void;
  onChange: (val: string) => void;
  onClear: () => void;
  testId: string;
  minHeight?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card/50 p-4">
      <div className="flex items-center justify-between gap-2 min-w-0 border-b border-border pb-2">
        <label className="text-xs font-mono uppercase tracking-wider text-muted-foreground min-w-0 truncate">
          {label}
        </label>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs text-muted-foreground">Live</span>
          <Switch
            checked={autoUpdate}
            onCheckedChange={onToggleAutoUpdate}
            aria-label={`Auto-update ${label}`}
            data-testid={`toggle-${testId}`}
          />
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            onClick={onClear}
            aria-label="Clear"
            data-testid={`btn-clear-${testId}`}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            onClick={handleCopy}
            aria-label="Copy"
            data-testid={`btn-copy-${testId}`}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-primary" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`font-mono text-sm resize-y bg-transparent border border-white/30 rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-white/50 ${minHeight ?? "min-h-[80px]"}`}
        data-testid={`input-${testId}`}
      />
    </div>
  );
}

const TIER_COLORS: Record<number, string> = {
  1: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  2: "bg-purple-500/10 text-purple-400 border-purple-500/20",
  3: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  4: "bg-orange-500/10 text-orange-400 border-orange-500/20",
};

function DebugTermsPanel({
  debugTerms,
  keywordStyles,
  open,
  onToggle,
}: {
  debugTerms: DebugTerm[];
  keywordStyles: string;
  open: boolean;
  onToggle: () => void;
}) {
  const usedSet = new Set(
    keywordStyles
      .split(",")
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean),
  );
  const usedCount = debugTerms.filter((t) => usedSet.has(t.keyword.toLowerCase())).length;

  return (
    <div className="mt-3 rounded-lg border border-border bg-background/30 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-4 py-2.5 text-left hover:bg-white/5 transition-colors"
      >
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/50 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50 shrink-0" />
        )}
        <Bug className="w-3.5 h-3.5 text-muted-foreground/50 shrink-0" />
        <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground/50">
          Debug — Terms context
        </span>
        <span className="ml-auto text-[11px] font-mono text-muted-foreground/40">
          {usedCount}/{debugTerms.length} matched
        </span>
      </button>

      {open && (
        <div className="border-t border-border px-4 py-3">
          <div className="flex flex-wrap gap-1.5">
            {debugTerms.map((term) => {
              const used = usedSet.has(term.keyword.toLowerCase());
              return (
                <div
                  key={term.id}
                  title={`ID:${term.id}${term.category ? ` · ${term.category}` : ""}${term.tier != null ? ` · T${term.tier}` : ""}`}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                    used
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "bg-background/40 border-border text-muted-foreground/50"
                  }`}
                >
                  {used && <Check className="w-2.5 h-2.5 shrink-0" />}
                  <span>{term.keyword}</span>
                  {term.tier != null && (
                    <span
                      className={`px-1 rounded text-[9px] border ml-0.5 ${TIER_COLORS[term.tier] ?? "text-muted-foreground border-border"}`}
                    >
                      T{term.tier}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function ChatPage() {
  const [input, setInput] = useState("");
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [outputs, setOutputs] = useState<OutputFields>({
    songTitle: "",
    keywordStyles: "",
    lyrics: "",
    styleDescription: "",
  });
  const [toggles, setToggles] = useState<OutputToggles>({
    songTitle: true,
    keywordStyles: true,
    lyrics: true,
    styleDescription: true,
  });
  const [alternativeTitles, setAlternativeTitles] = useState<string[]>([]);
  const [debugTerms, setDebugTerms] = useState<DebugTerm[]>([]);
  const [debugPanelOpen, setDebugPanelOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const togglesRef = useRef<OutputToggles>(toggles);
  const prevInteractionsLengthRef = useRef(interactions.length);
  const { toast } = useToast();

  useEffect(() => {
    togglesRef.current = toggles;
  }, [toggles]);

  const sendMessageMutation = useSendChatMessage();

  useEffect(() => {
    const prevLength = prevInteractionsLengthRef.current;
    prevInteractionsLengthRef.current = interactions.length;
    if (interactions.length > prevLength && scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [interactions]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sendMessageMutation.isPending) return;

    const newInteraction: Interaction = {
      id: Date.now().toString(),
      prompt: input.trim(),
      status: "loading",
    };

    setInteractions((prev) => [...prev, newInteraction]);
    setInput("");

    const history: ChatMessage[] = interactions
      .filter((ix) => ix.status === "complete" && ix.responseSnapshot)
      .flatMap((ix) => {
        const snap = ix.responseSnapshot!;
        return [
          { role: "user" as const, content: ix.prompt },
          {
            role: "assistant" as const,
            content: `Title: ${snap.songTitle}\n\nLyrics: ${snap.lyrics}\n\nKeywords: ${snap.keywordStyles}\n\nStyle: ${snap.styleDescription}`,
          },
        ];
      });

    sendMessageMutation.mutate(
      { data: { message: newInteraction.prompt, history } },
      {
        onSuccess: (response: ChatResponse) => {
          const snapshot: OutputFields = {
            songTitle: response.songTitle,
            keywordStyles: response.keywordStyles,
            lyrics: response.lyrics,
            styleDescription: response.styleDescription,
          };
          setInteractions((prev) =>
            prev.map((ix) =>
              ix.id === newInteraction.id
                ? { ...ix, status: "complete", responseSnapshot: snapshot }
                : ix,
            ),
          );
          const liveToggles = togglesRef.current;
          setOutputs((prev) => ({
            songTitle: liveToggles.songTitle ? response.songTitle : prev.songTitle,
            keywordStyles: liveToggles.keywordStyles ? response.keywordStyles : prev.keywordStyles,
            lyrics: liveToggles.lyrics ? response.lyrics : prev.lyrics,
            styleDescription: liveToggles.styleDescription
              ? response.styleDescription
              : prev.styleDescription,
          }));
          setAlternativeTitles(response.alternativeTitles ?? []);
          setDebugTerms(response.debugTerms ?? []);
          setDebugPanelOpen(false);
        },
        onError: (error) => {
          setInteractions((prev) =>
            prev.map((ix) => (ix.id === newInteraction.id ? { ...ix, status: "error" } : ix)),
          );
          toast({
            title: "Error generating song",
            description: error.message || "An unexpected error occurred",
            variant: "destructive",
          });
        },
      },
    );
  };

  const setToggle = (field: keyof OutputToggles, val: boolean) => {
    setToggles((prev) => ({ ...prev, [field]: val }));
  };

  const setOutput = (field: keyof OutputFields, val: string) => {
    setOutputs((prev) => ({ ...prev, [field]: val }));
  };

  const clearOutput = (field: keyof OutputFields) => {
    setOutputs((prev) => ({ ...prev, [field]: "" }));
    if (field === "songTitle") setAlternativeTitles([]);
  };

  return (
    <div className="flex flex-col h-full relative">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[300px] bg-primary/5 rounded-full blur-[120px] pointer-events-none" />

      <header className="h-16 flex items-center px-8 border-b border-border/50 backdrop-blur-md sticky top-0 z-10 shrink-0 bg-background/80">
        <h1 className="text-xl font-semibold flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-primary" />
          Studio Session
        </h1>
      </header>

      {/* Single scrollable column */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 md:px-8">
          {/* Chat history */}
          <div className="py-6 space-y-6">
            {interactions.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-[30vh] text-center space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in duration-500">
                <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
                  <Music className="w-8 h-8 text-primary" />
                </div>
                <h2 className="text-2xl font-bold tracking-tight">What are we writing today?</h2>
                <p className="text-muted-foreground max-w-md">
                  Describe the vibe, genre, or lyrical theme. The AI will generate a complete
                  Suno-ready package.
                </p>
              </div>
            ) : (
              interactions.map((interaction) => (
                <div
                  key={interaction.id}
                  className="space-y-3 motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:fade-in duration-300"
                >
                  <div className="flex justify-end">
                    <div className="bg-primary text-primary-foreground px-5 py-3 rounded-2xl rounded-tr-sm max-w-[80%] text-sm leading-relaxed shadow-lg shadow-primary/20">
                      {interaction.prompt}
                    </div>
                  </div>

                  {interaction.status === "loading" && (
                    <div className="flex justify-start">
                      <div className="bg-card border border-border px-5 py-4 rounded-2xl rounded-tl-sm flex items-center gap-3 text-muted-foreground text-sm">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                        Producing tracks...
                      </div>
                    </div>
                  )}

                  {interaction.status === "error" && (
                    <div className="flex justify-start">
                      <div className="bg-destructive/10 border border-destructive/20 text-destructive px-5 py-4 rounded-2xl rounded-tl-sm text-sm">
                        Failed to generate response. Please try again.
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Chat input */}
          <div className="border-t border-border pt-4 pb-2">
            <form onSubmit={handleSubmit} className="relative">
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Describe the vibe, genre, or theme..."
                className="min-h-[60px] max-h-[200px] w-full rounded-xl pr-14 py-4 bg-card border border-border shadow-sm focus-visible:ring-primary text-base"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                data-testid="input-prompt"
              />
              <Button
                type="submit"
                size="icon"
                disabled={!input.trim() || sendMessageMutation.isPending}
                className="absolute right-2 top-2 h-10 w-10 rounded-lg shadow-md"
                aria-label="Send message"
                data-testid="button-send"
              >
                {sendMessageMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </form>
            <div className="text-center mt-2 mb-1 text-xs text-muted-foreground font-mono">
              Press Enter to generate • Shift + Enter for new line
            </div>
          </div>

          {/* Persistent output boxes */}
          <div className="pt-8 pb-[50vh]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Song Title */}
              <div className="flex flex-col gap-2">
                <OutputBox
                  label="Song Title"
                  value={outputs.songTitle}
                  autoUpdate={toggles.songTitle}
                  onToggleAutoUpdate={(val) => setToggle("songTitle", val)}
                  onChange={(val) => setOutput("songTitle", val)}
                  onClear={() => clearOutput("songTitle")}
                  testId="title"
                  minHeight="min-h-[52px]"
                />
                {alternativeTitles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 px-1">
                    {alternativeTitles.map((title, i) => (
                      <Button
                        key={i}
                        variant="outline"
                        size="sm"
                        onClick={() => setOutput("songTitle", title)}
                        className="h-auto px-2.5 py-1 text-xs text-left"
                      >
                        {title}
                      </Button>
                    ))}
                  </div>
                )}
              </div>

              {/* Keyword Styles */}
              <OutputBox
                label="Keyword Styles (Suno)"
                value={outputs.keywordStyles}
                autoUpdate={toggles.keywordStyles}
                onToggleAutoUpdate={(val) => setToggle("keywordStyles", val)}
                onChange={(val) => setOutput("keywordStyles", val)}
                onClear={() => clearOutput("keywordStyles")}
                testId="keywords"
                minHeight="min-h-[52px]"
              />

              {/* Lyrics */}
              <OutputBox
                label="Lyrics"
                value={outputs.lyrics}
                autoUpdate={toggles.lyrics}
                onToggleAutoUpdate={(val) => setToggle("lyrics", val)}
                onChange={(val) => setOutput("lyrics", val)}
                onClear={() => clearOutput("lyrics")}
                testId="lyrics"
                minHeight="min-h-[120px]"
              />

              {/* Style Description */}
              <OutputBox
                label="Style Description (Prose)"
                value={outputs.styleDescription}
                autoUpdate={toggles.styleDescription}
                onToggleAutoUpdate={(val) => setToggle("styleDescription", val)}
                onChange={(val) => setOutput("styleDescription", val)}
                onClear={() => clearOutput("styleDescription")}
                testId="description"
                minHeight="min-h-[120px]"
              />
            </div>

            {/* Debug panel — terms injected into AI context */}
            {debugTerms.length > 0 && (
              <DebugTermsPanel
                debugTerms={debugTerms}
                keywordStyles={outputs.keywordStyles}
                open={debugPanelOpen}
                onToggle={() => setDebugPanelOpen((o) => !o)}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
