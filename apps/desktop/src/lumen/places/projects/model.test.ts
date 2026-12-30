// How the projects stand, read out of what the daemon says of them.
import { describe, expect, it } from "vitest";
import type { ProjectReading, ReadingStep, SpaceSummary, Turn } from "../../../lib/contract";
import { aProject } from "../../../testing/made";
import { at, NOW } from "../../home/testing/homes";
import { byNeed, cleanSteps, firstAsks, groupsOf, itemOf, lastTalk, lifeOf, nameParts, nextTo, nowAt, sumOf } from "./model";

const road = (...states: ReadingStep["state"][]): ReadingStep[] => states.map((state, i) => ({ text: `Step ${i + 1}`, state }));
const reading = (over: Partial<ProjectReading> = {}): ProjectReading => ({ category: "Home", stand: "It goes on.", steps: road("done", "now", "ahead"), at: at(9), by: "scripted", stale: false, ...over }) as ProjectReading;
const waits = (total: number): SpaceSummary["pending"] => ({ total, cards: total, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 });
const made = (id: string, over: Partial<SpaceSummary> = {}) => aProject({ id, name: id, used: at(10), updated: at(10), ...over });

describe("a project on the page", () => {
  it("waits before it moves, and sleeps after four weeks without an hour or anything new", () => {
    expect(lifeOf(made("a", { pending: waits(2) }), NOW)).toBe("waits");
    expect(lifeOf(made("a"), NOW)).toBe("moves");
    expect(lifeOf(made("a", { used: at(10, 40) }), NOW)).toBe("asleep");
    expect(lifeOf(made("a", { used: at(10, 40), finds: 1 }), NOW)).toBe("moves");
    expect(lifeOf(made("a", { phase: "closed" }), NOW)).toBe("over");
    // what still waits in a closed one is not hidden with it
    expect(lifeOf(made("a", { phase: "closed", pending: waits(1) }), NOW)).toBe("waits");
  });

  it("has its road from her reading, and none where she has not read it", () => {
    const known = itemOf(made("a", { reading: reading() }), NOW);
    expect([known.done, known.now, known.stand]).toEqual([1, 1, "It goes on."]);
    const unknown = itemOf(made("b", { reading: undefined }), NOW);
    expect([unknown.steps, unknown.now, unknown.stand]).toEqual([[], -1, ""]);
  });

  it("shows apart what stands in brackets behind its name", () => {
    expect(nameParts("Flat (simulated)")).toEqual(["Flat", "(simulated)"]);
    expect(nameParts("Flat")).toEqual(["Flat", ""]);
    expect(nameParts("(simulated)")).toEqual(["(simulated)", ""]);
  });
});

describe("the groups", () => {
  const items = [
    made("quiet", { reading: reading({ category: "Study" }) }),
    made("late", { reading: reading({ category: "Home" }), pending: waits(1), used: at(8) }),
    made("later", { reading: reading({ category: "Home" }), used: at(9) }),
    made("most", { reading: reading({ category: "Money" }), pending: waits(3) }),
    made("unread", { reading: undefined, pending: waits(9) }),
  ].map((s) => itemOf(s, NOW));

  it("stand by what needs the person, then by size; the unread ones last", () => {
    expect(groupsOf(items).map((g) => [g.name, g.waits, g.items.length])).toEqual([["Money", 3, 1], ["Home", 1, 2], ["Study", 0, 1], ["", 9, 1]]);
  });

  it("have in each what waits first, then the one used last", () => {
    expect(groupsOf(items)[1]!.items.map((i) => i.id)).toEqual(["late", "later"]);
    expect([...items].sort(byNeed)[0]!.life).toBe("waits");
  });

  it("are counted without the ones that are over", () => {
    const all = [...items, itemOf(made("done", { phase: "delivered" }), NOW)];
    expect(sumOf(all)).toEqual({ open: 5, waiting: 3, waits: 13, asleep: 0, over: 1 });
  });

  it("go on from one project to the next, round the end", () => {
    expect(nextTo(items, "unread", 1)?.id).toBe("quiet");
    expect(nextTo(items, "quiet", -1)?.id).toBe("unread");
  });
});

describe("a road the person writes over", () => {
  it("has one now: what is before it is done, what is after it ahead", () => {
    expect(nowAt(road("done", "now", "ahead"), 2).map((s) => s.state)).toEqual(["done", "done", "now"]);
    expect(nowAt(road("done", "now"), 2).map((s) => s.state)).toEqual(["done", "done"]);
  });

  it("is kept without empty steps, and with at most one now", () => {
    const written: ReadingStep[] = [{ text: "  The  bank ", state: "done" }, { text: " ", state: "now" }, { text: "Move", state: "now" }, { text: "Rest", state: "now" }];
    expect(cleanSteps(written, 60)).toEqual([{ text: "The bank", state: "done" }, { text: "Move", state: "now" }, { text: "Rest", state: "ahead" }]);
    expect(cleanSteps([{ text: "abcdef", state: "now" }], 3)[0]!.text).toBe("abc");
  });
});

describe("what was said last", () => {
  const turn = (id: string, role: Turn["role"], text: string, over: Partial<Turn> = {}): Turn => ({ id, space_id: "a", role, text, created: at(9), ...over });
  const talk = [turn("1", "person", "Is it settled?"), turn("2", "athena", "Yes."), turn("3", "person", "And the keys?"), turn("4", "app", "A calendar asks"), turn("5", "athena", "To the calendar.", { answers: "4" }), turn("6", "athena", "On Friday.", { answers: "3" })];

  it("is the person's last question and the answer to that one, not what stands behind it", () => {
    expect(lastTalk(talk, [])).toEqual({ asked: "And the keys?", text: "On Friday.", stopped: "", at: Date.parse(at(9)) });
    expect(lastTalk(talk.slice(0, 2), [])).toMatchObject({ asked: "Is it settled?", text: "Yes." });
  });

  it("is not what was asked on this page, which stands there already", () => {
    expect(lastTalk(talk, ["And the keys?"])?.asked).toBe("Is it settled?");
    expect(lastTalk(talk, ["And the keys?", "Is it settled?"])).toBeNull();
  });

  it("says that a question was never answered, and nothing where nothing was asked", () => {
    expect(lastTalk([turn("1", "person", "Hello?")], [])).toMatchObject({ asked: "Hello?", text: "" });
    expect(lastTalk([turn("1", "person", "Hello?"), turn("2", "app", "x"), turn("3", "athena", "To x.")], [])?.text).toBe("");
    expect(lastTalk([], [])).toBeNull();
  });
});

describe("the first questions", () => {
  const asks = (over: Partial<SpaceSummary>) => firstAsks(itemOf(made("a", { reading: reading(), ...over }), NOW));
  it("fit how it stands", () => {
    expect(asks({ pending: waits(1) })).toEqual(["wait", "step", "lie"]);
    expect(asks({ finds: 2 })).toEqual(["new", "step", "after"]);
    expect(asks({ used: at(9, 60) })).toEqual(["where", "again", "close"]);
    expect(asks({ phase: "closed" })).toEqual(["learned", "use", "about"]);
    expect(asks({ reading: undefined })).toEqual(["about", "need", "close"]);
  });
});
