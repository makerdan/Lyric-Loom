/**
 * Canonical keyboard-shortcut action registry.
 *
 * Every action that can be user-remapped is listed here.  The settings
 * UI, the hook helpers, and the help window all reference this module as
 * the single source of truth for action IDs, default bindings, and
 * display metadata.
 */

export type ShortcutActionId =
  | "studio.save"
  | "studio.generate"
  | "studio.undo"
  | "studio.redo"
  | "lens.save"
  | "lens.analyze"
  | "lens.undo"
  | "lens.redo"
  | "library.save"
  | "library.undo"
  | "library.redo"
  | "terms.undo"
  | "terms.redo";

export const ALL_ACTION_IDS: ShortcutActionId[] = [
  "studio.save",
  "studio.generate",
  "studio.undo",
  "studio.redo",
  "lens.save",
  "lens.analyze",
  "lens.undo",
  "lens.redo",
  "library.save",
  "library.undo",
  "library.redo",
  "terms.undo",
  "terms.redo",
];

export type ShortcutBinding = {
  key: string;
  ctrlOrMeta?: boolean;
  shift?: boolean;
  alt?: boolean;
};

export type ShortcutOverrides = Partial<Record<ShortcutActionId, ShortcutBinding>>;

export const DEFAULT_BINDINGS: Record<ShortcutActionId, ShortcutBinding> = {
  "studio.save": { key: "s", ctrlOrMeta: true },
  "studio.generate": { key: "Enter", ctrlOrMeta: true },
  "studio.undo": { key: "z", ctrlOrMeta: true },
  "studio.redo": { key: "z", ctrlOrMeta: true, shift: true },
  "lens.save": { key: "s", ctrlOrMeta: true },
  "lens.analyze": { key: "Enter", ctrlOrMeta: true },
  "lens.undo": { key: "z", ctrlOrMeta: true },
  "lens.redo": { key: "z", ctrlOrMeta: true, shift: true },
  "library.save": { key: "s", ctrlOrMeta: true },
  "library.undo": { key: "z", ctrlOrMeta: true },
  "library.redo": { key: "z", ctrlOrMeta: true, shift: true },
  "terms.undo": { key: "z", ctrlOrMeta: true },
  "terms.redo": { key: "z", ctrlOrMeta: true, shift: true },
};

export const ACTION_META: Record<
  ShortcutActionId,
  { label: string; category: string; allowInInputs?: boolean }
> = {
  "studio.save": { label: "Save song", category: "Studio Session", allowInInputs: true },
  "studio.generate": { label: "Generate (AI)", category: "Studio Session", allowInInputs: true },
  "studio.undo": { label: "Undo lyric edit", category: "Studio Session", allowInInputs: true },
  "studio.redo": { label: "Redo lyric edit", category: "Studio Session", allowInInputs: true },
  "lens.save": { label: "Save lyrics edits", category: "Lyric Lens", allowInInputs: true },
  "lens.analyze": {
    label: "Analyze selected line",
    category: "Lyric Lens",
    allowInInputs: true,
  },
  "lens.undo": { label: "Undo lyric edit", category: "Lyric Lens", allowInInputs: true },
  "lens.redo": { label: "Redo lyric edit", category: "Lyric Lens", allowInInputs: true },
  "library.save": { label: "Save song edits", category: "Song Library", allowInInputs: true },
  "library.undo": { label: "Undo lyrics edit", category: "Song Library", allowInInputs: true },
  "library.redo": { label: "Redo lyrics edit", category: "Song Library", allowInInputs: true },
  "terms.undo": { label: "Undo search edit", category: "Music Terms", allowInInputs: true },
  "terms.redo": { label: "Redo search edit", category: "Music Terms", allowInInputs: true },
};

/** Return the effective binding for an action (override or default). */
export function resolveBinding(
  actionId: ShortcutActionId,
  overrides: ShortcutOverrides,
): ShortcutBinding {
  return overrides[actionId] ?? DEFAULT_BINDINGS[actionId];
}

/** Format a ShortcutBinding as an array of human-readable key labels. */
export function formatBindingKeys(binding: ShortcutBinding): string[] {
  const keys: string[] = [];
  if (binding.ctrlOrMeta) keys.push("Ctrl");
  if (binding.alt) keys.push("Alt");
  if (binding.shift) keys.push("Shift");
  const raw = binding.key;
  keys.push(raw === " " ? "Space" : raw.length === 1 ? raw.toUpperCase() : raw);
  return keys;
}

/** Parse JSON-stored overrides from the DB.  Returns {} on any parse error. */
export function parseShortcutOverrides(json: string | null | undefined): ShortcutOverrides {
  if (!json) return {};
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const result: ShortcutOverrides = {};
    for (const id of ALL_ACTION_IDS) {
      const entry = (parsed as Record<string, unknown>)[id];
      if (
        entry !== null &&
        typeof entry === "object" &&
        !Array.isArray(entry) &&
        typeof (entry as Record<string, unknown>).key === "string" &&
        ((entry as Record<string, unknown>).key as string).length > 0
      ) {
        const e = entry as Record<string, unknown>;
        result[id] = {
          key: e.key as string,
          ctrlOrMeta: !!e.ctrlOrMeta,
          shift: !!e.shift,
          alt: !!e.alt,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}
