// Films are made only while nobody touches anything, in steps, and are let go when the window closes. She and the card
// she is drawn on only pretend here: what a film looks like was looked at in the running window.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMain } from "../../main/store";
import { forgetTried, makeFilms, wanted } from "./films";
import { readShelf, resetShelf, troubled } from "./shelf";
import { cardFor, fakeDaemon, type FakeShelf, ID, manifestFor, OTHER } from "./testing/packages";

const did = vi.hoisted(() => ({ steps: 0, made: [] as string[], freed: 0, cards: 0, breaks: false, soft: false, apart: [] as boolean[] }));

vi.mock("../meeting/stage/card", () => ({
  Card: class {
    soft = did.soft;
    gl = { getExtension: () => null };
    constructor() {
      did.cards += 1;
    }
    program = () => ({});
    free = () => (did.cards -= 1);
  },
}));
vi.mock("../meeting/stage/beings", () => ({
  alive: async (_: unknown, id: string, kind: string) => {
    if (did.breaks) throw new Error("her picture is none");
    did.made.push(`${id}/${kind}`);
    const signal = { s: { light: {}, col: {} }, reset() {}, set() {}, tick() {} };
    return { live: { reset() {}, step() {}, draw() {} }, signal, free: () => (did.freed += 1) };
  },
}));
vi.mock("./seat", async (whole) => ({
  ...(await whole<typeof import("./seat")>()),
  filmKit: async () => ({
    QUALITY: 0.5,
    *take({ apart }: { apart: boolean }) {
      did.apart.push(apart);
      for (let i = 0; i < 10; i++) {
        did.steps += 1;
        yield;
      }
    },
  }),
}));

let daemon: FakeShelf;
let end: (() => void) | undefined;
/** The page has this much time left over at every idle moment; 0: none, and the moment comes only because it is late. */
let room = 10;

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(did, { steps: 0, made: [], freed: 0, cards: 0, breaks: false, soft: false, apart: [] });
  room = 10;
  forgetTried();
  resetShelf();
  daemon = fakeDaemon();
  useMain.setState({ route: { view: "avatar" } as never });
  vi.stubGlobal("requestIdleCallback", (f: IdleRequestCallback) => {
    let left = room;
    return setTimeout(() => f({ didTimeout: room === 0, timeRemaining: () => (left -= 3) }), 16);
  });
  vi.stubGlobal("cancelIdleCallback", (n: number) => clearTimeout(n));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ isContextLost: () => false } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done({ type: "image/webp" } as Blob));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  end?.();
  end = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const touch = () => window.dispatchEvent(new Event("pointermove"));
async function opens(): Promise<void> {
  await readShelf();
  end = makeFilms();
}

describe("the films of who came", () => {
  it("are made one after the other and handed over, and then nothing of it is left", async () => {
    await opens();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(daemon.kept).toEqual([`${ID}/night`, `${ID}/dusk`, `${ID}/day`]);
    expect(wanted()).toBeNull();
    // night and dusk are one body of light: she is made twice, not three times
    expect(did.made).toEqual([`${ID}/night`, `${ID}/day`]);
    expect([did.freed, did.cards]).toEqual([2, 0]);
  });

  it("show her night by day when she has no other", async () => {
    daemon.files[ID] = { "manifest.json": JSON.stringify(manifestFor(ID, { day: false })) };
    await opens();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(did.apart).toEqual([false, false, true]);
    expect(did.made).toEqual([`${ID}/night`]);
  });

  it("are not made of one who is broken, or whose films are there", async () => {
    daemon.cards = [cardFor(manifestFor(OTHER), { broken: "no" }), cardFor(undefined, { films: ["night", "dusk", "day"] })];
    await opens();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(did.steps).toBe(0);
    daemon.cards = [cardFor()];
    await readShelf();
    troubled(ID, "broken");
    expect(wanted()).toBeNull();
  });

  it("are tried once: one that fails leaves the others, and no more tries", async () => {
    did.breaks = true;
    await opens();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(daemon.kept).toEqual([]);
    expect(console.warn).toHaveBeenCalledTimes(3);
    expect(did.cards).toBe(0);
  });

  it("are made once even when the shelf does not say so afterwards", async () => {
    daemon.forgets = true;
    await opens();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(daemon.kept).toHaveLength(3);
  });

  it("are not made where only the processor draws", async () => {
    did.soft = true;
    await opens();
    await vi.advanceTimersByTimeAsync(60_000);
    expect([did.steps, did.cards]).toEqual([0, 0]);
  });
});

describe("nobody notices", () => {
  it("while a hand is on anything nothing is done, and it goes on afterwards", async () => {
    await opens();
    for (let s = 0; s < 40; s++) {
      touch();
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(did.steps).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(daemon.kept).toHaveLength(3);
  });

  it("a hand in the middle of it stops it within one step, and after a while the card's memory is given back", async () => {
    room = 5;
    await opens();
    while (did.steps < 3) await vi.advanceTimersByTimeAsync(20);
    touch();
    const { steps } = did;
    for (let s = 0; s < 20; s++) {
      touch();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(did.steps).toBe(steps);
    expect(did.cards).toBe(1);
    for (let s = 0; s < 60; s++) {
      touch();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(did.cards).toBe(0);
  });

  it("a page without a moment to spare is left alone", async () => {
    room = 0;
    await opens();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(did.steps).toBe(0);
  });

  it("nothing is done during the first meeting, where she talks while no hand is on anything", async () => {
    useMain.setState({ route: { view: "meet" } });
    await opens();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(did.steps).toBe(0);
  });

  it("a window that closes lets go of everything, and nothing is handed over any more", async () => {
    room = 5;
    await opens();
    while (did.steps < 3) await vi.advanceTimersByTimeAsync(20);
    end?.();
    end = undefined;
    const { steps } = did;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(did.steps).toBe(steps);
    expect([did.cards, daemon.kept.length]).toEqual([0, 0]);
  });

  it("she who goes away while her film is made is let go", async () => {
    room = 5;
    await opens();
    while (did.steps < 3) await vi.advanceTimersByTimeAsync(20);
    daemon.cards = [];
    await readShelf();
    expect(did.cards).toBe(0);
  });
});
