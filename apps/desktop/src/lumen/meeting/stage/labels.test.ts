import { beforeEach, describe, expect, it } from "vitest";
import type { Box, LabelId, Point, Stage, Twin } from "../types";
import { Labels, type LabelsNow } from "./labels";

const IDS: readonly LabelId[] = ["mind", "form", "hear", "twin", "light", "voice", "tone", "habit"];
const WIDE = 140;
const HIGH = 38;

let holder: HTMLElement;
let svg: SVGSVGElement;

/** One label as the page writes it. Without a layout here, it says itself where it is. */
function put(id: LabelId, at: string, marks: Record<string, string> = {}): HTMLElement {
  const el = holder.querySelector<HTMLElement>(`[data-label="${id}"]`)!;
  el.dataset.at = at;
  for (const [k, v] of Object.entries(marks)) el.dataset[k] = v;
  return el;
}
const moved = (el: HTMLElement): Point => {
  const [, x, y] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(el.style.transform) ?? [];
  return [Number(x ?? 0), Number(y ?? 0)];
};
const wire = (id: LabelId, copy = 0) => svg.querySelectorAll<SVGGElement>(`[data-wire="${id}"]`)[copy]!;

/** She stands in the middle of a window of 1280 to 720, ten px for one unit of her world. */
const stage = (form: "breath" | null = "breath", y = 260) =>
  ({
    form,
    ring: () => ({ x: 640, y, rx: 130, ry: 160 }),
    at: ([u, v]: Point) => [640 + u * 10, y - v * 10],
    css: (u: number, v: number) => [640 + u * 10, y - v * 10],
  }) as unknown as Stage;
const twin = (box: Box | null = null) => ({ box, at: (u: number, v: number) => [box!.left + u * 200, box!.top + v * 240] }) as unknown as Twin;
const now = (more: Partial<LabelsNow> = {}): LabelsNow => ({ stage: stage(), twin: twin(), twinShows: 0, words: null, pane: null, ...more });

beforeEach(() => {
  document.body.innerHTML = `<div id="holder" style="padding: 52px 0 60px">${IDS.map((id) => `<button data-label="${id}" data-at=""></button>`).join("")}</div>`;
  holder = document.querySelector("#holder")!;
  holder.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
  for (const el of holder.querySelectorAll<HTMLElement>("button")) {
    el.getBoundingClientRect = () => new DOMRect(...moved(el), WIDE, HIGH);
  }
  svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  document.body.append(svg);
});

function made(calm = true): Labels {
  const labels = new Labels(holder, svg, calm);
  labels.move(0.016, now());
  labels.measure();
  return labels;
}

describe("the labels", () => {
  it("stand on their wires, those of the left side to the left of her", () => {
    const [mind, voice] = [put("mind", "set"), put("voice", "open")];
    made().move(0.016, now());
    const [x, y] = moved(mind);
    expect(mind.dataset.side).toBe("left");
    // at the height of the part it names, with its foot on the wire
    expect(y + HIGH).toBeCloseTo(260 - 110 + 0.5);
    expect(wire("mind").querySelector("path")!.getAttribute("d")).toMatch(new RegExp(`^M${x} ${y + HIGH}L`));
    expect(voice.dataset.side).toBe("right");
    // its right edge is where its wire begins
    expect(wire("voice").querySelector("path")!.getAttribute("d")).toMatch(new RegExp(`^M${moved(voice)[0] + WIDE} `));
  });

  it("give their marks to their wires, and nothing else", () => {
    put("mind", "set", { lit: "" });
    put("tone", "open", { now: "" });
    made().move(0.016, now());
    const marks = (id: LabelId) => ["data-at", "data-lit", "data-now"].map((m) => wire(id).getAttribute(m));
    expect(marks("mind")).toEqual(["set", "", null]);
    expect(marks("tone")).toEqual(["open", null, ""]);
    expect(marks("form")).toEqual(["", null, null]);
    for (const el of svg.querySelectorAll("path, circle")) {
      for (const look of ["stroke", "fill", "opacity", "style"]) expect(el.hasAttribute(look)).toBe(false);
    }
  });

  it("have no wire while nobody stands there", () => {
    const mind = put("mind", "set");
    const labels = made();
    labels.move(0.016, now({ stage: stage(null) }));
    expect(wire("mind").getAttribute("data-at")).toBe("");
    expect(moved(mind)[0]).toBeGreaterThan(0);
  });

  it("keep out of her words and of the strip at the top", () => {
    const left = ["mind", "form", "hear", "twin"] as const;
    const all = left.map((id) => put(id, "set"));
    const feet = () => all.map((el) => moved(el)[1] + HIGH);
    const labels = made();
    labels.move(0.016, now({ words: { left: 300, right: 900, top: 300, bottom: 350 } }));
    expect(Math.max(...feet())).toBeLessThanOrEqual(300);
    expect(feet()).toEqual([...feet()].sort((a, b) => a - b));
    // she stands so high that the wire of her mind runs behind the strip
    labels.move(0.016, now({ stage: stage("breath", 150) }));
    expect(Math.min(...feet()) - HIGH).toBeGreaterThanOrEqual(52);
    expect(feet()).toEqual([...feet()].sort((a, b) => a - b));
  });

  it("go to the left side when the twin stands on the right, and the twin has two of its own", () => {
    const beside = twin({ left: 800, right: 1000, top: 100, bottom: 340 });
    const [voice, habit] = [put("voice", "set"), put("habit", "set")];
    const labels = made();
    expect(moved(habit)[0]).toBeLessThan(-1000);
    labels.move(0.016, now({ twin: beside, twinShows: 1 }));
    expect(voice.dataset.side).toBe("left");
    expect(habit.dataset.side).toBe("right");
    expect(wire("habit").querySelector("circle")!.getAttribute("cx")).toBe("940");
  });

  it("draw their wires once more in the light of a window she stands in", () => {
    put("mind", "set");
    const labels = made();
    const copies = wire("mind", 1).parentElement!;
    expect(copies.getAttribute("display")).toBe("none");
    labels.move(0.016, now({ pane: { light: "night", x: 640, y: 260, rx: 120, ry: 150 } }));
    expect(copies.hasAttribute("display")).toBe(false);
    expect(copies.getAttribute("data-palette")).toBe("lumen");
    expect(wire("mind", 1).querySelector("path")!.getAttribute("d")).toBe(wire("mind").querySelector("path")!.getAttribute("d"));
    labels.move(0.016, now());
    expect(copies.getAttribute("display")).toBe("none");
    expect(wire("mind").parentElement!.hasAttribute("clip-path")).toBe(false);
  });

  it("are found again when the page has drawn them anew", () => {
    put("mind", "set");
    const labels = made();
    holder.querySelector('[data-label="mind"]')!.remove();
    labels.move(0.016, now());
    expect(wire("mind").getAttribute("data-at")).toBe("");
    const again = document.createElement("button");
    Object.assign(again.dataset, { label: "mind", at: "set" });
    holder.append(again);
    labels.move(0.016, now());
    expect(wire("mind").getAttribute("data-at")).toBe("set");
  });

  it("are left as they were found", () => {
    const mind = put("mind", "set");
    const labels = made();
    labels.move(0.016, now());
    labels.dispose();
    expect(mind.style.transform).toBe("");
    expect(mind.dataset.side).toBeUndefined();
    expect(svg.childElementCount).toBe(0);
  });
});
