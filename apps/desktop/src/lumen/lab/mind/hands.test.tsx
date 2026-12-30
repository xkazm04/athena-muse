// Both ways to see a design, moved without a hand on them: by what the person says or types, and by Athena while she speaks. Over
// the real shell; the map and the view from above stand in for themselves by their leads (`standIn`).
import { act, cleanup, fireEvent } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AppEvent, Lab, LabMoved, LabStep, SpaceSummary } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { openShell } from "../../../testing/shell";
import { setLocale } from "../../locale/t";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { useStanding } from "../above/standing";
import { resetLab, say, useLab } from "../store";
import { FakeLab } from "../testing/fake";
import { withOffer } from "../testing/variants";
import { show, useView } from "../views/Switch";
import { leadMap, leadOver } from "./lead";
import { DRAWN } from "./leading";
import { DESIGNS } from "./testing/designs";
import { standIn, type StandIn } from "./testing/standin";

let over: StandIn;
vi.mock("../../../lib/api");
vi.mock("../views/CanvasView", () => ({ CanvasView: () => null }));
vi.mock("../above/AboveView", () => ({
  AboveView: () => {
    useEffect(() => (leadOver(over), () => leadOver(null)), []);
    return null;
  },
}));
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const bakery: Lab = { ...DESIGNS.bakery!, asks: [], doing: [], last: undefined, clashes: [] };
const [clash, helps] = bakery.points.map((p) => p.id) as [string, string];
const named = (id: string) => bakery.points.find((p) => p.id === id)!.name;
const space: SpaceSummary = { id: bakery.space_id, name: bakery.name, brief: bakery.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
let map: StandIn;
let stepped: (string | null)[];

async function open(lab: Lab) {
  const d = new FakeLab(lab);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await act(async () => undefined);
  act(() => leadMap(map));
}
beforeEach(() => {
  show("canvas");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  for (const reset of [resetShell, resetVoice, resetTurn, resetLab]) reset();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  map = standIn();
  over = standIn([clash, helps]);
  stepped = [];
  useStanding.setState({ middle: null, step: (id) => void stepped.push(id) });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  leadMap(null);
  leadOver(null);
  setLocale("en");
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const type = (words: string) =>
  act(async () => {
    fireEvent.change(document.querySelector(".lm-field input")!, { target: { value: words } });
    fireEvent.submit(document.querySelector("[data-lm-ask]")!);
  });
const line = () => document.querySelector("[data-wished] [role=status]")?.textContent;
const leads = () => document.querySelector("[data-leads] > [role=status]")?.textContent;
const view = () => useView.getState().view;

describe("a wish", () => {
  it("opens the view from above, moves it, and goes back to the map", async () => {
    await open(bakery);
    await type("show it from above");
    expect([view(), line()]).toEqual(["above", "All of it, from above."]);
    await type("closer");
    await type("a bit to the left");
    await type("show me the money");
    expect(over.taken()).toEqual(["begin theirs", "zoom 1", "begin theirs", "move -1 0", "begin theirs", "show area a_money"]);
    expect(map.taken()).toEqual([]);
    await type("back to the map");
    expect([view(), line()]).toEqual(["canvas", "Back on the map."]);
    expect(api.sayInLab).not.toHaveBeenCalled();
  });

  it("steps into a place and out of it again, from either view", async () => {
    await open(bakery);
    await type("go into the money");
    expect(stepped).toEqual(["a_money"]);
    expect(line()).toBe("Inside: The money.");
    act(() => useStanding.setState({ middle: "a_money" }));
    await type("step out");
    expect(stepped).toEqual(["a_money", null]);
    act(() => useStanding.setState({ middle: null }));
    await type("step out");
    expect(line()).toBe("This is the whole map already.");
    // what has nothing in it is shown where it stands, on the map
    act(() => show("above"));
    map.taken();
    await type("go into the hand basin");
    expect(view()).toBe("canvas");
    expect(map.taken()).toEqual(["show near p_hand_basin"]);
    expect(stepped).toHaveLength(2);
  });

  it("goes through what something new touches, leaves one out and takes the rest", async () => {
    await open(withOffer(bakery));
    act(() => show("canvas"));
    over.taken();
    await type("what does it touch?");
    expect(view()).toBe("above");
    expect(line()).toBe(`Cannot stay as it is: ${named(clash)}.`);
    await type("next");
    expect(line()).toBe(`Gets better: ${named(helps)}.`);
    await type("leave this out");
    expect(line()).toBe(`Left out: ${named(helps)}.`);
    await type("put it back");
    expect(line()).toBe(`Back in: ${named(helps)}.`);
    await type("next");
    expect(line()).toBe("That was the last one of these.");
    await type("show me what gets better");
    await type("take it");
    expect(over.taken().filter((c) => c.startsWith("through"))).toEqual(["through first", "through next 1", "through out", "through in", "through next 1", "through first helps", "through take"]);
    expect(api.sayInLab).not.toHaveBeenCalled();
  });

  it("takes nothing while the person does not have it before them, nor where nothing new is on the table", async () => {
    vi.mocked(api.sayInLab).mockReturnValue(new Promise(() => undefined));
    await open(withOffer(bakery));
    act(() => show("canvas"));
    over.taken();
    await type("take it");
    expect(over.taken()).toEqual([]);
    expect(vi.mocked(api.sayInLab).mock.calls[0]?.[1]).toEqual({ text: "take it" });
  });

  it("what waits is gone through on the view one looks at", async () => {
    await open({ ...bakery, points: bakery.points.map((p, i) => (i < 3 ? { ...p, open: true } : p)) });
    await type("from above");
    over.taken();
    await type("what do I have to decide?");
    await type("next");
    expect(over.taken()).toEqual(["begin theirs", "walk open", "through next 1"]);
  });

  it("in Arabic", async () => {
    await open(withOffer(bakery));
    await act(async () => setLocale("ar"));
    await type("عودي إلى الخريطة");
    expect(view()).toBe("canvas");
    await type("من الأعلى");
    expect(view()).toBe("above");
    await type("ماذا يمس");
    expect(line()).toContain("لا يمكن أن يبقى كما هو");
  });
});

describe("Athena", () => {
  let n = 0;
  const answers = async (steps: LabStep[], reply: string) => {
    await act(async () => {
      const before = useLab.getState().lab!;
      const round = { id: `r_${++n}`, n: (before.last?.n ?? 0) + 1, at: "2026-12-28T10:00:00Z", source: "words" as const, changed: [], said: "Show me.", reply, steps };
      vi.mocked(api.sayInLab).mockResolvedValueOnce({ lab: { ...before, rev: before.rev + 1, last: round }, round } as LabMoved);
      await say("Show me.");
    });
  };
  const waits = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it("lights several on all of it from above, and steps into a place on the map", async () => {
    await open(bakery);
    vi.useFakeTimers();
    await answers([{ ids: [clash, helps], near: "above" }], "All of these hang on it.");
    await waits(DRAWN);
    expect(view()).toBe("above");
    expect(over.taken()).toEqual([`show area ${clash} ${helps}`]);
    await answers([{ ids: ["a_money"], near: "into" }], "Then this one.");
    await waits(DRAWN);
    expect(view()).toBe("canvas");
    expect(stepped).toEqual(["a_money"]);
  });

  it("takes the person through what something new touches, one place after the other, without a voice too", async () => {
    await open(withOffer(bakery));
    act(() => show("canvas"));
    vi.useFakeTimers();
    over.taken();
    await type("take me through it");
    await waits(DRAWN);
    expect(view()).toBe("above");
    expect(leads()).toBe("I take you through what it touches.");
    expect(over.taken()).toEqual(["begin hers", "show whole"]);
    await waits(2500 - DRAWN);
    expect(over.taken()).toEqual([`show near ${clash}`]);
    expect(leads()).toBe(`Here: ${named(clash)}.`);
    // the person's hand always wins
    over.hand();
    await act(async () => void fireEvent.pointerDown(document.body));
    await waits(20_000);
    expect(over.taken()).toEqual([]);
    expect(leads()).toBeUndefined();
  });
});
