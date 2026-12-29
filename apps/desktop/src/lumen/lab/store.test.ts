// The lab on screen over a simulated daemon: never an older one over a newer, the question being read never
// changed under the person, one look at the daemon for each opening, and every word kept that was not taken.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Lab } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { answer, closeLab, decide, keep, onLabEvent, openLab, putAway, redo, resetLab, say, stop, think, undo, useLab, write } from "./store";
import { askFor, FakeLab } from "./testing/fake";
import { LABS } from "./testing/variants";
import { didWords, putWords, roundWords, stepName } from "./words";

vi.mock("../../lib/api");

const first: Lab = { ...LABS.first, tools: { ...LABS.first.tools, search: { on: false } }, asks: [askFor("one", "a_creatures", "p_roles"), askFor("two", "a_fights"), askFor("three", "a_words", "p_kinds")], doing: [], last: undefined };
let d: FakeLab;
const now = () => useLab.getState();
const settle = () => new Promise((r) => setTimeout(r));

beforeEach(() => {
  resetMain();
  resetLab();
  d = new FakeLab(first);
  d.subscribe(onLabEvent);
});
afterEach(() => vi.resetAllMocks());

const opened = async () => {
  await openLab(d.lab.space_id);
  d.asked = [];
};

describe("opening a lab", () => {
  it("reads it, then has her look once, also when questions are ready", async () => {
    await openLab(d.lab.space_id);
    expect(d.asked).toEqual(["read", "think"]);
    expect(now().ask).toBe("one");
  });

  it("says why it could not be read, and asks nothing of her then", async () => {
    d.refuse.read = { status: 404, error: "unknown_ref", reason: "There is no design here." };
    await openLab(d.lab.space_id);
    expect(now().problem).toBe("There is no design here.");
    expect(d.asked).toEqual(["read"]);
  });

  it("drops what comes late for a lab that was left", async () => {
    const reading = openLab(d.lab.space_id);
    closeLab();
    await reading;
    expect(now().lab).toBeNull();
    expect(d.asked).toEqual(["read"]);
  });
});

describe("what is drawn", () => {
  it("is never older than what stands", async () => {
    await opened();
    const old = structuredClone(d.lab);
    d.move((l) => void (l.areas[0]!.name = "Renamed"), true);
    await settle();
    vi.mocked(api.lab).mockResolvedValueOnce(old);
    onLabEvent({ type: "resync" });
    await settle();
    expect(now().lab!.areas[0]!.name).toBe("Renamed");
  });

  it("follows what she is on, which moves without a new revision", async () => {
    await opened();
    d.move((l) => void (l.doing = [{ id: "d", what: "drafts", since: "2026-12-26T10:00:00Z" }]));
    await settle();
    expect(now().lab!.doing).toHaveLength(1);
  });

  it("reads once more for all the events that came during a read", async () => {
    await opened();
    for (let i = 0; i < 6; i++) d.move((l) => void (l.areas[0]!.about = `${i}`), true);
    await settle();
    expect(d.asked.filter((r) => r === "read")).toHaveLength(2);
    expect(now().lab!.areas[0]!.about).toBe("5");
  });

  it("is not read again for an event about something older, or another lab", async () => {
    await opened();
    onLabEvent({ type: "lab_changed", space_id: d.lab.space_id, lab_rev: d.lab.rev - 1 });
    onLabEvent({ type: "lab_changed", space_id: "spc_other", lab_rev: 99 });
    await settle();
    expect(d.asked).toEqual([]);
  });

  it("after the daemon came back, has her go on when nothing waits", async () => {
    await opened();
    d.lab.asks = [];
    onLabEvent({ type: "resync" });
    await settle();
    expect(d.asked).toEqual(["read", "think"]);
  });
});

describe("the question being read", () => {
  it("stays while it waits, whatever comes before it", async () => {
    await opened();
    d.move((l) => void (l.asks = [askFor("clash", "a_fights"), ...l.asks]), true);
    await settle();
    expect(now().lab!.asks[0]!.id).toBe("clash");
    expect(now().ask).toBe("one");
    expect(now().swapped).toBe(false);
  });

  it("is followed by the first one ready after its answer", async () => {
    await opened();
    d.move((l) => void (l.asks = [askFor("clash", "a_fights"), ...l.asks]), true);
    await settle();
    await answer(now().lab!.asks[1]!, now().lab!.asks[1]!.options[0]!);
    expect(now().ask).toBe("clash");
    expect(now().swapped).toBe(false);
  });

  it("says so when it left without the person, until their next move", async () => {
    await opened();
    d.move((l) => void (l.asks = l.asks.slice(1)), true);
    await settle();
    expect(now()).toMatchObject({ ask: "two", swapped: true });
    await answer(now().lab!.asks[0]!, now().lab!.asks[0]!.options[0]!);
    expect(now()).toMatchObject({ ask: "three", swapped: false });
  });

  it("says so too when something else the person did took it", async () => {
    await opened();
    await keep(["p_roles"], false);
    expect(now()).toMatchObject({ ask: "two", swapped: true });
  });

  it("is not taken for swapped when the event of its answer comes first", async () => {
    await opened();
    // the answer is on its way back while the window already reads what it made
    let arrive!: () => void;
    const real = vi.mocked(api.answerLab).getMockImplementation()!;
    vi.mocked(api.answerLab).mockImplementationOnce(async (...a) => {
      const moved = await real(...a);
      d.emit({ type: "lab_changed", space_id: moved.lab.space_id, lab_rev: moved.lab.rev });
      await new Promise<void>((r) => (arrive = r));
      return moved;
    });
    const going = answer(now().lab!.asks[0]!, now().lab!.asks[0]!.options[0]!);
    await settle();
    expect(now()).toMatchObject({ ask: "two", swapped: false });
    arrive();
    await going;
    expect(now()).toMatchObject({ ask: "two", swapped: false });
  });
});

describe("a move", () => {
  it("shows the pick at once and tells what it changed, with names", async () => {
    await opened();
    const ask = now().lab!.asks[0]!;
    const going = answer(ask, ask.options[1]!);
    expect(now().move).toEqual({ kind: "answer", ask: "one", option: "one_no" });
    await going;
    const { told, lab } = now();
    expect(didWords(lab!, told!.round)).toBe("You chose “No to one”.");
    expect(roundWords(lab!, told!.round, told!.before)).toBe(
      "A temper decides what it does unasked and Each creature knows two tricks rested on Three jobs: guard, striker, helper. Look at them again. Left out: Three jobs: guard, striker, helper.",
    );
  });

  it("says when it settled what could not stand together", async () => {
    await opened();
    const [a, b] = d.lab.points;
    const before = { ...d.lab, clashes: [{ id: "c_1", a: a!.id, b: b!.id, why: "One counter." }] };
    const round = { ...d.lab.last!, source: "answer" as const, changed: [] };
    expect(roundWords(d.lab, round, before)).toBe(`“${a!.name}” and “${b!.name}” no longer clash.`);
    // with what settled it, once
    const ended = [{ a: a!.id, b: b!.id, why: "The second counter came." }];
    expect(roundWords(d.lab, { ...round, ended }, before)).toBe(`“${a!.name}” and “${b!.name}” no longer clash. The second counter came.`);
    expect(putWords(d.lab, { ...round, source: "put", ended }, before)).toBe(`Now on the map. “${a!.name}” and “${b!.name}” no longer clash. The second counter came.`);
  });

  it("is made once, however often it is pressed", async () => {
    await opened();
    const ask = now().lab!.asks[0]!;
    await Promise.all([answer(ask, ask.options[0]!), answer(ask, ask.options[1]!), undo()]);
    expect(d.asked).toEqual(["answer"]);
  });

  it("refused because it is gone, says so and shows what is there", async () => {
    await opened();
    const ask = now().lab!.asks[0]!;
    d.lab.asks = d.lab.asks.slice(1);
    d.lab.rev += 1;
    await answer(ask, ask.options[0]!);
    await settle();
    expect(now()).toMatchObject({ refused: "That question is not waiting any more.", ask: "two", told: null });
    expect(d.asked).toEqual(["answer", "read"]);
  });

  it("puts a question away, and a step back brings it again", async () => {
    await opened();
    await putAway(now().lab!.asks[0]!);
    expect(now().ask).toBe("two");
    expect(didWords(now().lab!, now().told!.round)).toBe("Put aside: “(Simulated) one?”");
    await undo();
    expect(now().ask).toBe("one");
  });

  it("taken back brings its question to the front and names what went and came", async () => {
    await opened();
    await answer(now().lab!.asks[0]!, now().lab!.asks[0]!.options[1]!);
    await undo();
    const { told, lab, ask } = now();
    expect(ask).toBe("one");
    expect(didWords(lab!, told!.round, told!.before.last)).toBe("Taken back: “No to one”.");
    expect(roundWords(lab!, told!.round, told!.before)).toBe("Here again: Three jobs: guard, striker, helper.");
    // the name of a point that is in no list any more comes from the lab before
    await answer(lab!.asks[0]!, lab!.asks[0]!.options[0]!);
    await undo();
    expect(roundWords(now().lab!, now().told!.round, now().told!.before)).toBe("Gone again: Point of one.");
  });

  it("taken back leaves the question they read, when that step had answered none", async () => {
    await opened();
    await keep(["p_roles"], false);
    expect(now()).toMatchObject({ ask: "two", swapped: true }); // the first was about what they took out
    await undo();
    expect(now().lab!.asks.map((a) => a.id)).toContain("one");
    expect(now()).toMatchObject({ ask: "two", swapped: false });
  });

  it("taken back stands again, until something else comes", async () => {
    await opened();
    await answer(now().lab!.asks[0]!, now().lab!.asks[0]!.options[0]!);
    const made = now().lab!.points.map((p) => p.name);
    await undo();
    expect(now().lab!.points.map((p) => p.name)).not.toEqual(made);
    await redo();
    const { told, lab } = now();
    expect(lab!.points.map((p) => p.name)).toEqual(made);
    expect(didWords(lab!, told!.round, lab!.last)).toBe("Done again: “Yes to one”.");
    await undo();
    await answer(now().lab!.asks[0]!, now().lab!.asks[0]!.options[1]!);
    await redo();
    expect(now().refused).toBe("There is nothing to take back.");
  });

  it("knows what is as old as the opening", async () => {
    await opened();
    const { entered, lab } = now();
    expect(entered).toBe(lab!.last?.n ?? 0);
    await answer(lab!.asks[0]!, lab!.asks[0]!.options[0]!);
    expect(now().lab!.last!.n).toBeGreaterThan(now().entered);
  });

  it("with an idea, says whether it came in", async () => {
    await opened();
    const idea = now().lab!.ideas[0]!;
    await decide(idea.id, false);
    expect(didWords(now().lab!, now().told!.round)).toBe(`You said no to the idea “${idea.name}”.`);
    await undo();
    await decide(idea.id, true);
    expect(didWords(now().lab!, now().told!.round)).toBe(`You took in the idea “${idea.name}”.`);
  });

  it("opens Settings where a pick is to set a tool up", async () => {
    await opened();
    const ask = now().lab!.asks[0]!;
    await answer(ask, { ...ask.options[0]!, opens: "pictures" });
    expect(useMain.getState().route).toEqual({ view: "settings", item: "lab" });
  });
});

describe("the person's own words", () => {
  it("leave their question as it was until they are read", async () => {
    await opened();
    const going = say("Something else", [], "one");
    expect(now().saying).toMatchObject({ text: "Something else", ask: "one" });
    await settle();
    d.reading!.read([{ do: "point_add", id: "p_mine", area: "a_words", name: "Said by the person", text: "Simulated." }], "I put it under orders.");
    expect(await going).toBe(true);
    expect(now()).toMatchObject({ ask: "one", saying: null, unsaid: null });
    expect(now().told!.round.reply).toBe("I put it under orders.");
  });

  it("stay theirs with the reason when they were not taken", async () => {
    await opened();
    const going = say("Something else", ["p_roles"]);
    await settle();
    d.reading!.fail(503, "Athena could not turn this into changes, so nothing changed. Say it another way.");
    expect(await going).toBe(false);
    expect(now().unsaid).toMatchObject({ text: "Something else", about: ["p_roles"], why: "Athena could not turn this into changes, so nothing changed. Say it another way." });
    expect(vi.mocked(api.sayInLab)).toHaveBeenCalledWith(d.lab.space_id, { text: "Something else", about: ["p_roles"] });
  });

  it("stand in their box again after the person was somewhere else, and in no other design", async () => {
    await opened();
    await putAway(now().lab!.asks[0]!);
    await undo();
    write("one", "Half a thou");
    closeLab();
    const there = new FakeLab({ ...first, space_id: "s_other" });
    await openLab("s_other");
    expect(now()).toMatchObject({ own: null, unsaid: null, aside: {} });
    expect(there.asked).toEqual(["read", "think"]);
    closeLab();
    d = new FakeLab(first);
    await openLab(d.lab.space_id);
    expect(now()).toMatchObject({ ask: "one", own: { ask: "one", text: "Half a thou", open: true } });
  });

  it("not taken after the person had left the design wait for them there", async () => {
    await opened();
    const going = say("Something else", [], "one");
    await settle();
    closeLab();
    d.reading!.fail(503, "Not now.");
    expect(await going).toBe(false);
    expect(now().unsaid).toBeNull();
    await openLab(d.lab.space_id);
    expect(now().unsaid).toMatchObject({ text: "Something else", ask: "one", why: "Not now." });
  });

  it("wait for the ones before them without asking the daemon", async () => {
    await opened();
    const going = say("The first");
    expect(await say("The second")).toBe(false);
    expect(now().unsaid!.why).toBe("Athena is still reading what you said before.");
    await settle();
    d.reading!.read();
    await going;
    expect(d.asked).toEqual(["say"]);
    expect(now().unsaid).toBeNull();
  });
});

describe("what their words brought after her answer", () => {
  it("is told by the step that brought it, and goes with the person's next move", async () => {
    await opened();
    const going = say("At most 300 euros; until May");
    await settle();
    d.reading!.tell("Then it holds.", ["Who does the work?"]);
    await going;
    expect([now().talks, now().turn?.wants, now().put]).toEqual([true, ["Who does the work?"], null]);
    d.put([{ do: "point_add", id: "p_cost", area: first.areas[0]!.id, name: "At most 300 euros", text: "Told." }]);
    await settle();
    expect(putWords(now().lab!, now().put!.round, now().put!.before)).toBe("Now on the map. New: At most 300 euros.");
    // what can be taken back is still what the person did, by its own name
    expect(stepName(now().lab!, now().lab!.last!)).toBe("“At most 300 euros; until May”");
    await undo();
    expect([now().put, now().lab!.points.some((p) => p.id === "p_cost")]).toEqual([null, false]);
    await redo();
    expect([now().lab!.points.some((p) => p.id === "p_cost"), now().turn?.wants]).toEqual([true, ["Who does the work?"]]);
  });

  it("is an offer that waits while they want to be asked first", async () => {
    await opened();
    const offer = { id: "o_1", why: "words", parts: [{ id: "o_1_1", changes: [], changed: [] }] } as unknown as Lab["offer"];
    d.put([], {}, (lab) => (lab.offer = offer));
    await settle();
    expect(putWords(d.lab, d.rounds[0]!)).toBe("There is 1 thing I would change.");
  });
});

describe("what she looked up for the person", () => {
  const search = { tools: { ...first.tools, search: { on: true } } };
  beforeEach(() => {
    d = new FakeLab({ ...first, ...search });
    d.subscribe(onLabEvent);
  });

  it("is told when it comes, and goes with the person's next move", async () => {
    await opened();
    const going = say("Look up how loud a storm is");
    await settle();
    d.reading!.read([], "I look it up.");
    await going;
    d.lookedUp("storm loudness", "Loud enough that nobody hears a bell.");
    await settle();
    expect(now().told!.round.reply).toBe("I look it up.");
    expect(now().found).toMatchObject({ looked_up: "storm loudness", reply: "Loud enough that nobody hears a bell." });
    expect(now().ask).toBe("one");
    await answer(now().lab!.asks[0]!, now().lab!.asks[0]!.options[0]!);
    expect(now().found).toBeNull();
  });

  it("is told on opening while nothing was done since, and not of one she looked up by herself", async () => {
    d.lookedUp("storm loudness", "Loud.");
    await openLab(d.lab.space_id);
    await settle();
    expect(now().found?.reply).toBe("Loud.");
    await putAway(now().lab!.asks[0]!);
    d.lookedUp("bells at sea", "");
    await settle();
    expect(now().found).toBeNull();
  });
});

describe("stopping her", () => {
  it("starts nothing by itself until the person does something", async () => {
    await opened();
    d.lab.asks = [];
    d.lab.doing = [{ id: "d", what: "asks", since: "2026-12-26T10:00:00Z" }];
    await stop();
    onLabEvent({ type: "resync" });
    await settle();
    expect(d.asked).toEqual(["stop", "read"]);
    expect(now().resting).toBe(true);
    await think();
    expect(now().resting).toBe(false);
  });
});
