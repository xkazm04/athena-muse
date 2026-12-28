// The hand on the map: what a drag moves, when it is one, and every way out of it.
import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import type { Spot } from "../../canvas/types";
import { aLab, aPoint } from "./testing/designs";
import { WIDE, frame, mapOf, onAPage, rest } from "./testing/map";

onAPage();
tidy();

const lab = aLab({ points: [aPoint("x", "a"), aPoint("y", "a"), aPoint("z", "a"), aPoint("o", "b")], links: [{ point: "y", on: "x", why: "" }] });
type Told = ReadonlyMap<string, Spot>;
const setup = (over = {}) => {
  const onPlace = vi.fn<(m: Told) => void>();
  const m = mapOf(lab, { onPlace, ...over });
  const c = m.api().camera();
  m.api().fly({ ...m.at("x"), z: 0.5 }, { jump: true });
  expect(c).toBeTruthy();
  return { ...m, onPlace };
};
/** With Ctrl held no line draws what is dragged. */
const FREE = { ctrlKey: true };

describe("a drag", () => {
  it("does not begin before 4 px, and then a click is a click", () => {
    const m = setup();
    const was = m.at("z");
    const p = m.on(was);
    m.press(m.thing("z"), p);
    m.pull({ x: p.x + 2, y: p.y + 2 });
    expect(m.at("z")).toEqual(was);
    m.let({ x: p.x + 2, y: p.y + 2 }, {}, m.thing("z"));
    expect(m.onPlace).not.toHaveBeenCalled();
    expect(m.thing("z").getAttribute("aria-pressed")).toBe("true");
  });

  it("moves the card by the way of the hand in the world, told once at the end, and no click follows", () => {
    const m = setup();
    const was = m.at("z");
    const p = m.on(was);
    m.press(m.thing("z"), p, FREE);
    m.pull({ x: p.x + 30, y: p.y - 10 }, FREE);
    m.pull({ x: p.x + 50, y: p.y - 20 }, FREE);
    expect(m.at("z")).toEqual({ x: was.x + 100, y: was.y - 40 });
    expect(m.onPlace).not.toHaveBeenCalled();
    m.let({ x: p.x + 50, y: p.y - 20 }, FREE, m.thing("z"));
    expect(m.onPlace).toHaveBeenCalledTimes(1);
    expect([...m.onPlace.mock.calls[0]![0]]).toEqual([["z", { x: was.x + 100, y: was.y - 40 }]]);
    expect(m.thing("z").getAttribute("aria-pressed")).toBe("false");
    // it stays there though the owner has not answered yet
    expect(m.at("z")).toEqual({ x: was.x + 100, y: was.y - 40 });
  });

  it("brings along what hangs under it, and with Alt takes it alone", () => {
    for (const alt of [false, true]) {
      const m = setup();
      const p = m.on(m.at("x"));
      m.press(m.thing("x"), p, { ...FREE, altKey: alt });
      m.pull({ x: p.x + 40, y: p.y }, FREE);
      m.let({ x: p.x + 40, y: p.y }, FREE);
      expect([...m.onPlace.mock.calls[0]![0].keys()]).toEqual(alt ? ["x"] : ["x", "y"]);
      m.unmount();
    }
  });

  it.each([
    ["Escape", () => fireEvent.keyDown(window, { key: "Escape" })],
    ["a lost pointer", (m: ReturnType<typeof setup>) => fireEvent.pointerCancel(m.cv, { pointerId: 1 })],
  ])("is all put back by %s, and nothing is told", async (_name, stop) => {
    const m = setup();
    const [was, wasY] = [m.at("x"), m.at("y")];
    const p = m.on(was);
    m.press(m.thing("x"), p, FREE);
    m.pull({ x: p.x + 80, y: p.y + 80 }, FREE);
    expect(m.at("y")).not.toEqual(wasY);
    stop(m);
    expect([m.at("x"), m.at("y")]).toEqual([was, wasY]);
    m.let({ x: p.x + 80, y: p.y + 80 }, FREE, m.thing("x"));
    expect(m.onPlace).not.toHaveBeenCalled();
    expect(m.thing("x").getAttribute("aria-pressed")).toBe("false");
    expect(m.cv.hasAttribute("data-hand")).toBe(false);
    // and the hand is free again
    await frame();
    fireEvent.click(m.thing("x"));
    expect(m.thing("x").getAttribute("aria-pressed")).toBe("true");
  });

  it("by its name moves an area with all that is in it", () => {
    const m = setup();
    const [was, o] = [["x", "y", "z"].map(m.at), m.at("o")];
    m.press(m.area("a"), { x: 300, y: 300 }, FREE);
    m.pull({ x: 350, y: 300 }, FREE);
    m.let({ x: 350, y: 300 }, FREE);
    expect(["x", "y", "z"].map(m.at)).toEqual(was.map((p) => ({ x: p.x + 100, y: p.y })));
    expect(m.at("o")).toEqual(o);
    expect([...m.onPlace.mock.calls[0]![0].keys()]).toEqual(["a"]);
  });

  it("is drawn into line with a neighbour and shows the line; Ctrl switches it off", () => {
    const m = setup();
    const [x, z] = [m.at("x"), m.at("z")];
    const p = m.on(z);
    m.press(m.thing("z"), p);
    // 3 px beside the left edge of the first card
    const to = { x: p.x + (x.x - z.x) / 2 + 3, y: p.y + 77 };
    m.pull(to);
    expect(m.at("z").x).toBeCloseTo(x.x, 6);
    expect(m.container.querySelectorAll(".lm-lm-guide").length).toBeGreaterThan(0);
    m.pull(to, FREE);
    expect(m.at("z").x).toBeCloseTo(x.x + 6, 6);
    expect(m.container.querySelectorAll(".lm-lm-guide")).toHaveLength(0);
  });

  it("near the edge moves the ground, and the card stays under the hand", async () => {
    const m = setup();
    const p = m.on(m.at("z"));
    m.press(m.thing("z"), p, FREE);
    m.pull({ x: WIDE - 2, y: p.y }, FREE);
    const before = m.api().camera().x;
    await rest();
    expect(m.api().camera().x).toBeGreaterThan(before + 20);
    expect(m.on(m.at("z")).x).toBeCloseTo(WIDE - 2, 3);
    m.let({ x: WIDE - 2, y: p.y }, FREE);
    const still = m.api().camera().x;
    await rest();
    expect(m.api().camera().x).toBe(still);
  });

  it("stands where the owner says, and what is not theirs to move stays", () => {
    const m = setup({ places: new Map([["z", { x: 12, y: 34 }]]) });
    expect(m.at("z")).toEqual({ x: 12, y: 34 });
    m.again(lab, { places: new Map([["z", { x: 50, y: 60 }]]), onPlace: undefined });
    expect(m.at("z")).toEqual({ x: 50, y: 60 });
    m.press(m.thing("z"), { x: 300, y: 300 });
    m.pull({ x: 400, y: 300 });
    expect(m.at("z")).toEqual({ x: 50, y: 60 });
  });
});

describe("the middle", () => {
  it("is carried by its rim, and what stands around it stays", () => {
    const onPlace = vi.fn();
    const m = mapOf(aLab(), { onPlace });
    const rim = m.container.querySelector("[data-rim]")!;
    m.press(rim, { x: 300, y: 300 }, { ctrlKey: true });
    m.pull({ x: 400, y: 340 }, { ctrlKey: true });
    m.let({ x: 400, y: 340 }, { ctrlKey: true });
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect([...onPlace.mock.lastCall![0].keys()]).toEqual(["heart"]);
  });
});
