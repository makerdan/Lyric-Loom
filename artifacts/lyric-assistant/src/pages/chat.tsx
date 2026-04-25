import React, { useState, useRef, useEffect } from "react";
import { useSendChatMessage } from "@workspace/api-client-react";
import type { ChatMessage, ChatResponse } from "@workspace/api-client-react";
import { Send, Loader2, Copy, Check, Sparkles, Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";

type Interaction = {
  id: string;
  prompt: string;
  response?: ChatResponse;
  status: "loading" | "complete" | "error";
};

function OutputBox({
  label,
  value,
  onChange,
  testId,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  testId: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-white/30 bg-card/50 p-4">
      <div className="flex items-center justify-between">
        <label className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
          {label}
        </label>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground hover:text-foreground"
          onClick={handleCopy}
          data-testid={`btn-copy-${testId}`}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-primary" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[100px] font-mono text-sm resize-y bg-transparent border-none focus-visible:ring-0 p-0"
        data-testid={`input-${testId}`}
      />
    </div>
  );
}

export function ChatPage() {
  const [input, setInput] = useState("");
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const sendMessageMutation = useSendChatMessage();

  // Auto-scroll to bottom when new interactions arrive
  useEffect(() => {
    if (scrollRef.current) {
      const scrollElement = scrollRef.current.querySelector("[data-radix-scroll-area-viewport]");
      if (scrollElement) {
        scrollElement.scrollTop = scrollElement.scrollHeight;
      }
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

    // Build history from previous interactions
    const history: ChatMessage[] = interactions.flatMap((ix) => {
      if (ix.status !== "complete" || !ix.response) return [];
      return [
        { role: "user", content: ix.prompt },
        {
          role: "assistant",
          content: `Title: ${ix.response.songTitle}\n\nLyrics: ${ix.response.lyrics}\n\nKeywords: ${ix.response.keywordStyles}\n\nStyle: ${ix.response.styleDescription}`,
        },
      ];
    });

    sendMessageMutation.mutate(
      { data: { message: newInteraction.prompt, history } },
      {
        onSuccess: (response) => {
          setInteractions((prev) =>
            prev.map((ix) =>
              ix.id === newInteraction.id ? { ...ix, status: "complete", response } : ix,
            ),
          );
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

  const updateResponse = (interactionId: string, field: keyof ChatResponse, value: string) => {
    setInteractions((prev) =>
      prev.map((ix) => {
        if (ix.id === interactionId && ix.response) {
          return {
            ...ix,
            response: {
              ...ix.response,
              [field]: value,
            },
          };
        }
        return ix;
      }),
    );
  };

  return (
    <div className="flex flex-col h-full relative">
      {/* Background glow effects */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[300px] bg-primary/5 rounded-full blur-[120px] pointer-events-none" />

      <header className="h-16 flex items-center px-8 border-b border-border/50 backdrop-blur-md sticky top-0 z-10">
        <h1 className="text-xl font-semibold flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-primary" />
          Studio Session
        </h1>
      </header>

      <ScrollArea ref={scrollRef} className="flex-1 px-8 py-6">
        <div className="max-w-4xl mx-auto space-y-12 pb-24">
          {interactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-[50vh] text-center space-y-4 animate-in fade-in zoom-in duration-500">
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
                className="space-y-6 animate-in slide-in-from-bottom-4 fade-in duration-300"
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

                {interaction.status === "complete" && interaction.response && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    <OutputBox
                      label="Song Title"
                      value={interaction.response.songTitle}
                      onChange={(val) => updateResponse(interaction.id, "songTitle", val)}
                      testId={`title-${interaction.id}`}
                    />
                    <OutputBox
                      label="Keyword Styles (Suno)"
                      value={interaction.response.keywordStyles}
                      onChange={(val) => updateResponse(interaction.id, "keywordStyles", val)}
                      testId={`keywords-${interaction.id}`}
                    />
                    <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                      <OutputBox
                        label="Lyrics"
                        value={interaction.response.lyrics}
                        onChange={(val) => updateResponse(interaction.id, "lyrics", val)}
                        testId={`lyrics-${interaction.id}`}
                      />
                      <OutputBox
                        label="Style Description (Prose)"
                        value={interaction.response.styleDescription}
                        onChange={(val) => updateResponse(interaction.id, "styleDescription", val)}
                        testId={`description-${interaction.id}`}
                      />
                    </div>
                    {interaction.response.alternativeTitles &&
                      interaction.response.alternativeTitles.length > 0 && (
                        <div className="md:col-span-2 rounded-lg border border-white/30 bg-card/50 p-4">
                          <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-3">
                            Alternative Titles — click to use
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {interaction.response.alternativeTitles.map((title, i) => (
                              <button
                                key={i}
                                onClick={() => updateResponse(interaction.id, "songTitle", title)}
                                className="px-3 py-1.5 rounded-md text-sm border border-white/20 bg-background/50 hover:bg-primary/10 hover:border-primary/40 hover:text-primary transition-colors text-left"
                              >
                                {title}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </ScrollArea>

      <div className="p-6 bg-background/80 backdrop-blur-xl border-t border-border mt-auto">
        <form onSubmit={handleSubmit} className="max-w-4xl mx-auto relative">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="min-h-[60px] max-h-[200px] w-full rounded-xl pr-14 py-4 bg-card border border-white/30 shadow-sm focus-visible:ring-primary text-base"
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
            data-testid="button-send"
          >
            {sendMessageMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </form>
        <div className="text-center mt-3 text-xs text-muted-foreground font-mono">
          Press Enter to generate • Shift + Enter for new line
        </div>
      </div>
    </div>
  );
}
