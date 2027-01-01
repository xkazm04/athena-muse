// The card you are reading stays: a card filed meanwhile never takes its place, what the person typed is
// kept until the card is decided, and a signature that runs or is refused stays visible on the dock.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { handleKey } from "./keys";
import { resetShell, useSheet } from "./state";
import { resetTurn } from "./turn";
import { resetVoice } from "./words";
import { aProject } from "../../testing/made";
import { deferred, go } from "../../testing/hands";
import { openShell } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const space = (id: string, name: string) => aProject({ id, name, brief: "", kinds: [] });

const card = (id: string, over: Partial<Card> = {}): Card => ({
  id,
  space_id: "spc_a",
  action: "twin_send",
  label: `Reply ${id}`,
  args: { to: id, text: `Draft of ${id}` },
  state: "waiting",
  created: "2026-12-21T10:00:00Z",
  ...over,
});

/** The cards the daemon holds as waiting, as every read of them answers. */
let waiting: Card[] = [];

async function open(cards: Card[], hash = "#p/spc_a/use") {
  waiting = cards;
  await openShell(hash, { spaces: [space("spc_a", "Music"), space("spc_b", "Shop")], active: "spc_a", waiting: cards });
}

const file = (cards: Card[]) =>
  act(async () => {
    waiting = cards;
    useMain.setState({ waiting: cards });
  });

const sheet = () => screen.getByRole("dialog", { name: "Review and sign" });
const dockCard = () => document.querySelector<HTMLButtonElement>(".lm-sigcard")!;
const openSheetByDock = () => act(async () => void fireEvent.click(dockCard()));
const closeByButton = () => act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Close" })));
const text = () => within(sheet()).getByRole<HTMLTextAreaElement>("textbox", { name: "Message text" });
const type = (value: string) => act(async () => void fireEvent.change(text(), { target: { value } }));
const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

/** Holds the button to its end (calm motion fills it on the first frame). */
async function hold() {
  await act(async () => void fireEvent.pointerDown(within(sheet()).getByRole("button", { name: /Hold/ })));
  await wait(40);
}

/** Long enough for a signature to be said to take its time. */
const slow = () => wait(900);

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockImplementation(async (s) => (s === "waiting" ? waiting : []));
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-motion");
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  setLocale("en");
});

describe("the card you are reading stays", () => {
  it("keeps the open card when another is filed, and adds that one to the others", async () => {
    await open([card("c1")]);
    await openSheetByDock();
    await file([card("c2"), card("c1")]);
    expect(text().value).toBe("Draft of c1");
    expect(within(sheet()).getByRole("button", { name: "Reply c2" })).toBeTruthy();
  });

  it("says in its place that the card was decided elsewhere, before moving on", async () => {
    await open([card("c1"), card("c2")]);
    await openSheetByDock();
    await file([card("c2")]);
    expect(sheet().textContent).toContain("This was decided elsewhere");
    expect(text().value).toBe("Draft of c1");
    expect(within(sheet()).queryByRole("button", { name: /Hold/ })).toBeNull();
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Next one" })));
    expect(text().value).toBe("Draft of c2");
  });

  it("keeps each card's edit through a new card, another tab, closing and another project", async () => {
    await open([card("c1")]);
    await openSheetByDock();
    await type("My own words");
    expect(sheet().textContent).toContain("You changed this text");
    await file([card("c2"), card("c1")]);
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Reply c2" })));
    expect(text().value).toBe("Draft of c2");
    expect(sheet().textContent).not.toContain("You changed this text");
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Reply c1" })));
    expect(text().value).toBe("My own words");
    await closeByButton();
    await go("#p/spc_b/use");
    await go("#p/spc_a/use");
    await openSheetByDock();
    await act(async () => void fireEvent.click(within(sheet()).queryByRole("button", { name: "Reply c1" }) ?? sheet()));
    expect(text().value).toBe("My own words");
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Put the original back" })));
    expect(text().value).toBe("Draft of c1");
    expect(sheet().textContent).not.toContain("You changed this text");
  });

  it("says on the dock that a long signature runs, then that it was refused and why, until it is opened", async () => {
    await open([card("c1")]);
    await openSheetByDock();
    const answer = deferred<Card>();
    vi.mocked(api.decide).mockReturnValue(answer.promise);
    await hold();
    await slow();
    await closeByButton();
    await file([]);
    expect(dockCard().textContent).toContain("Running now");
    await go("#p/spc_b/use");
    expect(dockCard().textContent).not.toContain("Running now");
    await go("#p/spc_a/use");
    expect(dockCard().textContent).toContain("Running now");
    waiting = [card("c1")];
    await act(async () => answer.reject(new DaemonError(400, "bad_request", "the mail server said no")));
    expect(dockCard().textContent).toContain("the mail server said no");
    expect(document.querySelector(".lm-siglabel")!.textContent).toBe("Signature refused");
    await openSheetByDock();
    expect(within(sheet()).getByRole("alert").textContent).toContain("the mail server said no");
    await closeByButton();
    expect(dockCard().textContent).not.toContain("the mail server said no");
  });

  it("keeps two signatures running at once, each with its own end", async () => {
    await open([card("c1"), card("c2")]);
    await openSheetByDock();
    const first = deferred<Card>();
    const second = deferred<Card>();
    vi.mocked(api.decide).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await hold();
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Reply c2" })));
    await hold();
    await slow();
    await closeByButton();
    await file([]);
    expect(dockCard().textContent).toContain("2 running now");
    waiting = [card("c1")];
    await act(async () => first.reject(new DaemonError(400, "bad_request", "no to the first")));
    expect(dockCard().textContent).toContain("no to the first");
    await act(async () => second.resolve({ ...card("c2"), state: "approved", outcome: "Sent." }));
    expect(dockCard().textContent).toContain("no to the first");
  });
});

/** The fields of the card on the sheet, by label. */
const facts = () =>
  Object.fromEntries(
    [...sheet().querySelector(".lm-sg-in .lm-sg-facts")!.querySelectorAll(":scope > div")].map((d) => [d.querySelector("dt")!.textContent!.replace(/[\u2066-\u2069]/g, ""), d.querySelector("dd")!.textContent!]),
  );
const exact = () => within(sheet()).getByText(/^(Exact details|Details)$/).closest("details")!;
const bare = (s: string | null | undefined) => (s ?? "").replace(/[\u2066-\u2069]/g, "");

const filedAs = (action: Card["action"], args: Record<string, unknown>, over: Partial<Card> = {}) => card("c9", { action, args, label: "Do it", ...over });

async function show(c: Card) {
  await open([c]);
  await openSheetByDock();
}

describe("read what you sign", () => {
  it("says an upload's file, size and site, and folds the ids away", async () => {
    await show(
      filedAs(
        "page_upload",
        { tab: 4, load: "ld_1", url: "https://files.example.com/send?x=1", origin: "https://files.example.com", args: { ref: "e12", expect: "Attach", file_id: "file_77" } },
        { label_code: { code: "cards.page.upload", values: { name: "lease.pdf", size: 48213, element: { code: "cards.element.any", values: {} }, site: "files.example.com" } } },
      ),
    );
    expect(sheet().textContent).toContain("The file leaves this computer.");
    expect(facts()).toMatchObject({ File: "lease.pdf", Site: "https://files.example.com", "Page address": "https://files.example.com/send?x=1" });
    expect(bare(facts()["Size"])).toBe("48,213 bytes");
    expect(Object.keys(facts())).not.toContain("args");
    expect(exact().open).toBe(false);
    expect(exact().textContent).toContain("file_77");
    expect(exact().textContent).toContain("ld_1");
  });

  it("shows a card of an action Athena no longer knows by its title, says it has no words for it, and lets it be declined", async () => {
    vi.mocked(api.decide).mockResolvedValue({ ...card("c9"), state: "declined" });
    await show(filedAs("portal_act" as Card["action"], { app: "mail", tool: "send", params: { to: "club" } }, { label: "Send the club's invoice (practice)" }));
    expect(sheet().textContent).toContain("Send the club's invoice (practice)");
    expect(sheet().textContent).toContain("has no plain words for this kind of action");
    await clickFocused(within(sheet()).getByRole("button", { name: "Decline" }));
    expect(api.decide).toHaveBeenCalledWith("c9", "decline");
  });

  it("says an app's tool with each argument under its own name, and shows one it does not know", async () => {
    vi.mocked(api.spaceApps).mockResolvedValue([{ app_id: "app_1", label: "Studio", remotes: [] }] as never);
    await show(filedAs("app_act", { app_id: "app_1", tool: "post_track", arguments: { title: "Night drive", public: false }, extra: "kept in sight" }));
    expect(facts()).toMatchObject({ App: "Studio", "What it does": "post_track", "Its “title”": "Night drive", "Its “public”": "false" });
    expect(exact().textContent).toContain("kept in sight");
  });

  it("says an agent's limits, and copes when the card does not carry the newer ones", async () => {
    await show(filedAs("agent_grant", { lease_id: "lse_1", tools: ["a__post"], max_calls: 3 }));
    expect(Object.keys(facts())).toEqual(["What it may do", "How often"]);
    expect(facts()).toMatchObject({ "What it may do": "a__post", "How often": "Up to 3 times" });
    cleanup();
    resetShell();
    await show(filedAs("agent_grant", { lease_id: "lse_1", tools: ["a__post"], max_calls: 3, label: "Builder", minutes: 30, file_bytes: 2048 }));
    expect(facts()).toMatchObject({ Agent: "Builder" });
    expect(bare(facts()["Within"])).toBe("30 minutes");
    expect(bare(facts()["Largest file"])).toBe("2,048 bytes");
  });

  it("says what an app's tool does in the app's own words, here and on a paired computer, and keeps the names that are signed", async () => {
    const tool = (name: string, description: string) => ({ name, description });
    vi.mocked(api.spaceApps).mockResolvedValue([
      { app_id: "app_1", slug: "studio", label: "Studio", tools: [tool("post_track", "Publish a track"), tool("drop", "")], remotes: [{ device: "Attic PC", tools: [tool("render", "Start a render")] }] },
    ] as never);
    await show(filedAs("app_act", { app_id: "app_1", tool: "post_track", arguments: {} }));
    expect(bare(facts()["What it does"])).toBe("“Publish a track”post_track in Studio");
    cleanup();
    resetShell();
    await show(filedAs("agent_grant", { lease_id: "lse_1", tools: ["studio__post_track", "studio_on_attic_pc__render", "studio__drop", "other__post_track"], max_calls: 1, label: "Builder" }));
    const may = [...sheet().querySelectorAll(".lm-sg-plain li")].map((li) => bare(li.textContent));
    expect(may).toEqual(["“Publish a track”post_track in Studio", "“Start a render”render in Studio", "studio__drop", "other__post_track"]);
    expect(facts()["How often"]).toBe("Once");
    expect(exact().textContent).toContain("studio_on_attic_pc__render");
  });

  it("shows the fact a new one replaces whole when the card carries it", async () => {
    const long = `The deposit is held until Friday. ${"And then it is returned in full. ".repeat(20)}`.trim();
    await show(filedAs("remember", { text: "No deposit is held", by: "athena", replaces: "mem_1", replaces_sha: "ab12", old: long }));
    expect(facts()["It replaces"]).toBe(long);
  });

  it("shows a fact to forget whole when the card carries it, else as the title has it", async () => {
    const long = "The deposit is held by the agency until the keys are returned. ".repeat(4).trim();
    await show(filedAs("forget", { id: "mem_1", text: long, sha: "ab12" }));
    expect(facts()["What she forgets"]).toBe(long);
    cleanup();
    resetShell();
    await show(filedAs("forget", { id: "mem_1" }, { label_code: { code: "cards.forget", values: { line: "The deposit is held…" } } }));
    expect(facts()["What she forgets (as the card's title has it)"]).toContain("The deposit is held");
    expect(exact().textContent).toContain("mem_1");
  });

  it("says where a proposed twin would write, and its reason once: in the title", async () => {
    const why = "It would write to artists.";
    await show(filedAs("twin_add", { why, channels: ["gmail"] }, { label: `Add a twin that writes to people as you in this project: ${why}` }));
    expect(sheet().textContent!.split(why)).toHaveLength(2);
    expect(facts()).toMatchObject({ "Where it would write": "Gmail" });
    expect(sheet().textContent).toContain("It writes to nobody until you have set it up together.");
  });

  it("lets a twin's note be read and edited as words", async () => {
    await show(filedAs("twin_note", { twin_id: "t1", where: "Notion: Outcomes", subject: "Outcome: call", text: "They said yes.", confidence: 90, risks: [] }));
    expect(text().value).toBe("They said yes.");
    expect(facts()).toMatchObject({ Page: "Notion: Outcomes", Title: "Outcome: call" });
  });

  it("says an action it has no words for is not complete, and shows everything it carries", async () => {
    await show(filedAs("card_status", { something: "new" }));
    expect(sheet().textContent).toContain("has no plain words for this kind of action");
    expect(sheet().textContent).toContain("new");
  });

  it("has every card on the line, each project's together, and steps from one to the next", async () => {
    const cards = ["c1", "c2", "c3", "c4", "c5"].map((id) => card(id, id === "c2" || id === "c5" ? { space_id: "spc_b" } : {}));
    await open(cards, "#home");
    await openSheetByDock();
    const names = (project: string) =>
      within(within(sheet()).getByRole("group", { name: project }))
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label"));
    expect(names("Music")).toEqual(["Reply c1", "Reply c3", "Reply c4"]);
    expect(names("Shop")).toEqual(["Reply c2", "Reply c5"]);
    expect(within(sheet()).getByRole<HTMLButtonElement>("button", { name: "Previous card" }).disabled).toBe(true);
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Next card" })));
    expect(text().value).toBe("Draft of c3");
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Reply c5" })));
    expect(text().value).toBe("Draft of c5");
    expect(within(sheet()).getByRole<HTMLButtonElement>("button", { name: "Next card" }).disabled).toBe(true);
    expect(within(sheet()).getByRole("button", { name: "Reply c5" }).getAttribute("aria-current")).toBe("true");
  });

  it("counts them once they are too many to stand on the line", async () => {
    await open(Array.from({ length: 25 }, (_, i) => card(`c${i + 1}`)), "#home");
    await openSheetByDock();
    expect(within(sheet()).queryByRole("group", { name: "Music" })).toBeNull();
    expect(bare(sheet().textContent)).toContain("1 of 25");
    // one decided elsewhere is no longer among them, and is not counted as "0 of 24"
    await file(Array.from({ length: 24 }, (_, i) => card(`c${i + 2}`)).concat(card("c26")));
    expect(bare(sheet().textContent)).toContain("This was decided elsewhere");
    expect(bare(sheet().textContent)).not.toMatch(/\d+ of 2\d/);
  });

  it("says before anything else what the person must know, and folds what was in order", async () => {
    await show(filedAs("card_status", { something: "new" }));
    const warned = within(sheet()).getByText(/has no plain words for this kind of action/);
    expect(warned.compareDocumentPosition(sheet().querySelector(".lm-sg-facts")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(sheet()).getByText("4 things checked").closest("details")!.open).toBe(false);
  });

  it("says what came of a signature in the sheet, and goes on to the next", async () => {
    vi.mocked(api.decide).mockResolvedValue({ ...card("c1"), state: "approved", outcome: "Sent." });
    await open([card("c1"), card("c2")]);
    await openSheetByDock();
    await type("Mine");
    await hold();
    expect(api.decide).toHaveBeenCalledWith("c1", "approve", { text: "Mine" });
    expect(within(sheet()).getByRole("status").textContent).toContain("Sent.");
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Next one" })));
    expect(text().value).toBe("Draft of c2");
    // the last one: nothing to go on to
    vi.mocked(api.decide).mockResolvedValue({ ...card("c2"), state: "approved", outcome: "Sent." });
    waiting = [];
    await hold();
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Done" })));
    expect(useSheet.getState().open).toBe(false);
  });

  it("offers no hold on a merge built on one that waits too, and leads to that one", async () => {
    const merge = (id: string, on: string[]) =>
      card(id, { action: "run_merge", label: `Merge ${id}`, args: { run: id, goal: id, where: "main", builds_on: on.map((run) => ({ run, goal: run })) } });
    await open([merge("r2", ["r1"]), merge("r1", [])]);
    await openSheetByDock();
    expect(sheet().textContent).toContain("built on work that waits for you too");
    expect(within(sheet()).queryByRole("button", { name: /Hold/ })).toBeNull();
    expect(within(sheet()).getByRole("button", { name: "Leave it out" })).toBeTruthy();
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Go to that card" })));
    expect(useSheet.getState().at).toBe("r1");
    expect(within(sheet()).getByRole("button", { name: "Hold to put it in" })).toBeTruthy();
    expect(bare(sheet().textContent)).toContain("Built on this one and waiting too: r2.");
    // decided, the other has its turn
    await file([merge("r2", ["r1"])]);
    await act(async () => useSheet.setState({ at: "r2" }));
    expect(within(sheet()).getByRole("button", { name: "Hold to put it in" })).toBeTruthy();
  });
});

const press = (key: string, target: Element | Window = document.activeElement ?? window) => act(async () => void fireEvent.keyDown(target, { key }));
const clickFocused = (el: HTMLElement) =>
  act(async () => {
    el.focus();
    fireEvent.click(el);
  });

describe("the keyboard keeps its place", () => {
  it("moves focus into the sheet, and back to what opened it by Escape and by the button", async () => {
    await open([card("c1")]);
    await clickFocused(dockCard());
    expect(sheet().contains(document.activeElement)).toBe(true);
    await press("Escape");
    expect(screen.queryByRole("dialog", { name: "Review and sign" })).toBeNull();
    expect(document.activeElement).toBe(dockCard());
    await clickFocused(dockCard());
    await clickFocused(within(sheet()).getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(dockCard());
  });

  it("leaves a field on the sheet with Escape and stays in the sheet", async () => {
    await open([card("c1")]);
    await clickFocused(dockCard());
    act(() => text().focus());
    await press("Escape");
    expect(document.activeElement).toBe(sheet());
  });

  it("keeps focus in the sheet when a decision brings the next card", async () => {
    vi.mocked(api.decide).mockResolvedValue({ ...card("c1"), state: "declined" });
    await open([card("c1"), card("c2")]);
    await clickFocused(dockCard());
    waiting = [card("c2")];
    await clickFocused(within(sheet()).getByRole("button", { name: "Decline" }));
    expect(sheet().contains(document.activeElement)).toBe(true);
  });

  it("opens nothing and moves no focus for a card filed while someone types, and announces it once", async () => {
    await open([card("c1")]);
    const ask = screen.getByRole("textbox", { name: "Ask Athena" });
    act(() => ask.focus());
    const said = () => bare(document.querySelector("[data-lm-announce]")!.textContent);
    expect(said()).toBe("");
    const fresh = card("c2", { created: new Date().toISOString() });
    await file([fresh, card("c1")]);
    expect(document.activeElement).toBe(ask);
    expect(useSheet.getState().open).toBe(false);
    expect(said()).toBe("Waiting for your signature: Reply c2");
    expect(document.querySelector("[data-lm-announce]")!.getAttribute("aria-live")).toBe("polite");
    await file([fresh]);
    await file([card("c0", { created: new Date().toISOString(), label: "Reply c0" }), fresh]);
    expect(said()).toBe("Waiting for your signature: Reply c0");
  });

  it("moves focus into a popover and back to its chip", async () => {
    await open([]);
    const chip = screen.getByRole("button", { name: /^Replies/ });
    await clickFocused(chip);
    const pop = document.querySelector<HTMLElement>('[data-lm-pop="replies"]')!;
    expect(pop.contains(document.activeElement)).toBe(true);
    await press("Escape");
    expect(document.querySelector('[data-lm-pop="replies"]')).toBeNull();
    expect(document.activeElement).toBe(chip);
  });

  it("takes B, U, D and / by their place on a layout that is not Latin, and by their sign on a Latin one", () => {
    const owner = { onPhase: vi.fn(), focusAsk: vi.fn() };
    const key = (k: string, code: string) => handleKey(new KeyboardEvent("keydown", { key: k, code }), owner);
    key("ي", "KeyD");
    key("لا", "KeyB");
    key("ع", "KeyU");
    expect(owner.onPhase.mock.calls.map((c) => c[0])).toEqual(["develop", "build", "use"]);
    key("ظ", "Slash");
    expect(owner.focusAsk).toHaveBeenCalledTimes(1);
    owner.onPhase.mockClear();
    // AZERTY and Dvorak keep their own letters and signs
    expect(key("é", "KeyD")).toBe(false);
    expect(key("e", "KeyD")).toBe(false);
    expect(key("!", "Slash")).toBe(false);
    key("b", "KeyN");
    expect(owner.onPhase.mock.calls.map((c) => c[0])).toEqual(["build"]);
  });

  it("keeps Stop reading, Read again and Fetch her reply on a folded reply", () => {
    const css = readFileSync(resolve(__dirname, "dock.css"), "utf8");
    expect(css).not.toMatch(/\[data-folded\] \.lm-who,/);
    expect(css).toContain("[data-lumen] .lm-bubble[data-folded] .lm-who > :not(.lm-read, .lm-read__btn, .lm-who__retry)");
    expect(readFileSync(resolve(__dirname, "Voice.tsx"), "utf8")).toContain('className="lm-who__retry"');
  });
});
