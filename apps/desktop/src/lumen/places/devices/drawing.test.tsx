import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { type Bird, Drawing, flight, outline, risen, turnsOf } from "./Drawing";

afterEach(cleanup);

const GLASS = { x: 11, y: 11, w: 518, h: 298, r: 5 };
const paths = (of: Element) => [...of.querySelectorAll(".lm-dl-flock path")];
/** Every bird is one closed outline. */
const birdsIn = (of: Element) => paths(of).reduce((n, p) => n + p.getAttribute("d")!.split("Z").length - 1, 0);

describe("the birds in a screen", () => {
  it("are all there, in a few paths: each path that fades is a surface of the graphics card", () => {
    const { container, rerender } = render(<Drawing form="desk" look="lit" birds={109} />);
    expect(birdsIn(container)).toBe(109);
    expect(paths(container).length).toBeLessThanOrEqual(6);
    const before = paths(container);

    // it comes forward: the ones that are there stay, and the rest come to them
    rerender(<Drawing form="desk" look="lit" birds={109} near />);
    expect(birdsIn(container)).toBe(230);
    expect(paths(container).length).toBeLessThanOrEqual(12);
    expect(paths(container).slice(0, 6)).toEqual(before);
  });

  it("come one turn after the other", () => {
    const { container } = render(<Drawing form="desk" look="lit" birds={109} />);
    const delays = paths(container).map((p) => parseFloat((p as SVGElement).style.animationDelay));
    expect(new Set(delays).size).toBe(6);
    expect(Math.max(...delays)).toBeLessThan(700);
  });

  it("lie where they fly, turned and as large as they are", () => {
    const at = (b: Bird) => [...outline([b]).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
    expect(at({ x: 100, y: 50, a: 0, s: 1 })[0]).toEqual([110, 49]); // the tip of its beak, 10 before it and 1 above
    expect(at({ x: 100, y: 50, a: 90, s: 2 })[0]).toEqual([102, 70]);
    expect(at({ x: 0, y: 0, a: 0, s: 1 })).toHaveLength(25);
  });

  it("rise with the light of one that is set up, and none that is there comes a second time", () => {
    const { container, rerender } = render(<Drawing form="phone" look="coming" far={0.5} near />);
    const [some, first] = [birdsIn(container), paths(container)];
    expect(some).toBeGreaterThan(0);
    rerender(<Drawing form="phone" look="coming" far={0.7} near />);
    expect(birdsIn(container)).toBeGreaterThan(some);
    expect(paths(container)).toEqual(expect.arrayContaining(first));
    const risen = paths(container);
    rerender(<Drawing form="phone" look="lit" near />);
    expect(birdsIn(container)).toBe(96);
    expect(paths(container)).toEqual(expect.arrayContaining(risen));
  });

  it("are the same ones however they are dealt", () => {
    const all = flight(GLASS, 60, 3);
    const same = (turns: [string, Bird[]][]) => new Set(turns.flatMap(([, birds]) => birds));
    expect(same(turnsOf(all, 40, GLASS))).toEqual(new Set(all));
    expect(same(turnsOf(all, 40, GLASS, [0.3, 1]))).toEqual(new Set(all));
    expect(risen([0.3, 0.7], 0.5)).toEqual([0.3, 0.5]);
  });
});

it("cuts nothing round out of a screen that is round itself", () => {
  const { container } = render(<Drawing form="phone" look="lit" birds={14} />);
  expect(container.querySelector("clipPath rect")!.getAttribute("rx")).toBe("0");
  expect(Number(container.querySelector(".lm-dl-light")!.getAttribute("rx"))).toBeGreaterThan(0);
});
