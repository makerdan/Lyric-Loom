import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { useState } from "react";
import { CropOverlay } from "./cover-art";

type Rect = { x: number; y: number; w: number; h: number };

function Harness({
  initial,
  onConfirm,
  onCancel,
}: {
  initial: Rect;
  onConfirm?: () => void;
  onCancel?: () => void;
}) {
  const [rect, setRect] = useState<Rect>(initial);
  return (
    <div>
      <div data-testid="rect-readout">
        {rect.x.toFixed(0)},{rect.y.toFixed(0)},{rect.w.toFixed(0)},
        {rect.h.toFixed(0)}
      </div>
      <div
        style={{ position: "relative", width: 200, height: 200 }}
        data-testid="container"
      >
        <CropOverlay
          cropRect={rect}
          setCropRect={setRect}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </div>
    </div>
  );
}

beforeEach(() => {
  // jsdom does not implement layout, so stub getBoundingClientRect on the overlay
  // to a stable 200x200 square aligned at the origin.
  Element.prototype.getBoundingClientRect = vi.fn(() => ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 200,
    bottom: 200,
    width: 200,
    height: 200,
    toJSON: () => ({}),
  })) as unknown as () => DOMRect;
});

describe("CropOverlay", () => {
  it("draws a new crop rect on pointer drag", () => {
    render(<Harness initial={{ x: 0, y: 0, w: 100, h: 100 }} />);
    const overlay = screen.getByTestId("crop-overlay");

    fireEvent.pointerDown(overlay, { button: 0, clientX: 20, clientY: 30 });
    act(() => {
      window.dispatchEvent(
        new PointerEvent("pointermove", { clientX: 120, clientY: 130 }),
      );
      window.dispatchEvent(new PointerEvent("pointerup"));
    });

    // 200x200 container: dragged 20,30 -> 120,130 == 10%,15% -> 60%,65%
    expect(screen.getByTestId("rect-readout").textContent).toBe("10,15,50,50");
  });

  it("moves the crop rect when dragging inside it", () => {
    render(<Harness initial={{ x: 10, y: 10, w: 40, h: 40 }} />);
    const rectEl = screen.getByTestId("crop-rect");

    fireEvent.pointerDown(rectEl, { button: 0, clientX: 60, clientY: 60 });
    act(() => {
      window.dispatchEvent(
        new PointerEvent("pointermove", { clientX: 100, clientY: 80 }),
      );
      window.dispatchEvent(new PointerEvent("pointerup"));
    });

    // moved by +20%, +10%
    expect(screen.getByTestId("rect-readout").textContent).toBe("30,20,40,40");
  });

  it("resizes via the SE handle", () => {
    render(<Harness initial={{ x: 10, y: 10, w: 40, h: 40 }} />);
    const handle = screen.getByTestId("crop-handle-se");

    fireEvent.pointerDown(handle, { button: 0, clientX: 100, clientY: 100 });
    act(() => {
      window.dispatchEvent(
        new PointerEvent("pointermove", { clientX: 160, clientY: 140 }),
      );
      window.dispatchEvent(new PointerEvent("pointerup"));
    });

    // SE drag +30%, +20% -> w=70, h=60
    expect(screen.getByTestId("rect-readout").textContent).toBe("10,10,70,60");
  });

  it("resizes via the NW handle, anchoring SE corner", () => {
    render(<Harness initial={{ x: 20, y: 20, w: 40, h: 40 }} />);
    const handle = screen.getByTestId("crop-handle-nw");

    fireEvent.pointerDown(handle, { button: 0, clientX: 40, clientY: 40 });
    act(() => {
      window.dispatchEvent(
        new PointerEvent("pointermove", { clientX: 20, clientY: 20 }),
      );
      window.dispatchEvent(new PointerEvent("pointerup"));
    });

    // NW moves -10%, -10% -> x=10, y=10, w=50, h=50
    expect(screen.getByTestId("rect-readout").textContent).toBe("10,10,50,50");
  });

  it("clamps the rect within bounds when dragging past the edge", () => {
    render(<Harness initial={{ x: 80, y: 80, w: 15, h: 15 }} />);
    const rectEl = screen.getByTestId("crop-rect");

    fireEvent.pointerDown(rectEl, { button: 0, clientX: 170, clientY: 170 });
    act(() => {
      // try to move way off-screen
      window.dispatchEvent(
        new PointerEvent("pointermove", { clientX: 500, clientY: 500 }),
      );
      window.dispatchEvent(new PointerEvent("pointerup"));
    });

    // clamped to x=85, y=85 (since w=h=15 leaves max=85)
    expect(screen.getByTestId("rect-readout").textContent).toBe("85,85,15,15");
  });

  it("calls onCancel when Escape is pressed", () => {
    const onCancel = vi.fn();
    render(
      <Harness
        initial={{ x: 0, y: 0, w: 50, h: 50 }}
        onCancel={onCancel}
      />,
    );
    const overlay = screen.getByTestId("crop-overlay");

    fireEvent.keyDown(overlay, { key: "Escape" });

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("calls onConfirm when Enter is pressed", () => {
    const onConfirm = vi.fn();
    render(
      <Harness
        initial={{ x: 0, y: 0, w: 50, h: 50 }}
        onConfirm={onConfirm}
      />,
    );
    const overlay = screen.getByTestId("crop-overlay");

    fireEvent.keyDown(overlay, { key: "Enter" });

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("does not start a create drag when pointerdown originates on a child handle", () => {
    render(<Harness initial={{ x: 20, y: 20, w: 40, h: 40 }} />);
    const handle = screen.getByTestId("crop-handle-se");

    // pointerdown on handle should bubble — but the overlay handler must guard
    // with target !== currentTarget so it doesn't reset the rect.
    fireEvent.pointerDown(handle, { button: 0, clientX: 100, clientY: 100 });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup"));
    });

    // rect unchanged
    expect(screen.getByTestId("rect-readout").textContent).toBe("20,20,40,40");
  });
});
