// The one row of steps: what was moved, tidied up and changed is taken back in the order it happened, and what the daemon
// keeps is what one sees.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Lab } from "../../lib/contract";
import { flush, fold, home, keepSides, move, tidyUp, useGround } from "./ground";
import { atDepth } from "./mind/folds";
import { closeLab, keep, openLab, resetLab, stepAhead, stepBack, useLab } from "./store";
import { FakeLab } from "./testing/fake";
import { LABS } from "./testing/variants";

vi.mock("../../lib/api");

const design: Lab = { ...LABS.first, last: undefined };
const [a, b] = design.points.map((p) => p.id) as [string, string];
const area = design.areas[0]!.id;
const at = (id: string) => useGround.getState().offs.get(id)?.x;
const last = () => useLab.getState().lab?.last?.n ?? 0;
const moved = (id: string, x: number) => move(new Map([[id, { x, y: 0 }]]), last());
const quiet = async () => {
  flush();
  await vi.waitFor(() => undefined);
  await new Promise((r) => setTimeout(r, 5));
};
const out = (id: string) => keep([id], false);
const here = (id: string) => useLab.getState().lab!.points.some((p) => p.id === id);
const opened = () => vi.waitFor(() => expect(useGround.getState().ready).toBe(true));

let d: FakeLab;
beforeEach(async () => {
  resetLab();
  d = new FakeLab(design);
  await openLab(design.space_id);
  await opened();
});
afterEach(() => {
  closeLab();
  vi.resetAllMocks();
});

describe("one row of steps", () => {
  it("takes a move, a change of the design, another move and a tidying up back in the order they happened, and puts them there again", async () => {
    keepSides(new Map([[area, -1]]));
    moved(a, 100);
    await out(b);
    expect(here(b)).toBe(false);
    moved(a, 200);
    tidyUp(last());
    expect([at(a), useGround.getState().sides.size]).toEqual([undefined, 0]);

    stepBack();
    expect([at(a), here(b), useGround.getState().sides.get(area)]).toEqual([200, false, -1]);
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

  it("what went to another area has its place back when that is taken back, and loses it again", async () => {
    moved(a, 100);
    await out(b);
    home([a, b], last());
    expect(at(a)).toBeUndefined();
    stepBack();
    await vi.waitFor(() => expect(at(a)).toBe(100));
    await vi.waitFor(() => expect(useLab.getState().move).toBeNull());
    stepAhead();
    await vi.waitFor(() => expect(at(a)).toBeUndefined());
  });

  it("unfolding is no step", () => {
    fold(atDepth(3));
    expect([useGround.getState().back, useGround.getState().folds.depth]).toEqual([null, 3]);
  });
});

describe("what the daemon keeps", () => {
  it("is told how the map was left, and the next window opens so", async () => {
    keepSides(new Map([[area, -1]]));
    fold({ depth: 2, own: new Map([[a, 2]]) });
    moved(a, 100);
    await quiet();
    expect(d.places).toEqual({ offs: [{ id: a, x: 100, y: 0 }], depth: 2, own: [{ id: a, shows: 2 }], sides: [{ id: area, side: "left" }] });
    closeLab();
    await openLab(design.space_id);
    await opened();
    const now = useGround.getState();
    expect([at(a), now.sides.get(area), now.folds]).toEqual([100, -1, { depth: 2, own: new Map([[a, 2]]) }]);
    vi.mocked(api.placeInLab).mockClear();
    await quiet();
    expect(api.placeInLab).not.toHaveBeenCalled();
    tidyUp(0);
    await quiet();
    expect(d.places).toMatchObject({ offs: [], sides: [], depth: 2 });
  });

  it("gets what it did not take with the next change", async () => {
    vi.mocked(api.placeInLab).mockRejectedValueOnce(new Error("busy"));
    moved(a, 100);
    await quiet();
    expect([at(a), d.places.offs]).toEqual([100, []]);
    moved(b, 5);
    await quiet();
    expect(d.places.offs.map((s) => s.id).sort()).toEqual([a, b].sort());
  });

  it("sends what was moved last also when the design is closed at once", async () => {
    moved(a, 100);
    closeLab();
    await vi.waitFor(() => expect(d.places.offs).toHaveLength(1));
  });

  it("draws the design all the same when it cannot say", async () => {
    closeLab();
    vi.mocked(api.labPlaces).mockRejectedValueOnce(new Error("gone"));
    await openLab(design.space_id);
    await opened();
  });
});
