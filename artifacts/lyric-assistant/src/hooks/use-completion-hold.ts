import { useState, useEffect } from "react";

type Phase = "live" | "holding" | "fading" | "hidden";

export interface CompletionHoldState {
  /** Whether we are currently pinned at the completed state (hold or fade phase). */
  displayDone: boolean;
  /** Whether the element should be rendered at all. */
  visible: boolean;
  /** Whether the fade-out transition is active (apply opacity-0 class). */
  fading: boolean;
}

/**
 * Encapsulates the "finish-then-dismiss" timing for animated progress bars.
 *
 * When `isDone` becomes true the hook advances through three phases:
 *  1. **holding** — element stays visible, pinned at the done state, for `holdMs`.
 *  2. **fading**  — `fading` flag is set so callers can apply an opacity transition.
 *  3. **hidden**  — `visible` is false; callers should stop rendering.
 *
 * If `isDone` reverts to false at any point (new work arrives) the timers are
 * cancelled immediately and the display returns to the live-progress state.
 */
export function useCompletionHold(
  isDone: boolean,
  holdMs = 600,
  fadeMs = 300,
): CompletionHoldState {
  const [phase, setPhase] = useState<Phase>("live");

  useEffect(() => {
    if (!isDone) {
      setPhase("live");
      return;
    }

    setPhase("holding");

    let t2: ReturnType<typeof setTimeout>;
    const t1 = setTimeout(() => {
      setPhase("fading");
      t2 = setTimeout(() => setPhase("hidden"), fadeMs);
    }, holdMs);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isDone, holdMs, fadeMs]);

  return {
    displayDone: phase === "holding" || phase === "fading",
    visible: phase !== "hidden",
    fading: phase === "fading",
  };
}
