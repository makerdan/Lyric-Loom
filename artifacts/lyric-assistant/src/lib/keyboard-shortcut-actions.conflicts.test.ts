import { describe, test, expect } from "vitest";
import {
  bindingsEqual,
  findConflictingActionId,
  DEFAULT_BINDINGS,
  type ShortcutBinding,
} from "./keyboard-shortcut-actions";

/**
 * Pure-helper coverage for task #439's conflict detector. The settings
 * editor wires these helpers in; isolated tests here keep the matching
 * rules locked down independent of the React layer.
 */
describe("bindingsEqual", () => {
  test("matches identical combos", () => {
    const a: ShortcutBinding = { key: "s", ctrlOrMeta: true };
    const b: ShortcutBinding = { key: "s", ctrlOrMeta: true };
    expect(bindingsEqual(a, b)).toBe(true);
  });

  test("treats single-letter keys case-insensitively", () => {
    expect(bindingsEqual({ key: "S", ctrlOrMeta: true }, { key: "s", ctrlOrMeta: true })).toBe(
      true,
    );
  });

  test("multi-character keys (e.g. Enter) are compared verbatim", () => {
    expect(
      bindingsEqual({ key: "Enter", ctrlOrMeta: true }, { key: "enter", ctrlOrMeta: true }),
    ).toBe(false);
  });

  test("treats undefined modifier flags as false", () => {
    expect(
      bindingsEqual(
        { key: "s", ctrlOrMeta: true, shift: undefined, alt: undefined },
        { key: "s", ctrlOrMeta: true, shift: false, alt: false },
      ),
    ).toBe(true);
  });

  test("differs when modifier flags don't match", () => {
    expect(
      bindingsEqual({ key: "z", ctrlOrMeta: true }, { key: "z", ctrlOrMeta: true, shift: true }),
    ).toBe(false);
  });
});

describe("findConflictingActionId", () => {
  test("flags collisions with another action's default binding", () => {
    // lens.analyze defaults to Ctrl+Enter; we try to remap it to Ctrl+S
    // which is studio.save's default. The conflict must surface, naming
    // the other action — the precise scenario described in task #439.
    const attempted: ShortcutBinding = { key: "s", ctrlOrMeta: true };
    const conflict = findConflictingActionId(attempted, "lens.analyze", {});
    expect(conflict).not.toBeNull();
    // studio.save is the first ALL_ACTION_IDS entry that defaults to Ctrl+S.
    expect(conflict).toBe("studio.save");
  });

  test("flags collisions with another action's *override*, not just defaults", () => {
    // User previously remapped studio.generate to Ctrl+G. Now they try to
    // set studio.save to the same combo — the conflict must mention the
    // overridden action, since defaults alone wouldn't have caught it.
    const conflict = findConflictingActionId({ key: "g", ctrlOrMeta: true }, "studio.save", {
      "studio.generate": { key: "g", ctrlOrMeta: true },
    });
    expect(conflict).toBe("studio.generate");
  });

  test("excludes the action being remapped from the search", () => {
    // Remapping studio.save to its own default (Ctrl+S) must not return
    // studio.save itself. The registry intentionally ships overlapping
    // defaults (Ctrl+S also maps to lens.save and library.save), so the
    // helper still surfaces the next action that shares the combo. The
    // settings editor only invokes this helper for *newly recorded*
    // bindings, so the pre-existing default overlap is left undisturbed.
    const own = DEFAULT_BINDINGS["studio.save"];
    const conflict = findConflictingActionId(own, "studio.save", {});
    expect(conflict).not.toBe("studio.save");
    expect(conflict).toBe("lens.save");
  });

  test("returns null when the combo is genuinely unique", () => {
    // F7 with no modifiers is not bound to any action by default and
    // there are no overrides — should be conflict-free.
    expect(findConflictingActionId({ key: "F7" }, "studio.save", {})).toBeNull();
  });

  test("crosses studio and lens namespaces (per task acceptance criteria)", () => {
    // Setting lens.analyze to studio.generate's default combo (Ctrl+Enter)
    // must be detected even though they live in different namespaces.
    const conflict = findConflictingActionId(
      { key: "Enter", ctrlOrMeta: true },
      "lens.analyze",
      {},
    );
    expect(conflict).toBe("studio.generate");
  });
});
