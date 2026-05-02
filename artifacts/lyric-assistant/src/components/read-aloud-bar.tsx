import { Play, Pause, Square, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PlaybackState } from "@/hooks/use-speech-playback";

interface ReadAloudBarProps {
  isSupported: boolean;
  state: PlaybackState;
  voices: SpeechSynthesisVoice[];
  rate: number;
  voiceURI: string | null;
  disabled?: boolean;
  onToggle: () => void;
  onStop: () => void;
  onRateChange: (rate: number) => void;
  onVoiceChange: (voiceURI: string) => void;
}

export function ReadAloudBar({
  isSupported,
  state,
  voices,
  rate,
  voiceURI,
  disabled = false,
  onToggle,
  onStop,
  onRateChange,
  onVoiceChange,
}: ReadAloudBarProps) {
  if (!isSupported) {
    return (
      <div className="shrink-0 border-t border-border/40 px-4 py-2">
        <p className="text-xs text-muted-foreground/40">
          Read-aloud is not available in this browser.
        </p>
      </div>
    );
  }

  const isPlaying = state === "playing";
  const isPaused = state === "paused";
  const isActive = isPlaying || isPaused;

  const englishVoices = voices.filter((v) => v.lang.startsWith("en"));
  const displayVoices = englishVoices.length > 0 ? englishVoices : voices;

  return (
    <div
      className="shrink-0 border-t border-border/40 px-4 py-2 flex items-center gap-2 bg-card/20"
      role="toolbar"
      aria-label="Read-aloud controls"
    >
      <Volume2 className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0" aria-hidden="true" />

      <Button
        size="icon"
        variant={isActive ? "secondary" : "ghost"}
        className="h-7 w-7 shrink-0"
        onClick={onToggle}
        disabled={disabled}
        aria-label={
          isPlaying ? "Pause read-aloud" : isPaused ? "Resume read-aloud" : "Play read-aloud"
        }
        title={isPlaying ? "Pause" : isPaused ? "Resume" : "Play"}
      >
        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
      </Button>

      <Button
        size="icon"
        variant="ghost"
        className="h-7 w-7 shrink-0"
        onClick={onStop}
        disabled={!isActive}
        aria-label="Stop read-aloud"
        title="Stop"
      >
        <Square className="w-3.5 h-3.5" />
      </Button>

      <div className="flex items-center gap-1.5 shrink-0" title="Playback speed">
        <span className="text-[10px] text-muted-foreground/50 w-8 tabular-nums text-right">
          {rate.toFixed(1)}×
        </span>
        <Slider
          min={0.6}
          max={1.2}
          step={0.1}
          value={[rate]}
          onValueChange={(vals) => {
            const v = vals[0];
            if (v !== undefined) onRateChange(v);
          }}
          className="w-20"
          aria-label="Playback rate"
        />
      </div>

      {displayVoices.length > 0 && (
        <Select value={voiceURI ?? "__default"} onValueChange={onVoiceChange}>
          <SelectTrigger className="h-7 text-xs w-36 shrink-0" aria-label="Select voice">
            <SelectValue placeholder="Voice" />
          </SelectTrigger>
          <SelectContent>
            {displayVoices.map((v) => (
              <SelectItem key={v.voiceURI} value={v.voiceURI} className="text-xs">
                {v.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {isActive && (
        <span className="text-[10px] text-primary/60 ml-auto tabular-nums" aria-live="polite">
          {isPlaying ? "Playing…" : "Paused"}
        </span>
      )}
    </div>
  );
}
