// The one row of steps: what was moved, tidied up and changed is taken back in the order it happened, and what the daemon
// keeps is what one sees.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Lab } from "../../lib/contract";
import { flush, give, move, settle, tidyUp, useGround, settledIn, wearGround } from "./ground";
import type { Settled } from "./map/stand";
import { closeLab, hand, keep, onLabEvent, openLab, redo, resetLab, stepAhead, stepBack, useLab } from "./store";
import { FakeLab } from "./testing/fake";
import { rename } from "./views/hand";
import { LABS } from "./testing/variants";

vi.mock("../../lib/api");

const design: Lab = { ...LABS.first, last: undefined };
const [a, b] = design.points.map((p) => p.id) as [string, string];
const settled = (x: number): Settled => new Map([["heart", { x: 0, y: 0, w: 10, h: 10 }], [a, { x, y: 0, w: 200, h: 80 }]]);
const at = (id: string) => useGround.getState().spots.get(id)?.x;
const last = () => useLab.getState().lab?.last?.n ?? 0;
const moved = (id: string, x: number) => move(new Map([[id, { x, y: 0 }]]), last());
const quiet = async () => {
  flush();
  await vi.waitFor(() => undefined);
  await new Promise((r) => setTimeout(r, 5));
};
const out = (id: string) => keep([id], false);
const here = (id: string) => useLab.getState().lab!.points.some((p) => p.id === id);

let d: FakeLab;
beforeEach(async () => {
  resetLab();
  d = new FakeLab(design);
  wearGround("branches");
  await openLab(design.space_id);
  await vi.waitFor(() => expect(useGround.getState().ready).toBe(true));
});
afterEach(() => {
  closeLab();
  vi.resetAllMocks();
});

describe("one row of steps", () => {
  it("has what made way for a change back, though the window heard of the change before the act was answered", async () => {
    settle(settled(1));
    d.early = true;
    d.subscribe(onLabEvent);
    const act = hand([rename(a, "Another name")]);
    // heard of and drawn, and something made way for it
    await vi.waitFor(() => expect(useLab.getState().lab!.points[0]!.name).toBe("Another name"));
    settle(settled(2));
    await act;
    give(new Map([[a, { x: 300, y: 0 }]]), last());
    stepBack();
    await vi.waitFor(() => expect(settledIn(useGround.getState())).toEqual(settled(1)));
    // and where it was let go went with it
    await vi.waitFor(() => expect(at(a)).toBeUndefined());
    await vi.waitFor(() => expect(useLab.getState().move).toBeNull());
    stepAhead();
    await vi.waitFor(() => expect(at(a)).toBe(300));
  });

  it("takes a move, a change of the design, another move and a tidying up back in the order they happened, and puts them there again", async () => {
    settle(settled(1));
    moved(a, 100);
    await out(b);
    expect(here(b)).toBe(false);
    moved(a, 200);
    tidyUp(last());
    expect(at(a)).toBeUndefined();
    expect(settledIn(useGround.getState())).toBeNull();

    stepBack();
    expect([at(a), here(b)]).toEqual([200, false]);
    expect(settledIn(useGround.getState())).toEqual(settled(1));
    stepBack();
    expect([at(a), here(b)]).toEqual([100, false]);
    stepBack();
    await vi.waitFor(() => expect(here(b)).toBe(true));
    expect(at(a)).toBe(100);
    stepBack();
    expect(at(a)).toBeUndefined();

    stepAhead();
    expect([at(a), here(b)]).toEqual([100, true]);
    stepAhead();
    await vi.waitFor(() => expect(here(b)).toBe(false));
    await vi.waitFor(() => expect(useLab.getState().move).toBeNull());
    stepAhead();
    expect(at(a)).toBe(200);
    stepAhead();
    expect(at(a)).toBeUndefined();
    // there is nothing more, and nobody is asked for it
    const asked = d.asked.length;
    stepAhead();
    expect(d.asked).toHaveLength(asked);
  });

  it("a new step ends what could stand again", async () => {
    moved(a, 100);
    stepBack();
    expect(useGround.getState().ahead).toBe("place");
    moved(a, 300);
    expect(useGround.getState().ahead).toBeNull();
    stepBack();
    await out(b);
    expect(useGround.getState().ahead).toBeNull();
  });

  it("what made way for a change goes back with it, and makes way again", async () => {
    settle(settled(1));
    await out(b);
    settle(settled(50));
    stepBack();
    await vi.waitFor(() => expect(here(b)).toBe(true));
    expect(settledIn(useGround.getState())!.get(a)!.x).toBe(1);
    await redo();
    expect(settledIn(useGround.getState())!.get(a)!.x).toBe(50);
  });

  it("a place given with a round is no step", () => {
    give(new Map([[a, { x: 7, y: 7 }]]));
    expect([at(a), useGround.getState().back]).toEqual([7, null]);
  });
});

describe("what the daemon keeps", () => {
  it("is told what moved, what was let go of, and where the rest stands; and the next window opens there", async () => {
    settle(settled(1));
    moved(a, 100);
    await quiet();
    expect(d.places).toMatchObject({ spots: [{ id: a, x: 100, y: 0 }], look: "branches" });
    expect(d.places.settled).toHaveLength(2);
    closeLab();
    await openLab(design.space_id);
    await vi.waitFor(() => expect(useGround.getState().ready).toBe(true));
    expect(at(a)).toBe(100);
    expect(settledIn(useGround.getState())!.get(a)).toMatchObject({ x: 1, w: 200 });
    tidyUp(0);
    await quiet();
    expect(d.places.spots).toEqual([]);
  });

  it("gets what it did not take with the next change", async () => {
    vi.mocked(api.placeInLab).mockRejectedValueOnce(new Error("busy"));
    moved(a, 100);
    await quiet();
    expect([at(a), d.places.spots]).toEqual([100, []]);
    moved(b, 5);
    await quiet();
    expect(d.places.spots.map((s) => s.id).sort()).toEqual([a, b].sort());
  });

  it("sends what was moved last also when the design is closed at once", async () => {
    moved(a, 100);
    closeLab();
    await vi.waitFor(() => expect(d.places.spots).toHaveLength(1));
  });

  it("another look has its own places for what nobody moved, and the person's stay", () => {
    settle(settled(1));
    moved(a, 100);
    wearGround("pages");
    expect([at(a), settledIn(useGround.getState())]).toEqual([100, null]);
    wearGround("branches");
    expect(settledIn(useGround.getState())).toEqual(settled(1));
  });

  it("draws the design all the same when it cannot say", async () => {
    closeLab();
    vi.mocked(api.labPlaces).mockRejectedValueOnce(new Error("gone"));
    await openLab(design.space_id);
    await vi.waitFor(() => expect(useGround.getState().ready).toBe(true));
  });
});
