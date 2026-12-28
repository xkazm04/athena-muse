// The name of what is looked at, where its card is too small to say it: all of it can be read, wherever the card stands.
import { act, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { tidy } from "../../../testing/tidy";
import { mid } from "../../canvas/camera";
import { branches } from "./looks/branches";
import { islands } from "./looks/islands";
import { FEW, NEAREST, farBox } from "./names";
import { DESIGNS, aLab, aPoint } from "./testing/designs";
import { HIGH, WIDE, mapOf, onAPage, rest } from "./testing/map";

onAPage();
tidy();

const lab = aLab({ points: [aPoint("x", "a", { name: "A name of some length that needs its room" })] });
const EDGE = 8;

describe.each([
  ["left to right, without her panel", { top: 0, bottom: 44, left: 0, right: 0 }],
  ["left to right, beside her panel", { top: 0, bottom: 44, left: 0, right: 392 }],
  ["right to left, beside her panel", { top: 0, bottom: 44, left: 392, right: 0 }],
] as const)("a name %s", (_how, insets) => {
  it.each([
    ["left", insets.left + 2, 300],
    ["right", WIDE - insets.right - 2, 300],
    ["top", 500, 2],
    ["bottom", 500, HIGH - insets.bottom - 2],
    ["under the panel", insets.left ? 100 : WIDE - 100, 300],
  ])("stands whole in what is free, with its card at the edge: %s", (_side, x, y) => {
    const m = mapOf(lab, { insets });
    const box = m.api().at().boxes.get("x")!;
    const z = 0.1;
    const { size } = m.api().view();
    // the camera under which the card's middle is at (x, y)
    const middle = { x: (insets.left + size.w - insets.right) / 2, y: (insets.top + size.h - insets.bottom) / 2 };
    act(() => m.api().fly({ x: mid(box).x - (x - middle.x) / z, y: mid(box).y - (y - middle.y) / z, z }, { jump: true }));
    expect(m.on(mid(box)).x).toBeCloseTo(x);
    fireEvent.pointerEnter(m.thing("x"));
    const name = m.container.querySelector<HTMLElement>(".lm-lm-name")!;
    const [, tx, ty] = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(name.style.transform)!;
    const n = farBox(lab.points[0]!.name, (words) => words.length / 2);
    const [left, top] = [Number(tx) - n.w / 2, Number(ty) - n.h / 2];
    expect(left).toBeGreaterThanOrEqual(insets.left + EDGE - 0.01);
    expect(left + n.w).toBeLessThanOrEqual(WIDE - insets.right - EDGE + 0.01);
    expect(top).toBeGreaterThanOrEqual(insets.top + EDGE - 0.01);
    expect(top + n.h).toBeLessThanOrEqual(HIGH - insets.bottom - EDGE + 0.01);
  });
});

describe("what was just made", () => {
  it("says its name first, where all is seen, and the cards around it do not lie over it", async () => {
    const lab = DESIGNS.clinic!;
    const light = lab.points.filter((p) => p.area).at(-1)!.id;
    const m = mapOf(lab, { look: islands });
    act(() => m.api().fly({ ...mid(m.api().at().bounds), z: 0.17 }, { jump: true }));
    await rest();
    const names = () => [...m.container.querySelectorAll<HTMLElement>("[data-name]")].map((e) => e.dataset.name);
    expect(names()).not.toContain(light);
    m.again(lab, { marks: { ...m.props.marks, lit: new Set([light]) } });
    expect(names()).toContain(light);
  });
});

describe("what is to be looked at, from far away", () => {
  const many = aLab({ points: ["x", "y", "z", "v", "w"].map((id) => aPoint(id, "a")) });
  const looks = (ids: string[]) => mapOf(many, { again: new Set(ids), look: branches });
  const tabs = (m: ReturnType<typeof looks>) => ["x", "y", "z", "v", "w"].filter((id) => m.thing(id).querySelector(".lm-br-sign"));
  const go = async (m: ReturnType<typeof looks>, z: number) => {
    act(() => m.api().fly({ ...mid(m.api().at().bounds), z }, { jump: true }));
    await rest();
  };
  it("is a tab on each card while there are few, and one number beside the area's name when there are more", async () => {
    const few = looks(["x", "y", "z"]);
    await go(few, 0.15);
    expect(tabs(few)).toEqual(["x", "y", "z"]);
    expect(few.queryByText("3 to look at")).toBeNull();
    few.unmount();
    const more = looks(["x", "y", "z", "v"]);
    await go(more, 0.15);
    expect(tabs(more)).toEqual([]);
    expect(more.getByText("4 to look at")).toBeTruthy();
  });
  it("is said on the cards themselves as soon as they can be read", async () => {
    const m = looks(["x", "y", "z", "v"]);
    await go(m, 0.85);
    expect(m.queryByText("4 to look at")).toBeNull();
    expect(m.getAllByText("Look again")).toHaveLength(4);
  });
});

/** So many areas of four decisions each; `tied` in the last area rest on the first decision of the first one. */
const sized = (areas: number, tied = 0) => {
  const points = Array.from({ length: areas }, (_, a) => Array.from({ length: 4 }, (_, i) => aPoint(`p${a}_${i}`, `a${a}`, { name: `Name ${a} ${i}` }))).flat();
  return aLab({ points, areas: Array.from({ length: areas }, (_, a) => ({ id: `a${a}`, name: `Area ${a}` })), links: points.slice(-4).slice(0, tied).map((p) => ({ point: p.id, on: "p0_0", why: "" })) } as Parameters<typeof aLab>[0]);
};
const calmed = async (lab: ReturnType<typeof aLab>, z: number, props = {}) => {
  const m = mapOf(lab, { look: branches, ...props });
  act(() => m.api().fly({ ...mid(m.api().at().bounds), z }, { jump: true }));
  await rest();
  return { m, names: () => [...m.container.querySelectorAll<HTMLElement>(".lm-lm-name[data-name]")].map((e) => e.dataset.name!) };
};

describe("the whole of a design whose cards cannot be read", () => {
  it("says at most one name in an area, while there are few of them", async () => {
    const { names } = await calmed(sized(FEW), 0.12);
    const areas = names().map((id) => id.split("_")[0]);
    expect(areas.length).toBeGreaterThan(0);
    expect(new Set(areas).size).toBe(areas.length);
  });
  it("says none with more areas, but for what asks to be looked at", async () => {
    const none = await calmed(sized(FEW + 1), 0.2);
    expect(none.names()).toEqual([]);
    none.m.unmount();
    expect((await calmed(sized(FEW + 1), 0.2, { again: new Set(["p2_3"]) })).names()).toEqual(["p2_3"]);
  });
  it("says at once the one the pointer is on", async () => {
    const { m, names } = await calmed(sized(FEW + 1), 0.05);
    fireEvent.pointerEnter(m.thing("p3_2"));
    expect(names()).toEqual(["p3_2"]);
  });
});

describe("what a card is tied to", () => {
  it("is named up to the nearest three, and the rest are a number", async () => {
    const { m, names } = await calmed(sized(3, 4), 0.12);
    fireEvent.pointerEnter(m.thing("p0_0"));
    const tied = names().filter((id) => id !== "p0_0");
    expect(names()).toContain("p0_0");
    expect(tied.length).toBeLessThanOrEqual(NEAREST);
    expect(m.getByText(`and ${4 - tied.length} more`)).toBeTruthy();
    // light and lines stay with all of them
    for (const i of [0, 1, 2, 3]) expect(m.thing(`p2_${i}`).dataset.lit).not.toBe("dim");
  });
});
