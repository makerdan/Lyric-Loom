import { useCallback, useEffect, useRef } from "react";

export interface EditHistory {
  undo: () => boolean;
  redo: () => boolean;
}

/**
 * Generic undo/redo store for a single string value (e.g. a textarea's
 * contents). Mirrors the pattern used by RhymeSmith, but kept reusable so
 * Studio and Lyric Lens can share it.
 *
 * Edits are coalesced over a debounce window so a long burst of typing only
 * costs one undo step instead of one per keystroke. The history is capped at
 * `maxSteps` (default 100) — older states are dropped from the front.
 *
 * The hook detects when its own undo/redo applied the value (so the
 * follow-up debounced commit doesn't re-record that change) and otherwise
 * stays out of the way of the existing setter.
 */
export function useEditHistory<T>(
  value: T,
  setValue: (next: T) => void,
  opts: { debounceMs?: number; maxSteps?: number } = {},
): EditHistory {
  const { debounceMs = 400, maxSteps = 100 } = opts;

  const undoStackRef = useRef<T[]>([]);
  const redoStackRef = useRef<T[]>([]);
  const lastCommittedRef = useRef<T>(value);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applyingRef = useRef(false);

  // Coalesce rapid edits: when the value diverges from the last committed
  // snapshot, wait `debounceMs` of quiet before pushing the previous snapshot
  // onto the undo stack.
  useEffect(() => {
    if (applyingRef.current) {
      applyingRef.current = false;
      lastCommittedRef.current = value;
      return;
    }
    if (Object.is(value, lastCommittedRef.current)) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (Object.is(value, lastCommittedRef.current)) return;
      undoStackRef.current.push(lastCommittedRef.current);
      if (undoStackRef.current.length > maxSteps) undoStackRef.current.shift();
      redoStackRef.current = [];
      lastCommittedRef.current = value;
    }, debounceMs);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [value, debounceMs, maxSteps]);

  const flushPending = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!Object.is(value, lastCommittedRef.current)) {
      undoStackRef.current.push(lastCommittedRef.current);
      if (undoStackRef.current.length > maxSteps) undoStackRef.current.shift();
      redoStackRef.current = [];
      lastCommittedRef.current = value;
    }
  }, [value, maxSteps]);

  const undo = useCallback((): boolean => {
    flushPending();
    const prev = undoStackRef.current.pop();
    if (prev === undefined) return false;
    redoStackRef.current.push(lastCommittedRef.current);
    applyingRef.current = true;
    lastCommittedRef.current = prev;
    setValue(prev);
    return true;
  }, [flushPending, setValue]);

  const redo = useCallback((): boolean => {
    flushPending();
    const next = redoStackRef.current.pop();
    if (next === undefined) return false;
    undoStackRef.current.push(lastCommittedRef.current);
    if (undoStackRef.current.length > maxSteps) undoStackRef.current.shift();
    applyingRef.current = true;
    lastCommittedRef.current = next;
    setValue(next);
    return true;
  }, [flushPending, setValue, maxSteps]);

  return { undo, redo };
}
