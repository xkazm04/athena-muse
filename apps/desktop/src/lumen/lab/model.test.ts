// What the canvas reads from a lab (model.ts, ADR NEXT-a): every card once and in the order it is read, an
// idea at the points it touches, the marks each with its one reason, and the steps in and out. The labs are
// simulated (testing/variants.ts).
import { describe, expect, it } from "vitest";
import type { Lab } from "../../lib/contract";
import { ALL, belongs, homeOf, intoFrom, marksOf, outOf, standing, viewOf } from "./model";
import { LABS, extra } from "./testing/variants";

const { first, ordered, whole } = LABS;

it("an idea her last answer brought is lit like a new point", () => {
  const idea = whole.ideas[0]!.id;
  const { lit } = marksOf(whole, { asking: null, fresh: [{ id: idea, what: "new" }, { id: "p_crew", what: "changed" }, { id: "i_gone", what: "new" }] });
  expect([...lit]).toEqual([idea, "p_crew"]);
});
const quiet = { asking: null, fresh: null };

describe("the cards", () => {
  it("stand in the order they came, and every point is on its card once", () => {
    const view = viewOf(first);
    expect(view.columns).toBeNull();
    expect(view.areas.map((a) => a.area.id)).toEqual(first.areas.map((a) => a.id));
    expect(view.areas.flatMap((a) => a.groups.flatMap((g) => g.points)).map((p) => p.id).sort()).toEqual(first.points.map((p) => p.id).sort());
    // a new point is at the bottom of its card
    expect(view.areas[1]!.groups.at(-1)!.points.at(-1)!.id).toBe("p_retry_same");
  });

  it("stand under the sentence once there is one, the same cards, what runs through everything last", () => {
    const view = viewOf(whole);
    expect(view.columns!.map((c) => c.words)).toEqual(whole.order!.sentence.map((p) => p.words));
    expect(view.areas.map((a) => a.area.id)).toEqual([...whole.order!.sentence.flatMap((p) => p.areas), ...whole.order!.under]);
    expect(new Set(view.areas.map((a) => a.area.id)).size).toBe(whole.areas.length);
  });

  it("are never lost: an area the order does not name stands under all of it", () => {
    const newer: Lab = { ...ordered, areas: [...ordered.areas, { id: "a_new", name: "Weather", about: "Simulated", state: "draft", hue: 10 }] };
    expect(viewOf(newer).under.at(-1)!.area.id).toBe("a_new");
  });

  it("keep their named groups in order and put points without one below them", () => {
    const fights = viewOf(whole).areas.find((a) => a.area.id === "a_fights")!;
    const names = fights.groups.map((g) => g.name);
    expect(names.length).toBeGreaterThan(2);
    expect(names.indexOf(null)).toBe(names.length - 1);
  });
});

describe("an idea", () => {
  it("stands in the area of the first point it touches, or of the point it would add", () => {
    expect(homeOf(whole.ideas[0]!, whole)).toBe("a_fights");
    expect(homeOf(whole.ideas[1]!, whole)).toBe("a_keepers");
  });

  it("stands in a list of its own when it touches none", () => {
    const view = viewOf(extra(whole));
    expect(view.ideas.map((i) => i.id)).toEqual(["i_lone"]);
    expect(view.areas.flatMap((a) => a.ideas).map((i) => i.id)).toEqual(["i_1", "i_2"]);
  });
});

describe("the marks", () => {
  it("say a clash at both its points, and the drafts, always", () => {
    const marks = marksOf(whole, quiet);
    expect([...marks.clash]).toEqual([["p_shout", ["p_readings"]], ["p_readings", ["p_shout"]]]);
    expect([...marks.drafts]).toEqual(["p_retry_same", "p_example"]);
    expect(marks.lit.size + marks.asked.size).toBe(0);
  });

  it("say what the question can change only while it is on show, and what an option would change in its place", () => {
    expect([...marksOf(whole, { ...quiet, asking: whole.asks[0]!.touches }).asked].sort()).toEqual([...whole.asks[0]!.touches].sort());
    expect([...marksOf(whole, { ...quiet, asking: whole.asks[0]!.touches, offer: ["p_shout"] }).asked]).toEqual(["p_shout"]);
    expect(marksOf(whole, { ...quiet, asking: whole.asks[0]!.touches, offer: [] }).asked.size).toBe(0);
  });

  it("say what the last round changed while it is news, and nothing for what it took out", () => {
    expect([...marksOf(first, { ...quiet, fresh: first.last!.changed }).lit]).toEqual(["p_free", "p_set"]);
    const gone: Lab = { ...first, last: { ...first.last!, changed: [{ id: "p_free", what: "out" }, { id: "p_nowhere", what: "new" }] } };
    expect(marksOf(gone, { ...quiet, fresh: gone.last!.changed }).lit.size).toBe(0);
  });
});

describe("what belongs to a point", () => {
  it("is what it rests on, what rests on it, and what it clashes with", () => {
    expect([...belongs(whole, "p_shout")].sort()).toEqual(["p_beats", "p_boss", "p_free", "p_readings", "p_shout", "p_shout_fast"]);
  });
  it("is an area's points, and what an idea would change", () => {
    expect(belongs(first, "a_creatures").size).toBe(5);
    expect([...belongs(whole, "i_1")].sort()).toEqual(["i_1", "p_no_chat", "p_report"]);
  });
});

describe("the steps", () => {
  it("go from the canvas to the card and from the card to the page, and back the same way", () => {
    const card = intoFrom(whole, ALL, "p_shout");
    expect(card).toEqual({ at: "area", id: "a_fights" });
    const page = intoFrom(whole, card, "p_shout");
    expect(page).toEqual({ at: "point", id: "p_shout" });
    expect(outOf(whole, page)).toEqual(card);
    expect(outOf(whole, card)).toEqual(ALL);
  });
  it("lead an idea of no area straight to its page, and out to the canvas", () => {
    const lab = extra(whole);
    const page = intoFrom(lab, ALL, "i_lone");
    expect(page).toEqual({ at: "idea", id: "i_lone" });
    expect(outOf(lab, page)).toEqual(ALL);
  });
  it("end at the canvas when what they show is gone", () => {
    expect(standing({ ...whole, points: [] }, { at: "point", id: "p_shout" })).toEqual(ALL);
    expect(standing(whole, { at: "point", id: "p_shout" }).at).toBe("point");
  });
});
