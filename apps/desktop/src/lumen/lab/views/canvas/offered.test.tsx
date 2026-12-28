// She asks first: each part is answered at its ghost, and the list beside it is the same thing.

import { act, fireEvent, render, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../../lib/api";
import type { Lab, LabOfferPart } from "../../../../lib/contract";
import { DESIGNS } from "../../map/testing/designs";
import { onAPage, rest } from "../../map/testing/map";
import { Offer } from "../../Offer";
import { leftNames, linesOf } from "../../offers";
import { resetLab, useLab } from "../../store";
import { SETTLES } from "./settled";
import { viewOf, withFont } from "./testing/view";

vi.mock("../../../../lib/api", async (real) => ({ ...(await real<typeof import("../../../../lib/api")>()), offerInLab: vi.fn() }));
onAPage();
withFont();

// three areas of it: all of a large design in the small window of a test leaves no room for every part
const whole = DESIGNS.bakery!;
const here = new Set(whole.areas.slice(0, 3).map((a) => a.id));
const points = whole.points.filter((p) => here.has(p.area));
const both = (a: string, b: string) => [a, b].every((id) => points.some((p) => p.id === id));
const base: Lab = { ...whole, areas: whole.areas.filter((a) => here.has(a.id)), points, links: whole.links.filter((l) => both(l.point, l.on)), clashes: [], ideas: [] };
const [first, second] = [base.points[0]!, base.points[1]!];
const part = (id: string, changes: LabOfferPart["changes"], needs?: string[]): LabOfferPart => ({ id, changes, changed: [], ...(needs ? { needs } : {}) });
const PARTS = [
  part("t_area", [{ do: "area_add", id: "a_new", name: "Weather", about: "" }]),
  part("t_rain", [{ do: "point_add", id: "p_rain", area: "a_new", name: "Rain", text: "" }], ["t_area"]),
  part("t_words", [{ do: "point_change", id: first.id, name: "Said anew" }]),
  part("t_out", [{ do: "point_out", id: second.id, why: "" }]),
];
const lab = { ...base, offer: { id: "o", at: "", why: "own", parts: PARTS, basis_rev: 1 } } as Lab;

const open = async () => {
  useLab.setState({ id: lab.space_id, lab });
  return viewOf(lab);
};
const at = (view: Awaited<ReturnType<typeof open>>, id: string) => within(view.q(`.lm-say-part[data-part="${id}"]`)!);
/** The hand moves: what is under it now was seen. */
const move = () => fireEvent.pointerMove(document.body, { movementX: 3 });

beforeEach(() => {
  resetLab();
  vi.mocked(api.offerInLab).mockReset().mockReturnValue(new Promise(() => undefined));
});

describe("what she would change", () => {
  it("stands on the ground all at once, each part with its words and its own Take and Leave", async () => {
    const view = await open();
    expect(view.all(".lm-say-part").map((e) => e.dataset.part).sort()).toEqual(PARTS.map((p) => p.id).sort());
    for (const p of PARTS) expect(at(view, p.id).getAllByRole("button").map((b) => b.textContent)).toEqual(["Take", "Leave"]);
    expect(at(view, "t_words").getByText("Said anew")).toBeTruthy();
    expect(view.all('.lm-say-ghost[data-how="new"]')).toHaveLength(1);
  });

  it("says how many have no room in the window and are answered in the list", async () => {
    const own = { ...whole, offer: lab.offer } as Lab;
    useLab.setState({ id: own.space_id, lab: own });
    const view = await viewOf(own);
    const lost = PARTS.length - view.all(".lm-say-part").length;
    expect(lost).toBe(1);
    expect(view.getByText("1 more to answer in the list.")).toBeTruthy();
  });

  it("says that the list has what has no place on the ground, and never that nothing changes", async () => {
    const order = part("t_order", [{ do: "order", sentence: [{ words: "All of it", areas: base.areas.map((a) => a.id) }], under: [] }]);
    const own = { ...lab, offer: { ...lab.offer!, parts: [order] } } as Lab;
    useLab.setState({ id: own.space_id, lab: own });
    const view = await viewOf(own);
    expect(view.all(".lm-say-part")).toHaveLength(0);
    expect(view.getByText("1 change to answer in the list.")).toBeTruthy();
    expect(view.q('[data-heard="stands"]')!.textContent).toContain("Puts the areas in order under one sentence.");
    expect(view.container.textContent).not.toContain("Nothing in the design changes");
  });

  it("is taken and left at the ghost", async () => {
    const view = await open();
    move();
    fireEvent.click(at(view, "t_words").getByRole("button", { name: /Take/ }), { detail: 1 });
    expect(api.offerInLab).toHaveBeenLastCalledWith(lab.space_id, { take: ["t_words"], leave: [] });
    act(() => useLab.setState({ move: null }));
    fireEvent.click(at(view, "t_out").getByRole("button", { name: /Leave/ }), { detail: 1 });
    expect(api.offerInLab).toHaveBeenLastCalledWith(lab.space_id, { take: [], leave: ["t_out"] });
  });

  it("takes no press that was meant for what stood there before, and one by key at once", async () => {
    const view = await open();
    const take = at(view, "t_words").getByRole("button", { name: /Take/ });
    const now = vi.spyOn(performance, "now");
    const slid = now.mock.results.length ? 0 : performance.now();
    now.mockReturnValue(slid + 10);
    fireEvent.click(take, { detail: 1 });
    expect(api.offerInLab).not.toHaveBeenCalled();
    now.mockReturnValue(slid + SETTLES + 200);
    fireEvent.click(take, { detail: 1 });
    expect(api.offerInLab).toHaveBeenCalledTimes(1);
    act(() => useLab.setState({ move: null }));
    now.mockReturnValue(slid);
    fireEvent.click(take, { detail: 0 });
    expect(api.offerInLab).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  it("says what a part takes along", async () => {
    const view = await open();
    expect(view.q('[data-part="t_rain"]')!.textContent).toContain("Brings Weather with it");
  });

  it("lights in the list what is pointed at on the ground, and the other way round", async () => {
    const view = await open();
    const list = render(<Offer lab={lab} onOffer={() => undefined} />);
    const lines = [...list.container.querySelectorAll<HTMLElement>(".lm-say-line")];
    fireEvent.pointerEnter(view.q('[data-part="t_words"]')!);
    expect(lines.map((l) => l.dataset.lit !== undefined)).toEqual([false, false, true, false]);
    fireEvent.pointerLeave(view.q('[data-part="t_words"]')!);
    fireEvent.pointerEnter(lines[1]!);
    expect(view.all(".lm-say-part[data-lit]").map((e) => e.dataset.part)).toEqual(["t_rain"]);
    expect(view.all(".lm-say-ghost[data-lit]").map((e) => e.dataset.ghostOf)).toEqual(["p_rain"]);
  });

  it("stays where it stood while other parts are answered", async () => {
    const view = await open();
    const stood = view.q('[data-ghost-of="p_rain"]')!.style.transform;
    const less = { ...lab, rev: lab.rev + 1, offer: { ...lab.offer!, parts: PARTS.slice(0, 2) } } as Lab;
    await view.show(less);
    await rest();
    expect(view.q('[data-ghost-of="p_rain"]')!.style.transform).toBe(stood);
  });

  it("steps back while an answer is pointed at", async () => {
    const view = await open();
    await view.show(lab, { does: [] });
    expect(view.all(".lm-say-part")).toHaveLength(0);
  });
});

it("what was left is named", () => {
  const offered = { offer: lab.offer!, done: { t_out: { how: "left" as const, lab }, t_words: { how: "took" as const, lab } }, at: null };
  expect(leftNames(offered, lab)).toEqual([second.name]);
  expect(linesOf(lab, offered).filter((l) => l.done)).toHaveLength(0);
});
