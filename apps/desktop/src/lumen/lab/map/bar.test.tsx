// What is looked at: what lights with it, the bar at it and what each of its buttons does, and the hand that lets go of a
// card over something it can belong to or rest on.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { boxToScreen, meet, mid } from "../../canvas/camera";
import type { LabMapProps } from "./LabMap";
import { branches } from "./looks/branches";
import { DESIGNS, aLab, aPoint } from "./testing/designs";
import { HIGH, WIDE, mapOf, onAPage, rest } from "./testing/map";

onAPage();
tidy();

const lab = aLab({
  points: [aPoint("x", "a"), aPoint("y", "a", { state: "draft" }), aPoint("z", "a"), aPoint("o", "b")],
  links: [{ point: "y", on: "x", why: "" }],
  ideas: [{ id: "i", name: "An idea of hers", text: "What it would give", state: "open", changes: [], touches: ["o"] }],
});
const setup = (over: Partial<LabMapProps> = {}) => {
  const spies = { onOpen: vi.fn(), onAsk: vi.fn(), onKeep: vi.fn(), onIdea: vi.fn(), onHolds: vi.fn(), onOut: vi.fn(), onReword: vi.fn(), onAdd: vi.fn(), onPlace: vi.fn(), onInto: vi.fn(async () => true), onTie: vi.fn(async () => true) };
  const m = mapOf(lab, { ...spies, ...over });
  const bar = () => screen.queryByRole("toolbar", { name: /What to do with/ });
  const says = () => [...(bar()?.querySelectorAll("button") ?? [])].map((b) => b.getAttribute("aria-label") ?? b.textContent);
  const press = (word: string) => fireEvent.click(within(bar()!).getByText(word));
  /** From one place of the world to another, where each is in the middle of what it is about. */
  const carry = (id: string, to: { x: number; y: number }, keys: object = {}) => {
    const box = m.api().at().boxes.get(id)!;
    const [from, on] = [m.on(mid(box)), m.on(to)];
    m.press(m.thing(id), from, { ctrlKey: true, ...keys });
    m.pull(on, { ctrlKey: true, ...keys });
    return { drop: () => act(async () => m.let(on, { ctrlKey: true, ...keys })) };
  };
  return { ...m, ...spies, bar, says, press, carry };
};

describe("what is looked at", () => {
  it("lights what it rests on and what rests on it; an idea lights what it would touch, and stands outside of every area", () => {
    const m = setup();
    const lit = () => [...m.container.querySelectorAll<HTMLElement>("[data-thing]")].filter((e) => (e.firstElementChild as HTMLElement).style.opacity === "1").map((e) => e.dataset.thing);
    fireEvent.click(m.thing("x"));
    expect(lit().sort()).toEqual(["x", "y"]);
    fireEvent.click(m.thing("i"));
    expect(lit().sort()).toEqual(["i", "o"]);
    const { boxes, areas } = m.api().at();
    const c = mid(boxes.get("i")!);
    for (const { box: b } of areas.values()) expect(c.x > b.x && c.x < b.x + b.w && c.y > b.y && c.y < b.y + b.h).toBe(false);
  });

  it("has a bar that offers what can be done with this one, and none with nothing or several picked", () => {
    const m = setup({ again: new Set(["z"]) });
    expect(m.bar()).toBeNull();
    fireEvent.click(m.thing("x"));
    expect(m.says()).toEqual(["Read", "Ask Athena about it", "More"]);
    fireEvent.click(m.thing("y"));
    expect(m.says()).toEqual(["Keep", "Leave out", "Read", "Ask Athena about it", "More"]);
    m.press("Keep");
    m.press("Leave out");
    expect(m.onKeep.mock.calls).toEqual([[["y"], true], [["y"], false]]);
    fireEvent.click(m.thing("z"));
    m.press("It still holds");
    expect(m.onHolds).toHaveBeenCalledWith(["z"]);
    fireEvent.click(m.thing("i"));
    m.press("Take");
    m.press("Leave");
    expect(m.onIdea.mock.calls).toEqual([["i", true], ["i", false]]);
    m.press("Read");
    m.press("Ask Athena about it");
    expect([m.onOpen.mock.calls, m.onAsk.mock.calls]).toEqual([[["i"]], [[["i"]]]]);
    fireEvent.click(m.thing("x"), { shiftKey: true });
    expect(m.bar()).toBeNull();
  });

  it("covers no name and not its own card, from far away and from near", async () => {
    const m = mapOf(DESIGNS.clinic!, { look: branches, onOpen: vi.fn(), onAsk: vi.fn(), insets: { top: 0, right: 300, bottom: 44, left: 0 } });
    const heavy = [...DESIGNS.clinic!.points].slice(0, 12).map((p) => p.id);
    for (const z of [0.16, 0.3, 0.7]) {
      act(() => m.api().fly({ ...m.api().camera(), z }, { jump: true }));
      await rest();
      for (const id of heavy) {
        act(() => void m.api().to([id]));
        await rest();
        fireEvent.click(m.thing(id));
        const [bar, names] = [m.box(".lm-lm-own", 300, 40), [...m.container.querySelectorAll<HTMLElement>(".lm-lm-name[data-name]")]];
        expect(bar.x).toBeGreaterThanOrEqual(0);
        expect(bar.x + bar.w).toBeLessThanOrEqual(WIDE - 300);
        expect(bar.y + bar.h).toBeLessThanOrEqual(HIGH - 44);
        for (const n of names) {
          const far = n.firstElementChild as HTMLElement;
          expect(meet(bar, m.box(`[data-name="${n.dataset.name}"]`, parseFloat(far.style.inlineSize), parseFloat(far.style.blockSize))), `${id} at ${z}`).toBe(false);
        }
        expect(meet(bar, boxToScreen(m.api().camera(), m.api().view(), m.api().at().boxes.get(id)!)), `${id} at ${z}`).toBe(false);
      }
    }
  }, 40_000);

  it("has the rest behind More: other words, another area, out; Escape closes it and then goes back to the card", async () => {
    const m = setup();
    fireEvent.click(m.thing("x"));
    const more = () => within(m.bar()!).getByRole("button", { name: "More" });
    fireEvent.click(more());
    expect(document.activeElement!.textContent).toBe("Change its words");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.activeElement).toBe(more());
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.activeElement).toBe(m.thing("x"));
    fireEvent.click(more());
    m.press("Take out");
    expect(m.onOut).toHaveBeenCalledWith(["x"]);
    fireEvent.click(more());
    m.press("Move to another area");
    expect(m.says()).not.toContain("Money");
    await act(async () => m.press("People"));
    const [ids, area, to] = m.onInto.mock.calls[0]! as unknown as [string[], string, Map<string, object>];
    expect([ids, area, [...to.keys()]]).toEqual([["x"], "b", ["x"]]);
    // at once, before the daemon has said anything, and beside what stands there
    expect(m.at("x")).toEqual(to.get("x"));
  });

  it("is at an area whose name was pressed: its page, all its drafts, and a new thought in it", () => {
    const m = setup();
    fireEvent.click(m.area("a"));
    expect(m.says()).toEqual(["Keep the draft", "Read", "Ask Athena about it", "More"]);
    m.press("Read");
    m.press("Keep the draft");
    expect([m.onOpen.mock.calls, m.onKeep.mock.calls]).toEqual([[["a"]], [[["a"], true]]]);
    fireEvent.click(m.cv);
    expect(m.bar()).toBeNull();
  });

  it("waits while Shift is held, so that it does not lie over the next one to be picked", () => {
    const m = setup();
    fireEvent.click(m.thing("x"), { shiftKey: true });
    expect(m.bar()).toBeNull();
    fireEvent.keyUp(window, { key: "Shift" });
    expect(m.bar()).toBeTruthy();
  });

  it("is gone while its page is open beside it", () => {
    const m = setup();
    fireEvent.click(m.thing("x"));
    m.again(lab, { reading: "x" });
    expect(m.bar()).toBeNull();
  });
});

describe("let go over something", () => {
  it("another area: the hand says so before, it belongs there after, and refused it is back", async () => {
    let answer: (done: boolean) => void = () => undefined;
    const onInto = vi.fn(() => new Promise<boolean>((r) => (answer = r)));
    const m = setup({ onInto });
    const was = m.at("z");
    const ground = m.api().at().areas.get("b")!.box;
    const c = m.carry("z", { x: ground.x + 20, y: ground.y + ground.h - 20 });
    expect(screen.getByText("Goes to People")).toBeTruthy();
    expect(m.container.querySelector(".lm-lm-goes")).toBeTruthy();
    await c.drop();
    expect(onInto).toHaveBeenCalledWith(["z"], "b", expect.any(Map));
    expect(m.onPlace).not.toHaveBeenCalled();
    expect(m.at("z")).not.toEqual(was);
    await act(async () => answer(false));
    expect(m.at("z")).toEqual(was);
    // and one who only hears it knows
    expect(screen.getByText("Name of z is back where it was")).toBeTruthy();
  });

  it("the name of another area, which far away is larger than its room", async () => {
    const m = setup({ look: branches });
    act(() => m.api().fly({ ...mid(m.api().at().bounds), z: 0.12 }, { jump: true }));
    const { head, box } = m.api().at().areas.get("b")!;
    const p = m.on(head);
    // above the area as the world has it, and on its name
    const over = m.on({ x: 0, y: box.y }).y - 12;
    const from = m.on(mid(m.api().at().boxes.get("z")!));
    const to = { x: p.x + (m.api().at().areas.get("b")!.side < 0 ? -20 : 20), y: over };
    fireEvent.pointerDown(m.thing("z"), { clientX: from.x, clientY: from.y, pointerId: 1, button: 0, ctrlKey: true });
    m.pull(to, { ctrlKey: true });
    expect(screen.getByText("Goes to People")).toBeTruthy();
    await act(async () => m.let(to, { ctrlKey: true }));
    expect((m.onInto.mock.calls[0] as unknown[]).slice(0, 2)).toEqual([["z"], "b"]);
  });

  it("its own area or the free ground: it only stands there; an idea goes to no area by hand", async () => {
    const m = setup();
    const ground = m.api().at().areas.get("a")!.box;
    await m.carry("z", { x: ground.x + 20, y: ground.y + ground.h - 20 }).drop();
    const other = m.api().at().areas.get("b")!.box;
    await m.carry("i", { x: other.x + 20, y: other.y + 20 }).drop();
    expect(m.onPlace).toHaveBeenCalledTimes(2);
    expect(m.onInto).not.toHaveBeenCalled();
  });

  it("another decision with Alt: a line shows what it will rest on, and it goes back to its place", async () => {
    const m = setup();
    const was = m.at("z");
    const c = m.carry("z", mid(m.api().at().boxes.get("o")!), { altKey: true });
    expect(m.container.querySelector(".lm-lm-line path")).toBeTruthy();
    expect(screen.getByText("Rests on Name of o")).toBeTruthy();
    await c.drop();
    expect(m.onTie).toHaveBeenCalledWith("z", "o");
    expect(m.at("z")).toEqual(was);
    expect([m.onPlace.mock.calls, m.onInto.mock.calls]).toEqual([[], []]);
    // what is tied already is not tied again, from either side
    await m.carry("x", mid(m.api().at().boxes.get("y")!), { altKey: true }).drop();
    expect(m.onTie).toHaveBeenCalledTimes(1);
  });
});
