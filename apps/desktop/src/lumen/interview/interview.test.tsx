// The talk a project begins with, in the window: from the first words to the signature, by keys alone.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BuildUp, BuildUpPlan, Question } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { lumenRoute } from "../../main/route";
import { useMain } from "../../main/store";
import { aProject } from "../../testing/made";
import { openShell } from "../../testing/shell";
import { resetSession } from "../journey/session";
import { FakeEngine } from "../journey/testing/engine";
import { GOLDEN } from "../journey/testing/golden";
import { wireEngine, wireNotBuilt } from "../journey/testing/wire";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { changedBy, shownOf } from "./Beside";
import { partsOf } from "./Paper";
import { standIn } from "./Room";
import { actOf, stepOf, talks, turnsOf } from "./steps";
import { useTwinOut } from "./twinOut";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const SAID = "The pupils' concert is on 5 February. I do the money on Friday afternoons. I have 19 pupils at the moment.";
const base = GOLDEN[0]!;
const q = (over: Partial<Question>): Question => ({ ...base.questions[0]!, id: "goal", kind: "choice", when: undefined, ...over });
const FEE = q({ id: "fee", kind: "words", module: "evidence", ask: "What does a lesson cost?", why: "I count what is still owed.", options: [], suggest: [] });
const PLAN: BuildUpPlan = { ...base, title: "Lessons and money", request: SAID, questions: [base.questions[0]!, FEE] };

const space = () => aProject();
let fake: FakeEngine;

async function pass(ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= 100) await act(() => vi.advanceTimersByTimeAsync(Math.min(100, left)));
}
async function key(k: string): Promise<void> {
  const at = document.activeElement!;
  const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
  act(() => void at.dispatchEvent(e));
  if (!e.defaultPrevented && k === "Enter" && at instanceof HTMLButtonElement) act(() => at.click());
  if (!e.defaultPrevented && k === "Enter" && at instanceof HTMLInputElement) act(() => at.form!.requestSubmit());
  await pass(50);
}
async function type(text: string): Promise<void> {
  if (!/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? "")) await key(text[0]!);
  const at = document.activeElement as HTMLInputElement | HTMLTextAreaElement;
  await act(async () => void fireEvent.change(at, { target: { value: text } }));
  await key("Enter");
}
async function open(hash: string): Promise<void> {
  await openShell(hash, { spaces: [space()], active: "spc_a" });
  await act(async () => void (await vi.dynamicImportSettled()));
  await pass(6000);
}
/** What was said has been read, and she asks. */
async function asked(): Promise<BuildUp> {
  const b = fake.read(SAID);
  await open(`#build/${b.id}`);
  return b;
}
const talk = () => screen.getByRole("region", { name: "A talk about your project" }).textContent!.replace(/\s+/g, " ");
const press = async (name: string | RegExp) => {
  await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
  await pass(4000);
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 10) });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  Range.prototype.getBoundingClientRect = () => ({ left: 100, top: 200, right: 700, bottom: 260 }) as DOMRect; // the DOM of the tests lays nothing out
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetSession();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  fake = wireEngine(new FakeEngine({ plans: [PLAN], sentences: [SAID] }));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setLocale("en");
  window.location.hash = "";
});

describe("the talk", () => {
  it("begins with what the person says, and nothing else is on the screen to do", async () => {
    await open("#start");
    expect(talk()).toContain("What would you like to get done?");
    await type(SAID);
    await pass(6000);
    expect(api.startBuildUp).toHaveBeenCalledWith({ sentence: SAID });
    expect(window.location.hash).toBe("#build/bld_fake1");
    expect(talk()).toContain(PLAN.questions[0]!.ask);
    expect(screen.queryByText(FEE.ask)).toBeNull(); // one at a time
  });

  it("begins with a sentence that has a question in it, too", async () => {
    await open("#start");
    const question = "I file VAT for a small shop. Which receipts count?";
    await type(question);
    await pass(6000);
    expect(api.startBuildUp).toHaveBeenCalledWith({ sentence: question });
  });

  it("takes an answer by hand and one in words, then lays the paper down for one signature", async () => {
    await asked();
    await key("1");
    await pass(6000);
    expect(api.answerBuildUp).toHaveBeenCalledWith("bld_fake1", "goal", { values: [PLAN.questions[0]!.options[0]!.value] });
    expect(talk()).toContain(FEE.ask);
    await type("32 euros, and the little ones pay 24");
    await pass(6000);
    expect(vi.mocked(api.buildUpSay).mock.calls.at(-1)![1]).toEqual({ question: "fee", text: "32 euros, and the little ones pay 24" });
    expect(screen.getByRole("region", { name: "What you sign" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Hold to sign/ })).toHaveLength(1);
  });

  it("is over when the person says that is enough", async () => {
    await asked();
    await press("That is enough");
    expect(api.decideTheRest).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("region", { name: "What you sign" })).toBeTruthy();
  });

  it("says on the paper what she always holds to for this person", async () => {
    vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0, standing: [{ id: "m1", line: "Never on a Sunday" }] } as never);
    await asked();
    await press("That is enough");
    expect(screen.getByText("Never on a Sunday")).toBeTruthy();
  });

  it("does not hold them on the paper while she still writes it", async () => {
    await asked();
    vi.mocked(api.decideTheRest).mockImplementation(async (id) => {
      const b: BuildUp = { ...fake.rest(id), drafting: true };
      delete b.signature;
      return b;
    });
    await press("That is enough");
    expect(screen.getByText(/mostly takes one to two minutes/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Hold to sign/ }).disabled).toBe(true);
    await press("Go home meanwhile");
    expect(useMain.getState().route).toEqual({ view: "home" });
  });

  it("finds the same question again, and asks nothing twice", async () => {
    const b = fake.read(SAID);
    fake.answer(b.id, "goal", { values: [PLAN.questions[0]!.options[0]!.value] });
    await open(`#build/${b.id}`);
    expect(talk()).toContain(FEE.ask);
    expect(api.buildUpSay).not.toHaveBeenCalled();
  });

  it("asks an earlier question again when the person wants to change it", async () => {
    const b = fake.read(SAID);
    fake.answer(b.id, "goal", { values: [PLAN.questions[0]!.options[0]!.value] });
    await open(`#build/${b.id}`);
    await press("Everything so far");
    await key("Escape");
    expect(screen.queryByRole("region", { name: "Everything so far" })).toBeNull();
    await press("Everything so far");
    await press(`Change your answer to: ${PLAN.questions[0]!.ask}`);
    await pass(6000);
    expect(talk()).toContain(PLAN.questions[0]!.ask);
  });

  it("keeps the words when they did not reach her, and says why", async () => {
    await asked();
    vi.mocked(api.answerBuildUp).mockRejectedValueOnce(new DaemonError(409, "conflict" as never, "That one cannot be chosen now."));
    await key("1");
    await pass(6000);
    expect(screen.getByRole("alert").textContent).toContain("That one cannot be chosen now.");
    await key("Enter"); // try again
    await pass(6000);
    expect(talk()).toContain(FEE.ask);
  });

  it("speaks Arabic", async () => {
    fake.read(SAID);
    await open("#build/bld_fake1");
    await act(async () => setLocale("ar"));
    await pass(1000);
    expect(screen.getByRole("button", { name: "هذا يكفي" })).toBeTruthy();
  });
});

describe("a paper that proposes a twin", () => {
  const WHY = "It would write to the parents who still owe a lesson.";
  beforeEach(() => useTwinOut.setState({ of: new Set() }));
  async function paper(): Promise<void> {
    fake = wireEngine(new FakeEngine({ plans: [{ ...PLAN, twin: { why: WHY, channels: ["gmail", "whatsapp"] } }], sentences: [SAID] }));
    await asked();
    await press("That is enough");
  }
  const sign = async () => {
    fireEvent.pointerDown(screen.getByRole("button", { name: /Hold to sign/ }));
    await pass(1500);
  };

  it("says why and where it would write, and its setup opens once it is signed as it stands", async () => {
    await paper();
    const line = screen.getByText(WHY).closest("li")!;
    expect(line.textContent).toContain("Gmail and WhatsApp");
    await sign();
    expect(vi.mocked(api.signBuildUp).mock.calls).toEqual([["bld_fake1", expect.any(Number)]]);
    await pass(1000);
    expect(useMain.getState().route).toEqual({ view: "twin", space: "sp_fake1" });
    expect(vi.mocked(api.twinSay).mock.calls.map(([id, body]) => [id, body])).toEqual([["twn_fake1", { text: "Let's set it up" }]]);
  });

  it("is signed without it once it was left out, and leads to the project", async () => {
    await paper();
    await press("Leave it out");
    expect(screen.queryByText(WHY)).toBeNull();
    await press("Put it back");
    expect(screen.getByText(WHY)).toBeTruthy();
    await press("Leave it out");
    await sign();
    expect(vi.mocked(api.signBuildUp).mock.calls).toEqual([["bld_fake1", expect.any(Number), false]]);
    await pass(1000);
    expect(useMain.getState().route).toEqual(lumenRoute("sp_fake1", "use"));
  });
});

describe("what can stop it", () => {
  it("says plainly that it is planned while its routes answer 501", async () => {
    wireNotBuilt("This comes later.");
    await open("#start");
    await type(SAID);
    await pass(2000);
    expect(screen.getByText("Planned")).toBeTruthy();
    expect(screen.getByText("This comes later.")).toBeTruthy();
    expect(window.location.hash).toBe("#start");
  });

  it("stops when the engine cannot run, with its reason and the way to Settings, and goes on from there", async () => {
    vi.mocked(api.buildUpSay).mockImplementationOnce(async (_id, _body, onEvent) => {
      onEvent({ type: "start", turn_id: "t1", engine: "claude_code", simulated: false, seq: 1 });
      onEvent({ type: "error", error: "engine_unavailable", reason: "Claude Code is not signed in.", turn_id: "t1", seq: 2 });
    });
    await open("#start");
    await type(SAID);
    await pass(6000);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Claude Code is not signed in.");
    expect(within(alert).getByRole("button", { name: "Open Settings" })).toBeTruthy();
    expect(api.buildUpSay).toHaveBeenCalledTimes(1); // she is not asked again unless the person says so
    await key("Enter"); // try again
    await pass(6000);
    expect(talk()).toContain(PLAN.questions[0]!.ask);
  });
});

it("grows a project that has none on record by the same talk", async () => {
  await open("#p/spc_a/build");
  await press("Grow it with a new build-up");
  expect(talk()).toContain("What should change in Music channel?");
  await type(SAID);
  await pass(3000);
  expect(vi.mocked(api.startBuildUp).mock.calls[0]![0]).toMatchObject({ grows: "spc_a" });
});

describe("the room", () => {
  it("keeps her face over the words, however many lines they are", () => {
    const at = (high: number) => standIn(1280, 720, 0.46, false, 397, high).her!;
    expect(at(32)).toEqual(at(0));
    expect(at(120).eyeY!).toBeLessThan(at(32).eyeY!);
    expect(at(120).zoom!).toBeGreaterThan(at(32).zoom!); // a larger number is further away
  });
});

describe("a question as a step of the talk", () => {
  const b = (over: Partial<BuildUp> = {}): BuildUp => ({ ...new FakeEngine({ plans: [PLAN], sentences: [SAID] }).read(SAID), ...over });
  const two = q({ options: [{ value: "a", label: "Every week" }, { value: "b", label: "Once a month" }], suggest: ["a"] });

  it("says what she heard, and what the answer changes", () => {
    expect(stepOf(b({ says: "You teach 19 pupils." }), FEE)).toMatchObject({ says: "You teach 19 pupils.", ask: FEE.ask, changes: FEE.why, answer: { as: "words" } });
  });
  it("is a talk until it is signed", () => {
    expect(talks(b())).toBe(true);
    expect(talks(b({ state: "signed" }))).toBe(false);
  });
  it("sends the whole sentence when it told more than what was chosen", () => {
    expect(actOf(two, { value: { as: "one", id: "a" }, by: "hand" })).toEqual({ do: "pick", values: ["a"] });
    expect(actOf(two, { value: { as: "one", id: "a" }, by: "words", text: "every week" })).toEqual({ do: "pick", values: ["a"] });
    const more = "Every week, but never on a Sunday because of my mother";
    expect(actOf(two, { value: { as: "one", id: "a" }, by: "words", text: more })).toEqual({ do: "say", text: more });
    expect(actOf(two, { value: { as: "open", how: "decide" }, by: "hand" })).toEqual({ do: "decide" });
  });
  it("keeps an answer in words that chose nothing", () => {
    const kept = b({ answers: [{ question: PLAN.questions[0]!.id, values: [], source: "you", note: "Only on Fridays", at: "" }] as never });
    expect(turnsOf(kept)[0]!.given).toEqual({ value: { as: "words", text: "Only on Fridays" }, by: "words", text: "Only on Fridays" });
  });
  it("shows beside the question what the last answer told, by its name", () => {
    const heard = [{ what: "Pupils", value: "19", words: "I have 19 pupils", question: "" }, { what: "Fee", value: "32 euros", words: "32", question: "fee" }];
    expect(changedBy(b({ heard } as never)).map((c) => c.value)).toEqual(["19"]);
    expect(changedBy(b({ heard, last: { question: "fee", added: [], dropped: [], changed: [], pruned: [] } } as never)).map((c) => c.value)).toEqual(["32 euros"]);
  });
  it("names what the last answer brought to the page, however long the list is", () => {
    const parts = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, role: "tile", label: id }));
    const of = shownOf(b({ blueprint: { parts, links: [] }, last: { question: "fee", added: ["f"], dropped: [], changed: [], pruned: [] } } as never));
    expect(of.map((p) => p.id)).toEqual(["a", "b", "c", "f"]);
    expect(of.filter((p) => p.fresh).map((p) => p.id)).toEqual(["f"]);
  });
  it("says on the paper which field means done, and from which day a rhythm counts", () => {
    const day = (key: string, label: string) => ({ key, label, type: "day" }), signature = { rev: 1, counts: ["Open is what is unpaid."], gates: [], assumptions: [] };
    const own = { kinds: [
      { key: "bill", name: "bill", done: "paid", fields: [{ key: "paid", label: "paid", type: "yes_no" }] },
      { key: "task", name: "task", done: "on", fields: [day("on", "done on")] },
      { key: "walk", name: "walk", done: "on", fields: [day("on", "last time"), day("first", "first walk"), { key: "often", label: "how often", type: "rhythm", last: "on", begins: "first" }] },
    ] };
    const lines = (plan: object) => partsOf(b({ signature, plan: { ...PLAN, ...plan } } as never)).find((p) => p.key === "interview.paper.counts")?.lines;
    expect(lines({ own })).toEqual(["Open is what is unpaid.", "“bill” is done once “paid” is a yes.", "“task” is done once a day stands under “done on”.", "“walk” comes round from the day under “first walk” on, until the first time is noted as done."]);
    expect(lines({})).toEqual(["Open is what is unpaid."]);
  });
  it("names on the paper what always waits, and what is not sure yet", () => {
    const signature = { rev: 1, counts: ["Open is what is owed less what came in."], worked: ["2 lessons at 32 make 64."], gates: ["Sending a reminder"], assumptions: [], usual: ["Usual in lessons: a month's notice."], uncounted: ["Who is ill"], kept_from: [{ who: "Grandma", what: "the book" }] };
    const heard = [{ what: "Pupils", value: "19", words: "I have 19 pupils", question: "" }];
    const parts = partsOf(b({ signature, heard } as never), ["Nothing on Sundays"]);
    const of = (k: string) => parts.find((p) => p.key === `interview.paper.${k}`)?.lines;
    expect(of("told")).toEqual(["Pupils: 19"]);
    expect(parts[1]).toEqual({ key: "interview.paper.secret", lines: ["Grandma must not know of this: the book."] });
    expect(of("counts")).toEqual(["2 lessons at 32 make 64.", "Open is what is owed less what came in."]);
    expect(of("waits")).toEqual(["Sending a reminder", "Whatever would change something outside this project"]);
    expect(of("always")).toEqual(["Nothing on Sundays"]);
    expect(of("open")).toEqual(["Usual in lessons: a month's notice.", "Who is ill"]);
  });
});
