import { useCallback } from "react";
import { useLocation } from "wouter";
import {
  HelpCircle,
  Keyboard,
  PlayCircle,
  Microscope,
  FlaskConical,
  GitBranch,
  Map,
  Sparkles,
} from "lucide-react";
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

const HELP_COMMANDS: HelpCommand[] = [
  { label: "Help: Open Help Center", section: "welcome", icon: HelpCircle },
  { label: "Help: Walkthroughs", section: "walkthroughs", icon: PlayCircle },
  { label: "Help: Keyboard Shortcuts", section: "shortcuts", icon: Keyboard },
  { label: "Help: Deconstructor", section: "deconstructor", icon: Microscope },
  { label: "Help: RhymeSmith", section: "rhymesmith", icon: FlaskConical },
  { label: "Help: Variant Forge", section: "variant-forge", icon: GitBranch },
  { label: "Help: Connection Maps", section: "connection-maps", icon: Map },
  { label: "Help: Pro Tips & Craft", section: "pro-tips", icon: Sparkles },
];

export function CommandPalette({ open, onClose, onOpenHelp }: CommandPaletteProps) {
  const [, navigate] = useLocation();

  const handleSelect = useCallback(
    (href: string) => {
      navigate(href);
      onClose();
    },
    [navigate, onClose],
  );

  const handleHelpSelect = useCallback(
    (section: SectionId) => {
      onOpenHelp?.(section);
      onClose();
    },
    [onOpenHelp, onClose],
  );

  return (
    <CommandDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <CommandInput placeholder="Go to page or search help…" />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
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
