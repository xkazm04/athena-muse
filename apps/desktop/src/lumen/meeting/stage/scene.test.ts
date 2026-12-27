// The scene on a computer that cannot draw her. She is missing then, and everything else goes on: the numbers, the
// places of the labels, the clock, and giving it all back.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene, SceneHow, Sound } from "../types";
import { createScene } from "./scene";

let pictures = new Map<number, FrameRequestCallback>();
let asked = 0;
let time = 0;
/** The screen shows so many seconds of pictures. */
function show(seconds: number, perSecond = 60): void {
  for (let t = 0; t < seconds - 1e-9; t += 1 / perSecond) {
    time += 1000 / perSecond;
    const due = [...pictures.values()];
    pictures.clear();
    for (const draw of due) draw(time);
  }
}
const SILENT = { t: null, loud: 0, wave: new Float32Array(200), talking: false, track: null };
const how: SceneHow = {
  light: "night",
  calm: false,
  sound: { frame: () => SILENT } as unknown as Sound,
  ears: () => ({ on: false, level: 0, wave: null }) as unknown as ReturnType<SceneHow["ears"]>,
};
let scenes: Scene[] = [];

function open(more: Partial<SceneHow> = {}): Scene {
  const at = <T extends Element>(name: string) => document.querySelector<T>(`#${name}`)!;
  const parts = { root: at<HTMLElement>("root"), stage: at<HTMLCanvasElement>("stage"), line: at<HTMLCanvasElement>("line"), twin: at<HTMLCanvasElement>("twin"), labels: at<HTMLElement>("labels"), wires: at<SVGSVGElement>("wires") };
  const scene = createScene(parts, { ...how, ...more });
  scenes.push(scene);
  return scene;
}

beforeEach(() => {
  pictures = new Map();
  scenes = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => {
    pictures.set(++asked, draw);
    return asked;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => pictures.delete(id));
  document.body.innerHTML =
    '<div id="root"><canvas id="stage"></canvas><canvas id="twin"></canvas><svg id="wires"></svg><div id="labels"><button data-label="mind" data-at="set"></button></div><canvas id="line"></canvas></div>';
});
afterEach(() => {
  for (const s of scenes) s.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the scene without a graphics card", () => {
  it("says that she cannot be had, and goes on", async () => {
    const { stage, line } = open();
    await expect(stage.have("breath")).rejects.toThrow("cannot draw her");
    stage.wear("breath");
    stage.to({ eyeX: 0.3, veil: 1 });
    line.goto(300);
    line.word("Anna", { h: 90 });
    show(3);
    expect(stage.form).toBeNull();
    expect([stage.awake, stage.turning, stage.turned]).toEqual([0, false, 99]);
    expect(stage.now("eyeX")).toBeCloseTo(0.3, 2);
    expect(line.y).toBeCloseTo(300, 0);
    expect(line.spelled()).not.toBeNull();
  });

  it("still says where things are", () => {
    const { stage } = open();
    stage.jump({ eyeX: 0.5, eyeY: 0.3, zoom: 50 });
    const [x, y] = stage.css(0, 3.4);
    expect([x, y]).toEqual([innerWidth / 2, innerHeight * 0.3]);
    expect(stage.at([10, 3.4, 0])[0]).toBeGreaterThan(x);
    expect(stage.ring().rx).toBeLessThan(stage.ring().ry);
    expect(stage.windowBox()).toBeNull();
    expect(stage.sleep()).toEqual({});
  });

  it("changes its light, and says how little it draws", () => {
    const scene = open();
    const root = document.querySelector<HTMLElement>("#root")!;
    scene.stage.setLight("day", true);
    show(0.2);
    expect(scene.stage.light).toBe("day");
    expect(root.dataset.lite).toBe("0");
    expect(root.dataset.pane).toBeUndefined();
  });

  it("moves nothing for somebody who asked for that: it is there", () => {
    const { stage, line } = open({ calm: true });
    stage.to({ eyeX: 0.3, veil: 1 });
    line.goto(200);
    show(0.02);
    expect(stage.now("eyeX")).toBe(0.3);
    expect(line.y).toBe(200);
    // what only fades still takes its time
    expect(stage.now("veil")).toBeLessThan(0.5);
  });

  it("goes by the clock, not by how many pictures the computer manages", () => {
    const way = (perSecond: number) => {
      const scene = open();
      show(0.1, perSecond);
      const from = scene.stage.now("zoom");
      scene.stage.to({ zoom: 30 });
      show(0.4, perSecond);
      const share = (scene.stage.now("zoom") - from) / (30 - from);
      scene.dispose();
      return share;
    };
    const quick = way(120);
    // on its way, so that a difference would show
    expect(quick).toBeGreaterThan(0.2);
    expect(quick).toBeLessThan(0.8);
    expect(way(30)).toBeCloseTo(quick, 1);
  });

  it("goes on after one picture that broke", () => {
    let broken = true;
    const scene = open({
      ears: () => {
        if (broken) throw new Error("no ears");
        return how.ears();
      },
    });
    expect(() => show(0.01)).toThrow("no ears");
    broken = false;
    scene.stage.to({ zoom: 30 });
    show(3);
    expect(scene.stage.now("zoom")).toBeCloseTo(30, 1);
  });
});

describe("closing the scene", () => {
  it("gives back every listener, the clock and what it wrote on the page", () => {
    const heard = new Map<string, number>();
    const count = (by: number) =>
      function (this: EventTarget, type: string) {
        heard.set(type, (heard.get(type) ?? 0) + by);
      };
    for (const target of [window, document, HTMLCanvasElement.prototype]) {
      vi.spyOn(target as EventTarget, "addEventListener").mockImplementation(count(1));
      vi.spyOn(target as EventTarget, "removeEventListener").mockImplementation(count(-1));
    }
    // what hears until it is told that it is over is told so
    const over: AbortSignal[] = [];
    vi.mocked(window.addEventListener).mockImplementation(function (type: string, _: unknown, o?: unknown) {
      const { signal } = (o ?? {}) as { signal?: AbortSignal };
      if (signal) over.push(signal);
      else count(1).call(window, type);
    } as typeof window.addEventListener);
    const scene = open();
    show(0.1);
    scene.dispose();
    scene.dispose();
    expect([...heard.values()].every((n) => n === 0)).toBe(true);
    expect(over.length).toBeGreaterThan(0);
    expect(over.every((s) => s.aborted)).toBe(true);
    expect(pictures.size).toBe(0);
    const root = document.querySelector<HTMLElement>("#root")!;
    expect(Object.keys(root.dataset)).toEqual([]);
    expect(document.querySelector("#wires")!.childElementCount).toBe(0);
    for (const c of document.querySelectorAll("canvas")) expect([c.width, c.height]).toEqual([1, 1]);
  });

  it("can be followed by another one on the same page", () => {
    open().dispose();
    const { stage } = open();
    stage.to({ zoom: 30 });
    show(3);
    expect(stage.now("zoom")).toBeCloseTo(30, 1);
  });
});
