// The conversation outside any project on Home (docs/features/partner.md), over a mocked daemon: what is typed
// goes to core and starts no need; a reply stands once, while it is written and once it is kept; what an
// exchange was about is the person's to correct; what she offers begins once; the day is opened once a visit.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, BeginPart, Focus, NudgePart, OpeningPart, SpaceSummary, Turn, TurnPart } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { useMain } from "../../main/store";
import { deferred, go } from "../../testing/hands";
import { aProject, engine } from "../../testing/made";
import { openShell, type MainState } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { openTalk } from "../home/whole";
import { FakeEngine } from "../journey/testing/engine";
import { resetNeeds } from "../needs/store";
import { resetRemembered } from "../places/Remembered";
import { ask, done, heldRuns, runs, send, text } from "../shell/testing/runs";
import { resetTrial } from "../trial/store";
import { USED_UP } from "../trial/testing/trials";
import { begin, resetPartner } from "./store";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../voice/player", () => ({ claim: () => () => undefined, playBlob: vi.fn(async () => "played"), stopSound: vi.fn() }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const RELAY = aProject({ id: "spc_r", name: "Relay" });
const GARDEN = aProject({ id: "spc_g", name: "Garden" });
const LOCAL = aProject({ id: "spc_l", name: "Diary", partner_sight: "local" });
const SHUT = aProject({ id: "spc_s", name: "Old flat", phase: "closed" });

const relay: Focus = { kind: "project", space_id: "spc_r" };
const now = () => new Date().toISOString();
const words = (s: string): TurnPart => ({ kind: "text", text: s });
/** A question and her reply as the daemon keeps them: `turn_<n>p` and `turn_<n>`. */
const pair = (n: string, asked: string, parts: TurnPart[], over: Partial<Turn> = {}): Turn[] => [
  { id: `turn_${n}p`, space_id: "", role: "person", text: asked, created: now(), ...(over.focus ? { focus: over.focus } : {}) },
  { id: `turn_${n}`, space_id: "", role: "athena", text: "", created: now(), parts, answers: `turn_${n}p`, ...over },
];
const first = (id: string, part: TurnPart): Turn => ({ id, space_id: "", role: "athena", text: "", created: now(), parts: [part] });
const nudge: NudgePart = { kind: "nudge", why: "silent", space_id: "spc_r", line: "Relay has been quiet for 9 days. Shall we look at it?", line_code: { code: "partner.nudge.silent", values: { name: "Relay", n: 9 } } };
const opening: OpeningPart = {
  kind: "opening",
  lines: [
    { line: "Relay: 2 things wait for your signature.", line_code: { code: "partner.opening.waiting", values: { name: "Relay", n: 2 } }, space_id: "spc_r" },
    { line: "I would start with Relay.", line_code: { code: "partner.opening.first", values: { name: "Relay" } }, space_id: "spc_r" },
  ],
};

const talk = () => screen.getByRole("dialog", { name: "Everything we said" });
const thread = () => screen.getByRole("region", { name: "What you two said, the newest last" });
const head = () => talk().querySelector<HTMLElement>(".lm-tk__head .lm-tk-chip")!;
const click = (el: Element) => act(async () => void fireEvent.click(el));
const tell = (e: AppEvent) => act(async () => useMain.getState().handleEvent(e));
/** How often the words stand on the page, without what only a screen reader is told. */
const times = (s: string) => {
  const page = document.body.cloneNode(true) as HTMLElement;
  page.querySelectorAll("[aria-live].lm-announce").forEach((el) => el.remove());
  return page.textContent!.split(s).length - 1;
};
const kept = (turns: Turn[]) => vi.mocked(api.conversation).mockImplementation(async (id) => (id ? [] : turns));

async function home(turns: Turn[] = [], over: MainState = {}, strict = false) {
  kept(turns);
  vi.mocked(api.spaces).mockResolvedValue((over.spaces as SpaceSummary[]) ?? [RELAY, GARDEN, LOCAL, SHUT]);
  await openShell("#home", { spaces: [RELAY, GARDEN, LOCAL, SHUT], ...over }, strict ? <StrictMode><Shell /></StrictMode> : <Shell />);
}

beforeEach(() => {
  heldRuns();
  openTalk(); // where the whole thread stands
  resetPartner();
  resetNeeds();
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.ledger).mockResolvedValue({ rows: [], totals: { calls: 0, cost_usd: 0, cost_estimated: true } });
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.openDay).mockResolvedValue({});
  vi.mocked(api.spaces).mockResolvedValue([RELAY]);
});

tidy();

describe("what is typed on home", () => {
  it("goes to the conversation outside any project, starts no need and leaves the page where it is", async () => {
    await home();
    const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Ask Athena" });
    expect(box.placeholder).toBe("Say anything: a thought, your projects, something new");
    await ask("Price my flat", "turn_1");
    expect(runs).toHaveLength(1);
    expect(runs[0]!.body).toEqual({ text: "Price my flat" }); // no project
    expect(api.startNeed).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#home");
    expect(within(thread()).getByText("Price my flat")).toBeTruthy();
  });
});

describe("what she kept while she answered", () => {
  const memory = { id: "mem_new", line: "The dentist is on Friday", space_id: "spc_r", was: { id: "mem_old", line: "The dentist is on Tuesday" } };
  const line = () => document.querySelector<HTMLElement>(".lm-kept")!;
  beforeEach(resetRemembered);

  it("stands under her words with what held before, and one press takes both back, once", async () => {
    await home();
    const run = await ask("It is on Friday now", "turn_1");
    await send(run, { type: "tool", name: "remember", label: "Remembered: The dentist is on Friday", class: "auto", memory });
    await text(run, "turn_1", "Noted.");
    expect(line().textContent).toContain("Remembered: The dentist is on Friday");
    expect(line().textContent).toContain("Was: The dentist is on Tuesday");
    const answer = deferred<{ id: string; undone: boolean }>();
    vi.mocked(api.undoMemory).mockReturnValue(answer.promise);
    const button = within(line()).getByRole<HTMLButtonElement>("button", { name: "Take it back" });
    await click(button);
    expect(button.disabled).toBe(true);
    await act(async () => answer.resolve({ id: "mem_new", undone: true }));
    expect(api.undoMemory).toHaveBeenCalledTimes(1);
    expect(api.undoMemory).toHaveBeenCalledWith("spc_r", "mem_new", "mem_old");
    expect(within(line()).getByRole("status").textContent).toBe("Taken back. What held before holds again.");
    expect(within(line()).queryByRole("button")).toBeNull();
  });

  it("says why when it changed since, reads as taken back in a conversation read again, and says what always holds", async () => {
    const kept = (m: object): TurnPart => ({ kind: "tool", name: "remember", label: "Remembered", class: "auto", memory: { ...memory, ...m } });
    await home([...pair("1", "On Friday", [kept({ undone: true })]), ...pair("2", "Never before ten", [kept({ id: "mem_wish", line: "Never before ten", was: undefined, always: true })])]);
    const [first, second] = [...document.querySelectorAll<HTMLElement>(".lm-kept")];
    expect(within(first!).queryByRole("button")).toBeNull();
    expect(second!.textContent).toContain("She will always hold to: Never before ten");
    vi.mocked(api.undoMemory).mockRejectedValue(new DaemonError(409, "bad_request", "This changed since she kept it."));
    await click(within(second!).getByRole("button", { name: "Take it back" }));
    expect(within(second!).getByText("This changed since she kept it.")).toBeTruthy();
    expect(within(second!).getByRole("button", { name: "Take it back" })).toBeTruthy();
  });

  it("in a project it stands under her voice", async () => {
    await home();
    vi.mocked(api.forgotten).mockResolvedValue([]);
    await go("#p/spc_r/use");
    const run = await ask("It is on Friday now", "turn_1");
    await send(run, { type: "tool", name: "remember", label: "Remembered: The dentist is on Friday", class: "auto", memory });
    await text(run, "turn_1", "Noted.");
    await done(run, "turn_1");
    expect(document.querySelector(".lm-voice .lm-kept")!.textContent).toContain("Was: The dentist is on Tuesday");
  });
});

describe("a reply in the thread", () => {
  it("streams in place and stands once: while it is written, once it is whole, and once the daemon kept it", async () => {
    await home();
    const run = await ask("How are you?", "turn_1");
    expect(within(thread()).getByText("Her reply is coming…")).toBeTruthy();
    expect(within(thread()).getByText("Simulated")).toBeTruthy();
    await text(run, "turn_1", "Awake and");
    expect(times("Awake and")).toBe(1); // no bubble, island or corner beside the thread
    const node = thread().querySelector(".lm-tk-x")!;
    await text(run, "turn_1", " well.");
    kept(pair("1", "How are you?", [words("Awake and well.")]));
    await done(run, "turn_1");
    expect(times("Awake and well.")).toBe(1);
    await tell({ type: "turn_done", space_id: "", turn_id: "turn_1" });
    expect(times("Awake and well.")).toBe(1);
    expect(times("How are you?")).toBe(1);
    expect(thread().querySelector(".lm-tk-x")).toBe(node); // the same place in the page: what has the focus keeps it
  });

  it("is told to a screen reader once, whole and politely, and nothing that stood there before is", async () => {
    await home(pair("0", "Hello", [words("Hello to you.")]));
    const live = document.querySelectorAll('[data-lm-announce="talk"]');
    expect(live).toHaveLength(1);
    expect(live[0]!.getAttribute("aria-live")).toBe("polite");
    expect(live[0]!.textContent).toBe("");
    const run = await ask("How are you?", "turn_1");
    await text(run, "turn_1", "Awake and");
    expect(live[0]!.textContent).toBe("");
    await text(run, "turn_1", " **well**.");
    await done(run, "turn_1");
    expect(live[0]!.textContent).toBe("Awake and well.");
  });

  it("goes on in her voice when the person leaves while it is coming, and one read whole does not come up again", async () => {
    await home([], { spaces: [RELAY] });
    const run = await ask("How are you?", "turn_1");
    await text(run, "turn_1", "Awake and");
    await go("#projects");
    expect(times("Awake and")).toBe(1); // the voice has it now
    await go("#home");
    expect(times("Awake and")).toBe(1);
    await done(run, "turn_1");
    await go("#projects");
    expect(times("Awake and")).toBe(0);
  });

  it("folds what she did into one line, and shows it all on asking", async () => {
    const did = (label: string): TurnPart => ({ kind: "tool", name: "read_records" as never, label, class: "auto" });
    await home(pair("1", "How is Relay?", [did("Looked at how Relay stands"), did("Read what waits"), did("Read the messages"), words("Fine.")]));
    const fold = within(thread()).getByRole("button", { name: "Read the messages, and 2 more steps" });
    expect(fold.getAttribute("aria-expanded")).toBe("false");
    expect(within(thread()).queryByText("Looked at how Relay stands")).toBeNull();
    await click(fold);
    expect(within(thread()).getByText("Looked at how Relay stands")).toBeTruthy();
  });

  it("stopped, says why, and is asked again from there; with no engine it leads to Settings", async () => {
    await home(pair("1", "How is Relay?", [], { stopped: "There is no Meta key: add one in Settings or set META_API_KEY", stopped_code: { code: "engines.no_key.meta", values: {} } }));
    expect(within(thread()).getByText(/There is no Meta key/)).toBeTruthy();
    await click(within(thread()).getByRole("button", { name: "Ask again" }));
    expect(runs[0]!.body).toEqual({ text: "How is Relay?" });
    await click(within(thread()).getAllByRole("button", { name: "Open Settings" })[0]!);
    expect(useMain.getState().route).toEqual({ view: "settings", item: "engine" });
  });

  it("says before anybody asks that the engine cannot run here, with the way to Settings", async () => {
    await home([], { engine: { ...engine, blocked: "Claude Code is not installed" } });
    expect(within(talk()).getByText("She cannot answer now: Claude Code is not installed")).toBeTruthy();
    expect(within(talk()).getByRole("button", { name: "Open Settings" })).toBeTruthy();
  });

  it("a card of another computer is a line: nothing to sign, and the words around it stand", async () => {
    await home(pair("1", "Change it", [words("I filed it."), { kind: "card", card_id: "card_there" }]), { waiting: [] });
    expect(screen.getByText("I filed it.")).toBeTruthy();
    const line = document.querySelector(".lm-tk-card")!;
    expect(line.tagName).toBe("P");
    expect(line.textContent).toContain("A card she filed");
  });

  it("a card she filed is the door to where it is signed while it waits, and a line once it is decided", async () => {
    const card = { id: "card_1", space_id: "spc_r", action: "propose_brief" as const, label: "Change the brief", args: {}, state: "waiting" as const, created: now() };
    await home(pair("1", "Change it", [words("I filed it."), { kind: "card", card_id: "card_1" }]), { waiting: [card] });
    await click(within(thread()).getByRole("button", { name: /Change the brief/ }));
    expect(screen.getByRole("dialog", { name: "Review and sign" })).toBeTruthy();
    await act(async () => useMain.setState({ waiting: [], resolved: [{ ...card, state: "declined" }] }));
    expect(within(thread()).queryByRole("button", { name: /Change the brief/ })).toBeNull();
    expect(within(thread()).getByText("Declined")).toBeTruthy();
  });
});

describe("with the keyboard", () => {
  it("the thread takes the focus to be scrolled, and the focus stays where it is while a reply comes in", async () => {
    await home(pair("0", "Hello", [words("Hello to you.")]));
    expect(thread().tabIndex).toBe(0);
    const run = await ask("How are you?", "turn_1");
    thread().focus();
    await text(run, "turn_1", "Awake.");
    kept([...pair("0", "Hello", [words("Hello to you.")]), ...pair("1", "How are you?", [words("Awake.")])]);
    await done(run, "turn_1");
    await tell({ type: "turn_done", space_id: "", turn_id: "turn_1" });
    expect(document.activeElement).toBe(thread());
  });

  it("the chip of a reply that is about the same as the one before is reached and opened like the others", async () => {
    await home([...pair("1", "How is Relay?", [words("Fine.")], { focus: relay }), ...pair("2", "Who wrote?", [words("Marta.")], { focus: relay })]);
    const quiet = thread().querySelector<HTMLElement>(".lm-tk-about[data-same] button")!;
    quiet.focus();
    await click(quiet);
    const choices = screen.getByRole("dialog", { name: "What was this about?" });
    expect(choices.contains(document.activeElement)).toBe(true);
    await act(async () => void fireEvent.keyDown(document.activeElement!, { key: "Escape" }));
    expect(screen.queryByRole("dialog", { name: "What was this about?" })).toBeNull();
    expect(document.activeElement).toBe(quiet);
  });
});

describe("the thread", () => {
  it("empty, invites a word and gives three ways to begin; each is asked in core", async () => {
    await home();
    const tries = within(within(thread()).getByRole("group", { name: "To begin with" })).getAllByRole("button");
    expect(tries.map((b) => b.textContent)).toEqual(["Let's just talk for a bit", "How do my projects stand?", "I have an idea for something new"]);
    await click(tries[1]!);
    expect(runs[0]!.body).toEqual({ text: "How do my projects stand?" });
  });

  it("with no project yet, suggests nothing about projects", async () => {
    await home([], { spaces: [] });
    expect(within(thread()).queryByRole("button", { name: "How do my projects stand?" })).toBeNull();
  });

  it("that cannot be read says why, and is read on asking; one already there stays", async () => {
    vi.mocked(api.conversation).mockRejectedValue(new DaemonError(500, "bad_request", "the store is locked"));
    await openShell("#home", { spaces: [RELAY] });
    expect(within(talk()).getByText("the store is locked")).toBeTruthy();
    kept(pair("1", "Hello", [words("Hello to you.")]));
    await click(within(talk()).getByRole("button", { name: "Try again" }));
    expect(within(thread()).getByText("Hello to you.")).toBeTruthy();
    vi.mocked(api.conversation).mockRejectedValue(new DaemonError(500, "bad_request", "the store is locked"));
    await tell({ type: "turn_done", space_id: "" });
    expect(within(thread()).getByText("Hello to you.")).toBeTruthy();
    expect(within(talk()).getByText(/the store is locked/)).toBeTruthy();
  });

  it("shows the last twenty and the earlier ones on asking, and never how many there are", async () => {
    await home(Array.from({ length: 25 }, (_, i) => pair(`${i}`, `Question ${i}`, [words(`Answer ${i}`)])).flat());
    expect(within(thread()).queryByText("Answer 4")).toBeNull();
    expect(within(thread()).getByText("Answer 5")).toBeTruthy();
    expect(talk().textContent).not.toMatch(/\b(20|25|50)\b/);
    await click(within(thread()).getByRole("button", { name: "Show earlier" }));
    expect(within(thread()).getByText("Answer 0")).toBeTruthy();
    expect(within(thread()).queryByRole("button", { name: "Show earlier" })).toBeNull();
  });

  it("leaves another project's turn alone, and reads its own again when one of its turns ends", async () => {
    await home();
    const reads = () => vi.mocked(api.conversation).mock.calls.filter(([id]) => !id).length;
    const before = reads();
    await tell({ type: "turn_done", space_id: "spc_r" });
    expect(reads()).toBe(before);
    await tell({ type: "turn_done", space_id: "" });
    expect(reads()).toBe(before + 1);
  });
});

describe("what an exchange was about", () => {
  const about = () => pair("1", "How is Relay?", [words("Fine.")], { focus: relay });

  it("stands at the head and where it changes, by its name, and quietly where it does not", async () => {
    await home([...about(), ...pair("2", "Who wrote?", [words("Marta.")], { focus: relay }), ...pair("3", "Thanks", [words("Any time.")])]);
    expect(head().textContent).toBe("Between us");
    const chips = [...thread().querySelectorAll<HTMLElement>(".lm-tk-about")];
    expect(chips.map((c) => [c.textContent, c.hasAttribute("data-same")])).toEqual([
      ["Relay", false],
      ["Relay", true],
      ["Between us", false],
    ]);
  });

  it("offers the four, with the projects open to this conversation only, and moves the exchange", async () => {
    await home(about());
    const answer = deferred<Turn>();
    vi.mocked(api.setPartnerFocus).mockReturnValue(answer.promise);
    head().focus();
    await click(head());
    const choices = screen.getByRole("dialog", { name: "What was this about?" });
    expect(within(choices).getAllByRole("button").map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["Just talking", "false"],
      ["All projects", "false"],
      ["Something new", "false"],
      ["Relay", "true"],
      ["Garden", "false"],
    ]);
    await click(within(choices).getByRole("button", { name: "Garden" }));
    expect(api.setPartnerFocus).toHaveBeenCalledExactlyOnceWith("turn_1", { kind: "project", space_id: "spc_g" });
    expect(head().textContent).toBe("Garden"); // at once
    expect(screen.queryByRole("dialog", { name: "What was this about?" })).toBeNull();
    expect(document.activeElement).toBe(head());
    await act(async () => answer.resolve({ ...about()[1]!, focus: { kind: "project", space_id: "spc_g" } }));
    expect(head().textContent).toBe("Garden");
  });

  it("refused, says why beside it and stands as it was", async () => {
    await home(about());
    vi.mocked(api.setPartnerFocus).mockRejectedValue(new DaemonError(404, "unknown_ref", "That project is closed to this conversation.", { code: "partner.focus.closed", values: {} }));
    await click(head());
    await click(within(screen.getByRole("dialog", { name: "What was this about?" })).getByRole("button", { name: "Garden" }));
    expect(head().textContent).toBe("Relay");
    expect(within(talk()).getByRole("alert").textContent).toBe("That project is closed to this conversation.");
  });

  it("while her reply runs shows what she took it to be, and cannot be changed until it is there", async () => {
    await home();
    const run = await ask("How is Relay?", "turn_1");
    await send(run, { type: "focus", turn_id: "turn_1", focus: relay });
    expect(head().textContent).toBe("Relay");
    expect(head().getAttribute("aria-disabled")).toBe("true");
    await click(head());
    expect(screen.queryByRole("dialog", { name: "What was this about?" })).toBeNull();
    kept(about());
    await done(run, "turn_1");
    await tell({ type: "turn_done", space_id: "", turn_id: "turn_1" });
    expect(head().getAttribute("aria-disabled")).toBeNull();
  });
});

describe("what she offers to begin", () => {
  const offer = (part: BeginPart) => pair("1", "A fair handover list?", [words("Meters and keys."), part], { focus: { kind: "new" } });
  const page: BeginPart = { kind: "begin", what: "page", text: "A tenancy handover checklist" };
  const button = (name: string) => within(thread()).getByRole("button", { name });

  it("a page starts once, however often it is pressed, from her sentence", async () => {
    await home(offer(page));
    const answer = deferred<{ need: SpaceSummary }>();
    vi.mocked(api.startNeed).mockReturnValue(answer.promise);
    expect(api.startNeed).not.toHaveBeenCalled(); // nothing opens until the person presses it
    await click(button("Answer it on a page"));
    await click(button("Starting…"));
    expect(api.startNeed).toHaveBeenCalledExactlyOnceWith({ text: "A tenancy handover checklist" });
    await act(async () => answer.resolve({ need: aProject({ id: "spc_n", name: "Handover", life: "once" }) }));
    expect(window.location.hash).toBe("#p/spc_n");
    expect(runs.at(-1)!.body).toEqual({ text: "A tenancy handover checklist", space_id: "spc_n" });
    await go("#home");
    act(openTalk);
    expect(button("Started").getAttribute("aria-disabled")).toBe("true");
    await click(button("Started"));
    await act(async () => begin("turn_1", page)); // and not by any other way either
    expect(api.startNeed).toHaveBeenCalledTimes(1);
  });

  it("refused, says why in place and can be pressed again", async () => {
    await home(offer(page));
    vi.mocked(api.startNeed).mockRejectedValue(new DaemonError(409, "conflict" as never, "Forty projects are open already"));
    await click(button("Answer it on a page"));
    expect(within(thread()).getByRole("alert").textContent).toBe("Forty projects are open already");
    expect(window.location.hash).toBe("#home");
    await click(button("Answer it on a page"));
    expect(api.startNeed).toHaveBeenCalledTimes(2);
  });

  it("a project opens its build-up with the sentence already in it, and nobody types it twice", async () => {
    await home(offer({ kind: "begin", what: "project", text: "A daily line for the balcony plants" }));
    vi.mocked(api.startBuildUp).mockImplementation(async (body) => new FakeEngine().start(body));
    await click(button("Start this project"));
    expect(api.startBuildUp).toHaveBeenCalledExactlyOnceWith({ sentence: "A daily line for the balcony plants" });
    expect(useMain.getState().route).toEqual({ view: "buildup", id: "bld_fake1" });
    expect(api.startNeed).not.toHaveBeenCalled();
  });

  it("cannot be pressed while the reply it stands in is still written", async () => {
    await home();
    const run = await ask("A fair handover list?", "turn_1");
    await send(run, { type: "begin", turn_id: "turn_1", what: "page", text: page.text });
    expect(button("Answer it on a page").getAttribute("aria-disabled")).toBe("true");
    await click(button("Answer it on a page"));
    expect(api.startNeed).not.toHaveBeenCalled();
  });
});

describe("what she says first", () => {
  it("opens the day once a visit, under StrictMode too, and again when the person comes back", async () => {
    vi.mocked(api.openDay).mockResolvedValue({ turn: first("turn_o", opening) });
    await home([], {}, true);
    expect(api.openDay).toHaveBeenCalledTimes(1);
    await act(async () => void window.dispatchEvent(new Event("focus"))); // the same day, still here
    expect(api.openDay).toHaveBeenCalledTimes(1);
    const line = within(thread()).getByRole("button", { name: /Relay: 2 things wait for your signature/ });
    await go("#projects");
    await go("#home");
    act(openTalk);
    expect(api.openDay).toHaveBeenCalledTimes(2);
    expect(within(thread()).getAllByText("To open the day")).toHaveLength(1); // the same turn, once
    expect(line).toBeTruthy();
    await click(within(thread()).getByRole("button", { name: /I would start with Relay/ }));
    expect(useMain.getState().route).toMatchObject({ view: "lumen", id: "spc_r" });
  });

  it("does not open it while the window is hidden, and does when it comes up", async () => {
    const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await home();
    expect(api.openDay).not.toHaveBeenCalled();
    seen.mockReturnValue("visible");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(api.openDay).toHaveBeenCalledTimes(1);
    seen.mockRestore();
  });

  it("says nothing of an opening that failed", async () => {
    vi.mocked(api.openDay).mockRejectedValue(new DaemonError(500, "bad_request", "the store is locked"));
    await home(pair("1", "Hello", [words("Hello to you.")]));
    expect(talk().textContent).not.toContain("locked");
    expect(within(talk()).queryByRole("alert")).toBeNull();
  });

  it("a line during the day comes in as one line with the way to its project", async () => {
    await home();
    kept([first("turn_n", nudge)]);
    await tell({ type: "partner", nudge });
    expect(within(thread()).getByText("Relay has been quiet for 9 days. Shall we look at it?")).toBeTruthy();
    expect(thread().querySelector(".lm-tk-about")).toBeNull(); // about its project: nothing to correct
    await click(within(thread()).getByRole("button", { name: "Open Relay" }));
    expect(useMain.getState().route).toMatchObject({ view: "lumen", id: "spc_r" });
  });
});

it("asks nothing of the daemon's stream on its own", async () => {
  await home(pair("1", "Hello", [words("Hello to you.")]));
  expect(daemon.streamRun).not.toHaveBeenCalled();
});

describe("a free trial that is used up", () => {
  const over = { error: "engine_unavailable", reason: "Your free trial is used up.", reason_code: { code: "trial.refused.used_up", values: {} } };
  beforeEach(() => {
    resetTrial();
    vi.mocked(api.trial).mockResolvedValue(USED_UP);
  });

  it("shows the ways on where it happened, in place of a failure, and asks again once she can think", async () => {
    await home([], { engine: { ...engine, engine: "athena_trial", simulated: false } });
    const run = await ask("Plan my week", "turn_9");
    await send(run, { type: "error", turn_id: "turn_9", ...over });
    await act(async () => run.end());
    const here = within(thread());
    expect(await here.findByRole("group", { name: "Ways to go on" })).toBeTruthy();
    expect(thread().querySelector(".lm-pl-refusal")).toBeNull();
    expect(here.queryByRole("button", { name: "Ask again" })).toBeNull();
    await act(async () => useMain.setState({ engine: { ...engine, engine: "codex", simulated: false } }));
    await click(here.getByRole("button", { name: "Ask again" }));
    expect(runs.at(-1)!.body).toMatchObject({ text: "Plan my week" });
  });

  it("stands there after a new start too, under the last thing said alone", async () => {
    const stopped = { stopped: over.reason, stopped_code: over.reason_code };
    await home([...pair("1", "First", [], stopped), ...pair("2", "Second", [], stopped)], { engine: { ...engine, engine: "athena_trial", simulated: false } });
    expect(await within(thread()).findAllByRole("group", { name: "Ways to go on" })).toHaveLength(1);
    expect(thread().querySelectorAll(".lm-pl-refusal")).toHaveLength(1);
  });
});
