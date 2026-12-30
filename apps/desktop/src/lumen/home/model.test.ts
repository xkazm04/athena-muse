// What Home tells, out of one read of the daemon: whose it is, what is new, what is told first, and which door it has.
import { beforeEach, describe, expect, it } from "vitest";
import { resetMain, useMain } from "../../main/store";
import { aProject } from "../../testing/made";
import { resetShell, useSheet } from "../shell/state";
import { useHomeKind } from "./kind";
import { allNews, findsOf, isWrong, momentsOf, newsOf, openPlace, openThing, placesOf, rankOf, thingsOf } from "./model";
import { aHome, at, cafe, find, flat, mark, NOW, oven, wait } from "./testing/homes";

const places = placesOf([cafe, flat], [oven]);
/** They were here last at nine that morning. */
const LAST = Date.parse(at(9));

beforeEach(() => {
  resetMain();
  resetShell();
});

describe("what waits", () => {
  it("keeps the daemon's order, and each thing knows the place it belongs to; core has none", () => {
    const things = thingsOf(aHome({ waits: [wait(), wait({ kind: "ask", space_id: "spc_oven", ref: "a1" }), wait({ kind: "card", space_id: "", ref: "crd_2" })] }), places);
    expect(things.map((x) => [x.kind, x.where?.name])).toEqual([["draft", cafe.name], ["ask", oven.name], ["card", undefined]]);
    expect(things[1]!.where!.once).toBe(true);
    expect(new Set(things.map((x) => x.key)).size).toBe(3);
  });

  it("stands at any moment of its day where only a day was given, and has no beginning where nobody knows one", () => {
    const [due, odd] = thingsOf(aHome({ waits: [wait({ kind: "overdue", since: at(0, 3), day: "2026-12-24" }), wait({ since: "" })] }), places);
    expect(new Date(due!.day!).toDateString()).toBe(new Date(2026, 11, 24).toDateString());
    expect(odd!.from).toBeNull();
    expect(odd!.day).toBeNull();
  });
});

describe("what was found", () => {
  it("is news and none of what waits: one for each project, with how much and when it came", () => {
    const view = aHome({ finds: [find(), find({ space_id: "spc_cafe", n: 1, at: at(7, 2) })] });
    expect(thingsOf(view, places)).toEqual([]);
    expect(findsOf(view, places).map((x) => [x.kind, x.where?.name, x.n, x.from])).toEqual([["found", flat.name, 3, Date.parse(at(8))], ["found", cafe.name, 1, Date.parse(at(7, 2))]]);
  });
});

describe("what is new", () => {
  const done = [mark({ at: at(8) }), mark({ at: at(11), kind: "worked", space_id: "spc_cafe" }), mark({ at: at(12), kind: "signed", space_id: "spc_cafe" })];

  it("is what came after they were here last; on their first visit nothing is", () => {
    const next = [mark({ kind: "looks", at: at(21) })];
    const fresh = (seen: number | null) => momentsOf(aHome({ done, next }), places, seen).map((m) => m.fresh);
    expect(fresh(LAST)).toEqual([false, true, true, false]);
    expect(fresh(null)).toEqual([false, false, false, false]);
  });

  it("is new no more once they have been where it is; what came after that is", () => {
    const more = [...done, mark({ at: at(15), kind: "found", space_id: "spc_cafe" })];
    const view = aHome({ done: more, news: { spc_cafe: 9, spc_flat: 4 } });
    const looked = { spc_cafe: Date.parse(at(13)) };
    const moments = momentsOf(view, places, LAST, looked);
    expect(moments.map((m) => m.fresh)).toEqual([false, false, false, true]);
    const news = newsOf(view, moments, looked);
    expect([...news]).toEqual([["spc_flat", 4], ["spc_cafe", 1]]);
    expect(allNews(news)).toBe(5);
  });

  it("is no answer of hers they have read in their talk, and still all else that belongs to no project", () => {
    const view = aHome({ done: [mark({ kind: "answered", space_id: "", at: at(12) }), mark({ kind: "found", space_id: "", at: at(11) })], news: { "": 3 } });
    const news = (looked: Record<string, number>) => [...newsOf(view, momentsOf(view, places, LAST, looked), looked, LAST)];
    expect(news({ talk: Date.parse(at(13)) })).toEqual([["", 2]]);
    expect(news({ talk: Date.parse(at(11.5)) })).toEqual([["", 3]]); // she answered once more since
    expect(momentsOf(view, places, LAST, { talk: Date.parse(at(13)) }).map((m) => m.fresh)).toEqual([false, true]);
  });

  it("counts as the daemon does where they have not been, listed or not, and never the person's own", () => {
    const view = aHome({ done, news: { spc_cafe: 17 } });
    expect([...newsOf(view, momentsOf(view, places, LAST))]).toEqual([["spc_cafe", 17]]);
    expect(allNews(newsOf(aHome(), []))).toBe(0);
    const theirs = momentsOf(aHome({ done: [mark({ kind: "signed" })], next: [mark({ kind: "event" }), mark({ kind: "due" }), mark({ kind: "looks" })] }), places, LAST);
    expect(theirs.map((m) => m.yours)).toEqual([true, true, true, false]);
  });
});

describe("the moments", () => {
  it("are what was, what is and what comes, and one without a time is left out", () => {
    const view = aHome({ done: [mark(), mark({ at: "soon" })], going: [mark({ kind: "working", at: at(19) })], next: [mark({ kind: "event", at: at(0, -1), day: "2026-12-28" })] });
    const moments = momentsOf(view, places, null);
    expect(moments.map((m) => m.when)).toEqual(["was", "is", "comes"]);
    expect(new Date(moments[2]!.day!).getDate()).toBe(28);
    expect(moments[0]!.day).toBeNull();
  });

  it("tells first what is new, and in it what went wrong or waits to be looked over; then what they know already", () => {
    const of = (over: Parameters<typeof mark>[0]) => momentsOf(aHome({ done: [mark(over)] }), places, LAST)[0]!;
    const [now, before] = [at(10), at(1)];
    const [failed, broke, ready] = [now, before].map((at) => [of({ kind: "failed", at }), of({ kind: "worked", how: "failed", at }), of({ kind: "worked", how: "review", at })]).flat();
    expect([failed!, broke!, ready!].map(isWrong)).toEqual([true, true, false]);
    const [plain, found, older] = [of({ kind: "worked", how: "done", at: at(18) }), of({ at: at(18) }), of({ at: at(10) })];
    const known = [of({ kind: "failed", at: before }), of({ kind: "worked", how: "done", at: before }), of({ at: before })];
    const order = [failed!, plain, found, older, ...known].map((m) => rankOf(m, NOW));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const first of [broke!, ready!]) expect(rankOf(first, NOW)).toBeLessThan(rankOf(plain, NOW));
  });

  it("gives words to what has its hour ahead before all they know already, and to one more look last", () => {
    const next = (kind: "event" | "due" | "looks" | "night") => momentsOf(aHome({ next: [mark({ kind, at: at(23) })] }), places, LAST)[0]!;
    const known = momentsOf(aHome({ done: [mark({ kind: "worked", how: "done", at: at(1) })] }), places, LAST)[0]!;
    const order = [next("event"), known, next("night"), next("looks")].map((m) => rankOf(m, NOW));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(rankOf(next("due"), NOW)).toBe(order[0]);
  });
});

describe("the doors", () => {
  const route = () => useMain.getState().route;
  const thing = (over: Parameters<typeof wait>[0]) => thingsOf(aHome({ waits: [wait(over)] }), places)[0]!;

  it("lead to a project where it stands, to a need as it is, and else to the days of her page, or to their talk for what she answered there", () => {
    openPlace(places.get("spc_cafe")!);
    expect(route()).toEqual({ view: "lumen", id: "spc_cafe", phase: "use" });
    openPlace(places.get("spc_oven")!);
    expect(route()).toEqual({ view: "lumen", id: "spc_oven", phase: null });
    openPlace(null);
    expect(route()).toEqual({ view: "athena", in: "days" });
    openPlace(null, true);
    expect([route(), useHomeKind.getState().kind]).toEqual([{ view: "home" }, "panels"]);
    const over = placesOf([aProject({ id: "spc_c", phase: "delivered" })], []);
    openPlace(over.get("spc_c")!);
    expect(route()).toEqual({ view: "lumen", id: "spc_c", phase: "develop" });
  });

  it("open what is signed where everything is signed, and a schedule where it is set", () => {
    for (const kind of ["draft", "card", "unknown"] as const) {
      useSheet.setState({ open: false });
      openThing(thing({ kind, ref: `ref_${kind}` }));
      expect(useSheet.getState().open).toBe(true);
    }
    openThing(thing({ kind: "blocked", ref: "rtn_1" }));
    expect(route()).toEqual({ view: "project", id: "spc_cafe" });
    openThing(thing({ kind: "failing", ref: "rtn_1", space_id: "spc_flat" }));
    expect(route()).toEqual({ view: "project", id: "spc_flat" });
    openThing(thing({ kind: "ask", ref: "turn_1", space_id: "spc_oven" }));
    expect(route()).toEqual({ view: "lumen", id: "spc_oven", phase: null });
    openThing(thing({ kind: "paper", ref: "bld_1", space_id: "" }));
    expect(route()).toEqual({ view: "buildup", id: "bld_1" });
    openThing(findsOf(aHome({ finds: [find()] }), places)[0]!);
    expect(route()).toEqual({ view: "lumen", id: "spc_flat", phase: "use" });
  });
});
