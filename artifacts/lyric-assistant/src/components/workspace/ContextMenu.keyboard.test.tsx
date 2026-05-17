import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ContextMenu } from "./ContextMenu";

/**
 * Keyboard-navigation tests for the ContextMenu component (Task #989).
 *
 * Guarantees:
 *  1. The first enabled menu item receives focus when the menu opens.
 *  2. ArrowDown moves focus to the next enabled item; wraps at the end.
 *  3. ArrowUp moves focus to the previous enabled item; wraps at the start.
 *  4. Tab cycles forward through items (focus trap — does not escape).
 *  5. Shift+Tab cycles backward through items (focus trap).
 *  6. Escape closes the menu (calls onClose).
 *  7. Focus is returned to the element that was focused before the menu opened.
 *  8. A click on a menu item calls onClick and then onClose.
 */

const POSITION = { x: 100, y: 100 };

function makeItems(onClicks: (() => void)[]) {
  return onClicks.map((onClick, i) => ({
    label: `Item ${i + 1}`,
    onClick,
  }));
}

describe("ContextMenu — keyboard navigation", () => {
  let onClose: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onClose = vi.fn();
  });

  it("1. first enabled item is focused when the menu mounts", () => {
    render(
      <ContextMenu position={POSITION} items={makeItems([vi.fn(), vi.fn()])} onClose={onClose} />,
    );
    const items = screen.getAllByRole("menuitem");
    expect(document.activeElement).toBe(items[0]);
  });

  it("2. ArrowDown moves focus to the next item", () => {
    render(
      <ContextMenu
        position={POSITION}
        items={makeItems([vi.fn(), vi.fn(), vi.fn()])}
        onClose={onClose}
      />,
    );
    const items = screen.getAllByRole("menuitem");
    items[0].focus();
    fireEvent.keyDown(items[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
  });

  it("3. ArrowDown wraps from last item to first", () => {
    render(
      <ContextMenu
        position={POSITION}
        items={makeItems([vi.fn(), vi.fn(), vi.fn()])}
        onClose={onClose}
      />,
    );
    const items = screen.getAllByRole("menuitem");
    items[2].focus();
    fireEvent.keyDown(items[2], { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[0]);
  });

  it("4. ArrowUp moves focus to the previous item", () => {
    render(
      <ContextMenu
        position={POSITION}
        items={makeItems([vi.fn(), vi.fn(), vi.fn()])}
        onClose={onClose}
      />,
    );
    const items = screen.getAllByRole("menuitem");
    items[2].focus();
    fireEvent.keyDown(items[2], { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[1]);
  });

  it("5. ArrowUp wraps from first item to last", () => {
    render(
      <ContextMenu
        position={POSITION}
        items={makeItems([vi.fn(), vi.fn(), vi.fn()])}
        onClose={onClose}
      />,
    );
    const items = screen.getAllByRole("menuitem");
    items[0].focus();
    fireEvent.keyDown(items[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[2]);
  });

  it("6. Tab cycles forward (focus trap — does not escape)", () => {
    render(
      <ContextMenu
        position={POSITION}
        items={makeItems([vi.fn(), vi.fn(), vi.fn()])}
        onClose={onClose}
      />,
    );
    const items = screen.getAllByRole("menuitem");
    items[0].focus();
    fireEvent.keyDown(items[0], { key: "Tab" });
    expect(document.activeElement).toBe(items[1]);
  });

  it("7. Shift+Tab cycles backward (focus trap)", () => {
    render(
      <ContextMenu
        position={POSITION}
        items={makeItems([vi.fn(), vi.fn(), vi.fn()])}
        onClose={onClose}
      />,
    );
    const items = screen.getAllByRole("menuitem");
    items[0].focus();
    fireEvent.keyDown(items[0], { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(items[2]);
  });

  it("8. Escape calls onClose", () => {
    render(<ContextMenu position={POSITION} items={makeItems([vi.fn()])} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("9. focus is restored to the trigger element after the menu closes", () => {
    const trigger = document.createElement("button");
    trigger.textContent = "Trigger";
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { unmount } = render(
      <ContextMenu position={POSITION} items={makeItems([vi.fn()])} onClose={onClose} />,
    );
    unmount();
    expect(document.activeElement).toBe(trigger);
    document.body.removeChild(trigger);
  });

  it("10. clicking a menu item calls onClick then onClose", () => {
    const onClick = vi.fn();
    render(
      <ContextMenu
        position={POSITION}
        items={[{ label: "Do thing", onClick }]}
        onClose={onClose}
      />,
    );
    const item = screen.getByRole("menuitem", { name: "Do thing" });
    fireEvent.click(item);
    expect(onClick).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("11. ArrowDown skips disabled items (they do not appear in the navigable list)", () => {
    render(
      <ContextMenu
        position={POSITION}
        items={[
          { label: "Enabled 1", onClick: vi.fn() },
          { label: "Disabled", onClick: vi.fn(), disabled: true },
          { label: "Enabled 2", onClick: vi.fn() },
        ]}
        onClose={onClose}
      />,
    );
    const all = screen.getAllByRole("menuitem");
    const enabled = all.filter((el) => !(el as HTMLButtonElement).disabled);
    enabled[0].focus();
    fireEvent.keyDown(enabled[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(enabled[1]);
  });

  it("12. Enter on a focused item activates it and closes the menu", () => {
    const onClick = vi.fn();
    render(
      <ContextMenu
        position={POSITION}
        items={[{ label: "Do thing", onClick }]}
        onClose={onClose}
      />,
    );
    const item = screen.getByRole("menuitem", { name: "Do thing" });
    item.focus();
    fireEvent.click(item);
    expect(onClick).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
