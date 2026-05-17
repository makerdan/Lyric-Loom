import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGuardedNavigate } from "@/contexts/NavigationGuardContext";
import {
  HelpCircle,
  Keyboard,
  PlayCircle,
  Microscope,
  FlaskConical,
  GitBranch,
  Map,
  Sparkles,
  Loader2,
  X,
} from "lucide-react";
import { SongTypeIcon } from "@/components/SongTypeIcon";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { navItems } from "@/lib/nav-items";
import type { SectionId } from "@/lib/help-center-engine";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import {
  parseShortcutOverrides,
  resolveBinding,
  formatBindingKeys,
} from "@/lib/keyboard-shortcut-actions";
import {
  searchSongs,
  getSong,
  logSearchClickEvent,
  type SavedSongSummary,
} from "@workspace/api-client-react";
import { setStudioLoadPayload } from "@/lib/studio-handoff";
import { useToast } from "@/hooks/use-toast";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenHelp?: (section?: SectionId) => void;
}

interface HelpCommand {
  label: string;
  section: SectionId;
  icon: React.ComponentType<{ className?: string }>;
}

function useShortcutsHint(): string {
  const { shortcutOverrides } = useUserPreferences();
  const overrides = parseShortcutOverrides(shortcutOverrides);
  const save = formatBindingKeys(resolveBinding("studio.save", overrides)).join("+");
  const generate = formatBindingKeys(resolveBinding("studio.generate", overrides)).join("+");
  const undo = formatBindingKeys(resolveBinding("studio.undo", overrides)).join("+");
  return `${save}, ${generate}, ${undo}…`;
}

const SEARCH_DEBOUNCE_MS = 250;
const SEARCH_MIN_CHARS = 2;
const SEARCH_RESULT_LIMIT = 8;

/* ── Filter chips ────────────────────────────────────────────────────────── */

const FILTER_CHIPS = [
  { token: "is:idea", label: "Ideas" },
  { token: "is:song", label: "Songs" },
  { token: "is:starred", label: "Starred" },
  { token: "is:unfinished", label: "Unfinished" },
  { token: "last:7d", label: "Last 7 days" },
] as const;

function hasFilterToken(query: string, token: string): boolean {
  return query.split(/\s+/).includes(token);
}

function toggleFilterToken(query: string, token: string): string {
  const parts = query.split(/\s+/).filter(Boolean);
  if (parts.includes(token)) {
    return parts.filter((p) => p !== token).join(" ");
  }
  return [...parts, token].join(" ");
}

export function CommandPalette({ open, onClose, onOpenHelp }: CommandPaletteProps) {
  const guardedNavigate = useGuardedNavigate();
  const shortcutsHint = useShortcutsHint();
  const { toast } = useToast();

  const [query, setQuery] = useState("");
  const [songResults, setSongResults] = useState<SavedSongSummary[]>([]);
  const [searchEventId, setSearchEventId] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const requestSeqRef = useRef(0);

  // Reset search state when the dialog closes so reopening starts fresh.
  // Bumping requestSeqRef invalidates any in-flight searchSongs promise so its
  // response cannot repopulate state after the dialog has been dismissed.
  useEffect(() => {
    if (!open) {
      requestSeqRef.current += 1;
      setQuery("");
      setSongResults([]);
      setSearchEventId(null);
      setSearching(false);
    }
  }, [open]);

  // Debounced song search via the typed client.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < SEARCH_MIN_CHARS) {
      setSongResults([]);
      setSearchEventId(null);
      setSearching(false);
      return;
    }

    setSearching(true);
    const seq = ++requestSeqRef.current;
    const handle = window.setTimeout(() => {
      searchSongs({ query: trimmed })
        .then((res) => {
          if (seq !== requestSeqRef.current) return;
          setSongResults(res.items.slice(0, SEARCH_RESULT_LIMIT));
          setSearchEventId(res._telemetry.searchEventId);
        })
        .catch(() => {
          if (seq !== requestSeqRef.current) return;
          setSongResults([]);
          setSearchEventId(null);
        })
        .finally(() => {
          if (seq !== requestSeqRef.current) return;
          setSearching(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(handle);
    };
  }, [query]);

  const HELP_COMMANDS: HelpCommand[] = useMemo(
    () => [
      { label: "Help: Open Help Center", section: "welcome", icon: HelpCircle },
      { label: "Help: Walkthroughs", section: "walkthroughs", icon: PlayCircle },
      {
        label: `Help: Keyboard Shortcuts (${shortcutsHint})`,
        section: "shortcuts",
        icon: Keyboard,
      },
      { label: "Help: Deconstructor", section: "deconstructor", icon: Microscope },
      { label: "Help: RhymeSmith", section: "rhymesmith", icon: FlaskConical },
      { label: "Help: Variant Forge", section: "variant-forge", icon: GitBranch },
      { label: "Help: Connection Maps", section: "connection-maps", icon: Map },
      { label: "Help: Pro Tips & Craft", section: "pro-tips", icon: Sparkles },
    ],
    [shortcutsHint],
  );

  const handleSelect = useCallback(
    (href: string) => {
      onClose();
      guardedNavigate(href);
    },
    [guardedNavigate, onClose],
  );

  const handleHelpSelect = useCallback(
    (section: SectionId) => {
      onOpenHelp?.(section);
      onClose();
    },
    [onOpenHelp, onClose],
  );

  const handleSongSelect = useCallback(
    async (song: SavedSongSummary, position: number) => {
      try {
        const full = await getSong(song.id);
        if (searchEventId) {
          void logSearchClickEvent({
            searchEventId,
            songId: song.id,
            action: "open",
            position,
          }).catch(() => {});
        }
        setStudioLoadPayload({
          id: full.id,
          songTitle: full.songTitle,
          keywordStyles: full.keywordStyles,
          styleDescription: full.styleDescription,
          lyrics: full.lyrics,
          notes: full.notes,
          excludeStyles: full.excludeStyles ?? "",
        });
        onClose();
        guardedNavigate("/studio");
      } catch (err) {
        toast({
          title: "Failed to open song",
          description: err instanceof Error ? err.message : String(err),
          variant: "destructive",
        });
      }
    },
    [searchEventId, guardedNavigate, onClose, toast],
  );

  const trimmedQuery = query.trim();
  const showSongs = trimmedQuery.length >= SEARCH_MIN_CHARS;
  const anyChipActive = FILTER_CHIPS.some(({ token }) => hasFilterToken(query, token));
  const showChips = !trimmedQuery || anyChipActive;

  return (
    <CommandDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <CommandInput
        placeholder="Search your songs, jump to a page, or browse help…"
        value={query}
        onValueChange={setQuery}
      />
      {showChips && (
        <div className="flex flex-wrap gap-1.5 border-b px-3 py-2">
          {FILTER_CHIPS.map(({ token, label }) => {
            const active = hasFilterToken(query, token);
            return (
              <button
                key={token}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setQuery((q) => toggleFilterToken(q, token));
                }}
                className={[
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-transparent bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
                ].join(" ")}
              >
                {label}
                {active && <X className="h-3 w-3 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
      <CommandList>
        <CommandEmpty>{showSongs && searching ? "Searching…" : "No results found."}</CommandEmpty>
        {showSongs && (
          <CommandGroup
            heading={
              searching ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Songs
                </span>
              ) : (
                "Songs"
              )
            }
          >
            {songResults.map((song, index) => (
              <CommandItem
                key={`song-${song.id}`}
                // Use a unique value so cmdk's built-in filter doesn't hide
                // results just because the title doesn't substring-match the
                // query (e.g. matched only on lyrics or tags server-side).
                value={`song:${song.id}:${song.songTitle}:${query}`}
                onSelect={() => void handleSongSelect(song, index)}
              >
                <SongTypeIcon isIdea={song.isIdea} className="mr-2 h-4 w-4" />
                <span className="truncate">{song.songTitle || "Untitled"}</span>
                {song.keywordStyles && (
                  <span className="ml-2 truncate text-xs text-muted-foreground">
                    {song.keywordStyles}
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading="Navigate">
          {navItems.map(({ href, label, icon: Icon }) => (
            <CommandItem key={href} value={label} onSelect={() => handleSelect(href)}>
              <Icon className="mr-2 h-4 w-4" />
              {label}
            </CommandItem>
          ))}
        </CommandGroup>
        {onOpenHelp && (
          <CommandGroup heading="Help">
            {HELP_COMMANDS.map(({ label, section, icon: Icon }) => (
              <CommandItem key={section} value={label} onSelect={() => handleHelpSelect(section)}>
                <Icon className="mr-2 h-4 w-4" />
                {label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
