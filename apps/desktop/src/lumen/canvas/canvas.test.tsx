// The canvas by itself: its wheel, its flights, and the ground under the hand.
import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../testing/tidy";
import { onAPage } from "../lab/map/testing/map";
import { Canvas, notches, type CanvasApi } from "./Canvas";

onAPage();
tidy();

function setup(over = {}) {
  let api: CanvasApi | null = null;
  const page = render(<Canvas label="x" ref={(a) => void (api = a)} bounds={{ x: 0, y: 0, w: 400, h: 300 }} world={() => null} {...over} />);
  const cv = page.container.firstElementChild as HTMLElement;
  return { ...page, cv, api: () => api! };
}
/** What a mouse on Windows sends for one notch: 100 px of way, 120 of turning. */
const turn = (el: Element, deltaY: number, wheelDeltaY: number, more = {}) => {
  const e = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true, clientX: 200, clientY: 100, ...more });
  Object.defineProperty(e, "wheelDeltaY", { value: wheelDeltaY });
  act(() => void el.dispatchEvent(e));
  return e;
};

describe("the wheel", () => {
  it("moves the ground 120 px for one notch of a mouse, and as far as two fingers say", () => {
    const m = setup();
    const y = m.api().camera().y;
    expect(turn(m.cv, 100, -120).defaultPrevented).toBe(true);
    expect(m.api().camera().y).toBeCloseTo(y + 120);
    turn(m.cv, 7, -21);
    expect(m.api().camera().y).toBeCloseTo(y + 127);
    turn(m.cv, 100, -120, { shiftKey: true });
    expect(m.api().camera()).toMatchObject({ x: 320, y: y + 127 });
  });
  it("tells a mouse from two fingers", () => {
    expect(notches({ deltaMode: 0, deltaX: 0, deltaY: 200, wheelDeltaY: -240 } as never)).toBe(2);
    expect(notches({ deltaMode: 0, deltaX: 0, deltaY: 40, wheelDeltaY: -120 } as never)).toBe(0);
    expect(notches({ deltaMode: 1, deltaX: 0, deltaY: -3 } as never)).toBe(-1);
  });
  it("with Ctrl zooms at the pointer, and without a key when it is set so", () => {
    for (const over of [{}, { wheel: "zoom" }]) {
      const m = setup(over);
      const was = m.api().under({ clientX: 200, clientY: 100 });
      turn(m.cv, 100, -120, over && "wheel" in over ? {} : { ctrlKey: true });
      expect(m.api().camera().z).toBeLessThan(0.9);
      expect(m.api().under({ clientX: 200, clientY: 100 }).x).toBeCloseTo(was.x);
      m.unmount();
    }
  });
});

describe("the ground under the hand", () => {
  it("moves with it, and no press on the ground is told after", () => {
    let pressed = 0;
    const m = setup({ onGround: () => pressed++ });
    fireEvent.pointerDown(m.cv, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
    fireEvent.pointerMove(m.cv, { clientX: 110, clientY: 10, pointerId: 1 });
    expect(m.api().camera().x).toBeCloseTo(100);
    fireEvent.pointerUp(m.cv, { clientX: 110, clientY: 10, pointerId: 1 });
    fireEvent.click(m.cv);
    expect(pressed).toBe(0);
    fireEvent.pointerDown(m.cv, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
    fireEvent.pointerUp(m.cv, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.click(m.cv);
    expect(pressed).toBe(1);
  });
  it("shows a box with the least way, and does not move for what is seen", () => {
    const m = setup();
    const was = m.api().camera();
    act(() => m.api().show({ x: 100, y: 100, w: 50, h: 50 }));
    expect(m.api().camera()).toEqual(was);
    document.documentElement.setAttribute("data-motion", "calm");
    act(() => m.api().show({ x: 900, y: 100, w: 50, h: 50 }));
    // its right edge 32 px from the edge of the screen
    expect(m.api().camera()).toEqual({ x: 950 + 32 - 500, y: was.y, z: 1 });
  });
  it("cuts instead of flying for one who asked the system for less movement", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce") }));
    const m = setup();
    act(() => m.api().fly({ x: 9000, y: 0, z: 1 }));
    expect(m.api().camera()).toEqual({ x: 9000, y: 0, z: 1 });
    vi.unstubAllGlobals();
  });
  it("ends a flight at a press, wherever it lands", async () => {
    const m = setup({ children: <button type="button">b</button> });
    act(() => m.api().fly({ x: 9000, y: 0, z: 1 }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 40))));
    fireEvent.pointerDown(m.getByRole("button"), { clientX: 1, clientY: 1, pointerId: 1, button: 0 });
    const at = m.api().camera();
    await act(async () => void (await new Promise((r) => setTimeout(r, 60))));
    expect(m.api().camera()).toEqual(at);
  });
});
