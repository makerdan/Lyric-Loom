import { useState } from "react";
import { SmilePlus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const EMOJI_ROWS: string[][] = [
  ["🎸", "🎹", "🎷", "🎺", "🎻", "🥁", "🪗", "🪘"],
  ["🎵", "🎶", "🎼", "🎙️", "🎤", "🎧", "🎬", "🎭"],
  ["💃", "🕺", "🌟", "✨", "💫", "🔥", "👑", "💎"],
  ["❤️", "💜", "🖤", "💙", "🤍", "💛", "🌈", "⭐"],
  ["🎆", "🌙", "🌊", "🌸", "🌺", "🍀", "🎃", "🔮"],
];

const SYMBOL_GROUPS = [
  { label: "Music notation", items: ["♩", "♪", "♫", "♬", "♭", "♯", "♮"] },
  { label: "Decorative", items: ["★", "☆", "✦", "✧", "●", "◆", "◇"] },
  { label: "Punctuation", items: ["…", "—", "–", "·", "~", "|"] },
  { label: "Arrows & misc", items: ["←", "→", "↑", "↓", "↔", "∞", "°"] },
];

const CELL =
  "text-xl leading-none h-9 w-9 flex items-center justify-center rounded hover:bg-muted/70 cursor-pointer transition-colors select-none";

export function EmojiSymbolPicker({
  onInsert,
  disabled,
}: {
  onInsert: (char: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);

  const handleInsert = (char: string) => {
    onInsert(char);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                type="button"
                className="h-6 w-6 text-foreground hover:text-foreground"
                aria-label="Insert emoji or music symbol"
                disabled={disabled}
                onClick={(e) => e.stopPropagation()}
              >
                <SmilePlus className="h-3.5 w-3.5" />
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="top">Insert emoji or symbol</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <PopoverContent
        className="w-[288px] p-2"
        align="end"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <Tabs defaultValue="emoji">
          <TabsList className="grid w-full grid-cols-2 h-7 mb-2">
            <TabsTrigger value="emoji" className="text-xs h-6">
              Emoji
            </TabsTrigger>
            <TabsTrigger value="symbols" className="text-xs h-6">
              Music Symbols
            </TabsTrigger>
          </TabsList>

          <TabsContent value="emoji" className="mt-0">
            <div className="space-y-0.5">
              {EMOJI_ROWS.map((row, ri) => (
                <div key={ri} className="flex gap-0.5 flex-wrap">
                  {row.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className={CELL}
                      onClick={() => handleInsert(emoji)}
                      title={emoji}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="symbols" className="mt-0">
            <div className="space-y-2">
              {SYMBOL_GROUPS.map(({ label, items }) => (
                <div key={label}>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60 px-1 mb-0.5">
                    {label}
                  </div>
                  <div className="flex gap-0.5 flex-wrap">
                    {items.map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        className={`${CELL} font-mono text-base`}
                        onClick={() => handleInsert(sym)}
                        title={sym}
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
