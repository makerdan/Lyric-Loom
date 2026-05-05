import { useState } from "react";
import { SmilePlus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useTheme } from "next-themes";
import EmojiPicker from "@emoji-mart/react";
import data from "@emoji-mart/data";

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
  const { resolvedTheme } = useTheme();

  const handleEmojiSelect = (emoji: { native: string }) => {
    onInsert(emoji.native);
    setOpen(false);
  };

  const handleSymbolInsert = (sym: string) => {
    onInsert(sym);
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
        className="w-auto p-0 overflow-hidden"
        align="end"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <Tabs defaultValue="emoji">
          <TabsList className="grid w-full grid-cols-2 h-7 rounded-none border-b border-border bg-muted/50">
            <TabsTrigger value="emoji" className="text-xs h-6 rounded-none">
              Emoji
            </TabsTrigger>
            <TabsTrigger value="symbols" className="text-xs h-6 rounded-none">
              Music Symbols
            </TabsTrigger>
          </TabsList>

          <TabsContent value="emoji" className="mt-0">
            <EmojiPicker
              data={data}
              onEmojiSelect={handleEmojiSelect}
              theme={resolvedTheme === "dark" ? "dark" : "light"}
              set="native"
              previewPosition="none"
              skinTonePosition="search"
              locale="en"
            />
          </TabsContent>

          <TabsContent value="symbols" className="mt-0 p-2">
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
                        onClick={() => handleSymbolInsert(sym)}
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
