// What Athena says stands on the ground it is about, and nothing that stands moves for it.

import { act, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Lab, LabAsk, LabChange } from "../../../../lib/contract";
import { useAttention } from "./attention";
import { DESIGNS } from "../../map/testing/designs";
import { onAPage, rest } from "../../map/testing/map";
import { viewOf, withFont } from "./testing/view";

onAPage();
withFont();

const lab = DESIGNS.clinic!;
const ask = lab.asks[0]!;
const [first, second] = [lab.points[0]!, lab.points[1]!];
const where = async () => {
  act(() => useAttention.getState().where!());
  await rest();
};

describe("her question", () => {
  it("is one sign with its word from far away, and a card with its words and a way to what it would decide from near", async () => {
    const view = await viewOf(lab);
    expect(view.all("[data-ask-sign]").map((e) => e.textContent)).toEqual(["Her question"]);
    expect(view.q("[data-ask-card]")).toBeNull();
    await where();
    expect(view.q("[data-ask-sign]")).toBeNull();
    expect(view.q("[data-ask-card]")!.textContent).toContain(ask.ask);
    expect(view.all('[data-is="ask"]')).toHaveLength(ask.touches.length);
  });

  it("is shown where it belongs, and Escape and Back bring the view back", async () => {
    const view = await viewOf(lab);
    const was = view.camera();
    await where();
    expect(view.camera()).not.toBe(was);
    fireEvent.keyDown(document.body, { key: "Escape" });
    await rest();
    expect(view.camera()).toBe(was);
    await where();
    fireEvent.click(view.getByRole("button", { name: "Back" }));
    await rest();
    expect(view.camera()).toBe(was);
    expect(view.queryByRole("button", { name: "Back" })).toBeNull();
  });

  it("leaves Escape to the words somebody writes, and stays there once a hand was on the ground", async () => {
    const view = await viewOf(lab);
    await where();
    const there = view.camera();
    const field = document.body.appendChild(document.createElement("textarea"));
    fireEvent.keyDown(field, { key: "Escape" });
    field.remove();
    await rest();
    expect(view.camera()).toBe(there);
    fireEvent.pointerDown(view.q(".lm-cv")!, { button: 0, clientX: 5, clientY: 5, pointerId: 1 });
    expect(view.queryByRole("button", { name: "Back" })).toBeNull();
  });

  it("has no place when there is none", async () => {
    const view = await viewOf(lab, { ask: null });
    expect(view.q("[data-ask-sign]")).toBeNull();
    expect(useAttention.getState().where).toBeNull();
  });
});

describe("while an answer is pointed at", () => {
  it("nothing that stands moves, and neither does the ground, whatever the answer brings", async () => {
    const view = await viewOf(lab);
    const [stood, seen] = [view.stands(), view.camera()];
    for (const option of lab.asks.flatMap((a) => a.options)) {
      await view.show(lab, { does: option.changes });
      expect(view.stands()).toEqual(stood);
      expect(view.camera()).toBe(seen);
    }
  });

  it("what would come stands there with its name", async () => {
    const view = await viewOf(lab, { does: [{ do: "point_add", id: "x", area: first.area, name: "A new thing", text: "" }] });
    expect(view.all('.lm-say-ghost[data-how="new"]')).toHaveLength(1);
    expect(view.q('.lm-say-word[data-how="new"]')!.textContent).toBe("A new thing");
  });

  it("an area that would come has its name and what stands in it", async () => {
    const view = await viewOf(lab, {
      does: [
        { do: "area_add", id: "n", name: "Weather", about: "" },
        { do: "point_add", id: "x", area: "n", name: "Rain", text: "" },
      ],
    });
    expect(view.q(".lm-say-head")!.textContent).toContain("Weather");
    expect(view.q('.lm-say-word[data-how="new"]')!.textContent).toBe("Rain");
  });

  it("and becomes real just there, name and all, without moving anything else", async () => {
    const does: LabChange[] = [
      { do: "area_add", id: "n", name: "Weather", about: "" },
      { do: "point_add", id: "x", area: "n", name: "Rain", text: "" },
      { do: "point_add", id: "y", area: first.area, name: "A new thing", text: "" },
    ];
    const view = await viewOf(lab, { does });
    await rest();
    const stood = view.stands();
    const ghost = (id: string) => view.q(`.lm-say-ghost[data-ghost-of="${id}"]`)!.style.transform;
    const [x, y] = [ghost("x"), ghost("y")];
    const like = lab.points[0]!;
    const add = (id: string, area: string, name: string) => ({ ...like, id, area, name, text: "" });
    await view.show({ ...lab, rev: lab.rev + 1, areas: [...lab.areas, { ...lab.areas[0]!, id: "n", name: "Weather" }], points: [...lab.points, add("x", "n", "Rain"), add("y", first.area!, "A new thing")] }, {});
    expect(view.stands()).toEqual({ ...stood, x, y });
  });

  it("what gets other words shows the new ones, and what goes is crossed out", async () => {
    const view = await viewOf(lab, {
      does: [
        { do: "point_change", id: first.id, name: "Said anew" },
        { do: "point_out", id: second.id, why: "" },
      ],
    });
    expect(view.q('.lm-say-word[data-how="changed"]')!.textContent).toBe("Said anew");
    expect(view.q(`[data-thing="${second.id}"] [data-sign="ghost-out"]`)).not.toBeNull();
  });

  it("what would have to be looked at again gets its tab", async () => {
    const under = lab.links.find((l) => l.on !== l.point)!;
    const view = await viewOf(lab, { does: [{ do: "point_change", id: under.on, name: "Said anew" }] });
    expect(view.q(`.lm-say-ghost[data-ghost-of="${under.point}"][data-how="again"] [data-sign="again"]`)).not.toBeNull();
  });

  it("what would no longer fit gets a red tie and its reason", async () => {
    const view = await viewOf(lab, { does: [{ do: "clash", a: first.id, b: second.id, why: "Both want the same hour" }] });
    expect(view.all('[data-is="clash"]')).toHaveLength(1);
    expect(view.q('.lm-say-word[data-how="clash"]')!.textContent).toBe("Both want the same hour");
  });

  it("what lies outside the window is said at its edge, by name and how many more", async () => {
    const view = await viewOf(lab);
    await where();
    const held = new Set(lab.links.map((l) => l.on));
    const far = lab.points.filter((p) => !held.has(p.id) && !view.q(`[data-thing="${p.id}"]`)).slice(0, 3);
    await view.show(lab, { does: far.map((p) => ({ do: "point_change", id: p.id, name: `New ${p.name}` })) });
    const said = view.all(".lm-say-edge").map((e) => e.textContent!);
    expect(said.length).toBeGreaterThan(0);
    const more = said.reduce((n, s) => n + 1 + Number(/and (\d+) more/.exec(s)?.[1] ?? 0), 0);
    expect(more).toBe(3);
    expect(said[0]).toContain("New ");
  });

  it("that nothing changes is said too", async () => {
    const view = await viewOf(lab, { does: [] });
    expect(view.q('.lm-say-word[data-how="sum"]')!.textContent).toBe("Nothing in the design changes.");
  });
});

it("a question that touches nothing there is stands beside the middle", async () => {
  const alone: LabAsk = { ...ask, id: "q_alone", touches: [] };
  const view = await viewOf({ ...lab, asks: [alone] } as Lab);
  expect(view.all("[data-ask-sign]")).toHaveLength(1);
});

describe("somebody who hears it", () => {
  const heard = (view: Awaited<ReturnType<typeof viewOf>>, of: string) => view.q(`[data-heard="${of}"]`)!.textContent;
  it("is told by name what her question touches", async () => {
    const view = await viewOf(lab);
    const names = ask.touches.flatMap((id) => [...lab.points, ...lab.areas].find((x) => x.id === id)?.name ?? []);
    expect(heard(view, "stands")).toContain("Her question is about");
    expect(heard(view, "stands")!.replace(/[\u2066-\u2069]/g, "")).toContain(names[0]!);
    expect(view.q("[data-heard]")!.getAttribute("role")).toBe("status");
  });
  it("is told what an answer would do, and nothing again when it is left", async () => {
    const view = await viewOf(lab);
    const stands = heard(view, "stands");
    await view.show(lab, { does: [{ do: "point_add", id: "x", area: first.area!, name: "A", text: "" }, { do: "point_add", id: "y", area: first.area!, name: "B", text: "" }] });
    expect(heard(view, "does")).toBe("Adds 2 points.");
    expect(heard(view, "stands")).toBe(stands);
    await view.show(lab);
    expect([heard(view, "does"), heard(view, "stands")]).toEqual(["", stands]);
  });
  it("is told by name what she did by herself, and it is not told again as it is seen", async () => {
    const view = await viewOf(lab, { ask: null });
    const added = { ...lab, rev: lab.rev + 1, points: [...lab.points, { ...first, id: "x", name: "A new thing" }] };
    await view.show(added, { ask: null });
    expect(heard(view, "stands")!.replace(/[\u2066-\u2069]/g, "")).toBe("She has worked on A new thing.");
    await view.show(added, { ask: null, picked: "x" });
    expect(heard(view, "stands")).toContain("A new thing");
  });
});
