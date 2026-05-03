import { useEffect, useRef } from "react";

export type Shortcut = {
  /** Key to match (case-insensitive). e.g. "s", "Enter", "z". */
  key: string;
  /** Require Cmd (macOS) or Ctrl (other) modifier. */
  ctrlOrMeta?: boolean;
  /** Require shift modifier. */
  shift?: boolean;
  /** Require alt/option modifier. */
  alt?: boolean;
  /**
   * Handler — receives the original event. Return `false` to indicate the
   * shortcut did NOT actually handle the keypress (e.g. a guard rejected it
   * or focus was wrong). In that case the event flows through to the
   * browser / other listeners untouched. Returning `true` (or nothing)
   * counts as handled, and the hook calls `preventDefault()` +
   * `stopPropagation()` for you.
   */
  handler: (e: KeyboardEvent) => boolean | void;
  /**
   * Fire even when focus is inside an editable element (input/textarea/contenteditable).
   * Defaults to true for Ctrl/Meta-modified combos (e.g. Cmd+S in a textarea is intentional)
   * and false for unmodified keys.
   */
  allowInInputs?: boolean;
  /** When false, the shortcut is registered but no-ops. Defaults to true. */
  enabled?: boolean;
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

/**
 * Registers a list of contextual keyboard shortcuts.
 *
 * The shortcuts list is read through a ref so callers can inline arrow-function
 * handlers without re-binding the document listener every render.
 *
 * Shortcuts respect the active focus: by default, a shortcut without a
 * Ctrl/Meta modifier won't fire when the user is typing in an input or
 * textarea (so things like a "/" hotkey never hijacks a search box). Modifier
 * combos (Cmd+S, Cmd+Z, …) are allowed to fire inside inputs by default
 * because the whole point is to act on the editor the user is currently in.
 *
 * `preventDefault()` is called only when a handler reports it actually ran
 * (i.e. did NOT return `false`) — we never swallow a keystroke we didn't act
 * on, and a guarded handler that bails out leaves native behavior intact.
 */
export function useKeyboardShortcuts(shortcuts: Shortcut[], enabled = true): void {
  const ref = useRef(shortcuts);
  useEffect(() => {
    ref.current = shortcuts;
  }, [shortcuts]);

  useEffect(() => {
    if (!enabled) return;
    function handler(e: KeyboardEvent) {
      const inInput = isEditableTarget(e.target);
      for (const sc of ref.current) {
        if (sc.enabled === false) continue;
        if (sc.key.toLowerCase() !== e.key.toLowerCase()) continue;
        const wantsMeta = !!sc.ctrlOrMeta;
        const hasMeta = e.metaKey || e.ctrlKey;
        if (wantsMeta !== hasMeta) continue;
        if (!!sc.shift !== e.shiftKey) continue;
        if (!!sc.alt !== e.altKey) continue;
        const allowInput = sc.allowInInputs ?? wantsMeta;
        if (inInput && !allowInput) continue;
        const result = sc.handler(e);
        if (result === false) {
          // Handler explicitly declined — leave the event alone so the
          // browser / other listeners can still act on it.
          continue;
        }
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [enabled]);
}
