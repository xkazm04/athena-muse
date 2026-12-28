// The map from the keys alone: where they go, what they pick, move, open and write.
import { act, fireEvent, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { aLab, aPoint } from "./testing/designs";
import { mapOf, onAPage, rest } from "./testing/map";

onAPage();
tidy();

const on = (point: string, to: string) => ({ point, on: to, why: "" });
const lab = aLab({ points: ["x", "y", "z", "w"].map((id) => aPoint(id, "a")).concat(aPoint("o", "b")), links: [on("y", "x"), on("z", "x"), on("o", "y")] });
const setup = (over = {}) => {
  const spies = { onPlace: vi.fn(), onOpen: vi.fn(), onAdd: vi.fn(), onReword: vi.fn(), onPicked: vi.fn() };
  const m = mapOf(lab, { ...spies, ...over });
  m.cv.focus();
  const here = () => (document.activeElement as HTMLElement).dataset.thing ?? (document.activeElement as HTMLElement).dataset.area ?? null;
  const up = (key: string) => fireEvent.keyUp(document.activeElement!, { key });
  /** Puts the keyboard on a thing, as a press does. */
  const stand = (id: string) => act(() => (m.container.querySelector(`[data-thing="${id}"], [data-area="${id}"]`) as HTMLElement).focus());
  return { ...m, ...spies, here, up, stand };
};
const stops = (c: Element) => [...c.querySelectorAll<HTMLElement>(".lm-cv, .lm-cv [tabindex]")].filter((e) => e.tabIndex === 0);

describe("the keyboard on the map", () => {
  it("has one stop in the page's order, and it is where one was", () => {
    const m = setup();
    expect(stops(m.container)).toEqual([m.cv]);
    m.key("ArrowDown");
    expect(m.here()).not.toBeNull();
    expect(stops(m.container)).toEqual([document.activeElement]);
  });

  it("goes with the arrows to what is there, picks nothing by it, and stays in sight", async () => {
    const m = setup();
    m.api().fly({ ...m.at("x"), z: 1 }, { jump: true });
    m.stand("x");
    m.key("ArrowDown");
    const next = m.here()!;
    expect(m.at(next).y).toBeGreaterThan(m.at("x").y);
    m.key("ArrowUp");
    expect(m.here()).toBe("x");
    m.key("ArrowUp");
    expect(m.here()).toBe("a");
    expect(m.onPicked).not.toHaveBeenCalled();
    // far from it, the first step brings the ground along
    m.api().fly({ x: 9e4, y: 9e4, z: 1 }, { jump: true });
    await rest();
    m.key("ArrowDown");
    const p = m.on(m.at(m.here()!));
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThan(1000);
  });

  it("with Alt goes up to what it rests on, down to what rests on it, and aside among those", () => {
    const m = setup();
    m.stand("y");
    m.key("ArrowUp", { altKey: true });
    expect(m.here()).toBe("x");
    m.key("ArrowDown", { altKey: true });
    expect(m.here()).toBe("y");
    m.key("ArrowRight", { altKey: true });
    expect(m.here()).toBe("z");
    m.key("ArrowRight", { altKey: true });
    expect(m.here()).toBe("y");
    // over the border of an area too
    m.key("ArrowDown", { altKey: true });
    expect(m.here()).toBe("o");
  });

  it("moves with Shift by 16 px, as one step however often it is pressed, and Escape puts it back", () => {
    const m = setup();
    m.stand("w");
    const was = m.at("w");
    for (let i = 0; i < 3; i++) m.key("ArrowRight", { shiftKey: true });
    m.key("ArrowDown", { shiftKey: true });
    expect(m.at("w")).toEqual({ x: was.x + 48, y: was.y + 16 });
    expect(m.onPlace).not.toHaveBeenCalled();
    m.up("Shift");
    expect(m.onPlace).toHaveBeenCalledTimes(1);
    expect([...m.onPlace.mock.calls[0]![0]]).toEqual([["w", { x: was.x + 48, y: was.y + 16 }]]);
    m.key("ArrowRight", { shiftKey: true });
    m.key("Escape");
    m.up("Shift");
    expect(m.at("w")).toEqual({ x: was.x + 48, y: was.y + 16 });
    expect(m.onPlace).toHaveBeenCalledTimes(1);
  });

  it("moves an area from its name, and what is under a decision with it", () => {
    const m = setup();
    for (const [id, told] of [["a", ["a"]], ["x", ["x", "y", "z"]]] as const) {
      m.stand(id);
      m.key("ArrowLeft", { shiftKey: true });
      m.up("Shift");
      expect([...m.onPlace.mock.lastCall![0].keys()]).toEqual(told);
    }
  });

  it("looks at a thing with Enter and opens it with the next, adds with Space, takes a whole area with Ctrl+A", () => {
    const m = setup();
    m.stand("x");
    m.key("Enter");
    expect(m.onPicked).toHaveBeenLastCalledWith(["x"]);
    expect(m.onOpen).not.toHaveBeenCalled();
    m.key("Enter");
    expect(m.onOpen).toHaveBeenCalledWith("x");
    m.stand("o");
    m.key(" ");
    m.up(" ");
    expect(m.onPicked).toHaveBeenLastCalledWith(["x", "o"]);
    m.key("Escape");
    expect(m.onPicked).toHaveBeenLastCalledWith([]);
    m.stand("y");
    m.key("a", { ctrlKey: true });
    expect([...m.onPicked.mock.lastCall![0]].sort()).toEqual(["w", "x", "y", "z"]);
  });

  it("is not lit over by a mouse that only lies there, until it moves again", () => {
    const m = setup();
    const faint = (id: string) => (m.thing(id).firstElementChild as HTMLElement).style.opacity;
    fireEvent.pointerOver(m.thing("w"));
    expect([faint("x"), faint("w")]).toEqual(["0.35", "1"]);
    m.stand("x");
    m.key("ArrowDown");
    expect(faint("x")).toBe("1");
    // the ground went by under it
    fireEvent.pointerOver(m.thing("z"));
    expect(faint("x")).toBe("1");
    fireEvent.pointerMove(m.thing("z"), { movementX: 3 });
    expect(faint("w")).toBe("0.35");
  });

  it("does not pick with a Space that moved the ground", () => {
    const m = setup();
    m.stand("x");
    m.key(" ");
    const [was, x] = [m.api().camera().x, m.at("x")];
    m.press(m.thing("x"), { x: 100, y: 100 });
    m.pull({ x: 200, y: 100 });
    m.let({ x: 200, y: 100 });
    expect(m.api().camera().x).toBeLessThan(was);
    expect(m.at("x")).toEqual(x);
    m.up(" ");
    expect(m.onPicked).not.toHaveBeenCalled();
  });

  it("picks an area with Enter, and opens its page with the next; Escape lets it go", () => {
    const m = setup();
    m.stand("b");
    m.key("Enter");
    expect(m.getByRole("toolbar", { name: /People/ })).toBeTruthy();
    expect(m.onOpen).not.toHaveBeenCalled();
    m.key("Enter");
    expect(m.onOpen).toHaveBeenCalledWith("b");
    m.key("Escape");
    expect(m.queryByRole("toolbar", { name: /People/ })).toBeNull();
  });

  it("writes: from the bar at an area under all that is in it, F2 on a card", () => {
    const m = setup();
    m.stand("b");
    m.key("Enter");
    fireEvent.click(m.getByRole("button", { name: "More" }));
    fireEvent.click(within(m.getByRole("toolbar", { name: /People/ })).getByText(/new thought/i));
    const box = m.getByRole("textbox", { name: "A new thought" });
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: "One more" } });
    fireEvent.keyDown(box, { key: "Enter" });
    const [area, words, at] = m.onAdd.mock.calls[0]!;
    expect([area, words]).toEqual(["b", "One more"]);
    expect(at.y).toBeGreaterThan(m.at("o").y);
    m.stand("o");
    m.key("F2");
    expect(document.activeElement).toBe(m.getByRole("textbox", { name: "Its name" }));
    // a key typed there is no key of the map
    fireEvent.keyDown(document.activeElement!, { key: "2" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(m.here()).toBe("o");
  });

  it("shows all with 1, what is picked with 2, 100 % with 0, and with Z the whole and back; Home is the middle", async () => {
    const m = setup();
    m.api().fly({ x: 5, y: 6, z: 0.8 }, { jump: true });
    await rest();
    m.key("z");
    const all = m.api().camera();
    expect(all.z).not.toBe(0.8);
    m.key("z");
    expect(m.api().camera()).toEqual({ x: 5, y: 6, z: 0.8 });
    m.key("1");
    expect(m.api().camera()).toEqual(all);
    m.key("0");
    expect(m.api().camera().z).toBe(1);
    m.stand("o");
    m.key("Enter");
    m.key("2");
    const box = { ...m.at("o"), w: Number.parseFloat(m.thing("o").style.width), h: Number.parseFloat(m.thing("o").style.height) };
    expect(m.api().camera()).toMatchObject({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
    m.key("Home");
    expect(m.api().camera()).toMatchObject({ x: 360, y: 150 });
    expect(document.activeElement).toBe(m.cv);
  });
});
