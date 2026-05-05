import { useEffect, useRef } from "react";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import {
  ACTION_META,
  type ShortcutActionId,
  parseShortcutOverrides,
  resolveBinding,
} from "@/lib/keyboard-shortcut-actions";

export type Shortcut = {
  /**
   * Key to match (case-insensitive). e.g. "s", "Enter", "z".
   * Required when `actionId` is not set; ignored when `actionId` is set
   * (the hook resolves the effective binding from user settings instead).
   */
  key?: string;
  /** Require Cmd (macOS) or Ctrl (other) modifier. Ignored when `actionId` is set. */
  ctrlOrMeta?: boolean;
  /** Require shift modifier. Ignored when `actionId` is set. */
  shift?: boolean;
  /** Require alt/option modifier. Ignored when `actionId` is set. */
  alt?: boolean;
  /**
   * When set, the hook looks up the user's custom binding for this action ID
   * (falling back to the default binding) rather than using the explicit
   * key / ctrlOrMeta / shift / alt fields above.
   */
  actionId?: ShortcutActionId;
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
 *
 * When a shortcut has an `actionId`, the hook resolves the effective binding
 * from the user's saved preferences (falling back to the default), so callers
 * never need to call `resolveBinding` themselves.
 */
export function useKeyboardShortcuts(shortcuts: Shortcut[], enabled = true): void {
  const { shortcutOverrides } = useUserPreferences();

  const ref = useRef(shortcuts);
  const overridesRef = useRef(shortcutOverrides);

  useEffect(() => {
    ref.current = shortcuts;
    overridesRef.current = shortcutOverrides;
  });

  useEffect(() => {
    if (!enabled) return;
    function handler(e: KeyboardEvent) {
      const inInput = isEditableTarget(e.target);
      const overrides = parseShortcutOverrides(overridesRef.current);
      for (const sc of ref.current) {
        if (sc.enabled === false) continue;

        const binding = sc.actionId
          ? resolveBinding(sc.actionId, overrides)
          : { key: sc.key ?? "", ctrlOrMeta: sc.ctrlOrMeta, shift: sc.shift, alt: sc.alt };

        if (!binding.key) continue;
        if (binding.key.toLowerCase() !== e.key.toLowerCase()) continue;
        const wantsMeta = !!binding.ctrlOrMeta;
        const hasMeta = e.metaKey || e.ctrlKey;
        if (wantsMeta !== hasMeta) continue;
        if (!!binding.shift !== e.shiftKey) continue;
        if (!!binding.alt !== e.altKey) continue;
        // For action-based shortcuts, use the registry's allowInInputs so that
        // a remapped binding without Ctrl/Meta still fires in editor targets.
        const allowInput =
          sc.allowInInputs ??
          (sc.actionId ? (ACTION_META[sc.actionId].allowInInputs ?? wantsMeta) : wantsMeta);
        if (inInput && !allowInput) continue;
        const result = sc.handler(e);
        if (result === false) {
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
