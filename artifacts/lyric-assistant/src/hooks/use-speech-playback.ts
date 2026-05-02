import { useState, useEffect, useRef, useCallback } from "react";
import type { LyricSection } from "@/lib/lyric-parser";

export type PlaybackState = "stopped" | "playing" | "paused";

interface UtteranceItem {
  text: string;
  lineId: string | null;
}

export interface SpeechPlaybackResult {
  isSupported: boolean;
  state: PlaybackState;
  activeLineId: string | null;
  voices: SpeechSynthesisVoice[];
  play: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  toggle: () => void;
}

function buildQueue(sections: LyricSection[]): UtteranceItem[] {
  const items: UtteranceItem[] = [];
  for (const section of sections) {
    items.push({ text: section.label, lineId: null });
    for (const line of section.lines) {
      if (line.text.trim()) {
        items.push({ text: line.text, lineId: line.id });
      }
    }
  }
  return items;
}

export function useSpeechPlayback(
  sections: LyricSection[] | null,
  rate: number,
  voiceURI: string | null,
): SpeechPlaybackResult {
  const isSupported = typeof window !== "undefined" && "speechSynthesis" in window;

  const [state, setState] = useState<PlaybackState>("stopped");
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const rateRef = useRef(rate);
  const voiceURIRef = useRef(voiceURI);
  const voicesRef = useRef(voices);
  const queueRef = useRef<UtteranceItem[]>([]);
  const indexRef = useRef(0);
  const activeRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  useEffect(() => {
    voiceURIRef.current = voiceURI;
  }, [voiceURI]);

  useEffect(() => {
    voicesRef.current = voices;
  }, [voices]);

  useEffect(() => {
    if (!isSupported) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, [isSupported]);

  const speakAtIndex = useCallback((idx: number) => {
    if (!activeRef.current) return;
    const queue = queueRef.current;
    if (idx >= queue.length) {
      activeRef.current = false;
      if (isMountedRef.current) {
        setState("stopped");
        setActiveLineId(null);
      }
      return;
    }
    const item = queue[idx]!;
    const utt = new SpeechSynthesisUtterance(item.text);
    utt.rate = rateRef.current;
    if (voiceURIRef.current) {
      const v = voicesRef.current.find((x) => x.voiceURI === voiceURIRef.current);
      if (v) utt.voice = v;
    }
    utt.onstart = () => {
      if (isMountedRef.current) setActiveLineId(item.lineId);
    };
    utt.onend = () => {
      indexRef.current = idx + 1;
      speakAtIndex(idx + 1);
    };
    utt.onerror = (e) => {
      if (e.error === "interrupted" || e.error === "canceled") return;
      indexRef.current = idx + 1;
      speakAtIndex(idx + 1);
    };
    window.speechSynthesis.speak(utt);
  }, []);

  const play = useCallback(() => {
    if (!isSupported || !sections?.length) return;
    window.speechSynthesis.cancel();
    queueRef.current = buildQueue(sections);
    indexRef.current = 0;
    activeRef.current = true;
    setState("playing");
    speakAtIndex(0);
  }, [isSupported, sections, speakAtIndex]);

  const stop = useCallback(() => {
    if (!isSupported) return;
    activeRef.current = false;
    window.speechSynthesis.cancel();
    indexRef.current = 0;
    setState("stopped");
    setActiveLineId(null);
  }, [isSupported]);

  const pause = useCallback(() => {
    if (!isSupported) return;
    window.speechSynthesis.pause();
    setState("paused");
  }, [isSupported]);

  const resume = useCallback(() => {
    if (!isSupported) return;
    window.speechSynthesis.resume();
    setState("playing");
  }, [isSupported]);

  const toggle = useCallback(() => {
    if (state === "playing") pause();
    else if (state === "paused") resume();
    else play();
  }, [state, play, pause, resume]);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      activeRef.current = false;
      if (isSupported) window.speechSynthesis.cancel();
    };
  }, [isSupported]);

  return { isSupported, state, activeLineId, voices, play, pause, resume, stop, toggle };
}
