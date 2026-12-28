// Read from right to left: the ground is seen as in a mirror, and every place that is told is the one it was. And letters
// at 130 %: a name has a larger box, and a card speaks as soon as this person can read it.
import { act, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { mid } from "../../canvas/camera";
import { readable, saysAt } from "./measure";
import { FAR, farBox } from "./names";
import { sideOf } from "./steps";
import { DESIGNS, aLab, aPoint } from "./testing/designs";
import { mapOf, onAPage, rest } from "./testing/map";
import { branches } from "./looks/branches";
import { islands } from "./looks/islands";
import { pages } from "./looks/pages";

onAPage();
tidy();

const lab = aLab({ points: [aPoint("x", "a"), aPoint("y", "a"), aPoint("o", "b")] });

describe("read from right to left", () => {
  it("shows all of it turned over, and what one reads the right way round", () => {
    const [one, other] = [mapOf(lab), mapOf(lab, { flip: true })];
    expect(other.at("x")).toEqual(one.at("x"));
    const [a, b] = [one.on(one.at("x")), other.on(other.at("x"))];
    expect(b.x - 500).toBeCloseTo(500 - a.x);
    expect(b.y).toBeCloseTo(a.y);
    const world = other.cv.querySelector<HTMLElement>(".lm-cv__world")!;
    expect(world.hasAttribute("data-flip")).toBe(true);
    expect(world.style.transform).toMatch(/scale\(-/);
  });

  it("a card goes where the hand goes, and the place told is one of the same world", () => {
    const onPlace = vi.fn();
    const m = mapOf(lab, { flip: true, onPlace });
    m.api().fly({ ...m.at("x"), z: 0.5 }, { jump: true });
    const was = m.at("x");
    const p = m.on(mid(m.api().at().boxes.get("x")!));
    m.press(m.thing("x"), p, { ctrlKey: true });
    m.pull({ x: p.x + 40, y: p.y }, { ctrlKey: true });
    m.let({ x: p.x + 40, y: p.y });
    expect(onPlace.mock.calls[0]![0].get("x")).toEqual({ x: was.x - 80, y: was.y });
  });

  it("the arrows go to where they point", () => {
    expect([sideOf("ArrowLeft", true), sideOf("ArrowRight", true), sideOf("ArrowUp", true), sideOf("ArrowLeft", false), sideOf("x", true)]).toEqual(["right", "left", "up", "left", undefined]);
  });

  it.each([branches, islands, pages].map((l) => [l.id, l] as const))("every area of %s has its name, and Escape and a press do what they do", async (_, look) => {
    const m = mapOf(DESIGNS.clinic!, { flip: true, look });
    await rest();
    for (const a of DESIGNS.clinic!.areas) expect(m.area(a.id), a.name).toBeTruthy();
    const id = DESIGNS.clinic!.points[0]!.id;
    fireEvent.click(m.thing(id));
    expect(m.thing(id).getAttribute("aria-pressed")).toBe("true");
    act(() => void m.key("Escape"));
    expect(m.thing(id).getAttribute("aria-pressed")).toBe("false");
  });
});

describe("letters at 130 %", () => {
  const measure = (t: string) => t.length * 0.52;
  it("a name over the design has a box that much larger, and is never cut without a sign", () => {
    const [own, large] = [farBox("Offline, only two desks book", measure), farBox("Offline, only two desks book", measure, 1.3)];
    expect(large.w / own.w).toBeGreaterThan(1.2);
    expect(large.h).toBe(2 * Math.round(FAR.line * 1.3) + 2 * FAR.y);
  });
  it("a card says what this person can read, and at 100 % all of it", () => {
    const m = { w: 0, h: 0, lines: 1, textLines: 1, text: 15, alone: { size: 30, lines: 1 } };
    expect([saysAt(m, 0.45), saysAt(m, 0.45, readable(1.3))]).toEqual(["name", "nothing"]);
    expect(saysAt(m, 1, readable(1.3))).toBe("all");
  });
});
