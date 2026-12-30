// Home in the whole window, over a mocked daemon: what it says and which doors it has. She is there without being drawn (her/testing/quiet.ts).
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { HomeView, Turn, TurnEvent } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { resetMain, useMain } from "../../main/store";
import { deferred, go } from "../../testing/hands";
import { openShell, type MainState } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { useHer } from "../her/store";
import { herIn } from "../her/testing/quiet";
import { setLocale } from "../locale/t";
import { resetNeeds } from "../needs/store";
import { resetPartner } from "../partner/store";
import { useLocalPrefs } from "../prefs";
import { keepUnsent, setDraft } from "../shell/drafts";
import { resetShell, useSheet } from "../shell/state";
import { ask, done, heldRuns, runs, send, text } from "../shell/testing/runs";
import { resetTurn } from "../shell/turn";
import { resetVoice, say } from "../shell/words";
import { type HomeKind, useHomeKind } from "./kind";
import { resetHome, useHome } from "./store";
import { aHome, at, cafe, find, flat, homeIs, mark, NOW, oven, shed, wait } from "./testing/homes";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const draft = wait();
const card = wait({ kind: "card", ref: "crd_1", title: "Ask three places for a day in May", since: at(14) });
const question = wait({ kind: "ask", space_id: "spc_oven", ref: "turn_1", ask: "where", title: "Which part of town?", since: at(9, 1), options: [{ id: "old", label: "The old town" }, { id: "any", label: "Any" }] });
const late = wait({ kind: "overdue", space_id: "spc_flat", ref: "rec_1", title: "Send the papers to the bank", since: at(0, 3), day: "2026-12-24", owed: { by: "Ms. Nová" } });
const FULL: Partial<HomeView> = {
  waits: [draft, card, question, late],
  waits_total: 6,
  waits_in: { spc_cafe: 2, spc_oven: 1, spc_flat: 3 },
  done: [mark({ kind: "worked", how: "review", space_id: "spc_cafe", at: at(11.25), title: "Compare five coffee machines" }), mark({ at: at(8) }), mark({ kind: "failed", at: at(7, 2), title: "Papers of the house" })],
  done_total: 9,
  news: { spc_cafe: 1, spc_flat: 6 },
  going: [mark({ kind: "working", space_id: "spc_cafe", at: at(19), title: "Price the new menu" })],
  next: [mark({ kind: "looks", at: at(6.5, -1), title: "Weather for the terrace", space_id: "spc_cafe" }), mark({ kind: "event", at: at(0, -1), day: "2026-12-28", title: "Visit the orchard barn", space_id: "spc_cafe" })],
  next_total: 5,
};

let her: ReturnType<typeof herIn>;

async function home(kind: HomeKind, view: Partial<HomeView> = FULL, over: MainState = {}) {
  homeIs(kind);
  vi.mocked(api.home).mockResolvedValue(aHome(view));
  await openShell("#home", { spaces: [cafe, flat, shed], ...over });
  await screen.findByRole("heading", { level: 1 });
}
const click = (el: Element) => act(async () => void fireEvent.click(el));
const press = (key: string, code = "") => act(async () => void fireEvent.keyDown(document.body, { key, code }));
const list = (name: string) => within(screen.getByRole("list", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const route = () => useMain.getState().route;
const name = () => document.querySelector(".lm-near__say h2")?.textContent;
const kind = () => useHomeKind.getState().kind;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("athena.home.seen", String(Date.parse(at(6, 2))));
  document.documentElement.setAttribute("data-motion", "calm"); // one home gives way to the next at once
  Object.assign(window, { innerWidth: 1280, innerHeight: 800 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetNeeds();
  resetPartner();
  vi.mocked(api.openDay).mockResolvedValue({});
  window.location.hash = "#home"; // from the place the last one ended at nobody comes
  resetMain();
  resetHome();
  her = herIn("home");
  vi.mocked(api.needs).mockResolvedValue({ needs: [oven] });
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.conversationPage).mockResolvedValue({ turns: [], earlier: 0 });
  vi.mocked(api.spaces).mockResolvedValue([cafe, flat, shed]);
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.spaceReport).mockRejectedValue(new Error("not read here"));
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
});

tidy();

describe("one thing", () => {
  const thing = () => screen.getByRole("article");
  const beads = () => screen.getByRole("region", { name: "What waits for you" }).querySelectorAll(".lm-beads button");

  it("shows the most urgent one with what she asks, where it belongs and since when", async () => {
    await home("near");
    expect(name()).toBe("Reply to the coffee roaster");
    expect(thing().textContent).toContain("I wrote this. May I send it?");
    expect(thing().textContent).toContain("Café on Linden Street");
    expect(beads()).toHaveLength(4);
    await click(button("Read and sign"));
    expect(useSheet.getState().open).toBe(true);
  });

  it("goes on with the arrows, by its bead, and round; and what is put off comes last", async () => {
    await home("near");
    await press("ArrowRight");
    expect(name()).toBe("Ask three places for a day in May");
    await press("ArrowLeft");
    await press("ArrowLeft");
    expect(name()).toBe("Send the papers to the bank");
    expect(thing().textContent).toContain("Ms. Nová is waiting for this.");
    expect(thing().textContent).toContain("was due Thursday");
    await click(beads()[0]!);
    await click(button("Not now"));
    expect(name()).toBe("Ask three places for a day in May");
    expect([...beads()].map((b) => (b as HTMLElement).title)).toEqual(["Ask three places for a day in May", "Which part of town?", "Send the papers to the bank", "Reply to the coffee roaster"]);
  });

  it("shows what she found after all that waits, with a bead of her own light", async () => {
    await home("near", { waits: [draft], finds: [find()] });
    expect([...beads()].map((b) => b.querySelector("i")!.hasAttribute("data-hers"))).toEqual([false, true]);
    await press("ArrowRight");
    expect(name()).toBe("3 new finds");
    expect(thing().textContent).toContain("I found something.");
    await click(button("Show me"));
    expect(route()).toEqual({ view: "lumen", id: "spc_flat", phase: "use" });
  });

  it("turns the arrows round where the page is read from the right", async () => {
    setLocale("ar");
    await home("near", FULL, { settings: { locale: { locale: "ar" } } as never });
    await press("ArrowLeft");
    expect(name()).toContain("Ask three places for a day in May");
  });

  it("answers her question here with the option's own id, says what she was told, and goes on", async () => {
    const turn = deferred<void>();
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
      on({ type: "start", turn_id: "t1", engine: "scripted", model: "scripted", simulated: true, seq: 1 } as TurnEvent);
      await turn.promise;
      on({ type: "done", turn_id: "t1", waiting: false, seq: 2 } as TurnEvent);
    });
    await home("near", { waits: [question, late] });
    vi.useRealTimers();
    vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout", "clearTimeout"] });
    await click(button("The old town"));
    expect(vi.mocked(daemon.streamRun).mock.calls[0]![0]).toEqual({ text: "Which part of town? The old town", space_id: "spc_oven", answers: { where: "old" } });
    expect(within(thing()).getByRole("status").textContent).toBe("You told me: The old town");
    expect(screen.queryByRole("button", { name: "Any" })).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(1400));
    expect(name()).toBe("Send the papers to the bank");
    expect(her.told.runs).toBe(1); // it runs along the line to her
    // nothing came of it: the question is back
    await act(async () => {
      turn.resolve();
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(beads()).toHaveLength(2);
  });

  it("answers in words where only words are read: in a project that was kept from a need", async () => {
    vi.mocked(daemon.streamRun).mockResolvedValue(undefined as never);
    await home("near", { waits: [{ ...question, space_id: "spc_flat", ask: undefined }] });
    await click(button("Any"));
    expect(vi.mocked(daemon.streamRun).mock.calls[0]![0]).toEqual({ text: "Which part of town? Any", space_id: "spc_flat" });
  });

  it("gives a long question smaller letters and long answers more room, so both are read whole", async () => {
    const long = "Would you take a flat on the fifth floor without a lift, if the landlord pays for the new windows before the winter?";
    await home("near", { waits: [question, { ...question, ref: "turn_2", title: long, options: [{ id: "a", label: "Only if the heating is changed before the winter, too" }, { id: "b", label: "No" }] }] });
    const isLong = () => [...thing().querySelectorAll("h2, .lm-near__deeds")].map((el) => el.hasAttribute("data-long"));
    expect(isLong()).toEqual([false, false]);
    await press("ArrowRight");
    expect(name()).toBe(long);
    expect(isLong()).toEqual([true, true]);
  });

  /** The ring follows one picture after the thing itself is gone. It is not there while nothing was settled. */
  const ring = (share: number) => waitFor(() => expect([her.her.stage.now("ringA"), her.her.stage.now("prog")]).toEqual([share ? 1 : 0, expect.closeTo(share)]));

  it("closes her ring by as much as was settled, and rests when nothing waits any more", async () => {
    await home("near", { waits: [draft, card] });
    await ring(0);
    const go = async (waits: HomeView["waits"]) => {
      vi.mocked(api.home).mockResolvedValue(aHome({ waits, next: [mark({ kind: "forgets", at: at(12, -1), space_id: "spc_oven", title: oven.name }), mark({ kind: "looks", at: at(21), title: "New flats under €320,000" })] }));
      await act(async () => useMain.setState({ waiting: [] }));
    };
    await go([card]);
    await waitFor(() => expect(name()).toBe("Ask three places for a day in May"));
    await ring(0.5);
    await go([]);
    await waitFor(() => expect(name()).toBe("That's everything."));
    await ring(1);
    // what comes next is told, and that something will be forgotten is not worth it here
    expect(thing().textContent).toContain("New flats under €320,000");
    await go([card]); // it was not over after all
    await waitFor(() => expect(name()).toBe("Ask three places for a day in May"));
    await ring(0.5);
  });

  it("says what has a date before one more look at a page, when nothing waits", async () => {
    await home("near", { next: [mark({ kind: "looks", at: at(21) }), mark({ kind: "due", at: at(17, -3), title: "the price of the barn", space_id: "spc_cafe", owed: { by: "Ada" } })] });
    expect(thing().textContent).toMatch(/Next: Wednesday, .*Ada is waiting for: the price of the barn$/);
  });

  it("does not call settled what the daemon only had no more room to list", async () => {
    const many = Array.from({ length: 12 }, (_, i) => wait({ ref: `drf_${i}`, title: `Letter ${i}` }));
    const cut = (waits: HomeView["waits"], spc_cafe: number, spc_flat: number) => ({ waits, waits_total: spc_cafe + spc_flat, waits_in: { spc_cafe, spc_flat } });
    await home("near", cut(many, 14, 0));
    const go = async (...view: Parameters<typeof cut>) => {
      vi.mocked(api.home).mockResolvedValue(aHome(cut(...view)));
      await act(async () => useMain.setState({ waiting: [] }));
    };
    const urgent = wait({ kind: "overdue", space_id: "spc_flat", ref: "rec_9", title: "Pay the deposit" });
    await go([urgent, ...many.slice(0, 11)], 14, 1);
    await waitFor(() => expect(beads()[0]!.getAttribute("title")).toBe("Pay the deposit"));
    await ring(0);
    expect(her.told.runs).toBe(0);
    await go([urgent, ...many.slice(1)], 13, 1); // and now one of that place is settled
    await waitFor(() => expect(her.told.runs).toBe(1));
    await ring(1 / 15);
  });
});

describe("the two homes", () => {
  it("are chosen in the bar and by the keys 1 and 2, and the choice is kept on this computer", async () => {
    localStorage.removeItem("athena.home.kind");
    useHomeKind.getState().reread();
    vi.mocked(api.home).mockResolvedValue(aHome(FULL));
    await openShell("#home", { spaces: [cafe, flat, shed] });
    expect(button("One thing").getAttribute("aria-pressed")).toBe("true");
    expect(api.home).toHaveBeenCalledWith(new Date(at(6, 2)).toISOString(), new Date(at(6, 2)).toISOString());
    await press("é", "Digit2"); // a keyboard with other signs on its numbers
    expect(kind()).toBe("panels");
    expect(localStorage.getItem("athena.home.kind")).toBe("panels");
    await press("1", "Digit1");
    expect(kind()).toBe("near");
    await press("3", "Digit3");
    expect(kind()).toBe("near");
    await click(button("Panels"));
    expect(screen.getByRole("region", { name: "Your projects" })).toBeTruthy();
  });

  it("open on one thing where a home was kept that is no more", () => {
    for (const was of ["day", "far", "now"]) {
      localStorage.setItem("athena.home.kind", was);
      useHomeKind.getState().reread();
      expect(kind(), was).toBe("near");
    }
  });

  it("stay as they are while something is typed", async () => {
    await home("near");
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    box.focus();
    await act(async () => void fireEvent.keyDown(box, { key: "2", code: "Digit2" }));
    expect(kind()).toBe("near");
  });
});

describe("home as it is", () => {
  it("lets what is typed reach her: her answer hangs from the line, and one press begins what she offers", async () => {
    heldRuns();
    await home("near");
    const box = screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    expect(box.placeholder).toBe("Say anything: a thought, your projects, something new");
    const run = await ask("Plan our wedding", "turn_1");
    expect(run.body).toEqual({ text: "Plan our wedding" }); // the one conversation, no project
    expect(api.startNeed).not.toHaveBeenCalled();
    const reply = within(screen.getByRole("region", { name: "Athena's reply" }));
    await text(run, "turn_1", "Let us begin with a page.");
    await send(run, { type: "begin", turn_id: "turn_1", what: "page", text: "Plan our wedding" });
    expect(document.querySelector(".lm-bubble, .lm-corner .lm-voice")).toBeNull(); // she says it once
    vi.mocked(api.conversation).mockResolvedValue([
      { id: "turn_1p", space_id: "", role: "person", text: "Plan our wedding", created: at(20) },
      { id: "turn_1", space_id: "", role: "athena", text: "", created: at(20), answers: "turn_1p", focus: { kind: "new" }, parts: [{ kind: "text", text: "Let us begin with a page." }, { kind: "begin", what: "page", text: "Plan our wedding" }] },
    ]);
    await done(run, "turn_1");
    await act(async () => useMain.getState().handleEvent({ type: "turn_done", space_id: "", turn_id: "turn_1" }));
    expect(reply.getAllByText("Let us begin with a page.")).toHaveLength(1);
    // what it was about is theirs to correct here, too
    expect(reply.getByRole("button", { name: /Something new/ }).getAttribute("aria-disabled")).toBeNull();
    vi.mocked(api.startNeed).mockResolvedValue({ need: oven });
    await click(reply.getByRole("button", { name: "Answer it on a page" }));
    expect(api.startNeed).toHaveBeenCalledWith({ text: "Plan our wedding" });
    expect(route()).toMatchObject({ view: "lumen", id: oven.id });
  });

  it("hangs up what she says first, with check-ins on, and leads to the whole talk", async () => {
    const opening: Turn = { id: "turn_o", space_id: "", role: "athena", text: "", created: at(19), parts: [{ kind: "opening", lines: [{ line: "I would start with the café.", line_code: { code: "partner.opening.first", values: { name: "the café" } }, space_id: "spc_cafe" }] }] };
    vi.mocked(api.openDay).mockResolvedValueOnce({ turn: opening });
    await home("near");
    expect(screen.getByRole("region", { name: "Athena's reply" }).textContent).toContain("I would start with the café.");
    await click(button("Everything we said"));
    expect(kind()).toBe("panels");
    expect(screen.getByRole("region", { name: "What you two said, the newest last" })).toBeTruthy();
  });

  it("keeps quiet about what was said before, and about what was put away", async () => {
    vi.mocked(api.conversation).mockResolvedValue([{ id: "turn_o", space_id: "", role: "athena", text: "", created: at(8), parts: [{ kind: "opening", lines: [{ line: "I would start with the café.", line_code: { code: "partner.opening.first", values: { name: "the café" } } }] }] }]);
    heldRuns();
    await home("near");
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull();
    const run = await ask("Hello", "turn_1");
    await text(run, "turn_1", "Good evening.");
    await done(run, "turn_1");
    await press("Escape");
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull();
    await go("#lab");
    await go("#home");
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull();
  });

  it("hangs her answer from the line, until it is put away", async () => {
    await home("near");
    await act(async () => say("Three things are open."));
    const reply = await screen.findByRole("region", { name: "Athena's reply" });
    expect(reply.textContent).toContain("Three things are open.");
    expect(document.querySelector(".lm-home")!.hasAttribute("data-says")).toBe(true);
    await press("Escape");
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull();
  });

  it("keeps what was typed and not sent, for each place its own, on a page without the box too", async () => {
    await home("near");
    const box = () => screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    const type = (value: string) => act(async () => void fireEvent.change(box(), { target: { value } }));
    await type("What about the terrace");
    await go("#avatar");
    expect(screen.queryByRole("textbox", { name: "Ask Athena" })).toBeNull();
    await go(`#lumen/${cafe.id}/use`);
    await waitFor(() => expect(box().value).toBe(""));
    await type("Which machine");
    await go("#home");
    await waitFor(() => expect(box().value).toBe("What about the terrace"));
    await go(`#lumen/${cafe.id}/use`);
    await waitFor(() => expect(box().value).toBe("Which machine"));
  });

  it("keeps every sentence that never reached her: in the box, or over it, to be sent again or dropped", async () => {
    heldRuns();
    await home("near");
    const box = () => screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    const type = (value: string) => act(async () => void fireEvent.change(box(), { target: { value } }));
    const put = async (value: string) => {
      await type(value);
      await act(async () => void fireEvent.submit(box().closest("form")!));
      return runs[runs.length - 1]!;
    };
    const gone = () => act(async () => runs[runs.length - 1]!.cut(new Error("Athena's background service is not reachable")));
    // the first comes back into the box, and leaving Home does not take it away
    await put("Order the flour");
    await gone();
    expect(box().value).toBe("Order the flour");
    expect(screen.getByRole("region", { name: "Athena's reply" }).textContent).toContain("not reachable");
    await go(`#lumen/${cafe.id}/use`);
    await go("#home");
    await waitFor(() => expect(box().value).toBe("Order the flour"));
    // something else was written meanwhile: it waits over the box
    await put("Order the flour");
    await type("Call the roaster");
    await gone();
    expect(box().value).toBe("Call the roaster");
    expect(list("Not sent").getByText("Order the flour")).toBeTruthy();
    // the next one fails too: neither is lost
    await put("Call the roaster");
    await gone();
    expect(box().value).toBe("Call the roaster");
    await click(list("Not sent").getByRole("button", { name: "Send again: Order the flour" }));
    expect(runs[runs.length - 1]!.body).toEqual({ text: "Order the flour" });
    expect(screen.queryByRole("list", { name: "Not sent" })).toBeNull();
    // one that hangs without a sign from her gives way to the next and is kept as well
    await put("Call the roaster");
    await waitFor(() => expect(box().value).toBe("Order the flour"));
    await send(runs[runs.length - 1]!, { type: "start", turn_id: "turn_9", engine: "scripted", simulated: true });
    await done(runs[runs.length - 1]!, "turn_9");
    expect(box().value).toBe("Order the flour"); // hers came, so only the other is still here
  });

  it("does not call unsent what she had already heard when the next question came", async () => {
    heldRuns();
    await home("near");
    const box = screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    vi.mocked(api.conversation).mockResolvedValue([{ id: "turn_1p", space_id: "", role: "person", text: "Order the flour", created: new Date(NOW).toISOString() }]);
    for (const value of ["Order the flour", "Call the roaster"]) {
      fireEvent.change(box, { target: { value } });
      await act(async () => void fireEvent.submit(box.closest("form")!));
    }
    await act(async () => {});
    expect(box.value).toBe("");
    expect(screen.queryByRole("list", { name: "Not sent" })).toBeNull();
  });

  it("tells nobody that an answer is new which they have just read here", async () => {
    heldRuns();
    await home("near", { news: {} });
    const run = await ask("Where were we?", "turn_1");
    await text(run, "turn_1", "At the flour.");
    vi.setSystemTime(NOW + 60_000);
    vi.mocked(api.home).mockResolvedValue(aHome({ done: [mark({ kind: "answered", space_id: "", at: new Date(NOW + 60_000).toISOString(), title: "Where were we?", came: "At the flour.", n: 1 })], news: { "": 1 } }));
    await done(run, "turn_1");
    await act(async () => useMain.getState().handleEvent({ type: "turn_done", space_id: "", turn_id: "turn_1" }));
    await waitFor(() => expect(useHome.getState().view!.news).toEqual({ "": 1 }));
    vi.setSystemTime(NOW + 90_000);
    await click(button("Hide this reply"));
    expect(name()).toBe("Nothing waits for you.");
    expect(document.querySelector("[data-fresh]")).toBeNull();
  });

  it("shows an answer that came on her own page, there and with replies in the corner too, and says it once", async () => {
    heldRuns();
    act(() => useLocalPrefs.getState().set("reply", "corner"));
    await home("near");
    const run = await ask("Where were we?", "turn_1");
    await go("#avatar");
    await text(run, "turn_1", "At the flour.");
    await done(run, "turn_1");
    expect(document.querySelector(".lm-bubble")!.textContent).toContain("At the flour.");
    await go("#home");
    await waitFor(() => expect(document.querySelector(".lm-home")).toBeTruthy());
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull(); // it stood there whole
  });

  it("hangs here what stood nowhere whole while they were away", async () => {
    heldRuns();
    await home("near");
    const run = await ask("Where were we?", "turn_1");
    const away = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await go("#avatar");
    await text(run, "turn_1", "At the flour.");
    await done(run, "turn_1");
    await go("#home");
    away.mockRestore();
    expect((await screen.findByRole("region", { name: "Athena's reply" })).textContent).toContain("At the flour.");
  });

  it("keeps the keyboard where the person is when the kind of Home changes, and in the box when a reply is put away", async () => {
    heldRuns();
    document.documentElement.removeAttribute("data-motion"); // the page leaves a moment later than it is chosen
    await home("near");
    const enter = async (el: HTMLElement) => {
      el.focus();
      await click(el);
    };
    const at = () => document.activeElement?.textContent;
    await enter(button("Panels"));
    await waitFor(() => expect(at()).toBe("Panels"));
    await enter(button("One thing"));
    await waitFor(() => expect([document.activeElement!.isConnected, at()]).toEqual([true, "One thing"]));
    const run = await ask("Hello", "turn_1");
    await text(run, "turn_1", "Good evening.");
    await done(run, "turn_1");
    await enter(button("Everything we said"));
    await waitFor(() => expect(at()).toBe("Panels"));
    await enter(button("One thing"));
    await act(async () => say("Three things are open."));
    await enter(button("Hide this reply"));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Ask Athena" }));
  });

  it("drops what the person drops, and the keyboard goes on in the box", async () => {
    heldRuns();
    await home("near");
    act(() => {
      setDraft("", "Something else");
      keepUnsent("", "Order the flour");
    });
    await click(list("Not sent").getByRole("button", { name: "Drop: Order the flour" }));
    expect(screen.queryByRole("list", { name: "Not sent" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Ask Athena" }));
  });

  it("says that nothing could be read, and reads it again", async () => {
    homeIs("near");
    vi.mocked(api.home).mockRejectedValue(new Error("gone"));
    await openShell("#home", { spaces: [cafe] });
    expect(screen.getByRole("alert").textContent).toContain("I cannot read your day right now.");
    vi.mocked(api.home).mockResolvedValue(aHome(FULL));
    await click(button("Try again"));
    expect(name()).toBe("Reply to the coffee roaster");
  });

  it("keeps what it knew when it cannot be read again, and says from when that is", async () => {
    await home("near");
    vi.mocked(api.home).mockRejectedValue(new Error("gone"));
    await act(async () => useMain.setState({ waiting: [] }));
    await waitFor(() => expect(document.querySelector(".lm-hc__how")!.textContent).toContain("This is how it was at"));
    expect(name()).toBe("Reply to the coffee roaster");
    vi.mocked(api.home).mockResolvedValue(aHome({}));
    await click(button("Try again"));
    expect(name()).toBe("That's everything.");
    expect(document.querySelector(".lm-hc__how")!.textContent).toBe("");
  });

  it("is whole without her: nothing on the page waits for her", async () => {
    useHer.setState({ her: null, seen: null });
    await home("near");
    expect(name()).toBe("Reply to the coffee roaster");
  });
});
