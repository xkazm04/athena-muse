// The stage with a graphics card that only pretends, and with forms that draw nothing. No picture shows at a glance
// what is looked at here: that she comes back with the card, that one who breaks takes nobody with her, and that a
// stage at rest really rests, but not before all of it is seen.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInThisContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetPictures } from "../../athenas/files";
import { readShelf, resetShelf, standOf, wears } from "../../athenas/shelf";
import { frameOf } from "../../athenas/place";
import { cardFor, fakeDaemon, ID, placesOf } from "../../athenas/testing/packages";
import type { AthenaForm, VoiceNow } from "../types";
import type { Vector } from "./signals";
import { createStage, type DrawnStage } from "./stage";

const SIGNAL = readFileSync(resolve(__dirname, "../../../../public/athenas/signal.js"), "utf8");
const SILENT: VoiceNow = { t: null, loud: 0, wave: new Float32Array(200), talking: false, track: null };
const SEEN = { show: 1, ringA: 1, fan: 1, field: 1, zoom: 42 };

let canvas: HTMLCanvasElement;
let stage: DrawnStage;
/** The card: is it gone, may it be had again, does it break, and how often was something drawn. */
let card: { lost: boolean; again: boolean; breaks: boolean; draws: number };
/** Every form that was made, and what she was asked to do. */
let made: Partial<Record<AthenaForm, ReturnType<typeof form>>>;
let string = 360;

const form = () => ({ step: vi.fn(), draw: vi.fn(), reset: vi.fn(), free: vi.fn() });

/** Giving the card away and getting it back, with the rules browsers have for it: a lost card hands out nothing, not
 *  even this, and only somebody who asked for it when it was lost can have it again. */
const away = {
  loseContext() {
    const e = new Event("webglcontextlost", { cancelable: true });
    card.lost = true;
    queueMicrotask(() => {
      canvas.dispatchEvent(e);
      card.again = e.defaultPrevented;
    });
  },
  restoreContext() {
    if (!card.lost || !card.again) throw new Error("this card cannot be had again");
    queueMicrotask(() => {
      card.lost = false;
      canvas.dispatchEvent(new Event("webglcontextrestored"));
    });
  },
};

/** Answers everything, and has nothing to show. */
function pretend(): WebGL2RenderingContext {
  const names = new Map<string, number>();
  const constant = (name: string) => names.get(name) ?? names.set(name, names.size + 1).get(name)!;
  const own: Record<string, unknown> = {
    drawingBufferWidth: 1280,
    drawingBufferHeight: 720,
    isContextLost: () => card.lost,
    getExtension: (name: string) => (name === "WEBGL_lose_context" && !card.lost ? away : null),
    getAttachedShaders: () => [],
    getProgramParameter: (_: unknown, what: number) => (what === constant("ACTIVE_UNIFORMS") ? 0 : true),
    drawArrays() {
      if (card.breaks) throw new Error("the card is broken");
      card.draws += 1;
    },
  };
  const answer = (t: typeof own, k: string) => (k in t ? t[k] : /^[A-Z0-9_]+$/.test(k) ? constant(k) : () => ({}));
  return new Proxy(own, { get: (t, k) => answer(t, String(k)) }) as unknown as WebGL2RenderingContext;
}

const page = window as unknown as { AVATAR: Record<string, unknown>; Kit: unknown; Matter: unknown };
page.AVATAR = {};
page.Kit = { mine: () => ({ ready: async () => {} }) };
runInThisContext(SIGNAL);

/** Glass is two, as most of the real ones are, and her form for the day takes for ever. The others are one. */
const definition = (who: AthenaForm) => ({
  w: 1122,
  h: 1402,
  lights: ["night", "dusk", "day"],
  ...(who === "glass" ? { only: { night: [], day: [] } } : {}),
  make: (_: unknown, { look }: { look: string }) => (who === "glass" && look === "day" ? new Promise(() => {}) : Promise.resolve((made[who] = form()))),
});

/** The files of the forms: each says who she is, as the real ones do, and is there a moment later. */
function files(): void {
  vi.spyOn(document.head, "append").mockImplementation((...all) => {
    for (const s of all as HTMLScriptElement[]) {
      const who = /beings\/(\w+)\/being\.js/.exec(s.src)?.[1] as AthenaForm | undefined;
      if (who) page.AVATAR[who] = definition(who);
      queueMicrotask(() => s.onload?.(new Event("load")));
    }
  });
}

/** So many seconds of pictures, as the scene draws them. Says how often the card was used. */
function go(seconds: number): number {
  const before = card.draws;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const now = { voice: SILENT, you: 0, string, goal: string };
    stage.move(1 / 60, now);
    if (!stage.resting) stage.paint(1 / 60, now);
  }
  return card.draws - before;
}
const on = async (who: AthenaForm) => {
  await stage.have(who);
  stage.wear(who);
  go(3);
};
const settled = () => new Promise<void>((done) => setTimeout(done, 0));

beforeEach(() => {
  card = { lost: false, again: false, breaks: false, draws: 0 };
  made = {};
  string = 360;
  files();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  canvas = document.createElement("canvas");
  const gl = pretend();
  vi.spyOn(canvas, "getContext").mockReturnValue(gl);
  stage = createStage(canvas, { light: "night", calm: false });
  stage.size(1280, 720, 1);
  stage.jump(SEEN);
});
afterEach(async () => {
  // a stage gives its card back a little later: here, not when the window of these tests is already gone
  vi.useFakeTimers();
  stage.dispose();
  vi.runAllTimers();
  vi.useRealTimers();
  await settled();
  vi.restoreAllMocks();
});

describe("the stage", () => {
  it("is not shown before something is drawn on it", async () => {
    expect(canvas.style.visibility).toBe("hidden");
    await on("breath");
    expect(canvas.style.visibility).toBe("");
    expect(stage.form).toBe("breath");
    expect(stage.awake).toBeGreaterThan(0.95);
    expect(made.breath!.draw).toHaveBeenCalled();
  });

  it("rests when nobody is there, and is drawn again for whatever changes", () => {
    go(3);
    expect(go(1)).toBe(0);
    string = 500;
    expect(go(3)).toBeGreaterThan(0);
    expect(go(1)).toBe(0);
    for (const change of [() => stage.setLight("day", true), () => stage.size(1700, 960, 1), () => stage.to({ ringA: 0.4 })]) {
      change();
      expect(go(4)).toBeGreaterThan(0);
      expect(go(1)).toBe(0);
    }
  });

  it("never rests while she is there", async () => {
    await on("breath");
    expect(go(0.5)).toBeGreaterThan(0);
  });
});

describe("a light that comes before her form for it", () => {
  it("leaves her in a window of the light she came from", async () => {
    stage.setLight("dusk", true);
    await on("glass");
    expect(stage.pane).toBeNull();
    stage.setLight("day", true);
    go(0.5);
    expect(stage.pane).toBe("dusk");
    expect(stage.windowBox()!.ry).toBeGreaterThan(stage.windowBox()!.rx);
    const told = made.glass!.step.mock.lastCall as unknown as [Vector];
    expect(told[0].light).toEqual({ night: 0, dusk: 1, day: 0 });
    // the night is hers as well: there is no window to stand in
    stage.setLight("night", true);
    go(0.1);
    expect(stage.pane).toBeNull();
  });
});

describe("a form that breaks", () => {
  it("leaves alone: the ground closes behind her, and the others can still come", async () => {
    await on("breath");
    made.breath!.draw.mockImplementation(() => {
      throw new Error("she broke");
    });
    expect(() => go(0.1)).not.toThrow();
    expect(stage.form).toBeNull();
    expect(made.breath!.free).toHaveBeenCalledOnce();
    // the oval she had taken the place of comes back, and only then is it quiet
    expect(go(1)).toBeGreaterThan(0);
    go(2);
    expect(go(1)).toBe(0);
    await expect(stage.have("breath")).rejects.toThrow("she broke");
    await on("stone");
    expect(stage.form).toBe("stone");
  });

  it("may break while she takes over from somebody else", async () => {
    await on("breath");
    await stage.have("stone");
    made.stone!.step.mockImplementation(() => {
      throw new Error("she broke");
    });
    stage.wear("stone");
    expect(() => go(3)).not.toThrow();
    expect(stage.turning).toBe(false);
    await on("breath");
    expect(stage.form).toBe("breath");
  });
});

describe("somebody who was given back", () => {
  it("is not drawn any more in the last picture of the change", async () => {
    await on("breath");
    await stage.have("stone");
    stage.wear("stone");
    go(0.1);
    stage.keep("stone");
    // hardly to be seen any more, nobody waits for the other one to be awake: the change is over in the same picture
    // in which the first one goes
    stage.jump({ show: 0.2 });
    go(4);
    const [first] = made.breath!.free.mock.invocationCallOrder;
    expect(first).toBeDefined();
    for (const does of [made.breath!.step, made.breath!.draw]) expect(Math.max(...does.mock.invocationCallOrder)).toBeLessThan(first!);
  });
});

describe("an Athena out of a package", () => {
  const being = vi.fn();
  beforeEach(() => {
    window.localStorage.clear();
    resetShelf();
    forgetPictures();
    being.mockReset();
    being.mockImplementation(() => definition(ID));
    page.Matter = { files: [], being };
  });
  const chosen = async (daemon = fakeDaemon()) => {
    wears(ID);
    await readShelf();
    return daemon;
  };

  it("stands there like any other, drawn from her numbers and the bytes of her picture", async () => {
    const daemon = await chosen();
    await on(ID);
    expect(stage.form).toBe(ID);
    expect(made[ID]!.draw).toHaveBeenCalled();
    expect(daemon.asked).toEqual([`${ID}/manifest.json`, `${ID}/look.webp`]);
    const [manifest, picture] = being.mock.lastCall as [{ id: string }, unknown];
    expect(manifest.id).toBe(ID);
    expect(ArrayBuffer.isView(picture)).toBe(true);
  });

  it("fills the small round window with her face, wherever that is in her picture", async () => {
    await chosen();
    stage.size(72, 84, 1);
    stage.through = true;
    await on(ID);
    const [x, y, half] = frameOf(placesOf());
    const [left, top, k] = (made[ID]!.draw.mock.lastCall as [unknown, { to: [number, number, number] }])[1].to;
    expect(left + x * k).toBeCloseTo(36, 0);
    expect(Math.abs(top + y * k - 42)).toBeLessThan(1.5); // she breathes
    expect(2 * half * k).toBeGreaterThan(65);
    expect(2 * half * k).toBeLessThanOrEqual(72.01);
  });

  it.each([
    ["is not on this computer", () => fakeDaemon([])],
    ["is broken", () => fakeDaemon([cardFor(undefined, { broken: "no" })])],
    ["has no picture", () => fakeDaemon([cardFor()], { [ID]: {} })],
    ["brings a program of her own", () => fakeDaemon([cardFor(undefined, { trust: "signed", matter: undefined })])],
    ["is made of something this version cannot draw", () => fakeDaemon([cardFor(undefined, { matter: "glass" as never })])],
  ])("gives an empty stage to the default when she %s", async (_, daemon) => {
    await chosen(daemon());
    await on(ID);
    expect(stage.form).toBe("flock");
    expect(standOf(ID).who).toBe("flock");
    expect(made[ID]).toBeUndefined();
  });

  it("does not send away whoever stands there when she cannot come", async () => {
    await chosen(fakeDaemon([]));
    await on("stone");
    await expect(stage.have(ID)).rejects.toThrow();
    go(1);
    expect(stage.form).toBe("stone");
  });

  it("is followed by the default when she breaks while she stands there, and the page goes on", async () => {
    await chosen();
    await on(ID);
    made[ID]!.draw.mockImplementation(() => {
      throw new Error("she broke");
    });
    expect(() => go(0.1)).not.toThrow();
    await settled();
    go(3);
    expect(stage.form).toBe("flock");
    expect(standOf(ID)).toEqual({ who: "flock", why: "broken" });
  });

  it("stands there herself again once she can be had", async () => {
    const daemon = await chosen(fakeDaemon([]));
    await on(ID);
    expect(stage.form).toBe("flock");
    daemon.cards = [cardFor()];
    await readShelf();
    await on(ID);
    expect(stage.form).toBe(ID);
  });
});

describe("a card that breaks", () => {
  it("takes everybody off, gives back what was theirs, and says so to whoever asks next", async () => {
    await on("breath");
    await stage.have("stone");
    card.breaks = true;
    expect(() => go(0.1)).not.toThrow();
    expect(stage.form).toBeNull();
    expect(canvas.style.visibility).toBe("hidden");
    expect(made.breath!.free).toHaveBeenCalledOnce();
    expect(made.stone!.free).toHaveBeenCalledOnce();
    await expect(stage.have("frost")).rejects.toThrow("cannot draw her");
  });
});

describe("a card that drops out", () => {
  const drops = async () => {
    away.loseContext();
    await settled();
  };
  const comes = async () => {
    away.restoreContext();
    await settled();
  };

  it("brings her back with it, and she can be seen", async () => {
    await on("breath");
    await drops();
    expect(stage.form).toBeNull();
    expect(canvas.style.visibility).toBe("hidden");
    expect(go(0.5)).toBe(0);
    await comes();
    go(3);
    expect(stage.form).toBe("breath");
    expect(stage.awake).toBeGreaterThan(0.95);
    expect(canvas.style.visibility).toBe("");
  });

  it("is waited for by whoever is asked for meanwhile", async () => {
    await drops();
    const had = vi.fn();
    void stage.have("stone").then(had);
    await settled();
    expect(had).not.toHaveBeenCalled();
    await comes();
    expect(had).toHaveBeenCalled();
  });

  it("is given back by a stage that closes, unless the same window opens again at once", async () => {
    await on("breath");
    vi.useFakeTimers();
    stage.dispose();
    // what is left of it is black, and must not be seen over a page by day
    expect(canvas.style.visibility).toBe("hidden");
    stage = createStage(canvas, { light: "night", calm: false });
    vi.runAllTimers();
    expect(card.lost).toBe(false);
    stage.dispose();
    vi.runAllTimers();
    expect(card.lost).toBe(true);
    vi.useRealTimers();
  });

  it("can be had again by the same window long after it was given back", async () => {
    await on("breath");
    vi.useFakeTimers();
    stage.dispose();
    vi.runAllTimers();
    vi.useRealTimers();
    await settled();
    expect(card.lost).toBe(true);
    stage = createStage(canvas, { light: "day", calm: false });
    stage.size(1280, 720, 1);
    stage.jump(SEEN);
    await on("breath");
    expect(stage.form).toBe("breath");
    expect(canvas.style.visibility).toBe("");
  });

  it("does not come back into a stage that is closed", async () => {
    await on("breath");
    await drops();
    stage.dispose();
    await comes();
    expect(stage.form).toBeNull();
    expect([canvas.width, canvas.style.visibility]).toEqual([1, "hidden"]);
  });
});
