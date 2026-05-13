import { Lightbulb, Music2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface SongTypeIconProps {
  isIdea: boolean;
  className?: string;
  songClassName?: string;
}

export function SongTypeIcon({ isIdea, className, songClassName }: SongTypeIconProps) {
  if (isIdea) {
    return <Lightbulb className={cn("text-amber-500 dark:text-amber-400 shrink-0", className)} />;
  }
  return <Music2 className={cn("text-primary shrink-0", songClassName, className)} />;
}
