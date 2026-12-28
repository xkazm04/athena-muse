// What waits is gone through on the ground, the nearest first; at each stop stand the reason and what can be done.

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Lab, LabRound } from "../../../../lib/contract";
import { meet } from "../../../canvas/camera";
import type { Box, View } from "../../../canvas/types";
import { DESIGNS } from "../../map/testing/designs";
import { onAPage, rest } from "../../map/testing/map";
import type { Again, Was } from "../again";
import { NOT_READ } from "../again";
import { Reword } from "../Reword";
import { nextOf, standAt, stopsOf, walk } from "./walk";
import { viewOf, withFont, type Shown } from "./testing/view";

onAPage();
withFont();

const base = DESIGNS.clinic!;
const [ground, near, far] = [base.points[0]!, base.points[1]!, base.points[2]!];
const lab = { ...base, asks: [], offer: undefined, points: base.points.map((p) => ({ ...p, state: "kept" as const })), clashes: [{ id: "c_1", a: near.id, b: far.id, why: "Both want the same hour." }] } as unknown as Lab;
const again: Again = new Map([
  [near.id, [ground.id]],
  [far.id, [ground.id]],
]);
const was: Was = new Map([[ground.id, { name: "What it was", text: "It was open on Sunday." }]]);

const begin = async (which: "again" | "clash" | "drafts", over: Shown = {}, of = lab) => {
  const view = await viewOf(of, { ask: null, again, was, ...over });
  await rest();
  const before = view.camera();
  await act(async () => void walk(which));
  const card = () => within(view.q(".lm-say-walk")!);
  const press = (name: string) => act(async () => void fireEvent.click(card().getByRole("button", { name }), { detail: 0 }));
  return { view, before, card, press, on: () => view.q(".lm-say-walk__of > b")!.textContent, show: (l: Lab, more: Shown) => view.show(l, { ask: null, again, was, ...over, ...more }) };
};

describe("the order", () => {
  const boxes = new Map<string, Box>([["a", { x: 0, y: 0, w: 10, h: 10 }], ["b", { x: 100, y: 0, w: 10, h: 10 }], ["c", { x: 900, y: 0, w: 10, h: 10 }]]);
  const stops = ["c", "b", "a"].map((id) => ({ id, points: [id], about: id === "c" ? ["x"] : [], why: "" }));
  it("is the nearest first, without what was passed", () => {
    expect(nextOf(stops, new Set(), { x: 90, y: 0 }, boxes, new Set())!.id).toBe("b");
    expect(nextOf(stops, new Set(["b"]), { x: 90, y: 0 }, boxes, new Set())!.id).toBe("a");
    expect(nextOf(stops, new Set(["a", "b", "c"]), { x: 0, y: 0 }, boxes, new Set())).toBeNull();
  });
  it("begins with what the person has just caused", () => expect(nextOf(stops, new Set(), { x: 0, y: 0 }, boxes, new Set(["x"]))!.id).toBe("c"));
  it("is not told before the marks are read", () => expect(stopsOf("again", lab, NOT_READ)).toBeNull());
});

it("one stands where thing and card are both in the window, and the card lies on nothing where there is room", () => {
  const view: View = { size: { w: 1280, h: 720 }, insets: { top: 0, right: 392, bottom: 44, left: 0 } };
  const [own, right] = [{ x: 0, y: 0, w: 300, h: 160 }, { x: 330, y: 0, w: 300, h: 160 }];
  const { camera, card } = standAt([own], () => ({ things: [right], names: [] }), { w: 344, h: 260 }, view);
  const box = { ...card, w: 344 / camera.z, h: 260 / camera.z };
  expect(meet(box, own) || meet(box, right)).toBe(false);
  const w = (view.size.w - 392) / camera.z;
  for (const b of [own, box]) expect(b.x >= camera.x - w / 2 && b.x + b.w <= camera.x + w / 2).toBe(true);
});

describe("looking again", () => {
  it("goes to the first, and says why with the old and the new words", async () => {
    const { view, before, on, card } = await begin("again");
    expect(view.camera()).not.toBe(before);
    expect([near.name, far.name]).toContain(on());
    expect(card().getByText(/which says something else now/).textContent).toContain(ground.name);
    expect(view.all(".lm-say-walk dt").map((e) => e.textContent)).toEqual(["Before", "Now"]);
    expect(view.q(".lm-say-walk dd")!.textContent).toContain("Sunday");
    expect(view.q(".lm-say-walk__head > span")!.textContent).toBe("1 more after this");
    expect(document.activeElement).toBe(view.q(".lm-say-walk"));
  });

  it("goes on by itself when something still holds, and back with one sentence at the end", async () => {
    const { view, before, on, press, show } = await begin("again");
    const first = [near, far].find((p) => p.name === on())!;
    const second = first === near ? far : near;
    await press("It still holds");
    expect(view.onHolds).toHaveBeenCalledWith([first.id]);
    // the stage hands over other functions after each step
    await show(lab, { again: new Map([[second.id, [ground.id]]]), onList: vi.fn() });
    expect(on()).toBe(second.name);
    await show(lab, { again: new Map() });
    expect(view.q(".lm-say-walk")).toBeNull();
    expect(view.q(".lm-say-below [role=status]")!.textContent).toBe("Nothing is left to look at again.");
    expect(view.camera()).toBe(before);
  });

  it("comes back to what Undo brought back", async () => {
    const { on, press, show } = await begin("again");
    const first = on();
    const left = first === near.name ? far : near;
    await press("It still holds");
    await show(lab, { again: new Map([[left.id, [ground.id]]]) });
    await show(lab, { again });
    await press("Next");
    expect(on()).toBe(first);
  });

  it("leaves what is passed, and says how many still wait", async () => {
    const { press, view } = await begin("again");
    await press("Next");
    await press("Next");
    expect(view.onHolds).not.toHaveBeenCalled();
    expect(view.q(".lm-say-below [role=status]")!.textContent).toBe("That was the last one. 2 still wait for you.");
  });

  it("changes it where it stands, and keeps the words when they were refused", async () => {
    const { view, on, press, card } = await begin("again");
    const of = [near, far].find((p) => p.name === on())!;
    await press("Change it");
    const field = card().getByRole("textbox", { name: `New words for ${of.name}` });
    fireEvent.change(field, { target: { value: "Quite other words" } });
    await act(async () => void fireEvent.submit(field));
    expect(view.onChange).toHaveBeenCalledWith([expect.objectContaining({ do: "point_change", id: of.id, name: "Quite other words" })]);
    expect((card().getByRole("textbox", { name: `New words for ${of.name}` }) as HTMLInputElement).value).toBe("Quite other words");
  });

  it("ends with Escape where one was, and leads to the list", async () => {
    const { view, before } = await begin("again");
    fireEvent.click(screen.getByRole("button", { name: "All of them" }));
    expect(view.onList).toHaveBeenCalledWith("again");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(view.q(".lm-say-walk")).toBeNull();
    expect(view.camera()).toBe(before);
  });
});

describe("what does not go together", () => {
  it("shows both sides with a red tie and the reason, and is changed on one of them or asked about", async () => {
    const { view, press, card } = await begin("clash");
    expect(view.all('.lm-say-on[data-is="clash"]')).toHaveLength(2);
    expect(view.all('.lm-say-ways [data-is="clash"]')).toHaveLength(1);
    expect(card().getByText("Both want the same hour.")).toBeTruthy();
    expect(view.all(".lm-say-walk__of > b").map((e) => e.textContent)).toEqual([near.name, far.name]);
    vi.mocked(view.onChange).mockResolvedValue({ n: 1 } as unknown as LabRound as never);
    await press("Change that one");
    expect(card().getByRole("textbox", { name: `New words for ${far.name}` })).toBeTruthy();
    await press("Ask Athena");
    expect(view.onAbout.mock.calls.map(([id]) => id)).toEqual([near.id, far.id]);
    expect(view.q(".lm-say-walk")).toBeNull();
  });
});

it("her drafts are kept or left out one after the other", async () => {
  const draft = { ...lab, points: lab.points.map((p) => (p.id === near.id ? { ...p, state: "draft" as const } : p)) };
  const { view, press } = await begin("drafts", {}, draft);
  await press("Leave out");
  expect(view.onKeep).toHaveBeenLastCalledWith([near.id], false);
  await press("Keep");
  expect(view.onKeep).toHaveBeenLastCalledWith([near.id], true);
});

it("Escape in a field keeps what was typed for the next time", () => {
  const field = () => screen.getByRole("textbox", { name: `New words for ${near.name}` }) as HTMLInputElement;
  const [open, leave] = [(k: string) => <Reword key={k} of={near} waits={false} onDone={() => undefined} onLeave={leave} />, vi.fn()];
  const page = render(open("1"));
  fireEvent.change(field(), { target: { value: "Half a tho" } });
  fireEvent.keyDown(field(), { key: "Escape" });
  expect(leave).toHaveBeenCalled();
  page.rerender(open("2"));
  expect(field().value).toBe("Half a tho");
});
