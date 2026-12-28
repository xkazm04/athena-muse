// Several at once: a frame, Shift and a press, and what can be done with all of them.
import { fireEvent, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { aLab, aPoint } from "./testing/designs";
import { mapOf, onAPage } from "./testing/map";

onAPage();
tidy();

const lab = aLab({ points: ["x", "y", "z"].map((id) => aPoint(id, "a")).concat(aPoint("o", "b")) });
const setup = (over = {}) => {
  const onPicked = vi.fn<(ids: readonly string[]) => void>();
  const m = mapOf(lab, { onPicked, ...over });
  m.api().fly({ ...m.at("x"), z: 0.5 }, { jump: true });
  const shown = () => [...m.container.querySelectorAll<HTMLElement>("[data-thing][aria-pressed=true]")].map((e) => e.dataset.thing);
  return { ...m, onPicked, shown };
};

describe("picking several", () => {
  it("with a frame takes what it touches, adds to what was picked, and Escape takes none", () => {
    const m = setup({ picked: ["o"] });
    const [x, y] = [m.on(m.at("x")), m.on(m.at("y"))];
    const from = { x: x.x - 20, y: x.y - 5 };
    // over the corner of the first, and of the second below it
    const to = { x: x.x + 5, y: y.y + 5 };
    const caught = () => m.container.querySelectorAll("[data-caught]").length;
    m.press(m.cv, from, { shiftKey: true });
    m.pull(to, { shiftKey: true });
    expect(caught()).toBe(2);
    expect(m.container.querySelector<HTMLElement>(".lm-lm-frame")!.hidden).toBe(false);
    expect(m.onPicked).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    m.let(to, { shiftKey: true });
    expect([caught(), m.shown()]).toEqual([0, ["o"]]);
    m.press(m.cv, from, { shiftKey: true });
    m.pull(to, { shiftKey: true });
    m.let(to, { shiftKey: true });
    expect(m.shown().sort()).toEqual(["o", "x", "y"]);
    expect(m.onPicked).toHaveBeenLastCalledWith(["o", "x", "y"]);
    expect(m.container.querySelector<HTMLElement>(".lm-lm-frame")!.hidden).toBe(true);
  });

  it("with Shift adds one and takes it away; a press without it takes one alone, and the ground none", () => {
    const m = setup();
    fireEvent.click(m.thing("x"));
    fireEvent.click(m.thing("y"), { shiftKey: true });
    fireEvent.click(m.thing("z"), { shiftKey: true });
    fireEvent.click(m.thing("x"), { shiftKey: true });
    expect(m.shown()).toEqual(["y", "z"]);
    // a pointer over another one does not put back those that are picked
    fireEvent.pointerOver(m.thing("o"));
    expect((m.thing("y").firstElementChild as HTMLElement).style.opacity).toBe("1");
    fireEvent.click(m.thing("z"));
    expect(m.shown()).toEqual(["z"]);
    // it only looks at it: again changes nothing
    fireEvent.click(m.thing("z"));
    expect(m.shown()).toEqual(["z"]);
    fireEvent.click(m.cv);
    expect(m.shown()).toEqual([]);
    expect(m.onPicked).toHaveBeenLastCalledWith([]);
  });

  it("moves all of them by one", () => {
    const onPlace = vi.fn();
    const m = setup({ picked: ["x", "o"], onPlace });
    const [x, o] = [m.at("x"), m.at("o")];
    const p = m.on(x);
    m.press(m.thing("x"), p, { ctrlKey: true });
    m.pull({ x: p.x + 30, y: p.y }, { ctrlKey: true });
    m.let({ x: p.x + 30, y: p.y });
    expect(m.at("x").x).toBe(x.x + 60);
    expect([...onPlace.mock.calls[0]![0]]).toEqual([["x", { x: x.x + 60, y: x.y }], ["o", { x: o.x + 60, y: o.y }]]);
    expect(m.shown()).toEqual(["x", "o"]);
  });

  it("offers what can be done with them from two on, and tells which", () => {
    const [onInto, onAsk, onOut] = [vi.fn(), vi.fn(), vi.fn()];
    const m = setup({ picked: ["x"], onInto, onAsk, onOut });
    expect(m.queryByRole("toolbar", { name: /picked/ })).toBeNull();
    fireEvent.click(m.thing("y"), { shiftKey: true });
    expect(m.getByRole("toolbar", { name: "2 picked" })).toBeTruthy();
    expect(m.container.querySelectorAll("[data-among]")).toHaveLength(2);
    const bar = within(m.getByRole("toolbar", { name: "2 picked" }));
    fireEvent.click(bar.getByText("Move to another area"));
    fireEvent.click(bar.getByText("People"));
    expect(onInto).toHaveBeenCalledWith(["x", "y"], "b", expect.any(Map));
    fireEvent.click(m.getByText("Ask Athena about these"));
    fireEvent.click(within(m.getByRole("toolbar", { name: "2 picked" })).getByText("Take out"));
    for (const act of [onAsk, onOut]) expect(act).toHaveBeenCalledWith(["x", "y"]);
    // what is gone from the design is not picked any more
    m.again({ ...lab, points: lab.points.filter((p) => p.id !== "x") }, { picked: undefined });
    expect(m.queryByRole("toolbar", { name: /picked/ })).toBeNull();
    expect(m.shown()).toEqual(["y"]);
  });
});
