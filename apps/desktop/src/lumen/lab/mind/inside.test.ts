// Parts of parts on the map: what hangs where, what is open or lacking, and a place that stands in the middle.

import { describe, expect, it } from "vitest";
import type { Lab, LabPoint } from "../../../lib/contract";
import { reachOf } from "../views/reach";
import { wouldBe, wouldOf } from "../views/would";
import { calledOf } from "../model";
import { insideOf, inward, seatOf, standsAt } from "./inside";
import { aLab, aPoint } from "./testing/designs";
import { HEART, emptyOf, emptyTwig, treeOf } from "./tree";
import { stopsOf, whyOf } from "./walk";

const NOT = new Map<string, readonly string[]>();
const link = (point: string, on: string) => ({ point, on, why: "because" });
const under = (id: string, up: string, over: Partial<LabPoint> = {}) => aPoint(id, "a", { under: up, ...over });
/** An area of two bosses, each with moves, and a move with parts of its own. */
const deep = (): Lab =>
  aLab({
    areas: [
      { id: "a", name: "Bosses", about: "", state: "kept", hue: 40, each: ["Home", "Moves"] },
      { id: "b", name: "City", about: "", state: "kept", hue: 200 },
    ],
    points: [
      aPoint("ferry", "a"),
      aPoint("king", "a"),
      under("moves", "ferry", { name: "Moves" }),
      under("hook", "moves", { open: true }),
      under("warn", "hook"),
      under("beat", "hook"),
      under("moves2", "king", { name: "Moves" }),
      aPoint("dock", "b"),
      aPoint("pier", "b"),
    ],
    links: [link("dock", "warn"), link("pier", "dock"), link("king", "ferry")],
    lacks: [{ id: "ferry", names: ["Home"] }, { id: "king", names: ["Home"] }],
    next: [{ id: "hook", waits: ["warn", "beat", "dock", "pier"] }],
  });

describe("parts on the map", () => {
  it("hangs a part on its thing, and a thing with parts nowhere else for what it rests on", () => {
    const { twigs, ties } = treeOf(deep());
    expect(["moves", "hook", "warn", "king"].map((id) => twigs.get(id)!.up)).toEqual(["ferry", "moves", "hook", "a"]);
    expect(twigs.get("pier")!.up).toBe("dock");
    expect(ties.map((t) => t.from)).toContain("king");
  });
  it("shows what is lacking where the others have it, in the same order everywhere", () => {
    const { twigs } = treeOf(deep());
    const none = emptyTwig("ferry", "Home");
    expect(twigs.get("ferry")!.kids).toEqual([none, "moves"]);
    expect(twigs.get(none)).toMatchObject({ empty: true, name: "Home", up: "ferry", area: "a" });
    expect(emptyOf(none)).toEqual({ of: "ferry", name: "Home" });
    expect(emptyOf("ferry")).toBeNull();
  });
  it("counts no part as tied to nothing", () => {
    expect([...reachOf(deep()).alone]).toEqual([]);
    expect([...reachOf(aLab({ points: [aPoint("x", "a")] })).alone]).toEqual(["x"]);
  });
  it("takes the parts out with their thing", () => {
    const lab = deep();
    const would = wouldOf(lab, reachOf(lab), [{ do: "point_out", id: "moves", why: "" }]);
    expect([...would.outs]).toEqual(["moves", "hook", "warn", "beat"]);
  });
  it("says whose a part is where others are called the same", () => {
    expect([calledOf(deep(), "moves"), calledOf(deep(), "hook")]).toEqual(["Moves · Name of ferry", "Name of hook"]);
  });
  it("goes first to what most waits for, and says what that is", () => {
    const lab = { ...deep(), points: [aPoint("early", "b", { open: true }), ...deep().points] };
    const stops = stopsOf("open", lab, NOT)!;
    expect(stops.map((s) => s.id)).toEqual(["hook", "early"]);
    expect(whyOf("open", stops[0]!, lab)[0]).toMatch(/Name of warn.*and 1 more wait/);
    expect(whyOf("open", stops[1]!, lab)).toEqual([]);
  });
});

describe("a place in the middle", () => {
  it("has its parts as branches, all below them, and the way down to it", () => {
    const inside = insideOf(deep(), "moves")!;
    expect(inside.way.map((w) => w.id)).toEqual(["a", "ferry", "moves"]);
    const { twigs, areas } = treeOf(inside.lab);
    expect([twigs.get(HEART)!.name, areas, twigs.get("hook")!.kids]).toEqual(["Moves", ["hook"], ["warn", "beat"]]);
    expect(inside.ties.map((l) => [l.point, l.on])).toEqual([["dock", "warn"]]);
    expect(insideOf(deep(), "gone")).toBeNull();
  });
  it("shows there what she would change, and nothing of what is elsewhere", () => {
    const inside = insideOf(deep(), "moves")!;
    const changes = inward(inside, [
      { do: "point_add", id: "ram", area: "a", under: "moves", name: "Ram", text: "Runs." },
      { do: "point_add", id: "sound", area: "a", under: "ram", name: "Sound", text: "A horn." },
      { do: "point_add", id: "crane", area: "b", name: "Crane", text: "Elsewhere." },
      { do: "point_change", id: "hook", text: "Thrown." },
      { do: "point_change", id: "dock", text: "Elsewhere." },
    ]);
    expect(changes.map((c) => c.do)).toEqual(["area_add", "point_add", "area_change"]);
    const would = wouldOf(inside.lab, reachOf(inside.lab), changes);
    const next = wouldBe(inside.lab, would);
    expect(next.points.find((p) => p.id === "sound")).toMatchObject({ area: "ram" });
  });
  it("stays where these can be seen, and else goes to a place that has them all", () => {
    const lab = deep();
    expect(seatOf(lab, ["dock"], "moves")).toBeNull();
    expect(seatOf(lab, ["hook"], "moves")).toBe("moves");
    // too deep for the whole map: it is seen in what surrounds it
    expect(seatOf(lab, ["warn", "beat"], null)).toBe("moves");
    expect(seatOf(lab, ["ferry"], null)).toBeNull();
    expect(seatOf(lab, ["ask:q_1"], "moves")).toBeNull();
  });
  it("leaves the map as it stands when something is written under what only rests there", () => {
    expect(standsAt(deep(), "pier")).toEqual([{ do: "point_move", id: "pier", area: "b", under: "dock" }]);
    expect(standsAt(deep(), "hook")).toEqual([]);
  });
});
