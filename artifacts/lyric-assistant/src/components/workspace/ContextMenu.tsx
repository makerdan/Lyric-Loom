import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export interface ContextMenuItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: false;
}

export interface ContextMenuSeparator {
  separator: true;
}

export type ContextMenuEntry = ContextMenuItem | ContextMenuSeparator;

export interface ContextMenuPosition {
  x: number;
  y: number;
}

export function ContextMenu({
  position,
  items,
  onClose,
}: {
  position: ContextMenuPosition;
  items: ContextMenuEntry[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<Element | null>(null);

  useEffect(() => {
    triggerRef.current = document.activeElement;
    return () => {
      (triggerRef.current as HTMLElement | null)?.focus();
    };
  }, []);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const first = menu.querySelector<HTMLButtonElement>('button[role="menuitem"]:not([disabled])');
    first?.focus();
  }, []);

  useEffect(() => {
    const handle = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
        return;
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handle);
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("mousedown", handle);
      document.removeEventListener("keydown", handle);
    };
  }, [onClose]);

  function handleMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const menu = menuRef.current;
    if (!menu) return;
    const menuItems = Array.from(
      menu.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not([disabled])'),
    );
    if (menuItems.length === 0) return;
    const idx = menuItems.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      menuItems[(idx + 1) % menuItems.length].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      menuItems[(idx - 1 + menuItems.length) % menuItems.length].focus();
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) {
        menuItems[(idx - 1 + menuItems.length) % menuItems.length].focus();
      } else {
        menuItems[(idx + 1) % menuItems.length].focus();
      }
    }
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const menuWidth = 200;
  const menuHeight = items.length * 36;
  const x = position.x + menuWidth > vw ? vw - menuWidth - 8 : position.x;
  const y = position.y + menuHeight > vh ? vh - menuHeight - 8 : position.y;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-orientation="vertical"
      onKeyDown={handleMenuKeyDown}
      className="fixed z-[9999] bg-card border border-border rounded-lg shadow-lg py-1 min-w-[180px] text-sm"
      style={{ left: x, top: y }}
    >
      {items.map((item, i) => {
        if ("separator" in item && item.separator) {
          return <div key={i} role="separator" className="my-1 h-px bg-border" />;
        }
        const entry = item as ContextMenuItem;
        return (
          <button
            key={i}
            role="menuitem"
            tabIndex={-1}
            disabled={entry.disabled}
            onClick={() => {
              entry.onClick();
              onClose();
            }}
            className={`w-full text-left flex items-center gap-2 px-3 py-1.5 transition-colors disabled:opacity-40 disabled:pointer-events-none focus:outline-none focus:bg-accent ${
              entry.danger
                ? "text-destructive hover:bg-destructive/10 focus:bg-destructive/10"
                : "text-foreground hover:bg-accent"
            }`}
          >
            {entry.icon && (
              <span className="w-4 h-4 flex items-center justify-center">{entry.icon}</span>
            )}
            {entry.label}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
