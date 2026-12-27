// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AthenaForm, Light } from "../types";
import { Cast, type Kind, kindOf, type Maker, type Member } from "./cast";
import { Waking } from "./waking";

/** A form without a picture. */
class Dummy implements Member {
  readonly waking = new Waking();
  readonly begin = vi.fn();
  readonly relight = vi.fn();
  readonly free = vi.fn();
  constructor(
    readonly name: string,
    readonly one: boolean,
  ) {}
}

/** Files that arrive when the test lets them. */
class Shelf implements Maker<Dummy> {
  readonly made = new Map<string, Dummy>();
  readonly asked: string[] = [];
  private readonly waiting = new Map<string, { bring: () => void; fail: () => void }>();
  slow = false;

  fetch = vi.fn(async () => {});
  load(form: AthenaForm, kind: Kind): Promise<Dummy> {
    const one = form === "flock";
    const name = one ? form : `${form} ${kind}`;
    this.asked.push(name);
    const make = () => {
      const d = new Dummy(name, one);
      this.made.set(name, d);
      return d;
    };
    if (!this.slow) return Promise.resolve(make());
    return new Promise((bring, fail) => this.waiting.set(name, { bring: () => bring(make()), fail: () => fail(new Error(`no ${name}`)) }));
  }
  async arrives(name: string): Promise<void> {
    this.waiting.get(name)!.bring();
    await settled();
  }
  async fails(name: string): Promise<void> {
    this.waiting.get(name)!.fail();
    await settled();
  }
}
const settled = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

const HERE = { show: 1, calm: false };
let shelf: Shelf;
let cast: Cast<Dummy>;
const open = (light: Light = "night") => {
  shelf = new Shelf();
  cast = new Cast(shelf, light);
};
/** Who is drawn right now, and how much of each. */
const go = (seconds: number, how = HERE) => {
  let parts = cast.move(0, how);
  for (let t = 0; t < seconds; t += 0.05) parts = cast.move(0.05, how);
  return parts;
};
const names = (seconds = 0) => go(seconds).map((p) => p.body.name);
const on = async (form: AthenaForm) => {
  await cast.have(form);
  cast.wear(form, { show: 0, calm: false });
  go(0.1);
};

beforeEach(() => open());

describe("one form after another", () => {
  it("lets nobody leave before the next one is ready", async () => {
    await on("breath");
    shelf.slow = true;
    cast.wear("stone", HERE);
    expect(cast.form).toBe("breath");
    expect(names(3)).toEqual(["breath night"]);
    await shelf.arrives("stone night");
    expect(cast.form).toBe("stone");
    expect(names()).toEqual(["breath night", "stone night"]);
    expect(names(4)).toEqual(["stone night"]);
  });

  it("brings the last pick, not the last to arrive", async () => {
    await on("breath");
    shelf.slow = true;
    cast.wear("stone", HERE);
    cast.wear("sky", HERE);
    await shelf.arrives("sky night");
    await shelf.arrives("stone night");
    expect(cast.form).toBe("sky");
    expect(names(4)).toEqual(["sky night"]);
  });

  it("shows neither of two that are asked for quickly after each other more than once", async () => {
    await on("breath");
    for (const f of ["stone", "sky", "glass"] as const) await cast.have(f);
    cast.wear("stone", HERE);
    go(0.1);
    cast.wear("sky", HERE);
    go(0.1);
    cast.wear("glass", HERE);
    // stone and sky were still invisible: they give way without a word, and nobody waits longer because of them
    expect(names()).toEqual(["breath night", "glass night"]);
    expect(cast.turned).toBeCloseTo(0.2, 1);
  });

  it("lets somebody who has not quite left turn round where she is", async () => {
    await on("breath");
    await cast.have("stone");
    cast.wear("stone", HERE);
    const share = () => go(0).find((p) => p.body.name === "breath night")!.share;
    go(0.7);
    const before = share();
    expect(before).toBeGreaterThan(0.1);
    expect(before).toBeLessThan(0.95);
    shelf.made.get("breath night")!.begin.mockClear();
    cast.wear("breath", HERE);
    expect(share()).toBeCloseTo(before, 1);
    expect(shelf.made.get("breath night")!.begin).not.toHaveBeenCalled();
  });

  it("says how long the change has been under way, and when it is over", async () => {
    await on("breath");
    await cast.have("stone");
    expect(cast.turning).toBe(false);
    cast.wear("stone", HERE);
    go(0.3);
    expect(cast.turning).toBe(true);
    expect(cast.turned).toBeCloseTo(0.3, 1);
    // she wakes on the stage's word: here nobody does, so the test says it
    shelf.made.get("stone night")!.waking.wake = 1;
    go(2);
    expect(cast.turning).toBe(false);
  });
});

describe("what is loaded", () => {
  it("is asked for once, however often it is wanted", async () => {
    shelf.slow = true;
    const both = [cast.have("sky"), cast.have("sky")];
    await shelf.arrives("sky night");
    await Promise.all(both);
    expect(shelf.asked).toEqual(["sky night"]);
  });

  it("says no when she cannot be had, and may be asked for again", async () => {
    shelf.slow = true;
    const first = cast.have("sky");
    await shelf.fails("sky night");
    await expect(first).rejects.toThrow("no sky night");
    const again = cast.have("sky");
    await shelf.arrives("sky night");
    await expect(again).resolves.toBeUndefined();
  });

  it("is given back when nobody needs it, but never while somebody can see it", async () => {
    await on("breath");
    await cast.have("stone");
    await cast.have("sky");
    cast.wear("stone", HERE);
    cast.keep([]);
    const free = (name: string) => shelf.made.get(name)!.free;
    expect(free("sky night")).toHaveBeenCalledOnce();
    expect(free("breath night")).not.toHaveBeenCalled();
    shelf.made.get("stone night")!.waking.wake = 1;
    go(3);
    expect(free("breath night")).toHaveBeenCalledOnce();
    expect(free("stone night")).not.toHaveBeenCalled();
  });

  it("does not pile up when somebody tries all of them", async () => {
    const all: AthenaForm[] = ["breath", "stone", "sky", "glass", "ink", "frost", "eclipse", "narrator"];
    for (const f of all) {
      await cast.have(f);
      cast.wear(f, HERE);
      shelf.made.get(`${f} night`)!.waking.wake = 1;
      go(3);
    }
    const left = [...shelf.made.values()].filter((d) => !d.free.mock.calls.length).map((d) => d.name);
    expect(left.length).toBeLessThanOrEqual(4);
    expect(left).toContain("narrator night");
  });

  it("goes back at once when it arrives after the page was closed", async () => {
    shelf.slow = true;
    const late = cast.have("sky");
    cast.free();
    await shelf.arrives("sky night");
    await expect(late).rejects.toThrow();
    expect(shelf.made.get("sky night")!.free).toHaveBeenCalledOnce();
  });

  it("is not asked for again after it broke on the stage", async () => {
    await on("sky");
    cast.fell(cast.person!, new Error("out of memory"));
    expect(cast.form).toBeNull();
    expect(shelf.made.get("sky night")!.free).toHaveBeenCalledOnce();
    await expect(cast.have("sky")).rejects.toThrow("out of memory");
  });
});

describe("another light", () => {
  it("knows two forms of a being: one gives light, one takes it", () => {
    expect((["night", "dusk", "day"] as const).map(kindOf)).toEqual(["night", "night", "day"]);
  });

  it("changes her with the page when her other form is already here", async () => {
    await on("breath");
    await cast.have("breath", "day");
    cast.relight("day", true);
    expect(names()).toEqual(["breath day"]);
    expect(cast.opened(1)).toBe(0);
  });

  it("leaves her in a window of her own light until then", async () => {
    await on("breath");
    shelf.slow = true;
    cast.relight("day", true);
    expect(names(1)).toEqual(["breath night"]);
    expect(cast.opened(1)).toBe(1);
    await shelf.arrives("breath day");
    // the window closes first, and behind it she changes
    expect(names(0.1)).toEqual(["breath night"]);
    expect(cast.opened(1)).toBeLessThan(1);
    expect(names(3)).toEqual(["breath day"]);
    expect(cast.opened(1)).toBe(0);
  });

  it("shows the light in that window that there was before", () => {
    open("dusk");
    expect(cast.before).toBe("day");
    cast.relight("day", true);
    expect(cast.before).toBe("dusk");
    // night and dusk are one form of her: no window, and nothing to remember
    cast.relight("night", true);
    cast.relight("dusk", true);
    expect(cast.before).toBe("day");
  });

  it("needs no window for a form that is the same in every light", async () => {
    await on("flock");
    cast.relight("day", true);
    expect(names(1)).toEqual(["flock"]);
    expect(cast.opened(1)).toBe(0);
    expect(shelf.asked).toEqual(["flock"]);
  });

  it("goes on in the old light when the new one cannot be had", async () => {
    await on("breath");
    shelf.slow = true;
    const day = cast.have("breath", "day");
    await shelf.fails("breath day");
    await expect(day).resolves.toBeUndefined();
    cast.relight("day", true);
    expect(names(2)).toEqual(["breath night"]);
    expect(cast.opened(1)).toBe(1);
  });

  it("keeps the form for the light that is about to come", async () => {
    await on("breath");
    await cast.have("breath", "day");
    cast.hold = "day";
    cast.keep([]);
    expect(shelf.made.get("breath day")!.free).not.toHaveBeenCalled();
    cast.hold = null;
    cast.keep([]);
    expect(shelf.made.get("breath day")!.free).toHaveBeenCalledOnce();
  });
});
