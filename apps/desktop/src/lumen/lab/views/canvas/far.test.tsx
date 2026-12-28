// The names the canvas lays over a design in the screen's own size: reckoned here as it draws them, and nothing of hers over them.

import { describe, expect, it } from "vitest";
import { boxToScreen, fit, meet, mid, toScreen } from "../../../canvas/camera";
import type { Seen } from "../../../canvas/Canvas";
import type { View } from "../../../canvas/types";
import { LOOKS } from "../../map/looks";
import { measureAll } from "../../map/measure";
import { sceneOf } from "../../map/scene";
import { stand } from "../../map/stand";
import { DESIGNS } from "../../map/testing/designs";
import { onAPage } from "../../map/testing/map";
import { marksOf } from "../../model";
import { measureIn } from "../../text";
import { useLook } from "../look";
import { reachOf } from "../reach";
import { askedAt, signAt } from "./asked";
import { farOf } from "./far";
import { cornerOn } from "./Ghostly";
import { standAt } from "./walk";
import { viewOf, withFont } from "./testing/view";

onAPage();
withFont();
const NONE: ReadonlySet<string> = new Set();
const measure = measureIn("x");
const spot = (style: string) => /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(style)!.slice(1).map(Number) as [number, number];

describe.each(LOOKS.map((l) => [l.id, l] as const))("%s: names over the design", (id, look) => {
  it.each(Object.entries(DESIGNS))("on %s are where the canvas draws them, and her question's sign is beside them in the window", async (_name, lab) => {
    useLook.setState({ look: id });
    const view = await viewOf(lab);
    const [w, h] = [1000, 800];
    const reach = reachOf(lab);
    const scene = sceneOf(lab, reach);
    const at = stand(null, scene, measureAll(scene.things.values(), look.card, measure), look, new Map()).at;
    const z = Number(/scale\(([\d.]+)\)/.exec(view.camera())![1]);
    const [tx, ty] = spot(view.camera());
    const v: View = { size: { w, h }, insets: { top: 0, right: 0, bottom: 44, left: 0 } };
    const camera = { ...fit(at.bounds, v), z };
    const far = farOf(scene, look, measure, marksOf(lab, { asking: null, fresh: null }), NONE).names({ camera, view: v, distance: "far", box: at.bounds }, at);
    const drawn = view.all(".lm-lm-name").map((e) => spot(e.style.transform));
    expect(far).toHaveLength(drawn.length + view.all(".lm-lm-marked").length);
    if (id === "branches") expect(drawn.length).toBeGreaterThan(0);
    const ours = far.slice(0, drawn.length).map((b) => [mid(b).x * z + tx, mid(b).y * z + ty] as const);
    // which of two equals came first may move one by a few px
    for (const [x, y] of drawn) expect(Math.min(...ours.map(([a, b]) => Math.hypot(a - x, b - y)))).toBeLessThan(6);

    const seen = { x: -tx / z, y: -ty / z, w: w / z, h: (h - 44) / z };
    const ask = lab.asks[0]!;
    const sign = signAt(askedAt(ask, look, scene, at, measure), ask, { look, scene, at, more: far }, z, seen);
    expect(far.filter((b) => meet(b, sign))).toEqual([]);
    expect([sign.x >= seen.x, sign.y >= seen.y, sign.x + sign.w <= seen.x + seen.w, sign.y + sign.h <= seen.y + seen.h]).toEqual([true, true, true, true]);
  });
});

describe("read from right to left", () => {
  const view: View = { size: { w: 1000, h: 800 }, insets: { top: 0, right: 0, bottom: 44, left: 0 }, flip: true };
  it("a card of the screen's own size begins at the corner that is left on the screen, and stands beside its thing in the window", () => {
    const box = { x: 100, y: 50, w: 240, h: 90 };
    expect(cornerOn(box, { view } as Seen)).toEqual({ x: 340, y: 50 });
    expect(cornerOn(box, { view: { ...view, flip: false } } as Seen)).toEqual({ x: 100, y: 50 });
    const { camera, card } = standAt([box], () => ({ things: [], names: [] }), { w: 344, h: 250 }, view);
    const [thing, at] = [boxToScreen(camera, view, box), toScreen(camera, view, card)];
    const drawn = { x: at.x, y: at.y, w: 344, h: 250 };
    expect(meet(drawn, thing)).toBe(false);
    expect([drawn.x >= 0, drawn.y >= 0, drawn.x + drawn.w <= 1000, drawn.y + drawn.h <= 756]).toEqual([true, true, true, true]);
  });
});
