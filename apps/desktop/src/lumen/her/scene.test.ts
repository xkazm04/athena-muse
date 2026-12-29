// She in the app, over a stage that draws nothing and remembers what it was asked for: one of her, wherever her seat
// is, and a clock that stops.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quietLine, quietStage } from "../meeting/testing/quiet";
import type { AthenaForm, Sheet, VoiceNow } from "../meeting/types";
import { resetHold, useHear } from "../voice/hold";
import { createHer, type Her } from "./scene";

const made = vi.hoisted(() => ({ stage: null as unknown, line: null as unknown, voice: null as unknown }));
vi.mock("../meeting/stage/stage", () => ({ createStage: () => made.stage }));
vi.mock("../meeting/stage/line", () => ({ createLine: () => made.line }));
vi.mock("./heard", () => ({
  Heard: class {
    now = () => made.voice;
    dispose() {}
  },
}));

const drawnStage = () => Object.assign(quietStage("night"), { size: vi.fn(), move: vi.fn(), paint: vi.fn(), dispose: vi.fn(), detail: 0, soft: false, drawing: false, resting: false, words: vi.fn(), look: vi.fn(), pointer: vi.fn() });
const drawnLine = () => Object.assign(quietLine(), { size: vi.fn(), frame: vi.fn(), light: vi.fn(), dispose: vi.fn(), pointer: vi.fn(), leave: vi.fn(), flat: vi.fn(), plain: false, goal: 400 });

let stage: ReturnType<typeof drawnStage>;
let line: ReturnType<typeof drawnLine>;
let her: Her;
let seen: string[];
let missing: AthenaForm[];
/** Every seat tells when its size changes. */
let resized: (() => void)[];

function make(calm = false): Her {
  made.stage = stage = drawnStage();
  made.line = line = drawnLine();
  return (her = createHer({ light: "night", calm, seen: (s) => seen.push(s), missing: (f) => missing.push(f) }));
}
function seat(w = 1280, h = 800): HTMLElement {
  const el = document.createElement("div");
  Object.defineProperties(el, { clientWidth: { value: w, configurable: true }, clientHeight: { value: h, configurable: true } });
  document.body.append(el);
  return el;
}
const go = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
/** How many pictures of her were drawn in so many seconds. */
async function pictures(seconds: number): Promise<number> {
  stage.paint.mockClear();
  await go(seconds);
  return stage.paint.mock.calls.length;
}
const goal = (key: Parameters<typeof stage.now>[0]) => stage.now(key);

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(tell: () => void) {
        resized.push(tell);
      }
      observe() {}
      disconnect() {}
    },
  );
  resetHold();
  made.voice = null;
  [seen, missing, resized] = [[], [], []];
  make();
});
afterEach(() => {
  her.dispose();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("her seat", () => {
  it("is one at a time: she goes from home to the corner, and what is not needed there stays behind", async () => {
    const [home, corner] = [seat(), seat(72, 84)];
    her.sit("home", home, { line: 0.64, her: { eyeX: 0.5 } });
    expect(home.querySelectorAll("canvas")).toHaveLength(2);
    expect([stage.through, goal("lineY"), line.y]).toEqual([false, 0.64, 512.5]);
    expect(stage.size).toHaveBeenLastCalledWith(1280, 800, 1);
    her.sit("corner", corner);
    expect(home.children).toHaveLength(0);
    expect(corner.querySelectorAll("canvas")).toHaveLength(1);
    expect([stage.through, goal("field"), goal("ringA")]).toEqual([true, 0, 0]);
    // the page before goes after the next one has come
    her.leave(home);
    expect(her.seat).toBe("corner");
    her.leave(corner);
    expect(her.seat).toBeNull();
    expect(await pictures(5)).toBe(0);
  });

  it("is on her own page too, with her line before the words, and what she says there is only written", async () => {
    const [behind, before, home] = [seat(), seat(), seat()];
    her.sit("avatar", behind, { line: 0.58, her: { eyeX: 0.5 } }, before);
    expect([behind.querySelectorAll("canvas").length, before.querySelectorAll("canvas").length]).toEqual([1, 1]);
    expect([goal("ringA"), goal("veil"), line.goals.her]).toEqual([0, 1, 1]);
    const said = { t: 1, loud: 0.4, wave: new Float32Array(200), talking: true, track: null } satisfies VoiceNow;
    her.says(() => said);
    her.doing("working"); // a turn that runs meanwhile does not take the line from her words
    await go(1);
    expect([stage.move.mock.lastCall![1].voice, line.goals.her]).toEqual([said, 1]);
    her.says(null);
    her.leave(behind);
    her.sit("home", home, { line: 0.64, her: {} });
    expect([home.querySelectorAll("canvas").length, before.children.length, goal("veil"), line.goals.her]).toEqual([2, 0, 0, 0]);
  });

  it("is never empty: something is drawn in the moment she sits down, and again when its size changes", async () => {
    const home = seat();
    her.sit("home", home);
    expect(stage.paint).toHaveBeenCalled();
    Object.defineProperty(home, "clientWidth", { value: 1600 });
    resized.at(-1)!();
    expect(stage.size).toHaveBeenLastCalledWith(1600, 800, 1);
    // hidden, it has no size, and keeps the one it had
    Object.defineProperty(home, "clientWidth", { value: 0 });
    resized.at(-1)!();
    expect(stage.size).toHaveBeenLastCalledWith(1600, 800, 1);
  });

  it("is another one in the same moment when the page changes: she goes there from where she stood, on the canvas she has", async () => {
    const [home, next, corner] = [seat(), seat(), seat(72, 84)];
    her.sit("home", home, { line: 0.64, her: { eyeX: 0.3 } });
    const jumps = vi.spyOn(stage, "jump");
    stage.size.mockClear();
    her.leave(home);
    her.sit("home", next, { line: 0.5, her: { eyeX: 0.7 } });
    expect([stage.goals.eyeX, stage.goals.lineY]).toEqual([0.7, 0.5]);
    expect(next.style.transition).toBe("none"); // nor does she come up again
    expect([jumps.mock.calls.length, line.y]).toEqual([0, 400.5]); // the line of the page is there already
    expect(stage.size).not.toHaveBeenCalled();
    // out of the corner, and after a while without a seat, she is there at once
    her.sit("corner", corner);
    her.leave(corner);
    her.sit("home", home, { line: 0.64, her: { eyeX: 0.3 } });
    expect(jumps).toHaveBeenLastCalledWith({ eyeX: 0.3, lineY: 0.64 });
    expect(stage.size).toHaveBeenLastCalledWith(1280, 800, 1);
    jumps.mockClear();
    her.leave(home);
    await go(1);
    her.sit("home", next, { line: 0.5, her: { eyeX: 0.7 } });
    expect(jumps).toHaveBeenLastCalledWith({ eyeX: 0.7, lineY: 0.5 });
  });

  it("says once that she is there: not before she can be seen", async () => {
    her.sit("home", seat());
    await go(1);
    expect(seen).toEqual([]);
    await her.wear("flock");
    await go(1);
    expect(seen).toEqual(["home"]);
    her.sit("corner", seat(72, 84));
    await go(1);
    expect(seen).toEqual(["home", "corner"]);
  });
});

describe("who she is", () => {
  it("says it when her files cannot be had, and only for the one who is still wanted", async () => {
    let fail!: (e: Error) => void;
    vi.spyOn(stage, "have").mockReturnValueOnce(new Promise((_, no) => (fail = no)));
    her.sit("home", seat());
    const first = her.wear("breath");
    await her.wear("glass");
    fail(new Error("gone"));
    await first;
    expect([missing, stage.worn]).toEqual([[], ["glass"]]);
    stage.missing.add("frost");
    await her.wear("frost");
    expect([missing, stage.worn]).toEqual([["frost"], ["glass"]]);
  });

  it("comes once when the window and her page ask for the same one, and is tried again when she could not be had", async () => {
    const have = vi.spyOn(stage, "have");
    expect(await Promise.all([her.wear("glass"), her.wear("glass")])).toEqual(["here", "here"]);
    expect(have).toHaveBeenCalledTimes(1);
    stage.missing.add("ink");
    expect(await her.wear("ink")).toBe("none");
    stage.missing.clear();
    expect(await her.wear("ink")).toBe("here");
    const late = her.wear("stone");
    expect([await her.wear("glass"), await late]).toEqual(["here", "late"]);
  });

  it("does not turn back into a light that was wanted before the last one", async () => {
    await her.wear("glass");
    let there!: () => void;
    vi.spyOn(stage, "have").mockReturnValueOnce(new Promise<void>((yes) => (there = yes)));
    her.light("day");
    her.light("dusk");
    await go(0);
    there();
    await go(0);
    expect(stage.light).toBe("dusk");
  });

  it("changes the light when her form for it is there, and at once when that cannot be had", async () => {
    let there!: () => void;
    await her.wear("glass");
    const have = vi.spyOn(stage, "have").mockReturnValueOnce(new Promise<void>((yes) => (there = yes)));
    her.light("day");
    await go(1);
    expect(have).toHaveBeenCalledWith("glass", "day");
    expect(stage.light).toBe("night");
    there();
    await go(0);
    expect(stage.light).toBe("day");
    have.mockRejectedValueOnce(new Error("gone"));
    her.light("dusk");
    await go(0);
    expect(stage.light).toBe("dusk");
  });
});

describe("her clock", () => {
  beforeEach(async () => {
    vi.spyOn(Math, "random").mockReturnValue(1); // the longest pause before she moves by herself
    her.sit("home", seat());
    await her.wear("flock");
  });

  it("stops when nobody is there, and goes on with a hand or a key", async () => {
    expect(await pictures(10)).toBeGreaterThan(200);
    await go(12);
    expect(await pictures(5)).toBe(0);
    her.hand(300, 300, false);
    expect(stage.pointer).toHaveBeenLastCalledWith(300, 300, 0.5);
    expect(await pictures(1)).toBeGreaterThan(15);
  });

  it("goes on by itself for a moment, now and then; but not in a window nobody sees", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    await go(20);
    expect(await pictures(21)).toBe(0);
    expect(await pictures(4)).toBeGreaterThan(40);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await go(3);
    expect(await pictures(60)).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(await pictures(1)).toBeGreaterThan(15);
  });

  it("does not stop while she works, listens or speaks", async () => {
    her.doing("working");
    await go(60);
    expect(await pictures(1)).toBeGreaterThan(15);
    expect(goal("think")).toBeGreaterThan(0.5);
    her.doing("resting");
    await go(24);
    expect(await pictures(5)).toBe(0);
    made.voice = { t: 1, loud: 0.5, wave: new Float32Array(200), talking: true, track: null } satisfies VoiceNow;
    her.wake(0);
    await go(60);
    expect(await pictures(1)).toBeGreaterThan(15);
    expect(stage.move.mock.lastCall![1]).toMatchObject({ voice: made.voice });
  });

  it("never runs ahead: a window that was busy or away does not make her jump", async () => {
    await go(1);
    her.wake(60);
    stage.move.mockClear();
    vi.spyOn(performance, "now").mockReturnValue(9e6);
    vi.setSystemTime(9e6);
    await go(0.2);
    for (const [dt] of stage.move.mock.calls) expect(dt).toBeLessThanOrEqual(0.1);
  });

  it("hears the person, but not the room", async () => {
    useHear.setState({ phase: "listening", level: 0.02 });
    her.doing("listening");
    await go(1);
    expect(stage.move.mock.lastCall![1].you).toBe(0);
    useHear.setState({ level: 0.6 });
    await go(1);
    expect(stage.move.mock.lastCall![1].you).toBeGreaterThan(0.5);
  });
});

describe("asked for less movement", () => {
  it("shows every state and stands still, and no hand moves her", async () => {
    her.dispose();
    make(true);
    her.sit("home", seat());
    await her.wear("flock");
    her.doing("working");
    expect(goal("think")).toBeGreaterThan(0.5);
    await go(24);
    expect(await pictures(120)).toBe(0);
    her.hand(300, 300, true);
    expect(stage.pointer).not.toHaveBeenCalled();
    her.engrave({ key: "a", draw: () => () => {} });
    expect([stage.engraved, goal("rel")]).toEqual(["a", 1]);
  });
});

describe("the picture beside her", () => {
  const sheet = (key: string): Sheet => ({ key, draw: () => () => {} });

  beforeEach(() => her.sit("home", seat()));

  it("lies down before the next one rises, and the same one stays", async () => {
    her.engrave(sheet("a"), { rx: 0.7, ry: 0.3, rh: 0.3 });
    expect([stage.engraved, goal("rel"), goal("rx")]).toEqual(["a", 1, 0.7]);
    her.engrave(sheet("a"), { rx: 0.6 } as never);
    expect([goal("rel"), goal("rx")]).toEqual([1, 0.6]); // the window became smaller
    her.engrave(sheet("b"));
    expect([stage.engraved, goal("rel")]).toEqual(["a", 0]);
    await go(0.4);
    expect([stage.engraved, goal("rel")]).toEqual(["b", 1]);
  });

  it("is the last one that was asked for, and none when the page goes", async () => {
    her.engrave(sheet("a"));
    her.engrave(sheet("b"));
    her.engrave(null);
    await go(1);
    expect([stage.engraved, goal("rel")]).toEqual(["a", 0]);
  });
});

it("steps back behind words, and stops where the words go", () => {
  const box = { left: 10, top: 20, right: 300, bottom: 60 };
  her.words(box);
  expect(stage.words).toHaveBeenCalledWith(box);
  expect(goal("veil")).toBe(1);
  her.words(box, true); // and here nothing of her is left behind them
  expect(goal("veil")).toBeGreaterThan(1.1);
  her.words(null);
  expect(goal("veil")).toBe(0);
});

it("leaves nothing behind when she goes", async () => {
  const home = seat();
  her.sit("home", home);
  her.dispose();
  her.dispose();
  expect(home.children).toHaveLength(0);
  expect(stage.dispose).toHaveBeenCalledTimes(1);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(await pictures(60)).toBe(0);
});
