// The canvas by itself: its wheel, its flights, and the ground under the hand.
import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../testing/tidy";
import { onAPage } from "../lab/mind/testing/page";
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

describe("what moves by itself", () => {
  const pressed = async (moves: boolean, wait: number, panel = false) => {
    const click = vi.fn();
    const m = setup({ children: <button type="button" {...(panel ? { "data-panel": "" } : { "data-slides": "" })} onClick={click}>b</button> });
    act(() => m.api().slid(0));
    await act(async () => void (await new Promise((r) => setTimeout(r, wait))));
    const b = m.getByRole("button");
    if (moves) {
      const e = new MouseEvent("pointermove", { bubbles: true, clientX: 5, clientY: 5 });
      Object.defineProperty(e, "movementX", { value: 4 });
      act(() => void m.cv.dispatchEvent(e));
    }
    fireEvent.pointerDown(b, { clientX: 5, clientY: 5, pointerId: 1, button: 0 });
    fireEvent.pointerUp(b, { clientX: 5, clientY: 5, pointerId: 1 });
    fireEvent.click(b);
    m.unmount();
    return click.mock.calls.length;
  };
  it("is not pressed by a pointer it slid under, until that moved or 0.7 s have gone by", async () => {
    expect(await pressed(false, 5)).toBe(0);
    expect(await pressed(true, 5)).toBe(1);
    expect(await pressed(false, 720)).toBe(1);
    // what lies over the canvas never slides
    expect(await pressed(false, 5, true)).toBe(1);
  });
  it("is fitted again while the letters come, and not once somebody has moved the ground; a panel moves nothing", () => {
    const at = (w: number, over = {}) => <Canvas label="x" ref={(a) => void (api = a)} bounds={{ x: 0, y: 0, w, h: 300 }} world={() => null} {...over} />;
    let api: CanvasApi | null = null;
    const page = render(at(400));
    const was = api!.camera();
    page.rerender(at(4000));
    expect(api!.camera().z).toBeLessThan(was.z);
    fireEvent.pointerDown(page.container.firstElementChild!, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
    fireEvent.pointerMove(page.container.firstElementChild!, { clientX: 110, clientY: 10, pointerId: 1 });
    const mine = api!.camera();
    page.rerender(at(9000));
    expect(api!.camera()).toEqual(mine);
    const under = api!.under({ clientX: 200, clientY: 100 });
    page.rerender(at(9000, { insets: { top: 0, bottom: 0, left: 0, right: 392 } }));
    expect(api!.under({ clientX: 200, clientY: 100 }).x).toBeCloseTo(under.x);
    expect(api!.view().insets.right).toBe(392);
  });
});

describe("fingers", () => {
  const finger = (el: Element, type: "pointerDown" | "pointerMove" | "pointerUp", pointerId: number, x: number, y: number) => fireEvent[type](el, { pointerId, pointerType: "touch", clientX: x, clientY: y, button: 0 });
  const withCard = (over = {}) => {
    const m = setup({ world: () => <div data-thing="x" />, ...over });
    return { ...m, card: m.container.querySelector("[data-thing]")! };
  };

  it("one moves the ground, from a card as well", () => {
    const onGrab = vi.fn();
    const m = withCard({ onGrab });
    const x = m.api().camera().x;
    finger(m.card, "pointerDown", 1, 200, 100);
    finger(m.card, "pointerMove", 1, 260, 100);
    finger(m.card, "pointerUp", 1, 260, 100);
    expect(m.api().camera().x).toBeCloseTo(x - 60 / m.api().camera().z);
    expect(onGrab).not.toHaveBeenCalled();
  });

  it("two zoom it, and what lies between them stays there", () => {
    const m = withCard();
    const [was, z] = [m.api().under({ clientX: 300, clientY: 200 }), m.api().camera().z];
    finger(m.cv, "pointerDown", 1, 250, 200);
    finger(m.card, "pointerDown", 2, 350, 200);
    finger(m.cv, "pointerMove", 1, 275, 200);
    finger(m.cv, "pointerMove", 2, 325, 200);
    expect(m.api().camera().z).toBeCloseTo(z / 2);
    expect(m.api().under({ clientX: 300, clientY: 200 }).x).toBeCloseTo(was.x);
    finger(m.cv, "pointerUp", 1, 275, 200);
    // the finger that is left moves nothing until it is put down again
    finger(m.cv, "pointerMove", 2, 500, 200);
    expect(m.api().under({ clientX: 300, clientY: 200 }).x).toBeCloseTo(was.x);
  });

  it("one that rests on a card has hold of it, and no press follows", async () => {
    const [onRest, move, end, pressed] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const m = withCard({ onRest, onGrab: () => ({ move, end, cancel: vi.fn() }), world: () => <div data-thing="x" onClick={pressed} /> });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    finger(m.card, "pointerDown", 1, 200, 100);
    act(() => void vi.advanceTimersByTime(500));
    vi.useRealTimers();
    expect(onRest).toHaveBeenCalledTimes(1);
    const x = m.api().camera().x;
    finger(m.card, "pointerMove", 1, 250, 100);
    expect(move).toHaveBeenCalled();
    expect(m.api().camera().x).toBe(x);
    finger(m.card, "pointerUp", 1, 250, 100);
    fireEvent.click(m.card);
    expect(end).toHaveBeenCalled();
    expect(pressed).not.toHaveBeenCalled();
  });
});
