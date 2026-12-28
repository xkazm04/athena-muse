// Writing in place: where a field opens, what keeps its words, and what lets them go.
import { act, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { aLab, aPoint } from "./testing/designs";
import { mapOf, onAPage, rest } from "./testing/map";

onAPage();
tidy();

const lab = aLab({ points: ["x", "y"].map((id) => aPoint(id, "a")).concat(aPoint("o", "b")) });
const setup = (over = {}) => {
  const [onAdd, onReword, onOpen] = [vi.fn(), vi.fn(), vi.fn()];
  const m = mapOf(lab, { onAdd, onReword, onOpen, ...over });
  const field = () => m.container.querySelector<HTMLElement>(".lm-lm-field");
  const box = (name = "A new thought") => m.getByRole("textbox", { name }) as HTMLTextAreaElement;
  const type = (value: string, name?: string) => fireEvent.change(box(name), { target: { value } });
  /** Twice on the empty ground, a little beside a card. */
  const twice = (id = "x", dx = -30) => {
    const p = m.on(m.at(id));
    // asked before: the ground may move to show all of the field
    const at = m.api().under({ clientX: p.x + dx, clientY: p.y });
    fireEvent.doubleClick(m.cv, { clientX: p.x + dx, clientY: p.y });
    return at;
  };
  return { ...m, onAdd, onReword, onOpen, field, box, type, twice };
};

describe("a new thought", () => {
  it("is written where one points, goes to the nearest area, and Enter keeps it", () => {
    const m = setup();
    const at = m.twice();
    expect(document.activeElement).toBe(m.box());
    expect(m.getByText("Goes to Money")).toBeTruthy();
    expect(m.container.querySelectorAll(".lm-lm-goes")).toHaveLength(1);
    m.type("Pay each week");
    fireEvent.keyDown(m.box(), { key: "Enter", shiftKey: true });
    expect(m.onAdd).not.toHaveBeenCalled();
    fireEvent.keyDown(m.box(), { key: "Enter" });
    expect(m.onAdd).toHaveBeenCalledTimes(1);
    const [area, words, where] = m.onAdd.mock.calls[0]!;
    expect([area, words]).toEqual(["a", "Pay each week"]);
    expect(where.x).toBeCloseTo(at.x);
    expect(where.y).toBeCloseTo(at.y);
    expect(m.field()).toBeNull();
    expect(document.activeElement).toBe(m.cv);
  });

  it("goes to the next area with Tab, and the field does not move", () => {
    const m = setup();
    m.twice();
    const was = m.field()!.parentElement!.style.transform;
    m.type("Hire a baker");
    fireEvent.keyDown(m.box(), { key: "Tab" });
    expect(m.getByText("Goes to People")).toBeTruthy();
    expect(m.field()!.parentElement!.style.transform).toBe(was);
    expect(m.box().value).toBe("Hire a baker");
    fireEvent.keyDown(m.box(), { key: "Enter" });
    expect(m.onAdd.mock.calls[0]![0]).toBe("b");
  });

  it("goes at Escape when nothing is written, else asks once", () => {
    const m = setup();
    m.twice();
    fireEvent.keyDown(m.box(), { key: "Escape" });
    expect(m.field()).toBeNull();
    m.twice();
    m.type("Half a tho");
    fireEvent.keyDown(m.box(), { key: "Escape" });
    expect(m.getByText("Throw away what you wrote?")).toBeTruthy();
    fireEvent.click(m.getByText("Write on"));
    expect(m.queryByText("Throw away what you wrote?")).toBeNull();
    expect(m.box().value).toBe("Half a tho");
    fireEvent.keyDown(m.box(), { key: "Escape" });
    fireEvent.keyDown(m.box(), { key: "Escape" });
    expect(m.field()).toBeNull();
    expect(m.onAdd).not.toHaveBeenCalled();
  });

  it("outlives a redraw, a change of the design, a far way and a press elsewhere; another field waits for it", () => {
    const m = setup();
    m.twice();
    const el = m.box();
    m.type("Words");
    m.again({ ...lab, points: [...lab.points, aPoint("new", "a")] });
    m.api().fly({ x: 90000, y: 90000, z: 0.2 }, { jump: true });
    fireEvent.click(m.cv);
    expect(m.box()).toBe(el);
    expect(el.value).toBe("Words");
    m.twice("o");
    expect(m.box()).toBe(el);
    expect(m.getByText("Throw away what you wrote?")).toBeTruthy();
  });

  it("is not offered where nobody hears of it", () => {
    const m = setup({ onAdd: undefined });
    m.twice();
    expect(m.field()).toBeNull();
  });
});

describe("the keyboard after writing", () => {
  const ringless = (m: ReturnType<typeof setup>) => m.cv.hasAttribute("data-unseen");
  it("goes to the new card once it is there, and until then to the canvas without a ring", async () => {
    const m = setup({ onAdd: vi.fn(async () => "new") });
    m.twice();
    m.type("Words");
    fireEvent.keyDown(m.box(), { key: "Enter" });
    expect([document.activeElement, ringless(m)]).toEqual([m.cv, true]);
    m.again({ ...lab, points: [...lab.points, aPoint("new", "a")] });
    await rest();
    expect(document.activeElement).toBe(m.thing("new"));
    expect(ringless(m)).toBe(false);
  });
  it("stays where the person went meanwhile", async () => {
    let done: (id: string) => void = () => undefined;
    const m = setup({ onAdd: () => new Promise<string>((r) => (done = r)) });
    m.twice();
    m.type("Words");
    fireEvent.keyDown(m.box(), { key: "Enter" });
    act(() => m.thing("o").focus());
    m.again({ ...lab, points: [...lab.points, aPoint("new", "a")] });
    await act(async () => done("new"));
    expect(document.activeElement).toBe(m.thing("o"));
  });
  it("after Escape goes to the card looked at before, else to the canvas without a ring until a key shows where one is", () => {
    const m = setup();
    m.twice();
    fireEvent.keyDown(m.box(), { key: "Escape" });
    expect([document.activeElement, ringless(m)]).toEqual([m.cv, true]);
    fireEvent.keyDown(m.cv, { key: "Tab" });
    expect(ringless(m)).toBe(false);
    fireEvent.click(m.thing("o"), { detail: 1 });
    m.twice();
    fireEvent.keyDown(m.box(), { key: "Escape" });
    expect(document.activeElement).toBe(m.thing("o"));
  });
});

describe("the words of a decision", () => {
  it("are written on its card after a double click, name and text", () => {
    const m = setup();
    fireEvent.click(m.thing("x"), { detail: 1 });
    fireEvent.click(m.thing("x"), { detail: 2 });
    fireEvent.doubleClick(m.thing("x"));
    expect(m.thing("x").getAttribute("aria-pressed")).toBe("true");
    expect(m.onOpen).not.toHaveBeenCalled();
    expect(m.box("Its name").value).toBe("Name of x");
    expect(m.box("What it says").value).toBe("What x says");
    m.type("Another name", "Its name");
    m.type("In full", "What it says");
    fireEvent.keyDown(m.box("What it says"), { key: "Enter" });
    expect(m.onReword.mock.calls).toEqual([["x", { name: "Another name", text: "In full" }]]);
    expect(document.activeElement).toBe(m.thing("x"));
  });
  it("are not told when nothing changed, and a decision is never left without a name", () => {
    const m = setup();
    fireEvent.doubleClick(m.thing("x"));
    fireEvent.keyDown(m.box("Its name"), { key: "Enter" });
    expect(m.field()).toBeNull();
    fireEvent.doubleClick(m.thing("x"));
    m.type("  ", "Its name");
    fireEvent.keyDown(m.box("Its name"), { key: "Enter" });
    expect(m.field()).not.toBeNull();
    expect(m.onReword).not.toHaveBeenCalled();
  });
});
